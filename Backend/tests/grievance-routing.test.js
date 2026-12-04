import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../src/config/prisma.js";
import { createGrievance } from "../src/services/grievance.service.js";

async function withOverrides(overrides, callback) {
  const originals = overrides.map(([target, key]) => ({ target, key, value: target[key] }));
  for (const [target, key, value] of overrides) target[key] = value;
  try {
    return await callback();
  } finally {
    for (const { target, key, value } of originals.reverse()) target[key] = value;
  }
}

test("claims over INR 25 lakh are assigned to level 2, while claims at the threshold stay at level 1", async () => {
  const previousTestClock = process.env.TEST_CLOCK_ISO;
  process.env.TEST_CLOCK_ISO = "2026-12-07T06:00:00.000Z";
  const user = { id: "contractor-user", companyId: "contractor-company", role: "CONTRACTOR" };
  const route = { level1Id: "level-1-officer", level2Id: "level-2-officer", level3Id: "level-3-officer" };
  const assignments = [];
  const notifications = [];
  const tx = {
    grievance: {
      create: async ({ data }) => {
        assignments.push({ currentLevel: data.currentLevel, assignedOfficerId: data.assignedOfficerId });
        return { id: `grievance-${assignments.length}`, ...data };
      }
    },
    auditLog: { create: async ({ data }) => data },
    notificationOutbox: { createMany: async ({ data }) => notifications.push(...data) }
  };
  const overrides = [
    [prisma.package, "findUnique", async () => ({ id: "package-1", contractorId: user.companyId })],
    [prisma.routingRule, "findUnique", async () => route],
    [prisma.holiday, "findMany", async () => []],
    [prisma, "$transaction", async callback => callback(tx)]
  ];

  try {
    await withOverrides(overrides, async () => {
      const input = {
        packageId: "package-1",
        category: "OTHER",
        subject: "Test grievance",
        description: "Test grievance details",
        amount: 2_500_000
      };
      await createGrievance(user, input);
      await createGrievance(user, { ...input, amount: 2_500_001 });
    });

    assert.deepEqual(assignments, [
      { currentLevel: 1, assignedOfficerId: route.level1Id },
      { currentLevel: 2, assignedOfficerId: route.level2Id }
    ]);
    assert.equal(notifications[0].userId, route.level1Id);
    assert.equal(notifications[2].userId, route.level2Id);
  } finally {
    if (previousTestClock === undefined) delete process.env.TEST_CLOCK_ISO;
    else process.env.TEST_CLOCK_ISO = previousTestClock;
  }
});
