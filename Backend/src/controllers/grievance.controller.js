import { z } from "zod";
import { unlink } from "node:fs/promises";
import { grievanceSchema } from "../validators/grievance.js";
import {
  addInternalAttachment, createGrievance, findPotentialDuplicates, getAttachmentForUser,
  listGrievances, getGrievance, changeStatus, addNote
} from "../services/grievance.service.js";
import { httpError } from "../utils/http.js";
import { pauseGrievanceClock, resumeGrievanceClock } from "../services/sla.service.js";
import {
  downloadStoredAttachment, isSupabaseStoragePath, removeStoredAttachments, uploadAttachments
} from "../services/storage.service.js";
import { ensureAcknowledgementLetter } from "../services/document.service.js";

export async function create(req, res) {
  const files = req.files || [];
  let storedFiles = [];
  let grievance;
  try {
    const input = grievanceSchema.parse(req.body);
    validateAttachmentTypes(files);
    storedFiles = await uploadAttachments(files);
    grievance = await createGrievance(req.user, input, storedFiles);
  } catch (error) {
    await cleanupStoredFiles(storedFiles);
    throw error;
  } finally {
    await cleanupUploads(files);
  }
  let acknowledgementLetterStatus = "SAVED";
  try {
    await ensureAcknowledgementLetter(req.user, grievance.id);
  } catch (error) {
    acknowledgementLetterStatus = "PENDING";
    console.error("Could not save acknowledgement letter after grievance submission", error);
  }
  const responseGrievance = { ...grievance };
  delete responseGrievance.acknowledgementLetterPath;
  res.status(201).json({
    success: true,
    data: { ...responseGrievance, acknowledgementLetterStatus }
  });
}
export async function duplicates(req, res) {
  const input = z.object({
    packageId: z.string().min(1),
    category: z.enum(["PAYMENT_DELAY", "RFI_INSPECTION_DELAY", "DRAWING_APPROVAL_DELAY", "LAND_SITE_HINDRANCE", "UTILITY_SHIFTING", "EXTENSION_OF_TIME", "OTHER"]),
    subject: z.string().min(5).max(200)
  }).parse(req.body);
  res.json({ success: true, data: await findPotentialDuplicates(req.user, input) });
}
export async function list(req, res) {
  res.json({ success: true, data: await listGrievances(req.user) });
}
export async function get(req, res) {
  res.json({ success: true, data: await getGrievance(req.user, req.params.id) });
}
export async function acknowledgement(req, res) {
  const { grievanceNumber, buffer } = await ensureAcknowledgementLetter(req.user, req.params.id);
  res.set("Content-Type", "application/pdf");
  res.set("Cache-Control", "private, no-store");
  res.attachment(`acknowledgement-${grievanceNumber}.pdf`).send(buffer);
}
export async function status(req, res) {
  const input = z.object({
    status: z.string().min(1),
    reply: z.string().max(5000).optional(),
    requestMessage: z.string().trim().min(1).max(5000).optional(),
    satisfactionRating: z.number().int().min(1).max(5).optional()
  }).parse(req.body);
  res.json({ success: true, data: await changeStatus(req.user, req.params.id, input.status, input.reply, input.requestMessage, input.satisfactionRating) });
}
export async function note(req, res) {
  const input = z.object({
    body: z.string().trim().min(1).max(5000),
    isInternal: z.boolean().optional()
  }).parse(req.body);
  res.status(201).json({ success: true, data: await addNote(req.user, req.params.id, input.body, input.isInternal !== false) });
}
export async function attachment(req, res) {
  if (!req.file) throw httpError(400, "Choose a file to upload");
  let storedFiles = [];
  let saved;
  try {
    validateAttachmentTypes([req.file]);
    storedFiles = await uploadAttachments([req.file]);
    saved = await addInternalAttachment(req.user, req.params.id, storedFiles[0]);
  } catch (error) {
    await cleanupStoredFiles(storedFiles);
    throw error;
  } finally {
    await cleanupUploads([req.file]);
  }
  res.status(201).json({ success: true, data: saved });
}
export async function downloadAttachment(req, res, next) {
  const file = await getAttachmentForUser(req.user, req.params.id);
  res.set("Cache-Control", "private, no-store");
  res.set("X-Content-Type-Options", "nosniff");
  if (isSupabaseStoragePath(file.storagePath)) {
    const storedFile = await downloadStoredAttachment(file.storagePath);
    res.type(storedFile.contentType);
    res.attachment(file.fileName);
    return res.send(storedFile.buffer);
  }
  res.download(file.filePath, file.fileName, error => {
    if (error && !res.headersSent) next(error);
    else if (error) res.destroy(error);
  });
}
export async function pause(req, res) {
  res.json({ success: true, data: await pauseGrievanceClock(req.user, req.params.id) });
}
export async function resume(req, res) {
  const files = req.files || [];
  let storedFiles = [];
  let grievance;
  try {
    const input = z.object({
      message: z.string().trim().min(1).max(5000)
    }).parse(req.body);
    validateAttachmentTypes(files);
    storedFiles = await uploadAttachments(files);
    grievance = await resumeGrievanceClock(req.user, req.params.id, input.message, storedFiles);
  } catch (error) {
    await cleanupStoredFiles(storedFiles);
    throw error;
  } finally {
    await cleanupUploads(files);
  }
  res.json({ success: true, data: grievance });
}

const supportedAttachment = /\.(pdf|jpe?g|png|gif|webp|bmp|tiff?|docx?|xlsx?|txt|csv)$/i;

function validateAttachmentTypes(files) {
  const unsupported = files.find(file => !supportedAttachment.test(file.originalname));
  if (unsupported) {
    throw httpError(400, "Attachments must be PDF, image, Word, Excel, text, or CSV files");
  }
}

async function cleanupUploads(files) {
  for (const file of files) {
    try {
      await unlink(file.path);
    } catch (error) {
      if (error.code !== "ENOENT") console.error("Could not remove failed attachment upload", error);
    }
  }
}

async function cleanupStoredFiles(files) {
  if (!files.length) return;
  try {
    await removeStoredAttachments(files.map(file => file.storagePath));
  } catch (error) {
    console.error("Could not remove Supabase uploads after database failure", error);
  }
}
