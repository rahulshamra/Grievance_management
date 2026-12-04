import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import request from "supertest";
import { prisma } from "../src/config/prisma.js";
import app from "../src/app.js";
import { env } from "../src/config/env.js";

async function withOverrides(overrides, callback) {
  const originals = overrides.map(([target, key]) => ({ target, key, value: target[key] }));
  for (const [target, key, value] of overrides) target[key] = value;
  try {
    return await callback();
  } finally {
    for (const { target, key, value } of originals.reverse()) target[key] = value;
  }
}

const contractorToken = jwt.sign({
  id: "contractor-user-a",
  role: "CONTRACTOR",
  companyId: "company-a",
  name: "Contractor A"
}, env.jwtSecret);

test("contractor login requires a matching company name", async () => {
  const passwordHash = await bcrypt.hash("contractor-password", 4);
  const user = {
    id: "contractor-user-a",
    email: "contractor@example.com",
    name: "Contractor A",
    role: "CONTRACTOR",
    companyId: "company-a",
    company: { name: "Example Roadworks Ltd" },
    passwordHash
  };
  const overrides = [[prisma.user, "findUnique", async ({ where }) => {
    assert.equal(where.email, "contractor@example.com");
    return user;
  }]];

  await withOverrides(overrides, async () => {
    const missingCompany = await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: "contractor-password" });
    assert.equal(missingCompany.status, 400);
    assert.equal(missingCompany.body.message, "Company name is required for this account");

    const wrongCompany = await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: "contractor-password", companyName: "Different Company" });
    assert.equal(wrongCompany.status, 401);

    const validLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: "contractor-password", companyName: " example roadworks ltd " });
    assert.equal(validLogin.status, 200);
    assert.equal(validLogin.body.user.companyId, user.companyId);
  });
});

test("officer login requires its linked company name", async () => {
  const passwordHash = await bcrypt.hash("officer-password", 4);
  const user = {
    id: "officer-user",
    email: "officer@example.com",
    name: "Officer",
    role: "L1_OFFICER",
    companyId: "officer-company",
    company: { name: "Client Works Ltd" },
    passwordHash
  };

  await withOverrides([[prisma.user, "findUnique", async () => user]], async () => {
    const missingCompany = await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: "officer-password" });
    assert.equal(missingCompany.status, 400);

    const validLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: "officer-password", companyName: "client works ltd" });
    assert.equal(validLogin.status, 200);
    assert.equal(validLogin.body.user.role, "L1_OFFICER");
  });
});

test("admin login does not require a company name", async () => {
  const passwordHash = await bcrypt.hash("admin-password", 4);
  const user = {
    id: "admin-user",
    email: "admin@example.com",
    name: "Admin",
    role: "ADMIN",
    companyId: null,
    company: null,
    passwordHash
  };

  await withOverrides([[prisma.user, "findUnique", async () => user]], async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: "admin-password" });

    assert.equal(response.status, 200);
    assert.equal(response.body.user.role, "ADMIN");
  });
});

test("contractors cannot fetch another company's grievance through the API", async () => {
  const grievance = {
    id: "grievance-company-b",
    contractorId: "company-b",
    assignedOfficerId: "officer-b"
  };

  await withOverrides([[prisma.grievance, "findUnique", async () => grievance]], async () => {
    const response = await request(app)
      .get(`/api/grievances/${grievance.id}`)
      .set("Authorization", `Bearer ${contractorToken}`);

    assert.equal(response.status, 404);
    assert.deepEqual(response.body, { success: false, message: "Grievance not found" });
  });
});

test("contractors cannot add an internal note through the API", async () => {
  const response = await request(app)
    .post("/api/grievances/grievance-company-a/notes")
    .set("Authorization", `Bearer ${contractorToken}`)
    .send({ body: "Attempted internal note", isInternal: true });

  assert.equal(response.status, 403);
  assert.deepEqual(response.body, { success: false, message: "You are not allowed to perform this action" });
});
