import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename, extname } from "node:path";
import { env } from "../config/env.js";
import { httpError } from "../utils/http.js";

const storagePathPrefix = "supabase/";
const acknowledgementPathPrefix = "acknowledgement_letter/";
let supabaseClient;

function storageBucket() {
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    throw httpError(503, "Supabase Storage is not configured on the backend");
  }
  supabaseClient ||= createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
  });
  return supabaseClient.storage.from(env.supabaseStorageBucket);
}

function storageError(operation, error) {
  const statusCode = Number(error?.statusCode);
  const wrapped = new Error(`Supabase Storage ${operation} failed: ${error?.message || "Unknown storage error"}`);
  wrapped.status = statusCode >= 400 && statusCode < 500 ? statusCode : 502;
  return wrapped;
}

export function isSupabaseStoragePath(path) {
  return typeof path === "string" &&
    (path.startsWith(storagePathPrefix) || path.startsWith(acknowledgementPathPrefix));
}

export async function uploadStoredObject(path, contents, contentType) {
  const pathParts = typeof path === "string" ? path.split("/") : [];
  if (typeof path !== "string" || !path.startsWith(acknowledgementPathPrefix) ||
    pathParts.some(part => !part || part === "." || part === "..")) {
    throw httpError(400, "Invalid acknowledgement letter storage path");
  }
  const { error } = await storageBucket().upload(path, contents, {
    cacheControl: "3600",
    contentType,
    upsert: true
  });
  if (error) throw storageError("upload", error);
}

export async function uploadAttachments(files) {
  if (!files.length) return [];
  const bucket = storageBucket();
  const uploadedPaths = [];
  const attachments = [];
  try {
    for (const file of files) {
      const fileName = basename(file.originalname.replace(/\\/g, "/"));
      const extension = extname(fileName).toLowerCase();
      const storagePath = `${storagePathPrefix}attachments/${randomUUID()}${extension}`;
      const contents = file.buffer || await readFile(file.path);
      uploadedPaths.push(storagePath);
      const { error } = await bucket.upload(storagePath, contents, {
        cacheControl: "3600",
        contentType: file.mimetype || "application/octet-stream",
        upsert: false
      });
      if (error) throw storageError("upload", error);
      attachments.push({ fileName, storagePath });
    }
    return attachments;
  } catch (error) {
    if (uploadedPaths.length) {
      try {
        const { error: cleanupError } = await bucket.remove(uploadedPaths);
        if (cleanupError) console.error("Could not remove incomplete Supabase uploads", cleanupError);
      } catch (cleanupError) {
        console.error("Could not remove incomplete Supabase uploads", cleanupError);
      }
    }
    throw error;
  }
}

export async function removeStoredAttachments(paths) {
  const storedPaths = paths.filter(isSupabaseStoragePath);
  if (!storedPaths.length) return;
  const { error } = await storageBucket().remove(storedPaths);
  if (error) throw storageError("cleanup", error);
}

export async function downloadStoredAttachment(path) {
  if (!isSupabaseStoragePath(path)) throw httpError(404, "Attachment file not found");
  const { data, error } = await storageBucket().download(path);
  if (error) throw storageError("download", error);
  if (!data) throw httpError(404, "Attachment file not found");
  return {
    buffer: Buffer.from(await data.arrayBuffer()),
    contentType: data.type || "application/octet-stream"
  };
}
