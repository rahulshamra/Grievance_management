import { prisma } from "../config/prisma.js";

const notificationRecipientRoles = ["CONTRACTOR", "L1_OFFICER", "L2_OFFICER", "L3_OFFICER"];

export async function list(req, res) {
  const isAdmin = req.user.role === "ADMIN";
  const where = isAdmin
    ? { user: { is: { role: { in: notificationRecipientRoles } } } }
    : { userId: req.user.id };
  const notifications = await prisma.notificationOutbox.findMany({
    where,
    ...(isAdmin && {
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            company: { select: { name: true } }
          }
        }
      }
    }),
    orderBy: { createdAt: "desc" },
    ...(!isAdmin && { take: 100 })
  });
  res.json({ success: true, data: notifications });
}
