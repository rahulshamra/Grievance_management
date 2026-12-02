import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../src/config/prisma.js";
import { create as createGrievanceController } from "../src/controllers/grievance.controller.js";
import { getGrievance, changeStatus, getAttachmentForUser } from "../src/services/grievance.service.js";
import { resumeGrievanceClock } from "../src/services/sla.service.js";

async function withOverrides(overrides, callback) {
  const originals = overrides.map(([target, key]) => ({ target, key, value: target[key] }));
  for (const [target, key, value] of overrides) target[key] = value;
  try {
    return await callback();
  } finally {
    for (const { target, key, value } of originals.reverse()) target[key] = value;
  }
}

function transactionMock(grievance) {
  const records = { notes: [], attachments: [], audits: [], notifications: [] };
  let currentGrievance = grievance;
  const tx = {
    grievance: {
      findUnique: async () => currentGrievance,
      findUniqueOrThrow: async () => currentGrievance,
      updateMany: async ({ where, data }) => {
        if (where.status !== currentGrievance.status ||
          (where.updatedAt && currentGrievance.updatedAt &&
            where.updatedAt.getTime() !== currentGrievance.updatedAt.getTime()) ||
          (where.pausedAt && currentGrievance.pausedAt?.getTime() !== where.pausedAt.getTime())) {
          return { count: 0 };
        }
        currentGrievance = {
          ...currentGrievance,
          ...data,
          pausedWorkingDays: (currentGrievance.pausedWorkingDays || 0) + (data.pausedWorkingDays?.increment || 0)
        };
        return { count: 1 };
      }
    },
    note: {
      create: async ({ data }) => {
        records.notes.push(data);
        return data;
      }
    },
    attachment: {
      createMany: async ({ data }) => records.attachments.push(...data)
    },
    auditLog: {
      create: async ({ data }) => records.audits.push(data)
    },
    notificationOutbox: {
      createMany: async ({ data }) => records.notifications.push(...data)
    }
  };
  return { records, tx };
}

test("invalid grievance submissions preserve validation errors during cleanup", async () => {
  await assert.rejects(
    createGrievanceController({ files: [], body: {}, user: {} }, {}),
    error => error.name === "ZodError"
  );
});

test("contractors must give a 1-5 satisfaction rating to close a resolved grievance", async () => {
  const contractor = { id: "contractor-rating", role: "CONTRACTOR", companyId: "company-rating" };
  const grievance = {
    id: "grievance-rating",
    grievanceNumber: "GRV-RATING",
    contractorId: contractor.companyId,
    createdById: contractor.id,
    assignedOfficerId: "officer-rating",
    currentLevel: 2,
    status: "RESOLVED",
    acknowledgedAt: new Date("2026-11-20T12:00:00Z"),
    pausedAt: null,
    pausedWorkingDays: 0,
    currentDeadline: new Date("2026-12-10T12:00:00Z"),
    originalDeadline: new Date("2026-12-10T12:00:00Z"),
    resolvedAt: new Date("2026-12-01T12:00:00Z"),
    closedAt: null,
    satisfactionRating: null
  };
  const { records, tx } = transactionMock(grievance);
  let transactionCount = 0;
  let transactionOptions;
  const overrides = [
    [prisma, "$transaction", async (callback, options) => {
    transactionCount++;
    transactionOptions = options;
    return callback(tx);
    }],
    [prisma.holiday, "findMany", async () => []]
  ];

  await withOverrides(overrides, async () => {
    await assert.rejects(
      changeStatus(contractor, grievance.id, "CLOSED"),
      error => error.status === 400
    );
    await assert.rejects(
      changeStatus(contractor, grievance.id, "CLOSED", undefined, undefined, 6),
      error => error.status === 400
    );
    assert.equal(transactionCount, 0);

    const closed = await changeStatus(contractor, grievance.id, "CLOSED", undefined, undefined, 5);
    assert.equal(closed.satisfactionRating, 5);
    assert.equal(records.audits.find(entry => entry.action === "STATUS_CHANGED").newValue.satisfactionRating, 5);
    assert.deepEqual(transactionOptions, { maxWait: 10_000, timeout: 15_000 });
  });
});

test("requesting contractor information requires a message and records a public request", async () => {
  const officer = { id: "officer-1", role: "L2_OFFICER" };
  const grievance = {
    id: "grievance-1",
    grievanceNumber: "GRV-1",
    contractorId: "company-1",
    createdById: "contractor-1",
    assignedOfficerId: officer.id,
    currentLevel: 2,
    status: "UNDER_REVIEW",
    currentDeadline: new Date("2026-12-10T12:30:00Z"),
    originalDeadline: new Date("2026-12-10T12:30:00Z"),
    acknowledgementDeadline: null,
    acknowledgedAt: new Date("2026-12-01T12:30:00Z"),
    pausedAt: null,
    pausedWorkingDays: 0,
    resolvedAt: null,
    closedAt: null
  };
  const { records, tx } = transactionMock(grievance);
  let transactionCount = 0;
  let transactionOptions;
  const overrides = [[prisma, "$transaction", async (callback, options) => {
    transactionCount++;
    transactionOptions = options;
    return callback(tx);
  }]];

  await assert.rejects(
    changeStatus(officer, grievance.id, "AWAITING_CONTRACTOR"),
    error => error.status === 400
  );
  assert.equal(transactionCount, 0);

  const updated = await withOverrides(overrides, () =>
    changeStatus(officer, grievance.id, "AWAITING_CONTRACTOR", undefined, "Please provide the signed measurement sheet.")
  );

  assert.equal(updated.status, "AWAITING_CONTRACTOR");
  assert.ok(updated.pausedAt instanceof Date);
  assert.deepEqual(records.notes[0], {
    grievanceId: grievance.id,
    authorId: officer.id,
    body: "Please provide the signed measurement sheet.",
    isInternal: false
  });
  assert.ok(records.audits.some(entry => entry.action === "INFORMATION_REQUESTED"));
  assert.ok(records.notifications.some(entry =>
    entry.event === "INFORMATION_REQUESTED" && entry.message.includes("signed measurement sheet")
  ));
  assert.deepEqual(transactionOptions, { maxWait: 10_000, timeout: 15_000 });
});

test("reopening preloads holidays and commits the status, audit, and notification together", async () => {
  const previousEnvironment = {
    nodeEnv: process.env.NODE_ENV,
    testClock: process.env.TEST_CLOCK_ISO
  };
  process.env.NODE_ENV = "development";
  process.env.TEST_CLOCK_ISO = "2026-12-01T12:30:00.000Z";
  const contractor = { id: "contractor-reopen", role: "CONTRACTOR", companyId: "company-reopen" };
  const grievance = {
    id: "grievance-reopen",
    grievanceNumber: "GRV-REOPEN",
    contractorId: contractor.companyId,
    createdById: contractor.id,
    assignedOfficerId: "officer-reopen",
    currentLevel: 2,
    status: "CLOSED",
    currentDeadline: new Date("2026-11-30T12:30:00Z"),
    originalDeadline: new Date("2026-11-30T12:30:00Z"),
    acknowledgementDeadline: null,
    acknowledgedAt: new Date("2026-11-20T12:30:00Z"),
    pausedAt: null,
    pausedWorkingDays: 0,
    resolvedAt: new Date("2026-11-29T12:30:00Z"),
    closedAt: new Date("2026-11-30T12:30:00Z"),
    satisfactionRating: 4
  };
  const { records, tx } = transactionMock(grievance);
  let inTransaction = false;
  let transactionOptions;

  try {
    const updated = await withOverrides([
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
        assert.equal(inTransaction, false, "holiday lookup must occur before opening the status transaction");
        return [];
      }]
    ], () => changeStatus(contractor, grievance.id, "REOPENED"));

    assert.equal(updated.status, "REOPENED");
    assert.ok(updated.currentDeadline instanceof Date);
    assert.ok(records.audits.some(entry => entry.action === "STATUS_CHANGED"));
    assert.equal(records.notifications.length, 2);
    assert.deepEqual(transactionOptions, { maxWait: 10_000, timeout: 15_000 });
  } finally {
    if (previousEnvironment.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment.nodeEnv;
    if (previousEnvironment.testClock === undefined) delete process.env.TEST_CLOCK_ISO;
    else process.env.TEST_CLOCK_ISO = previousEnvironment.testClock;
  }
});

test("a concurrent status transition creates no duplicate audit or notification rows", async () => {
  const officer = { id: "officer-race", role: "L2_OFFICER" };
  const grievance = {
    id: "grievance-race",
    grievanceNumber: "GRV-RACE",
    contractorId: "company-race",
    createdById: "contractor-race",
    assignedOfficerId: officer.id,
    currentLevel: 2,
    status: "UNDER_REVIEW",
    currentDeadline: new Date("2026-12-10T12:30:00Z"),
    originalDeadline: new Date("2026-12-10T12:30:00Z"),
    acknowledgedAt: new Date("2026-12-01T12:30:00Z"),
    pausedAt: null,
    pausedWorkingDays: 0,
    resolvedAt: null,
    closedAt: null
  };
  const { records, tx } = transactionMock(grievance);
  tx.grievance.updateMany = async () => ({ count: 0 });

  await withOverrides([
    [prisma, "$transaction", callback => callback(tx)],
    [prisma.holiday, "findMany", async () => []]
  ], () => assert.rejects(
    changeStatus(officer, grievance.id, "RESOLVED"),
    error => error.status === 409
  ));

  assert.deepEqual(records.audits, []);
  assert.deepEqual(records.notifications, []);
});

test("contractor response adds public documents and resumes the paused SLA", async () => {
  const originalEnvironment = {
    nodeEnv: process.env.NODE_ENV,
    testClock: process.env.TEST_CLOCK_ISO
  };
  process.env.NODE_ENV = "development";
  process.env.TEST_CLOCK_ISO = "2026-12-01T12:30:00.000Z";
  const grievance = {
    id: "grievance-2",
    grievanceNumber: "GRV-2",
    contractorId: "company-2",
    createdById: "contractor-2",
    assignedOfficerId: "officer-2",
    status: "AWAITING_CONTRACTOR",
    pausedAt: new Date("2026-11-27T12:30:00.000Z"),
    pausedWorkingDays: 0,
    currentDeadline: new Date("2026-11-30T12:30:00.000Z"),
    originalDeadline: new Date("2026-11-30T12:30:00.000Z")
  };
  const { records, tx } = transactionMock(grievance);
  const contractor = { id: "contractor-2", role: "CONTRACTOR", companyId: "company-2" };
  const file = { fileName: "measurement.pdf", storagePath: "supabase/attachments/stored-file.pdf" };
  let inTransaction = false;
  let transactionOptions;

  try {
    const updated = await withOverrides([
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
        assert.equal(inTransaction, false, "holiday lookup must occur before opening the response transaction");
        return [];
      }]
    ], () => resumeGrievanceClock(
      contractor,
      grievance.id,
      "The signed measurement sheet is attached.",
      [file]
    ));

    assert.equal(updated.status, "UNDER_REVIEW");
    assert.equal(updated.pausedAt, null);
    assert.ok(updated.currentDeadline > grievance.currentDeadline);
    assert.deepEqual(records.notes[0], {
      grievanceId: grievance.id,
      authorId: contractor.id,
      body: "The signed measurement sheet is attached.",
      isInternal: false
    });
    assert.deepEqual(records.attachments[0], {
      grievanceId: grievance.id,
      fileName: "measurement.pdf",
      storagePath: "supabase/attachments/stored-file.pdf",
      isInternal: false
    });
    assert.ok(records.audits.some(entry => entry.action === "SLA_RESUMED"));
    assert.ok(records.notifications.some(entry => entry.event === "CONTRACTOR_RESPONDED"));
    assert.deepEqual(transactionOptions, { maxWait: 10_000, timeout: 15_000 });
  } finally {
    if (originalEnvironment.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnvironment.nodeEnv;
    if (originalEnvironment.testClock === undefined) delete process.env.TEST_CLOCK_ISO;
    else process.env.TEST_CLOCK_ISO = originalEnvironment.testClock;
  }
});

test("a duplicate contractor response cannot write a second note, audit, or notification", async () => {
  const contractor = { id: "contractor-response-race", role: "CONTRACTOR", companyId: "company-response-race" };
  const grievance = {
    id: "grievance-response-race",
    grievanceNumber: "GRV-RESPONSE-RACE",
    contractorId: contractor.companyId,
    createdById: contractor.id,
    assignedOfficerId: "officer-response-race",
    status: "AWAITING_CONTRACTOR",
    pausedAt: new Date("2026-11-27T12:30:00Z"),
    pausedWorkingDays: 0,
    currentDeadline: new Date("2026-11-30T12:30:00Z"),
    originalDeadline: new Date("2026-11-30T12:30:00Z")
  };
  const { records, tx } = transactionMock(grievance);
  tx.grievance.updateMany = async () => ({ count: 0 });

  await withOverrides([
    [prisma, "$transaction", callback => callback(tx)],
    [prisma.holiday, "findMany", async () => []]
  ], () => assert.rejects(
    resumeGrievanceClock(contractor, grievance.id, "Response sent."),
    error => error.status === 409
  ));

  assert.deepEqual(records.notes, []);
  assert.deepEqual(records.audits, []);
  assert.deepEqual(records.notifications, []);
});

test("contractor grievance responses include public notes and attachments only", async () => {
  let query;
  const grievance = {
    id: "grievance-3",
    contractorId: "company-3",
    assignedOfficerId: "officer-3",
    auditLogs: [],
    notes: [
      { id: "public-note", isInternal: false },
      { id: "private-note", isInternal: true }
    ],
    attachments: [
      { id: "public-file", isInternal: false },
      { id: "private-file", isInternal: true }
    ]
  };

  const result = await withOverrides([
    [prisma.grievance, "findUnique", async args => {
      query = args;
      return grievance;
    }]
  ], () => getGrievance(
    { id: "contractor-3", role: "CONTRACTOR", companyId: "company-3" },
    grievance.id
  ));

  assert.deepEqual(query.include.notes.where, { isInternal: false });
  assert.deepEqual(query.include.attachments.where, { isInternal: false });
  assert.deepEqual(result.notes.map(note => note.id), ["public-note"]);
  assert.deepEqual(result.attachments.map(attachment => attachment.id), ["public-file"]);
  assert.equal(result.auditLogs, undefined);
});

test("contractors cannot download internal officer attachments", async () => {
  const contractor = { id: "contractor-4", role: "CONTRACTOR", companyId: "company-4" };
  await withOverrides([
    [prisma.attachment, "findUnique", async () => ({
      id: "private-file",
      isInternal: true,
      fileName: "internal.pdf",
      storagePath: "internal-storage-key",
      grievance: { contractorId: contractor.companyId, assignedOfficerId: "officer-4" }
    })]
  ], () => assert.rejects(
    getAttachmentForUser(contractor, "private-file"),
    error => error.status === 404
  ));
});
