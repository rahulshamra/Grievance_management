import test from "node:test";
import assert from "node:assert/strict";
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

const adminToken = jwt.sign({ id: "admin-user", role: "ADMIN", name: "Admin" }, env.jwtSecret);
const contractorToken = jwt.sign({ id: "contractor-user", role: "CONTRACTOR", name: "Contractor" }, env.jwtSecret);

test("admin notifications include contractor and officer recipients", async () => {
  const notifications = [{
    id: "notice-1",
    userId: "officer-user",
    message: "A grievance was escalated",
    event: "ESCALATED",
    channel: "IN_APP",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    user: {
      id: "officer-user",
      name: "Level 1 Officer",
      email: "officer@example.com",
      role: "L1_OFFICER",
      company: { name: "Roadworks Ltd" }
    }
  }];
  let query;

  await withOverrides([[prisma.notificationOutbox, "findMany", async input => {
    query = input;
    return notifications;
  }]], async () => {
    const response = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${adminToken}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.length, 1);
    assert.deepEqual(response.body.data[0].user, notifications[0].user);
    assert.deepEqual(query.where, {
      user: { is: { role: { in: ["CONTRACTOR", "L1_OFFICER", "L2_OFFICER", "L3_OFFICER"] } } }
    });
    assert.equal(query.include.user.select.email, true);
    assert.equal(query.take, undefined);
  });
});

test("contractors continue to receive only their own notifications", async () => {
  let query;

  await withOverrides([[prisma.notificationOutbox, "findMany", async input => {
    query = input;
    return [];
  }]], async () => {
    const response = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${contractorToken}`);

    assert.equal(response.status, 200);
    assert.deepEqual(query.where, { userId: "contractor-user" });
    assert.equal(query.include, undefined);
    assert.equal(query.take, 100);
  });
});
