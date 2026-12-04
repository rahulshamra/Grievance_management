import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import { httpError } from "../utils/http.js";

export async function login(req, res) {
  const { email, password, companyName } = z.object({
    email: z.string().email().transform(value => value.toLowerCase()),
    password: z.string().min(1),
    companyName: z.string().trim().max(160).optional()
  }).parse(req.body);
  const user = await prisma.user.findUnique({
    where: { email },
    include: { company: { select: { name: true } } }
  });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw httpError(401, "Invalid email or password");
  if (user.role !== "ADMIN") {
    if (!user.company) throw httpError(403, "No company is linked to this account. Contact an administrator.");
    if (!companyName) throw httpError(400, "Company name is required for this account");
    if (companyName.toLowerCase() !== user.company.name.trim().toLowerCase()) {
      throw httpError(401, "Invalid email, password, or company name");
    }
  }
  const token = jwt.sign({ id: user.id, role: user.role, companyId: user.companyId, name: user.name }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
  res.json({ success: true, token, user: { id: user.id, name: user.name, email: user.email, role: user.role, companyId: user.companyId } });
}
