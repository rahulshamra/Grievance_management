import "dotenv/config";
import bcrypt from "bcrypt";
import { z } from "zod";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  let email = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase() || "";
  let password = process.env.INITIAL_ADMIN_PASSWORD || "";
  let name = process.env.INITIAL_ADMIN_NAME?.trim() || "Administrator";

  if (Boolean(email) !== Boolean(password)) {
    throw new Error("Set both INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD to bootstrap the first admin");
  }
  if (!email) {
    if (process.env.NODE_ENV !== "development") {
      console.log("No initial admin configured; no accounts or sample data were seeded.");
      return;
    }

    email = "admin@example.com";
    password = "DemoAdmin@123";
    name = "Demo Administrator";
  }

  const input = z.object({
    email: z.string().email(),
    name: z.string().min(1).max(120),
    password: z.string().min(8).max(72)
  }).parse({ email, name, password });
  if (Buffer.byteLength(input.password, "utf8") > 72) {
    throw new Error("INITIAL_ADMIN_PASSWORD must not exceed 72 bytes");
  }

  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing && existing.role !== "ADMIN") {
    throw new Error("INITIAL_ADMIN_EMAIL is already used by a non-admin account");
  }

  const passwordHash = await bcrypt.hash(input.password, 10);
  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: { name: input.name, passwordHash, companyId: null }
    });
  } else {
    await prisma.user.create({
      data: { name: input.name, email: input.email, passwordHash, role: "ADMIN", companyId: null }
    });
  }
  console.log("Initial admin account configured.");
}

main().finally(() => prisma.$disconnect());
