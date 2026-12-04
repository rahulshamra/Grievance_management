import { Router } from "express";
import { asyncHandler } from "../utils/http.js";
import { authenticate, allowRoles } from "../middlewares/auth.js";
import * as auth from "../controllers/auth.controller.js";
import * as grievance from "../controllers/grievance.controller.js";
import * as admin from "../controllers/admin.controller.js";
import * as dashboard from "../controllers/dashboard.controller.js";
import * as notification from "../controllers/notification.controller.js";
import { runEscalations } from "../services/escalation.service.js";
import { env } from "../config/env.js";
import { upload } from "../middlewares/upload.js";

const router = Router();
router.post("/auth/login", asyncHandler(auth.login));

router.use(authenticate);
router.get("/packages", asyncHandler(admin.listPackages));
router.post("/grievances", allowRoles("CONTRACTOR"), upload.array("files", 5), asyncHandler(grievance.create));
router.post("/grievances/duplicates", allowRoles("CONTRACTOR"), asyncHandler(grievance.duplicates));
router.get("/grievances", asyncHandler(grievance.list));
router.get("/grievances/attachments/:id", asyncHandler(grievance.downloadAttachment));
router.get("/grievances/:id/acknowledgement", asyncHandler(grievance.acknowledgement));
router.get("/grievances/:id", asyncHandler(grievance.get));
router.patch("/grievances/:id/status", asyncHandler(grievance.status));
router.post("/grievances/:id/notes", allowRoles("L1_OFFICER","L2_OFFICER","L3_OFFICER","ADMIN"), asyncHandler(grievance.note));
router.post("/grievances/:id/attachments", allowRoles("L1_OFFICER","L2_OFFICER","L3_OFFICER","ADMIN"), upload.single("file"), asyncHandler(grievance.attachment));
router.post("/grievances/:id/pause", allowRoles("L1_OFFICER","L2_OFFICER","L3_OFFICER","ADMIN"), asyncHandler(grievance.pause));
router.post("/grievances/:id/resume", allowRoles("CONTRACTOR"), upload.array("files", 5), asyncHandler(grievance.resume));

router.get("/notifications", asyncHandler(notification.list));
router.get("/dashboard", allowRoles("ADMIN","L1_OFFICER","L2_OFFICER","L3_OFFICER"), asyncHandler(dashboard.summary));

router.post("/admin/holidays", allowRoles("ADMIN"), asyncHandler(admin.createHoliday));
router.get("/admin/holidays", allowRoles("ADMIN"), asyncHandler(admin.listHolidays));
router.delete("/admin/holidays/:id", allowRoles("ADMIN"), asyncHandler(admin.deleteHoliday));
router.get("/admin/companies", allowRoles("ADMIN"), asyncHandler(admin.listCompanies));
router.post("/admin/users", allowRoles("ADMIN"), asyncHandler(admin.createUser));
router.get("/admin/routing", allowRoles("ADMIN"), asyncHandler(admin.listRoutingRules));
router.get("/admin/officers", allowRoles("ADMIN"), asyncHandler(admin.listOfficers));
router.get("/admin/grievances/export", allowRoles("ADMIN"), asyncHandler(admin.exportGrievanceRegister));
router.post("/admin/routing", allowRoles("ADMIN"), asyncHandler(admin.createRoutingRule));
router.post("/admin/packages", allowRoles("ADMIN"), asyncHandler(admin.createPackage));
router.post("/admin/test-clock", allowRoles("ADMIN"), asyncHandler(admin.setTestClock));
router.delete("/admin/test-clock", allowRoles("ADMIN"), asyncHandler(admin.resetTestClock));

router.post("/internal/escalations/run", asyncHandler(async (req, res) => {
  const secret = req.headers["x-cron-secret"];
  if (!env.cronSecret || secret !== env.cronSecret) return res.status(401).json({ success: false, message: "Unauthorized cron request" });
  res.json({ success: true, data: await runEscalations() });
}));
export default router;
