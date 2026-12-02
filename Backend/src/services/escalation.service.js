import { prisma } from "../config/prisma.js";
import { now } from "../utils/clock.js";
import { holidaySet } from "./sla.service.js";
import { addWorkingDays, calculateDeadline } from "../utils/workingDays.js";
import { audit } from "./audit.service.js";
import { enqueueNotification } from "./notification.service.js";

const terminalStatuses = new Set(["AWAITING_CONTRACTOR", "RESOLVED", "CLOSED", "BREACHED"]);

export function escalationPlan(grievance, at) {
  if (!grievance || !grievance.currentDeadline || grievance.currentDeadline > at ||
    grievance.pausedAt || terminalStatuses.has(grievance.status)) return null;
  if (grievance.currentLevel >= 3) {
    return { type: "BREACH", nextLevel: 3, officerId: grievance.assignedOfficerId };
  }
  const nextLevel = grievance.currentLevel + 1;
  return {
    type: "ESCALATE",
    nextLevel,
    officerId: nextLevel === 2 ? grievance.level2OfficerId : grievance.level3OfficerId
  };
}

// Safe for concurrent cron calls: conditional update + transaction prevents double escalation.
export async function runEscalations() {
  const currentTime = now();
  const holidays = await holidaySet();
  const escalationDeadline = calculateDeadline(currentTime, 5, holidays);
  const due = await prisma.grievance.findMany({
    where: {
      currentDeadline: { lte: currentTime },
      pausedAt: null,
      status: { notIn: ["AWAITING_CONTRACTOR", "RESOLVED", "CLOSED", "BREACHED"] }
    },
    select: { id: true }
  });
  let processed = 0;
  for (const item of due) {
    const changed = await prisma.$transaction(async tx => {
      const g = await tx.grievance.findUnique({ where: { id: item.id } });
      const plan = escalationPlan(g, currentTime);
      if (!plan) return false;
      if (plan.type === "BREACH") {
        const result = await tx.grievance.updateMany({
          where: { id: g.id, currentLevel: g.currentLevel, currentDeadline: g.currentDeadline, status: g.status },
          data: { status: "BREACHED" }
        });
        if (!result.count) return false;
        await tx.officerSlaBreach.create({
          data: {
            grievanceId: g.id,
            officerId: plan.officerId,
            level: g.currentLevel,
            breachedAt: currentTime
          }
        });
        await audit(tx, {
          userId: null,
          grievanceId: g.id,
          action: "SLA_BREACHED",
          oldValue: { status: g.status, level: g.currentLevel, assignedOfficerId: g.assignedOfficerId, deadline: g.currentDeadline },
          newValue: { status: "BREACHED", level: g.currentLevel, assignedOfficerId: g.assignedOfficerId }
        });
        await enqueueNotification(tx, {
          userId: g.createdById,
          grievanceId: g.id,
          event: "SLA_BREACHED",
          message: `${g.grievanceNumber} has breached its final SLA deadline`
        });
        return true;
      }
      const officerId = plan.officerId;
      const deadline = escalationDeadline;
      const result = await tx.grievance.updateMany({
        where: { id: g.id, currentLevel: g.currentLevel, currentDeadline: g.currentDeadline, status: g.status },
        data: { currentLevel: plan.nextLevel, assignedOfficerId: officerId, currentDeadline: deadline, status: "ESCALATED" }
      });
      if (!result.count) return false;
      await tx.officerSlaBreach.create({
        data: {
          grievanceId: g.id,
          officerId: g.assignedOfficerId,
          level: g.currentLevel,
          breachedAt: currentTime
        }
      });
      await audit(tx, { userId: null, grievanceId: g.id, action: "ESCALATED", oldValue: { level: g.currentLevel, assignedOfficerId: g.assignedOfficerId, deadline: g.currentDeadline }, newValue: { level: plan.nextLevel, assignedOfficerId: officerId, deadline } });
      await enqueueNotification(tx, { userId: officerId, grievanceId: g.id, event: "ESCALATED", message: `${g.grievanceNumber} escalated to Level ${plan.nextLevel}` });
      return true;
    }, { maxWait: 10_000, timeout: 15_000 });
    if (changed) processed++;
  }
  const resolved = await prisma.grievance.findMany({
    where: { status: "RESOLVED", resolvedAt: { not: null } },
    select: { id: true, grievanceNumber: true, createdById: true, resolvedAt: true }
  });
  let autoClosed = 0;
  for (const grievance of resolved) {
    const closeAfter = addWorkingDays(grievance.resolvedAt, 10, holidays);
    if (closeAfter > currentTime) continue;
    const changed = await prisma.$transaction(async tx => {
      const result = await tx.grievance.updateMany({
        where: { id: grievance.id, status: "RESOLVED", resolvedAt: grievance.resolvedAt },
        data: { status: "CLOSED", closedAt: currentTime }
      });
      if (!result.count) return false;
      await enqueueNotification(tx, {
        userId: grievance.createdById,
        grievanceId: grievance.id,
        event: "AUTO_CLOSED",
        message: `${grievance.grievanceNumber} was automatically closed after 10 working days`
      });
      await audit(tx, {
        userId: null,
        grievanceId: grievance.id,
        action: "AUTO_CLOSED",
        oldValue: { status: "RESOLVED" },
        newValue: { status: "CLOSED" }
      });
      return true;
    }, { maxWait: 10_000, timeout: 15_000 });
    if (changed) autoClosed++;
  }
  return { checked: due.length, processed, autoClosed, at: currentTime };
}
