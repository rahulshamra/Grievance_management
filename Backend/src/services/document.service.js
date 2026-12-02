import PDFDocument from "pdfkit";
import { prisma } from "../config/prisma.js";
import { downloadStoredAttachment, uploadStoredObject } from "./storage.service.js";
import { getAcknowledgementDetails } from "./grievance.service.js";

const categoryLabels = {
  PAYMENT_DELAY: "Payment delay",
  RFI_INSPECTION_DELAY: "RFI / inspection delay",
  DRAWING_APPROVAL_DELAY: "Drawing approval delay",
  LAND_SITE_HINDRANCE: "Land / site hindrance",
  UTILITY_SHIFTING: "Utility shifting",
  EXTENSION_OF_TIME: "Extension of time",
  OTHER: "Other"
};

function displayDate(value) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Asia/Kolkata"
  }).format(value);
}

function field(doc, label, value) {
  doc.font("Helvetica-Bold").fontSize(9).fillColor("#6b7f90").text(label.toUpperCase());
  doc.moveDown(0.25);
  doc.font("Helvetica").fontSize(11).fillColor("#24394d").text(value || "Not provided", {
    width: doc.page.width - doc.page.margins.left - doc.page.margins.right
  });
  doc.moveDown(0.8);
}

export function generateAcknowledgementPdf(grievance) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 52 });
    const chunks = [];
    doc.on("data", chunk => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.rect(0, 0, doc.page.width, 112).fill("#12364b");
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(10)
      .text("CONTRACTOR GRIEVANCE REDRESSAL PORTAL", 52, 35, { characterSpacing: 0.6 });
    doc.fontSize(20).text("Grievance acknowledgement", 52, 59);

    doc.fillColor("#24394d").font("Helvetica-Bold").fontSize(13)
      .text(`Grievance number: ${grievance.grievanceNumber}`, 52, 137);
    doc.moveDown(0.7);
    doc.font("Helvetica").fontSize(10).fillColor("#52697d")
      .text(`Submitted on ${displayDate(grievance.submittedAt)} (IST)`);
    doc.moveDown(1.3);
    doc.fontSize(11).text(
      "This letter confirms that your grievance has been received and registered. Please quote the grievance number above in all future communication."
    );
    doc.moveDown(1.5);

    field(doc, "Contractor", grievance.contractor?.name);
    field(doc, "Submitted by", grievance.createdBy?.name);
    field(doc, "Project package", [grievance.package?.code, grievance.package?.name].filter(Boolean).join(" — "));
    field(doc, "Category", categoryLabels[grievance.category] || grievance.category);
    field(doc, "Subject", grievance.subject);
    field(doc, "Description", grievance.description);
    field(doc, "Claim amount", grievance.amount == null
      ? "Not provided"
      : `INR ${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(grievance.amount)}`);
    field(doc, "Related reference", grievance.relatedReference);
    field(doc, "Assigned officer", grievance.assignedOfficer?.name);

    doc.moveDown(0.4);
    doc.font("Helvetica").fontSize(9).fillColor("#7b8c99")
      .text("This is an acknowledgement of receipt, not a decision on the merits of the grievance.");
    doc.end();
  });
}

export async function ensureAcknowledgementLetter(user, grievanceId) {
  const grievance = await getAcknowledgementDetails(user, grievanceId);
  if (grievance.acknowledgementLetterPath) {
    try {
      const storedLetter = await downloadStoredAttachment(grievance.acknowledgementLetterPath);
      return { grievanceNumber: grievance.grievanceNumber, buffer: storedLetter.buffer };
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }
  const buffer = await generateAcknowledgementPdf(grievance);
  const storagePath = `local/acknowledgement_letter/${grievance.grievanceNumber}.pdf`;
  await uploadStoredObject(storagePath, buffer, "application/pdf");
  await prisma.grievance.update({
    where: { id: grievanceId },
    data: { acknowledgementLetterPath: storagePath }
  });
  return { grievanceNumber: grievance.grievanceNumber, buffer };
}
