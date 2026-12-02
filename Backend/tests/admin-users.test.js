import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import { prisma } from "../src/config/prisma.js";
import { createUser, listCompanies } from "../src/controllers/admin.controller.js";

async function withOverrides(overrides, callback) {
  const originals = overrides.map(([target, key]) => ({ target, key, value: target[key] }));
  for (const [target, key, value] of overrides) target[key] = value;
  try {
    return await callback();
  } finally {
    for (const { target, key, value } of originals.reverse()) target[key] = value;
  }
}

function responseMock() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

test("admin-created officer accounts are hashed, safely returned, and audited", async () => {
  const saved = {};
  const createdAt = new Date("2026-12-01T10:00:00Z");
  const tx = {
    user: {
      create: async ({ data }) => {
        saved.user = data;
        return { id: "officer-1", name: data.name, email: data.email, role: data.role, companyId: null, createdAt };
      }
    },
    auditLog: {
      create: async ({ data }) => { saved.audit = data; }
    }
  };
  const response = responseMock();

  await withOverrides([[prisma, "$transaction", callback => callback(tx)]], () =>
    createUser({
      user: { id: "admin-1" },
      body: { name: "Officer One", email: "OFFICER@EXAMPLE.COM", password: "InitialPass123", role: "L1_OFFICER" }
    }, response)
  );

  assert.equal(response.statusCode, 201);
  assert.deepEqual(response.body.data, {
    id: "officer-1",
    name: "Officer One",
    email: "officer@example.com",
    role: "L1_OFFICER",
    companyId: null,
    createdAt
  });
  assert.equal(await bcrypt.compare("InitialPass123", saved.user.passwordHash), true);
  assert.equal(saved.audit.userId, "admin-1");
  assert.equal(saved.audit.action, "OFFICER_ACCOUNT_CREATED");
  assert.equal("passwordHash" in saved.audit.newValue, false);
  assert.equal("passwordHash" in response.body.data, false);
});

test("contractor creation atomically creates a company, user, and audit record", async () => {
  const saved = { companies: [], users: [], audits: [] };
  const tx = {
    company: {
      create: async ({ data }) => {
        const company = { id: "company-1", name: data.name };
        saved.companies.push(company);
        return company;
      }
    },
    user: {
      create: async ({ data }) => {
        saved.users.push(data);
        return {
          id: "contractor-1",
          name: data.name,
          email: data.email,
          role: data.role,
          companyId: data.companyId,
          createdAt: new Date("2026-12-01T10:00:00Z")
        };
      }
    },
    auditLog: {
      create: async ({ data }) => { saved.audits.push(data); }
    }
  };
  const response = responseMock();

  await withOverrides([[prisma, "$transaction", callback => callback(tx)]], () =>
    createUser({
      user: { id: "admin-1" },
      body: {
        name: "Contractor User",
        email: "contractor@example.com",
        password: "InitialPass123",
        role: "CONTRACTOR",
        companyName: "Roadworks Ltd"
      }
    }, response)
  );

  assert.equal(response.statusCode, 201);
  assert.deepEqual(saved.companies, [{ id: "company-1", name: "Roadworks Ltd" }]);
  assert.equal(saved.users[0].companyId, "company-1");
  assert.equal(saved.users[0].role, "CONTRACTOR");
  assert.equal(saved.audits[0].action, "CONTRACTOR_ACCOUNT_CREATED");
  assert.equal(saved.audits[0].newValue.companyName, "Roadworks Ltd");
  assert.equal("passwordHash" in saved.audits[0].newValue, false);
});

test("contractor accounts can use an existing company and company options are listed", async () => {
  let assignedCompanyId;
  const tx = {
    company: {
      findUnique: async ({ where }) => where.id === "existing-company"
        ? { id: where.id, name: "Existing Company" }
        : null
    },
    user: {
      create: async ({ data }) => {
        assignedCompanyId = data.companyId;
        return { id: "contractor-2", name: data.name, email: data.email, role: data.role, companyId: data.companyId };
      }
    },
    auditLog: { create: async () => {} }
  };
  const response = responseMock();
  const companies = [{ id: "existing-company", name: "Existing Company" }];
  const findMany = async () => companies;

  await withOverrides([
    [prisma, "$transaction", callback => callback(tx)],
    [prisma.company, "findMany", findMany]
  ], async () => {
    await createUser({
      user: { id: "admin-1" },
      body: {
        name: "Second Contractor",
        email: "second@example.com",
        password: "InitialPass123",
        role: "CONTRACTOR",
        companyId: "existing-company"
      }
    }, response);
    const companyResponse = responseMock();
    await listCompanies({}, companyResponse);
    assert.deepEqual(companyResponse.body.data, companies);
  });

  assert.equal(assignedCompanyId, "existing-company");
});

test("invalid contractor company input and duplicate emails are rejected", async () => {
  let transactionCount = 0;
  const response = responseMock();

  await withOverrides([[prisma, "$transaction", async () => {
    transactionCount++;
    throw { code: "P2002" };
  }]], async () => {
    await assert.rejects(
      createUser({
        user: { id: "admin-1" },
        body: {
          name: "Missing Company",
          email: "missing@example.com",
          password: "InitialPass123",
          role: "CONTRACTOR"
        }
      }, response),
      error => error.name === "ZodError"
    );
    assert.equal(transactionCount, 0);

    await assert.rejects(
      createUser({
        user: { id: "admin-1" },
        body: {
          name: "Duplicate User",
          email: "duplicate@example.com",
          password: "InitialPass123",
          role: "L2_OFFICER"
        }
      }, response),
      error => error.status === 409
    );
  });

  assert.equal(transactionCount, 1);
});
