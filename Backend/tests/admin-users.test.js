import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import { prisma } from "../src/config/prisma.js";
import { createHoliday, createUser, deleteHoliday, listCompanies } from "../src/controllers/admin.controller.js";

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

test("admin holiday creation saves the holiday and audit entry", async () => {
  const saved = {};
  const holiday = {
    id: "holiday-1",
    date: new Date("2026-12-25T00:00:00.000Z"),
    name: "Republic Day"
  };
  const tx = {
    holiday: {
      create: async ({ data }) => {
        saved.holiday = data;
        return holiday;
      }
    },
    auditLog: {
      create: async ({ data }) => { saved.audit = data; }
    }
  };
  const response = responseMock();

  await withOverrides([[prisma, "$transaction", callback => callback(tx)]], () =>
    createHoliday({ user: { id: "admin-1" }, body: { date: "2026-12-25", name: " Republic Day " } }, response)
  );

  assert.equal(response.statusCode, 201);
  assert.equal(saved.holiday.date.toISOString(), "2026-12-25T00:00:00.000Z");
  assert.equal(saved.holiday.name, "Republic Day");
  assert.equal(saved.audit.userId, "admin-1");
  assert.equal(saved.audit.action, "HOLIDAY_CREATED");
  assert.equal(response.body.data.id, holiday.id);
});

test("admin holiday creation reports duplicate dates clearly", async () => {
  const tx = {
    holiday: {
      create: async () => { throw Object.assign(new Error("unique constraint"), { code: "P2002" }); }
    },
    auditLog: { create: async () => {} }
  };

  await withOverrides([[prisma, "$transaction", callback => callback(tx)]], async () => {
    await assert.rejects(
      createHoliday({ user: { id: "admin-1" }, body: { date: "2026-12-25", name: "Christmas" } }, responseMock()),
      error => error.status === 409 && error.message === "A holiday already exists for this date"
    );
  });
});

test("admin can delete a holiday and the deletion is audited", async () => {
  const holiday = { id: "holiday-1", date: new Date("2026-12-25T00:00:00.000Z"), name: "Christmas" };
  const saved = {};
  const tx = {
    holiday: {
      findUnique: async () => holiday,
      delete: async ({ where }) => {
        assert.deepEqual(where, { id: holiday.id });
        return holiday;
      }
    },
    auditLog: { create: async ({ data }) => { saved.audit = data; } }
  };
  const response = responseMock();

  await withOverrides([[prisma, "$transaction", callback => callback(tx)]], () =>
    deleteHoliday({ user: { id: "admin-1" }, params: { id: holiday.id } }, response)
  );

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body.data, holiday);
  assert.equal(saved.audit.userId, "admin-1");
  assert.equal(saved.audit.action, "HOLIDAY_DELETED");
  assert.deepEqual(saved.audit.oldValue, holiday);
});

test("admin holiday deletion returns 404 for an unknown holiday", async () => {
  const tx = {
    holiday: { findUnique: async () => null },
    auditLog: { create: async () => { assert.fail("unknown holidays must not be audited as deleted"); } }
  };

  await withOverrides([[prisma, "$transaction", callback => callback(tx)]], async () => {
    await assert.rejects(
      deleteHoliday({ user: { id: "admin-1" }, params: { id: "missing" } }, responseMock()),
      error => error.status === 404 && error.message === "Holiday not found"
    );
  });
});

test("admin-created officer accounts are hashed, safely returned, and audited", async () => {
  const saved = {};
  const createdAt = new Date("2026-12-01T10:00:00Z");
  const tx = {
    company: {
      create: async ({ data }) => ({ id: "company-officer", name: data.name })
    },
    user: {
      create: async ({ data }) => {
        saved.user = data;
        return { id: "officer-1", name: data.name, email: data.email, role: data.role, companyId: data.companyId, createdAt };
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
      body: {
        name: "Officer One",
        email: "OFFICER@EXAMPLE.COM",
        password: "InitialPass123",
        role: "L1_OFFICER",
        companyName: "Roadworks Ltd"
      }
    }, response)
  );

  assert.equal(response.statusCode, 201);
  assert.deepEqual(response.body.data, {
    id: "officer-1",
    name: "Officer One",
    email: "officer@example.com",
    role: "L1_OFFICER",
    companyId: "company-officer",
    createdAt
  });
  assert.equal(saved.user.companyId, "company-officer");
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

test("missing company input and duplicate emails are rejected", async () => {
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
    await assert.rejects(
      createUser({
        user: { id: "admin-1" },
        body: {
          name: "Officer Missing Company",
          email: "officer-no-company@example.com",
          password: "InitialPass123",
          role: "L1_OFFICER"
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
          role: "L2_OFFICER",
          companyName: "Roadworks Ltd"
        }
      }, response),
      error => error.status === 409
    );
  });

  assert.equal(transactionCount, 1);
});
