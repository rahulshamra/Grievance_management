import app from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { runEscalations } from "./services/escalation.service.js";

const server = app.listen(env.port, () => console.log(`API running on http://localhost:${env.port}`));
let escalationRunInProgress = false;
async function scheduledEscalationRun() {
  if (escalationRunInProgress) return;
  escalationRunInProgress = true;
  try {
    await runEscalations();
  } catch (error) {
    console.error("Scheduled escalation run failed", error);
  } finally {
    escalationRunInProgress = false;
  }
}
const escalationTimer = setInterval(scheduledEscalationRun, 30_000);
escalationTimer.unref();
void scheduledEscalationRun();

async function shutdown() {
  clearInterval(escalationTimer);
  server.close(async () => { await prisma.$disconnect(); process.exit(0); });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
