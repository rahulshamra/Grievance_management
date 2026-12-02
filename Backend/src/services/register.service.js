import ExcelJS from "exceljs";
import { prisma } from "../config/prisma.js";

const categoryLabels = {
  PAYMENT_DELAY: "Payment delay",
  RFI_INSPECTION_DELAY: "RFI / inspection delay",
  DRAWING_APPROVAL_DELAY: "Drawing approval delay",
  LAND_SITE_HINDRANCE: "Land / site hindrance",
  UTILITY_SHIFTING: "Utility shifting",
  EXTENSION_OF_TIME: "Extension of time",
  OTHER: "Other"
};

function dateTimeIST(value) {
  return value
    ? new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata"
    }).format(value)
    : "";
}

export async function createGrievanceRegisterWorkbook() {
  const grievances = await prisma.grievance.findMany({
    orderBy: { submittedAt: "desc" },
    include: {
      contractor: { select: { name: true } },
      package: { select: { code: true, name: true } },
      assignedOfficer: { select: { name: true } }
    }
  });
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Contractor Grievance Redressal Portal";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("Grievance Register", {
    views: [{ state: "frozen", ySplit: 1 }]
  });

  sheet.columns = [
    { header: "Grievance Number", key: "grievanceNumber", width: 22 },
    { header: "Subject", key: "subject", width: 34 },
    { header: "Description", key: "description", width: 52 },
    { header: "Contractor", key: "contractor", width: 26 },
    { header: "Package Code", key: "packageCode", width: 18 },
    { header: "Package Name", key: "packageName", width: 28 },
    { header: "Category", key: "category", width: 25 },
    { header: "Claim Amount (INR)", key: "amount", width: 20 },
    { header: "Related Reference", key: "relatedReference", width: 22 },
    { header: "Status", key: "status", width: 20 },
    { header: "Level", key: "level", width: 10 },
    { header: "Assigned Officer", key: "assignedOfficer", width: 25 },
    { header: "Submitted (IST)", key: "submittedAt", width: 24 },
    { header: "Acknowledged (IST)", key: "acknowledgedAt", width: 24 },
    { header: "Acknowledgement Deadline (IST)", key: "acknowledgementDeadline", width: 30 },
    { header: "Current Deadline (IST)", key: "currentDeadline", width: 25 },
    { header: "Resolved (IST)", key: "resolvedAt", width: 24 },
    { header: "Closed (IST)", key: "closedAt", width: 24 },
    { header: "Satisfaction Rating (1-5)", key: "satisfactionRating", width: 25 },
    { header: "Resolution Reply", key: "resolutionReply", width: 42 }
  ];
  sheet.addRows(grievances.map(grievance => ({
    grievanceNumber: grievance.grievanceNumber,
    subject: grievance.subject,
    description: grievance.description,
    contractor: grievance.contractor.name,
    packageCode: grievance.package.code,
    packageName: grievance.package.name,
    category: categoryLabels[grievance.category] || grievance.category,
    amount: grievance.amount,
    relatedReference: grievance.relatedReference || "",
    status: grievance.status.replaceAll("_", " "),
    level: `L${grievance.currentLevel}`,
    assignedOfficer: grievance.assignedOfficer.name,
    submittedAt: dateTimeIST(grievance.submittedAt),
    acknowledgedAt: dateTimeIST(grievance.acknowledgedAt),
    acknowledgementDeadline: dateTimeIST(grievance.acknowledgementDeadline),
    currentDeadline: dateTimeIST(grievance.currentDeadline),
    resolvedAt: dateTimeIST(grievance.resolvedAt),
    closedAt: dateTimeIST(grievance.closedAt),
    satisfactionRating: grievance.satisfactionRating ?? "Not rated",
    resolutionReply: grievance.resolutionReply || ""
  })));
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF12364B" } };
  sheet.autoFilter = { from: "A1", to: "T1" };
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber > 1) row.alignment = { vertical: "top", wrapText: true };
  });

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
