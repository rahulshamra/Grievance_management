import { prisma } from "../config/prisma.js";
import { now } from "../utils/clock.js";
import { workingDaysBetween } from "../utils/workingDays.js";
import { holidaySet } from "../services/sla.service.js";

const ageRanges = [
  { name: "0–7", min: 0, max: 7 },
  { name: "8–15", min: 8, max: 15 },
  { name: "16–30", min: 16, max: 30 },
  { name: "Over 30", min: 31, max: Infinity }
];

export function calculateOfficerBreachRates(officers, grievances, breaches) {
  const totals = new Map(officers.map(officer => [officer.id, {
    officerId: officer.id,
    officerName: officer.name,
    role: officer.role,
    assignedGrievances: new Set(),
    breachedGrievances: new Set()
  }]));
  for (const grievance of grievances) {
    for (const officerId of new Set([
      grievance.level1OfficerId,
      grievance.level2OfficerId,
      grievance.level3OfficerId
    ])) {
      if (officerId) totals.get(officerId)?.assignedGrievances.add(grievance.id);
    }
  }
  for (const breach of breaches) {
    totals.get(breach.officerId)?.breachedGrievances.add(breach.grievanceId);
  }
  return [...totals.values()]
    .map(({ assignedGrievances, breachedGrievances, ...officer }) => ({
      ...officer,
      total: assignedGrievances.size,
      breached: breachedGrievances.size,
      rate: assignedGrievances.size ? breachedGrievances.size / assignedGrievances.size : 0
    }))
    .sort((left, right) => right.rate - left.rate || left.officerName.localeCompare(right.officerName));
}

export async function summary(_req, res) {
  const [holidays, open, all, resolved, officers, breaches] = await Promise.all([
    holidaySet(),
    prisma.grievance.findMany({
      where: { status: { notIn: ["CLOSED", "RESOLVED"] } },
      select: { currentLevel: true, category: true, submittedAt: true }
    }),
    prisma.grievance.findMany({
      select: {
        id: true,
        status: true,
        level1OfficerId: true,
        level2OfficerId: true,
        level3OfficerId: true
      }
    }),
    prisma.grievance.findMany({
      where: { resolvedAt: { not: null } },
      select: { submittedAt: true, resolvedAt: true }
    }),
    prisma.user.findMany({
      where: { role: { in: ["L1_OFFICER", "L2_OFFICER", "L3_OFFICER"] } },
      select: { id: true, name: true, role: true }
    }),
    prisma.officerSlaBreach.findMany({
      select: { grievanceId: true, officerId: true }
    })
  ]);
  const total = all.length;
  const breached = all.filter(grievance => grievance.status === "BREACHED").length;
  const currentTime = now();
  const groupCounts = (key) => Object.entries(open.reduce((counts, grievance) => {
    const name = String(grievance[key]);
    counts[name] = (counts[name] || 0) + 1;
    return counts;
  }, {})).map(([name, count]) => ({ name, count }));
  const ageingBuckets = ageRanges.map(({ name, min, max }) => ({
    name,
    count: open.filter(grievance => {
      const age = workingDaysBetween(grievance.submittedAt, currentTime, holidays);
      return age >= min && age <= max;
    }).length
  }));
  const breachRateByOfficer = calculateOfficerBreachRates(officers, all, breaches);
  const averageResolutionWorkingDays = resolved.length
    ? resolved.reduce((sum, grievance) =>
      sum + workingDaysBetween(grievance.submittedAt, grievance.resolvedAt, holidays), 0) / resolved.length
    : 0;
  res.json({
    success: true,
    data: {
      openTotal: open.length,
      openByLevel: groupCounts("currentLevel"),
      openByCategory: groupCounts("category"),
      ageingBuckets,
      breachRate: total ? breached / total : 0,
      breachRateByOfficer,
      averageResolutionWorkingDays,
      averageResolutionDays: averageResolutionWorkingDays
    }
  });
}
