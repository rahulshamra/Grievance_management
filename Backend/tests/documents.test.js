import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { env } from "../src/config/env.js";
import { prisma } from "../src/config/prisma.js";
import { ensureAcknowledgementLetter, generateAcknowledgementPdf } from "../src/services/document.service.js";
import { createGrievanceRegisterWorkbook } from "../src/services/register.service.js";

async function withOverride(target, key, value, callback) {
  const original = target[key];
  target[key] = value;
  try {
    return await callback();
  } finally {
    target[key] = original;
  }
}

test("acknowledgement letter is generated as a valid PDF with the grievance number", async () => {
  const pdf = await generateAcknowledgementPdf({
    grievanceNumber: "GRV-2026-001",
    submittedAt: new Date("2026-12-01T12:30:00Z"),
    contractor: { name: "Example Contractor" },
    createdBy: { name: "Contractor User" },
    package: { code: "PKG-01", name: "Road Works" },
    assignedOfficer: { name: "Package Engineer" },
    category: "PAYMENT_DELAY",
    subject: "Outstanding invoice",
    description: "Invoice has not been paid.",
    amount: 10000,
    relatedReference: "INV-100"
  });

  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.ok(pdf.length > 500);
});

test("acknowledgement letters are persisted in the dedicated Supabase folder", async () => {
  const previous = {
    fetch: globalThis.fetch,
    supabaseUrl: env.supabaseUrl,
    supabaseServiceRoleKey: env.supabaseServiceRoleKey,
    supabaseStorageBucket: env.supabaseStorageBucket,
    findUnique: prisma.grievance.findUnique,
    update: prisma.grievance.update
  };
  const grievance = {
    id: "grievance-pdf",
    grievanceNumber: "GRV-PDF-003",
    contractorId: "company-pdf",
    acknowledgementLetterPath: null,
    submittedAt: new Date("2026-12-01T12:30:00Z"),
    contractor: { name: "Example Contractor" },
    createdBy: { name: "Contractor User" },
    package: { code: "PKG-03", name: "Road Works" },
    assignedOfficer: { name: "Package Engineer" },
    category: "PAYMENT_DELAY",
    subject: "Outstanding invoice",
    description: "Invoice has not been paid.",
    amount: null,
    relatedReference: null
  };
  let uploadedPath;
  let updatedData;
  env.supabaseUrl = "https://storage.test";
  env.supabaseServiceRoleKey = "server-only-test-key";
  env.supabaseStorageBucket = "private-test-bucket";
  prisma.grievance.findUnique = async () => grievance;
  prisma.grievance.update = async ({ data }) => {
    updatedData = data;
    return { ...grievance, ...data };
  };
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    uploadedPath = url.pathname.split("/object/private-test-bucket/")[1];
    assert.equal(options.method, "POST");
    return new Response(JSON.stringify({ Key: uploadedPath }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };

  try {
    const result = await ensureAcknowledgementLetter({
      id: "contractor-pdf",
      role: "CONTRACTOR",
      companyId: "company-pdf"
    }, grievance.id);
    assert.equal(result.grievanceNumber, grievance.grievanceNumber);
    assert.equal(result.buffer.subarray(0, 5).toString(), "%PDF-");
    assert.equal(uploadedPath, "acknowledgement_letter/GRV-PDF-003.pdf");
    assert.equal(updatedData.acknowledgementLetterPath, uploadedPath);
  } finally {
    globalThis.fetch = previous.fetch;
    env.supabaseUrl = previous.supabaseUrl;
    env.supabaseServiceRoleKey = previous.supabaseServiceRoleKey;
    env.supabaseStorageBucket = previous.supabaseStorageBucket;
    prisma.grievance.findUnique = previous.findUnique;
    prisma.grievance.update = previous.update;
  }
});

test("administrator register export contains readable grievance data and rating", async () => {
  const grievance = {
    grievanceNumber: "GRV-2026-002",
    subject: "Approval pending",
    description: "Approval has not been received.",
    contractor: { name: "Example Contractor" },
    package: { code: "PKG-02", name: "Bridge Works" },
    category: "DRAWING_APPROVAL_DELAY",
    amount: 25000,
    relatedReference: "DRW-7",
    status: "CLOSED",
    currentLevel: 3,
    assignedOfficer: { name: "Chief Engineer" },
    submittedAt: new Date("2026-12-01T12:30:00Z"),
    acknowledgedAt: new Date("2026-12-01T13:00:00Z"),
    acknowledgementDeadline: new Date("2026-12-03T12:30:00Z"),
    currentDeadline: new Date("2026-12-10T12:30:00Z"),
    resolvedAt: new Date("2026-12-09T12:30:00Z"),
    closedAt: new Date("2026-12-10T12:30:00Z"),
    satisfactionRating: 4,
    resolutionReply: "Approval was issued."
  };
  const buffer = await withOverride(
    prisma.grievance,
    "findMany",
    async () => [grievance],
    createGrievanceRegisterWorkbook
  );
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.getWorksheet("Grievance Register");

  assert.equal(sheet.getCell("A2").value, grievance.grievanceNumber);
  assert.equal(sheet.getCell("G2").value, "Drawing approval delay");
  assert.equal(sheet.getCell("S2").value, 4);
  assert.equal(sheet.getCell("T2").value, grievance.resolutionReply);
});
