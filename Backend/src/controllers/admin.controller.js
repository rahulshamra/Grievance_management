import bcrypt from "bcrypt";
import { z } from "zod";
import { fromZonedTime } from "date-fns-tz";
import { prisma } from "../config/prisma.js";
import { now } from "../utils/clock.js";
import { httpError } from "../utils/http.js";
import { audit } from "../services/audit.service.js";
import { runEscalations } from "../services/escalation.service.js";
import { createGrievanceRegisterWorkbook } from "../services/register.service.js";

const categorySchema = z.enum([
  "PAYMENT_DELAY", "RFI_INSPECTION_DELAY", "DRAWING_APPROVAL_DELAY",
  "LAND_SITE_HINDRANCE", "UTILITY_SHIFTING", "EXTENSION_OF_TIME", "OTHER"
]);
const accountSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().transform(value => value.toLowerCase()),
  password: z.string().min(8).max(72),
  role: z.enum(["CONTRACTOR", "L1_OFFICER", "L2_OFFICER", "L3_OFFICER"]),
  companyId: z.string().min(1).optional(),
  companyName: z.string().trim().min(1).max(160).optional()
}).superRefine((input, context) => {
  const hasCompanyId = Boolean(input.companyId);
  const hasCompanyName = Boolean(input.companyName);
  if (hasCompanyId === hasCompanyName) {
    context.addIssue({
      code: "custom",
      path: ["companyId"],
      message: "Select an existing company or enter a new company name"
    });
  }
});

export async function listCompanies(_req, res) {
  const companies = await prisma.company.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" }
  });
  res.json({ success: true, data: companies });
}

export async function createUser(req, res) {
  const input = accountSchema.parse(req.body);
  if (Buffer.byteLength(input.password, "utf8") > 72) {
    throw httpError(400, "Password must be no more than 72 bytes");
  }
  const passwordHash = await bcrypt.hash(input.password, 10);

  try {
    const user = await prisma.$transaction(async tx => {
      let companyId = null;
      let companyName = null;
      const company = input.companyId
        ? await tx.company.findUnique({ where: { id: input.companyId }, select: { id: true, name: true } })
        : await tx.company.create({ data: { name: input.companyName }, select: { id: true, name: true } });
      if (!company) throw httpError(404, "Company not found");
      companyId = company.id;
      companyName = company.name;

      const created = await tx.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash,
          role: input.role,
          companyId
        },
        select: { id: true, name: true, email: true, role: true, companyId: true, createdAt: true }
      });
      await audit(tx, {
        userId: req.user.id,
        action: input.role === "CONTRACTOR" ? "CONTRACTOR_ACCOUNT_CREATED" : "OFFICER_ACCOUNT_CREATED",
        newValue: { ...created, companyName }
      });
      return created;
    });
    res.status(201).json({ success: true, data: user });
  } catch (error) {
    if (error.code === "P2002") throw httpError(409, "An account with this email already exists");
    throw error;
  }
}

export async function createHoliday(req, res) {
  const input = z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid holiday date"),
    name: z.string().trim().min(1).max(120)
  }).parse(req.body);
  const date = new Date(`${input.date}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== input.date) {
    throw httpError(400, "Valid holiday date is required");
  }
  let holiday;
  try {
    holiday = await prisma.$transaction(async tx => {
      const created = await tx.holiday.create({ data: { date, name: input.name } });
      await audit(tx, { userId: req.user.id, action: "HOLIDAY_CREATED", newValue: created });
      return created;
    });
  } catch (error) {
    if (error.code === "P2002") throw httpError(409, "A holiday already exists for this date");
    throw error;
  }
  res.status(201).json({ success: true, data: holiday });
}

export async function listHolidays(_req, res) {
  res.json({ success: true, data: await prisma.holiday.findMany({ orderBy: { date: "asc" } }) });
}

export async function deleteHoliday(req, res) {
  const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
  const holiday = await prisma.$transaction(async tx => {
    const existing = await tx.holiday.findUnique({ where: { id } });
    if (!existing) throw httpError(404, "Holiday not found");
    const deleted = await tx.holiday.delete({ where: { id } });
    await audit(tx, {
      userId: req.user.id,
      action: "HOLIDAY_DELETED",
      oldValue: existing
    });
    return deleted;
  });
  res.json({ success: true, data: holiday });
}

export async function setTestClock(req, res) {
  if (process.env.NODE_ENV !== "development") throw httpError(403, "Test clock is available only in development");
  const { currentTime } = z.object({ currentTime: z.string().min(1) }).parse(req.body);
  const date = /(?:Z|[+-]\d{2}:\d{2})$/i.test(currentTime)
    ? new Date(currentTime)
    : fromZonedTime(currentTime, "Asia/Kolkata");
  if (Number.isNaN(date.getTime())) throw httpError(400, "Valid currentTime is required");
  const previous = process.env.TEST_CLOCK_ISO || null;
  process.env.TEST_CLOCK_ISO = date.toISOString();
  await audit(prisma, {
    userId: req.user.id,
    action: "TEST_CLOCK_CHANGED",
    oldValue: { currentTime: previous },
    newValue: { currentTime: date.toISOString() }
  });
  const escalationRun = await runEscalations();
  res.json({ success: true, simulatedTime: now(), escalationRun });
}

export async function resetTestClock(req, res) {
  if (process.env.NODE_ENV !== "development") throw httpError(403, "Test clock is available only in development");
  const previous = process.env.TEST_CLOCK_ISO || null;
  delete process.env.TEST_CLOCK_ISO;
  await audit(prisma, {
    userId: req.user.id,
    action: "TEST_CLOCK_RESET",
    oldValue: { currentTime: previous },
    newValue: { currentTime: null }
  });
  const escalationRun = await runEscalations();
  res.json({ success: true, simulatedTime: now(), escalationRun });
}

export async function listRoutingRules(_req, res) {
  const rules = await prisma.routingRule.findMany({
    include: {
      package: { select: { id: true, code: true, name: true } },
      level1: { select: { id: true, name: true, role: true } },
      level2: { select: { id: true, name: true, role: true } },
      level3: { select: { id: true, name: true, role: true } }
    },
    orderBy: [{ package: { code: "asc" } }, { category: "asc" }]
  });
  res.json({ success: true, data: rules });
}

export async function listOfficers(_req, res) {
  const officers = await prisma.user.findMany({
    where: { role: { in: ["L1_OFFICER", "L2_OFFICER", "L3_OFFICER"] } },
    select: { id: true, name: true, role: true },
    orderBy: [{ role: "asc" }, { name: "asc" }]
  });
  res.json({ success: true, data: officers });
}

export async function createRoutingRule(req, res) {
  const input = z.object({
    packageId: z.string().min(1),
    category: categorySchema,
    level1Id: z.string().min(1),
    level2Id: z.string().min(1),
    level3Id: z.string().min(1)
  }).parse(req.body);
  const projectPackage = await prisma.package.findUnique({ where: { id: input.packageId } });
  if (!projectPackage) throw httpError(404, "Package not found");
  const users = await prisma.user.findMany({
    where: { id: { in: [input.level1Id, input.level2Id, input.level3Id] } },
    select: { id: true, role: true }
  });
  const roles = new Map(users.map(user => [user.id, user.role]));
  if (roles.get(input.level1Id) !== "L1_OFFICER" ||
    roles.get(input.level2Id) !== "L2_OFFICER" ||
    roles.get(input.level3Id) !== "L3_OFFICER") {
    throw httpError(400, "Select an officer with the matching role for each level");
  }
  const result = await prisma.$transaction(async tx => {
    const old = await tx.routingRule.findUnique({
      where: { packageId_category: { packageId: input.packageId, category: input.category } }
    });
    const rule = await tx.routingRule.upsert({
      where: { packageId_category: { packageId: input.packageId, category: input.category } },
      update: { level1Id: input.level1Id, level2Id: input.level2Id, level3Id: input.level3Id },
      create: input
    });
    await audit(tx, {
      userId: req.user.id,
      action: old ? "ROUTING_RULE_UPDATED" : "ROUTING_RULE_CREATED",
      oldValue: old,
      newValue: rule
    });
    return rule;
  });
  res.status(201).json({ success: true, data: result });
}

export async function createPackage(req, res) {
  const input = z.object({
    code: z.string().trim().min(1).max(40),
    name: z.string().trim().min(1).max(160),
    contractorId: z.string().min(1)
  }).parse(req.body);
  const result = await prisma.$transaction(async tx => {
    const item = await tx.package.create({ data: input });
    await audit(tx, { userId: req.user.id, action: "PACKAGE_CREATED", newValue: item });
    return item;
  });
  res.status(201).json({ success: true, data: result });
}

export async function listPackages(req, res) {
  const where = req.user.role === "CONTRACTOR" ? { contractorId: req.user.companyId } : {};
  const packages = await prisma.package.findMany({ where, orderBy: { code: "asc" } });
  res.json({ success: true, data: packages });
}

export async function exportGrievanceRegister(_req, res) {
  const workbook = await createGrievanceRegisterWorkbook();
  res.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.attachment(`grievance-register-${new Date().toISOString().slice(0, 10)}.xlsx`).send(workbook);
}
