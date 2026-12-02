import { prisma } from "../config/prisma.js";
import { calculateDeadline, workingDaysBetween, addWorkingDays } from "../utils/workingDays.js";
import { now } from "../utils/clock.js";
import { httpError } from "../utils/http.js";
import { audit } from "./audit.service.js";
import { enqueueNotification } from "./notification.service.js";

export async function holidaySet() {
  const holidays = await prisma.holiday.findMany({ select: { date: true } });
  return new Set(holidays.map(h => new Date(h.date).toISOString().slice(0, 10)));
}
export async function deadlineFor(date, days) {
  return calculateDeadline(date, days, await holidaySet());
}
export async function pauseGrievanceClock(user, grievanceId) {
  return prisma.$transaction(async tx => {
    const g = await tx.grievance.findUnique({ where: { id: grievanceId } });
    if (!g) throw httpError(404, "Grievance not found");
    if (!["L1_OFFICER", "L2_OFFICER", "L3_OFFICER", "ADMIN"].includes(user.role)) {
      throw httpError(403, "Only officers can pause the SLA clock");
    }
    if (user.role !== "ADMIN" && g.assignedOfficerId !== user.id) {
      throw httpError(403, "Only the assigned officer can pause this grievance");
    }
    if (g.status !== "AWAITING_CONTRACTOR") throw httpError(409, "The grievance must be awaiting contractor information");
    if (g.pausedAt) return g;
    const updated = await tx.grievance.update({ where: { id: grievanceId }, data: { pausedAt: now() } });
    await audit(tx, { userId: user.id, grievanceId, action: "SLA_PAUSED", oldValue: { pausedAt: null }, newValue: { pausedAt: updated.pausedAt } });
    return updated;
  });
}
export async function resumeGrievanceClock(user, grievanceId, responseMessage, files = []) {
  const holidays = await holidaySet();
  return prisma.$transaction(async tx => {
    const g = await tx.grievance.findUnique({ where: { id: grievanceId } });
    if (!g) throw httpError(404, "Grievance not found");
    if (user.role !== "CONTRACTOR" || g.contractorId !== user.companyId) {
      throw httpError(404, "Grievance not found");
    }
    if (g.status !== "AWAITING_CONTRACTOR") throw httpError(409, "The grievance is not awaiting contractor information");
    if (!g.pausedAt) throw httpError(409, "The SLA clock is not paused");
    if (!responseMessage?.trim()) throw httpError(400, "Provide a response to the information request");
    const resumedAt = now();
    const pausedDays = workingDaysBetween(g.pausedAt, resumedAt, holidays);
    const current = g.currentDeadline || g.originalDeadline;
    const newDeadline = addWorkingDays(current, pausedDays, holidays);
    const transition = await tx.grievance.updateMany({
      where: { id: grievanceId, status: "AWAITING_CONTRACTOR", pausedAt: g.pausedAt },
      data: { status: "UNDER_REVIEW", pausedAt: null, pausedWorkingDays: { increment: pausedDays }, currentDeadline: newDeadline }
    });
    if (!transition.count) {
      throw httpError(409, "The grievance response was already submitted. Refresh the case to continue.");
    }
    const updated = await tx.grievance.findUniqueOrThrow({ where: { id: grievanceId } });
    await tx.note.create({
      data: { grievanceId, authorId: user.id, body: responseMessage.trim(), isInternal: false }
    });
    if (files.length) {
      await tx.attachment.createMany({
        data: files.map(file => ({
          grievanceId,
          fileName: file.fileName,
          storagePath: file.storagePath,
          isInternal: false
        }))
      });
    }
    await audit(tx, {
      userId: user.id,
      grievanceId,
      action: "SLA_RESUMED",
      oldValue: { status: g.status, pausedAt: g.pausedAt, currentDeadline: g.currentDeadline },
      newValue: { status: updated.status, pausedAt: null, pausedDays, currentDeadline: newDeadline }
    });
    await audit(tx, {
      userId: user.id,
      grievanceId,
      action: "CONTRACTOR_RESPONSE_SUBMITTED",
      newValue: {
        message: responseMessage.trim(),
        fileNames: files.map(file => file.fileName)
      }
    });
    await enqueueNotification(tx, {
      userId: g.createdById,
      grievanceId,
      event: "STATUS_CHANGED",
      message: `${g.grievanceNumber} status changed to UNDER_REVIEW after the contractor replied`
    });
    await enqueueNotification(tx, {
      userId: g.assignedOfficerId,
      grievanceId,
      event: "CONTRACTOR_RESPONDED",
      message: `${g.grievanceNumber} contractor provided the requested information`
    });
    return updated;
  }, { maxWait: 10_000, timeout: 15_000 });
}
