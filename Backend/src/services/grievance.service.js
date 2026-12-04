import { randomUUID } from "node:crypto";
import { basename, resolve, sep } from "node:path";
import { access } from "node:fs/promises";
import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import { now } from "../utils/clock.js";
import { httpError } from "../utils/http.js";
import { getRouting } from "./routing.service.js";
import { deadlineFor, holidaySet } from "./sla.service.js";
import { audit } from "./audit.service.js";
import { enqueueNotification } from "./notification.service.js";
import { addWorkingDays, calculateDeadline, workingDaysBetween } from "../utils/workingDays.js";
import { isStoredObjectPath } from "./storage.service.js";

const levelDays = { 1: 7, 2: 5, 3: 5 };
const level2AmountThreshold = 2_500_000;

function subjectWords(subject) {
  return new Set(subject.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(/\s+/).filter(word => word.length > 1));
}

function isSimilarSubject(first, second) {
  const left = subjectWords(first);
  const right = subjectWords(second);
  if (!left.size || !right.size) return false;
  const leftText = [...left].join(" ");
  const rightText = [...right].join(" ");
  if (leftText === rightText || leftText.includes(rightText) || rightText.includes(leftText)) return true;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared++;
  return shared / new Set([...left, ...right]).size >= 0.6;
}

function statusSnapshot(grievance) {
  return {
    status: grievance.status,
    currentDeadline: grievance.currentDeadline,
    acknowledgementDeadline: grievance.acknowledgementDeadline,
    acknowledgedAt: grievance.acknowledgedAt,
    pausedAt: grievance.pausedAt,
    pausedWorkingDays: grievance.pausedWorkingDays,
    resolvedAt: grievance.resolvedAt,
    closedAt: grievance.closedAt,
    satisfactionRating: grievance.satisfactionRating
  };
}

function collectAuditReferences(value, references) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) collectAuditReferences(item, references);
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (typeof child === "string") {
      if (/(?:user|officer|author|createdBy)Id$/i.test(key)) references.userIds.add(child);
      else if (key === "contractorId") references.companyIds.add(child);
      else if (key === "packageId") references.packageIds.add(child);
      else if (key === "grievanceId" || key === "possibleDuplicateId") references.grievanceIds.add(child);
    } else {
      collectAuditReferences(child, references);
    }
  }
}

async function auditReferenceNames(auditLogs) {
  const references = {
    userIds: new Set(),
    companyIds: new Set(),
    packageIds: new Set(),
    grievanceIds: new Set()
  };
  for (const entry of auditLogs) {
    collectAuditReferences(entry.oldValue, references);
    collectAuditReferences(entry.newValue, references);
  }
  const [users, companies, packages, grievances] = await Promise.all([
    references.userIds.size
      ? prisma.user.findMany({ where: { id: { in: [...references.userIds] } }, select: { id: true, name: true, role: true } })
      : [],
    references.companyIds.size
      ? prisma.company.findMany({ where: { id: { in: [...references.companyIds] } }, select: { id: true, name: true } })
      : [],
    references.packageIds.size
      ? prisma.package.findMany({ where: { id: { in: [...references.packageIds] } }, select: { id: true, code: true, name: true } })
      : [],
    references.grievanceIds.size
      ? prisma.grievance.findMany({ where: { id: { in: [...references.grievanceIds] } }, select: { id: true, grievanceNumber: true } })
      : []
  ]);
  return {
    users: Object.fromEntries(users.map(({ id, ...user }) => [id, user])),
    companies: Object.fromEntries(companies.map(({ id, ...company }) => [id, company])),
    packages: Object.fromEntries(packages.map(({ id, ...projectPackage }) => [id, projectPackage])),
    grievances: Object.fromEntries(grievances.map(({ id, ...grievance }) => [id, grievance]))
  };
}

async function contractorPackage(user, packageId) {
  if (!user.companyId) throw httpError(403, "A contractor company is required");
  const projectPackage = await prisma.package.findUnique({ where: { id: packageId } });
  if (!projectPackage || projectPackage.contractorId !== user.companyId) {
    throw httpError(404, "Package not found");
  }
}

export async function findPotentialDuplicates(user, { packageId, category, subject }) {
  await contractorPackage(user, packageId);
  const cutoff = new Date(now().getTime() - 30 * 86400000);
  const recent = await prisma.grievance.findMany({
    where: {
      contractorId: user.companyId,
      packageId,
      category,
      submittedAt: { gte: cutoff }
    },
    select: { id: true, grievanceNumber: true, subject: true, status: true, submittedAt: true },
    orderBy: { submittedAt: "desc" }
  });
  return recent.filter(grievance => isSimilarSubject(grievance.subject, subject));
}

export async function createGrievance(user, input, files = []) {
  await contractorPackage(user, input.packageId);
  const route = await getRouting(input.packageId, input.category);
  const submittedAt = now();
  const initialLevel = input.amount > level2AmountThreshold ? 2 : 1;
  const assignedOfficerId = initialLevel === 2 ? route.level2Id : route.level1Id;
  const acknowledgementDeadline = await deadlineFor(submittedAt, 2);
  const originalDeadline = await deadlineFor(submittedAt, levelDays[initialLevel]);
  if (input.duplicateOfId) {
    const candidates = await findPotentialDuplicates(user, input);
    if (!candidates.some(candidate => candidate.id === input.duplicateOfId)) {
      throw httpError(409, "The selected grievance is not a similar case from the last 30 days");
    }
  }
  return prisma.$transaction(async tx => {
    const g = await tx.grievance.create({ data: {
      grievanceNumber: `GRV-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`,
      contractorId: user.companyId, createdById: user.id, packageId: input.packageId,
      category: input.category, subject: input.subject, description: input.description,
      amount: input.amount, relatedReference: input.relatedReference,
      currentLevel: initialLevel, assignedOfficerId,
      level1OfficerId: route.level1Id, level2OfficerId: route.level2Id, level3OfficerId: route.level3Id,
      status: "SUBMITTED",       submittedAt, acknowledgementDeadline, originalDeadline,
      currentDeadline: acknowledgementDeadline, possibleDuplicateId: input.duplicateOfId
    }, include: { possibleDuplicate: { select: { id: true, grievanceNumber: true, subject: true, status: true } } } });
    await audit(tx, { userId: user.id, grievanceId: g.id, action: "GRIEVANCE_CREATED", newValue: g });
    if (files.length) {
      await tx.attachment.createMany({
        data: files.map(file => ({
          grievanceId: g.id,
          fileName: file.fileName,
          storagePath: file.storagePath,
          isInternal: false
        }))
      });
      await audit(tx, {
        userId: user.id,
        grievanceId: g.id,
        action: "CONTRACTOR_ATTACHMENTS_ADDED",
        newValue: { fileNames: files.map(file => file.fileName) }
      });
    }
    await enqueueNotification(tx, { userId: assignedOfficerId, grievanceId: g.id, event: "GRIEVANCE_SUBMITTED", message: `${g.grievanceNumber} submitted` });
    return g;
  }, { maxWait: 10_000, timeout: 15_000 });
}

export async function listGrievances(user) {
  const where = user.role === "CONTRACTOR"
    ? { contractorId: user.companyId }
    : user.role === "ADMIN"
      ? {}
      : { assignedOfficerId: user.id };
  const grievances = await prisma.grievance.findMany({
    where,
    include: { package: true, assignedOfficer: { select: { id: true, name: true, role: true } } },
    orderBy: { createdAt: "desc" }
  });
  return grievances.map(grievance => {
    const response = { ...grievance };
    delete response.acknowledgementLetterPath;
    return response;
  });
}

export async function getGrievance(user, id) {
  const g = await prisma.grievance.findUnique({
    where: { id },
    include: {
      package: true,
      assignedOfficer: { select: { id: true, name: true, role: true } },
      possibleDuplicate: { select: { id: true, grievanceNumber: true, subject: true, status: true } },
      attachments: {
        where: user.role === "CONTRACTOR" ? { isInternal: false } : {},
        select: { id: true, fileName: true, isInternal: true, createdAt: true }
      },
      notes: {
        where: user.role === "CONTRACTOR" ? { isInternal: false } : {},
        include: { author: { select: { name: true, role: true } } },
        orderBy: { createdAt: "asc" }
      },
      auditLogs: user.role === "CONTRACTOR" ? false : {
        include: { user: { select: { name: true, role: true } } },
        orderBy: { createdAt: "desc" }
      }
    }
  });
  if (!g) throw httpError(404, "Grievance not found");
  if (user.role === "CONTRACTOR" && g.contractorId !== user.companyId) throw httpError(404, "Grievance not found");
  if (user.role !== "CONTRACTOR" && user.role !== "ADMIN" && g.assignedOfficerId !== user.id) {
    throw httpError(404, "Grievance not found");
  }
  if (user.role === "CONTRACTOR") {
    delete g.auditLogs;
    g.notes = g.notes.filter(note => !note.isInternal);
    g.attachments = g.attachments.filter(a => !a.isInternal);
  } else {
    g.auditReferences = await auditReferenceNames(g.auditLogs);
  }
  delete g.acknowledgementLetterPath;
  return g;
}

export async function getAcknowledgementDetails(user, id) {
  const grievance = await prisma.grievance.findUnique({
    where: { id },
    include: {
      contractor: { select: { name: true } },
      createdBy: { select: { name: true } },
      package: { select: { code: true, name: true } },
      assignedOfficer: { select: { name: true } }
    }
  });
  if (!grievance) throw httpError(404, "Grievance not found");
  if (user.role === "CONTRACTOR" && grievance.contractorId !== user.companyId) {
    throw httpError(404, "Grievance not found");
  }
  if (user.role !== "CONTRACTOR" && user.role !== "ADMIN" && grievance.assignedOfficerId !== user.id) {
    throw httpError(404, "Grievance not found");
  }
  return grievance;
}

export async function changeStatus(user, id, status, reply, requestMessage, satisfactionRating) {
  const officerTransitions = {
    SUBMITTED: ["ACKNOWLEDGED", "UNDER_REVIEW", "AWAITING_CONTRACTOR", "RESOLVED"],
    ACKNOWLEDGED: ["UNDER_REVIEW", "AWAITING_CONTRACTOR", "RESOLVED"],
    UNDER_REVIEW: ["ACKNOWLEDGED", "AWAITING_CONTRACTOR", "RESOLVED"],
    AWAITING_CONTRACTOR: ["UNDER_REVIEW", "RESOLVED"],
    RESOLVED: ["CLOSED"],
    CLOSED: [],
    REOPENED: ["ACKNOWLEDGED", "UNDER_REVIEW", "AWAITING_CONTRACTOR", "RESOLVED"],
    ESCALATED: ["ACKNOWLEDGED", "UNDER_REVIEW", "AWAITING_CONTRACTOR", "RESOLVED"],
    BREACHED: ["UNDER_REVIEW", "RESOLVED"]
  };
  if (!Object.hasOwn(officerTransitions, status)) throw httpError(400, "Invalid status");
  if (status === "AWAITING_CONTRACTOR" && !requestMessage?.trim()) {
    throw httpError(400, "Explain what information the contractor needs to provide");
  }
  if (user.role === "CONTRACTOR" && status === "CLOSED" &&
    (!Number.isInteger(satisfactionRating) || satisfactionRating < 1 || satisfactionRating > 5)) {
    throw httpError(400, "Provide a satisfaction rating from 1 to 5 to close this grievance");
  }
  if (satisfactionRating !== undefined && (user.role !== "CONTRACTOR" || status !== "CLOSED")) {
    throw httpError(400, "Only contractors can provide a satisfaction rating when closing a grievance");
  }
  const holidays = status === "AWAITING_CONTRACTOR" ? new Set() : await holidaySet();
  return prisma.$transaction(async tx => {
    const old = await tx.grievance.findUnique({ where: { id } });
    if (!old) throw httpError(404, "Grievance not found");
    if (user.role === "CONTRACTOR" && old.contractorId !== user.companyId) throw httpError(404, "Grievance not found");
    if (user.role === "CONTRACTOR" && !["CLOSED","REOPENED"].includes(status)) throw httpError(403, "Contractors cannot set this status");
    if (user.role !== "CONTRACTOR" && old.assignedOfficerId !== user.id && user.role !== "ADMIN") throw httpError(403, "Only the assigned officer can update this grievance");
    if (user.role !== "CONTRACTOR" && old.status === "SUBMITTED" &&
      old.currentDeadline <= now() && ["ACKNOWLEDGED", "UNDER_REVIEW", "AWAITING_CONTRACTOR", "RESOLVED"].includes(status)) {
      throw httpError(409, "The acknowledgement deadline has passed; the grievance must be escalated");
    }
    if (user.role === "CONTRACTOR") {
      if (status === "CLOSED" && old.status !== "RESOLVED") {
        throw httpError(409, "Only resolved grievances can be closed");
      }
      if (status === "REOPENED") {
        if (!["RESOLVED", "CLOSED"].includes(old.status)) {
          throw httpError(409, "Only resolved or closed grievances can be reopened");
        }
        const closedOrResolvedAt = old.closedAt || old.resolvedAt;
        if (!closedOrResolvedAt || now().getTime() - closedOrResolvedAt.getTime() > 10 * 86400000) {
          throw httpError(409, "The 10-day grievance reopen window has expired");
        }
      }
    } else if (!officerTransitions[old.status]?.includes(status)) {
      throw httpError(409, `Cannot change status from ${old.status} to ${status}`);
    }
    const data = { status };
    if (reply) data.resolutionReply = reply;
    if (user.role === "CONTRACTOR" && status === "CLOSED") data.satisfactionRating = satisfactionRating;
    if (status === "RESOLVED") data.resolvedAt = now();
    if (status === "CLOSED") data.closedAt = now();
    if (status === "AWAITING_CONTRACTOR") data.pausedAt = now();
    if (old.currentLevel === 1 && !old.acknowledgedAt &&
      ["ACKNOWLEDGED", "UNDER_REVIEW", "AWAITING_CONTRACTOR", "RESOLVED"].includes(status)) {
      data.acknowledgedAt = now();
      data.currentDeadline = old.originalDeadline;
    }
    if (old.pausedAt && status !== "AWAITING_CONTRACTOR") {
      const resumedAt = now();
      const pausedDays = workingDaysBetween(old.pausedAt, resumedAt, holidays);
      data.pausedAt = null;
      data.pausedWorkingDays = { increment: pausedDays };
      data.currentDeadline = addWorkingDays(old.currentDeadline, pausedDays, holidays);
    }
    if (status === "REOPENED") {
      data.closedAt = null;
      data.pausedAt = null;
      data.resolvedAt = null;
      const reopenedAt = now();
      data.acknowledgedAt = reopenedAt;
      data.currentDeadline = calculateDeadline(reopenedAt, levelDays[old.currentLevel] || 5, holidays);
    }
    const transition = await tx.grievance.updateMany({
      where: { id, status: old.status, updatedAt: old.updatedAt },
      data
    });
    if (!transition.count) {
      throw httpError(409, "This grievance was updated by another request. Refresh and try again.");
    }
    const updated = await tx.grievance.findUniqueOrThrow({ where: { id } });
    await audit(tx, {
      userId: user.id,
      grievanceId: id,
      action: "STATUS_CHANGED",
      oldValue: statusSnapshot(old),
      newValue: statusSnapshot(updated)
    });
    if (status === "AWAITING_CONTRACTOR") {
      const message = requestMessage.trim();
      await tx.note.create({
        data: { grievanceId: id, authorId: user.id, body: message, isInternal: false }
      });
      await audit(tx, {
        userId: user.id,
        grievanceId: id,
        action: "INFORMATION_REQUESTED",
        newValue: { message }
      });
      await enqueueNotification(tx, {
        userId: old.createdById,
        grievanceId: id,
        event: "INFORMATION_REQUESTED",
        message: `${old.grievanceNumber}: ${message}`
      });
    }
    if (status !== "AWAITING_CONTRACTOR") {
      await enqueueNotification(tx, { userId: old.createdById, grievanceId: id, event: "STATUS_CHANGED", message: `${old.grievanceNumber} status changed to ${status}` });
    }
    return updated;
  }, { maxWait: 10_000, timeout: 15_000 });
}

export async function addNote(user, id, body, isInternal = true) {
  if (!["L1_OFFICER","L2_OFFICER","L3_OFFICER","ADMIN"].includes(user.role)) throw httpError(403, "Only officers can add notes");
  const g = await prisma.grievance.findUniqueOrThrow({ where: { id } });
  if (user.role !== "ADMIN" && g.assignedOfficerId !== user.id) throw httpError(403, "Not assigned to this grievance");
  return prisma.$transaction(async tx => {
    const note = await tx.note.create({ data: { grievanceId: id, authorId: user.id, body, isInternal } });
    await audit(tx, {
      userId: user.id,
      grievanceId: id,
      action: "NOTE_ADDED",
      newValue: { noteId: note.id, isInternal: note.isInternal }
    });
    return note;
  });
}

export async function addInternalAttachment(user, grievanceId, file) {
  const grievance = await prisma.grievance.findUnique({ where: { id: grievanceId } });
  if (!grievance) throw httpError(404, "Grievance not found");
  if (!["L1_OFFICER", "L2_OFFICER", "L3_OFFICER", "ADMIN"].includes(user.role)) {
    throw httpError(403, "Only officers can add internal attachments");
  }
  if (user.role !== "ADMIN" && grievance.assignedOfficerId !== user.id) {
    throw httpError(403, "Only the assigned officer can attach files to this grievance");
  }
  return prisma.$transaction(async tx => {
    const attachment = await tx.attachment.create({
      data: {
        grievanceId,
        fileName: file.fileName,
        storagePath: file.storagePath,
        isInternal: true
      }
    });
    await audit(tx, {
      userId: user.id,
      grievanceId,
      action: "INTERNAL_ATTACHMENT_ADDED",
      newValue: { attachmentId: attachment.id, fileName: attachment.fileName, isInternal: true }
    });
    return attachment;
  });
}

export async function getAttachmentForUser(user, attachmentId) {
  const attachment = await prisma.attachment.findUnique({
    where: { id: attachmentId },
    include: { grievance: { select: { contractorId: true, assignedOfficerId: true } } }
  });
  if (!attachment) throw httpError(404, "Attachment not found");
  if (user.role === "CONTRACTOR") {
    if (attachment.isInternal || attachment.grievance.contractorId !== user.companyId) {
      throw httpError(404, "Attachment not found");
    }
  } else if (user.role !== "ADMIN" && attachment.grievance.assignedOfficerId !== user.id) {
    throw httpError(404, "Attachment not found");
  }
  if (isStoredObjectPath(attachment.storagePath)) return attachment;
  if (basename(attachment.storagePath) !== attachment.storagePath) {
    throw httpError(404, "Attachment not found");
  }
  const uploadsDirectory = resolve(env.localStorageDir);
  const filePath = resolve(uploadsDirectory, attachment.storagePath);
  if (!filePath.startsWith(`${uploadsDirectory}${sep}`)) throw httpError(404, "Attachment not found");
  try {
    await access(filePath);
  } catch (error) {
    if (error.code === "ENOENT") throw httpError(404, "Attachment file not found");
    throw error;
  }
  return { ...attachment, filePath };
}
