import bcrypt from "bcrypt";
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash("Password@123", 10);
  const company = await prisma.company.upsert({ where: { id: "demo-company" }, update: {}, create: { id: "demo-company", name: "Demo Contractor Ltd" } });
  const users = {};
  for (const [role, name, email] of [
    ["CONTRACTOR","Demo Contractor","contractor@example.com"],
    ["L1_OFFICER","Package Engineer","l1@example.com"],
    ["L2_OFFICER","Project Director","l2@example.com"],
    ["L3_OFFICER","Chief Engineer","l3@example.com"],
    ["ADMIN","System Admin","admin@example.com"]
  ]) {
    users[role] = await prisma.user.upsert({ where: { email }, update: {}, create: { name, email, role, passwordHash, companyId: role === "CONTRACTOR" ? company.id : null } });
  }
  const pkg = await prisma.package.upsert({ where: { code: "PKG-001" }, update: {}, create: { code: "PKG-001", name: "Demo Road Package", contractorId: company.id } });
  await prisma.routingRule.upsert({
    where: { packageId_category: { packageId: pkg.id, category: "PAYMENT_DELAY" } },
    update: {},
    create: { packageId: pkg.id, category: "PAYMENT_DELAY", level1Id: users.L1_OFFICER.id, level2Id: users.L2_OFFICER.id, level3Id: users.L3_OFFICER.id }
  });
  console.log("Seed complete. Demo login password for all users: Password@123");
}
main().finally(() => prisma.$disconnect());
