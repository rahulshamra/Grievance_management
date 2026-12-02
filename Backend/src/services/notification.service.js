import { prisma } from "../config/prisma.js";
export async function enqueueNotification(tx, { userId, grievanceId, event, message }) {
  return tx.notificationOutbox.createMany({
    data: ["IN_APP", "EMAIL"].map(channel => ({
      userId,
      grievanceId,
      event,
      channel,
      message
    }))
  });
}
