import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../src/config/prisma.js";
import { escalationPlan, runEscalations } from "../src/services/escalation.service.js";

const dueAt = new Date("2026-12-01T12:30:00.000Z");
function grievance(overrides = {}) {
  return {
    status: "SUBMITTED",
    currentLevel: 1,
    currentDeadline: new Date("2026-11-30T12:30:00.000Z"),
    pausedAt: null,
    assignedOfficerId: "level-1",
    level2OfficerId: "level-2",
    level3OfficerId: "level-3",
    ...overrides
  };
}

test("a due level 1 grievance escalates to its saved level 2 officer", () => {
  assert.deepEqual(escalationPlan(grievance(), dueAt), {
    type: "ESCALATE",
    nextLevel: 2,
    officerId: "level-2"
  });
});

test("a due level 2 grievance escalates to its saved level 3 officer", () => {
  assert.deepEqual(escalationPlan(grievance({ currentLevel: 2 }), dueAt), {
    type: "ESCALATE",
    nextLevel: 3,
    officerId: "level-3"
  });
});

test("a due level 3 grievance breaches instead of escalating again", () => {
  assert.deepEqual(escalationPlan(grievance({ currentLevel: 3, assignedOfficerId: "level-3" }), dueAt), {
    type: "BREACH",
    nextLevel: 3,
    officerId: "level-3"
  });
});

test("not-due, paused, and non-active grievances are not escalated", () => {
  assert.equal(escalationPlan(grievance({ currentDeadline: new Date("2026-12-02T00:00:00Z") }), dueAt), null);
  assert.equal(escalationPlan(grievance({ pausedAt: new Date("2026-11-30T10:00:00Z") }), dueAt), null);
  assert.equal(escalationPlan(grievance({ status: "AWAITING_CONTRACTOR" }), dueAt), null);
  assert.equal(escalationPlan(grievance({ status: "CLOSED" }), dueAt), null);
});

test("escalation transactions use preloaded holidays and a cloud-safe timeout", async () => {
  const previousEnvironment = {
    nodeEnv: process.env.NODE_ENV,
    testClock: process.env.TEST_CLOCK_ISO
  };
  process.env.NODE_ENV = "development";
  process.env.TEST_CLOCK_ISO = dueAt.toISOString();

  const dueGrievance = {
    id: "grievance-1",
    grievanceNumber: "GRV-1",
    createdById: "contractor-1",
    status: "SUBMITTED",
    currentLevel: 1,
    currentDeadline: new Date("2026-11-30T12:30:00.000Z"),
    pausedAt: null,
    assignedOfficerId: "level-1",
    level2OfficerId: "level-2",
    level3OfficerId: "level-3"
  };
  let inTransaction = false;
  let transactionOptions;
  let breachRecord;
  const tx = {
    grievance: {
      findUnique: async () => dueGrievance,
      updateMany: async () => ({ count: 1 })
    },
    officerSlaBreach: {
      create: async ({ data }) => { breachRecord = data; }
    },
    auditLog: { create: async () => ({}) },
    notificationOutbox: { createMany: async () => ({ count: 2 }) }
  };
  const overrides = [
    [prisma, "$transaction", async (callback, options) => {
      transactionOptions = options;
      inTransaction = true;
      try {
        return await callback(tx);
      } finally {
        inTransaction = false;
      }
    }],
    [prisma.holiday, "findMany", async () => {
      assert.equal(inTransaction, false, "holiday lookup must occur before opening an escalation transaction");
      return [];
    }],
    [prisma.grievance, "findMany", async args =>
      args.where.status === "RESOLVED" ? [] : [{ id: dueGrievance.id }]
    ]
  ];
  const originals = overrides.map(([target, key]) => ({ target, key, value: target[key] }));

  try {
    for (const [target, key, value] of overrides) target[key] = value;
    const result = await runEscalations();
    assert.deepEqual(result, { checked: 1, processed: 1, autoClosed: 0, at: dueAt });
    assert.deepEqual(transactionOptions, { maxWait: 10_000, timeout: 15_000 });
    assert.deepEqual(breachRecord, {
      grievanceId: dueGrievance.id,
      officerId: "level-1",
      level: 1,
      breachedAt: dueAt
    });
  } finally {
    for (const { target, key, value } of originals.reverse()) target[key] = value;
    if (previousEnvironment.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment.nodeEnv;
    if (previousEnvironment.testClock === undefined) delete process.env.TEST_CLOCK_ISO;
    else process.env.TEST_CLOCK_ISO = previousEnvironment.testClock;
  }
});

test("a concurrent escalation no-op creates no duplicate breach, audit, or notification records", async () => {
  const previousEnvironment = {
    nodeEnv: process.env.NODE_ENV,
    testClock: process.env.TEST_CLOCK_ISO
  };
  process.env.NODE_ENV = "development";
  process.env.TEST_CLOCK_ISO = dueAt.toISOString();

  const dueGrievance = {
    id: "grievance-concurrent",
    grievanceNumber: "GRV-CONCURRENT",
    createdById: "contractor-1",
    status: "SUBMITTED",
    currentLevel: 1,
    currentDeadline: new Date("2026-11-30T12:30:00.000Z"),
    pausedAt: null,
    assignedOfficerId: "level-1",
    level2OfficerId: "level-2",
    level3OfficerId: "level-3"
  };
  const records = { breaches: 0, audits: 0, notifications: 0 };
  let transactionCount = 0;
  const tx = {
    grievance: {
      findUnique: async () => dueGrievance,
      updateMany: async () => ({ count: 0 })
    },
    officerSlaBreach: { create: async () => { records.breaches++; } },
    auditLog: { create: async () => { records.audits++; } },
    notificationOutbox: { createMany: async () => { records.notifications++; } }
  };
  const overrides = [
    [prisma, "$transaction", async callback => {
      transactionCount++;
      return callback(tx);
    }],
    [prisma.holiday, "findMany", async () => []],
    [prisma.grievance, "findMany", async args =>
      args.where.status === "RESOLVED" ? [] : [{ id: dueGrievance.id }]
    ]
  ];
  const originals = overrides.map(([target, key]) => ({ target, key, value: target[key] }));

  try {
    for (const [target, key, value] of overrides) target[key] = value;
    const first = await runEscalations();
    const second = await runEscalations();
    assert.equal(first.processed, 0);
    assert.equal(second.processed, 0);
    assert.equal(transactionCount, 2);
    assert.deepEqual(records, { breaches: 0, audits: 0, notifications: 0 });
  } finally {
    for (const { target, key, value } of originals.reverse()) target[key] = value;
    if (previousEnvironment.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment.nodeEnv;
    if (previousEnvironment.testClock === undefined) delete process.env.TEST_CLOCK_ISO;
    else process.env.TEST_CLOCK_ISO = previousEnvironment.testClock;
  }
});
