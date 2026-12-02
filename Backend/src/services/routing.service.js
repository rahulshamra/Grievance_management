import { prisma } from "../config/prisma.js";
import { httpError } from "../utils/http.js";

export async function getRouting(packageId, category) {
  const route = await prisma.routingRule.findUnique({
    where: { packageId_category: { packageId, category } },
    include: { level1: true, level2: true, level3: true }
  });
  if (!route) throw httpError(400, "No routing rule configured for this package and category");
  return route;
}
