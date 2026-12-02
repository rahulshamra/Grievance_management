import { prisma } from "../config/prisma.js";
export async function list(req, res) {
  const where = req.user.role === "CONTRACTOR" ? { userId: req.user.id } : { userId: req.user.id };
  res.json({ success: true, data: await prisma.notificationOutbox.findMany({ where, orderBy: { createdAt: "desc" }, take: 100 }) });
}
