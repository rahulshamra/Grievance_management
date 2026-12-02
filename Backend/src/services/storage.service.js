import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, extname, resolve, sep } from "node:path";
import { env } from "../config/env.js";
import { httpError } from "../utils/http.js";

const storagePathPrefix = "supabase/";
const localPathPrefix = "local/";
const attachmentPathPrefix = "attachments/";
const acknowledgementPathPrefix = "acknowledgement_letter/";
let supabaseClient;

function localStorageDirectory() {
  return resolve(env.localStorageDir);
}

function localFilePath(storagePath) {
  if (typeof storagePath !== "string" || !storagePath.startsWith(localPathPrefix)) {
    throw httpError(404, "Stored file not found");
  }
  const directory = localStorageDirectory();
  const filePath = resolve(directory, storagePath.slice(localPathPrefix.length));
  if (!filePath.startsWith(`${directory}${sep}`)) throw httpError(404, "Stored file not found");
  return filePath;
}

function isLocalStoragePath(path) {
  return typeof path === "string" && path.startsWith(localPathPrefix);
}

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

export function isStoredObjectPath(path) {
  return isLocalStoragePath(path) || isSupabaseStoragePath(path);
}

export async function uploadStoredObject(path, contents, contentType) {
  const relativePath = typeof path === "string" && path.startsWith(localPathPrefix)
    ? path.slice(localPathPrefix.length)
    : "";
  const pathParts = relativePath.split("/");
  if (!relativePath.startsWith(acknowledgementPathPrefix) ||
    pathParts.some(part => !part || part === "." || part === "..")) {
    throw httpError(400, "Invalid acknowledgement letter storage path");
  }
  const filePath = localFilePath(path);
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, contents);
}

export async function uploadAttachments(files) {
  if (!files.length) return [];
  const uploadedPaths = [];
  const attachments = [];
  try {
    for (const file of files) {
      const fileName = basename(file.originalname.replace(/\\/g, "/"));
      const extension = extname(fileName).toLowerCase();
      const storagePath = `${localPathPrefix}${attachmentPathPrefix}${randomUUID()}${extension}`;
      const contents = file.buffer || await readFile(file.path);
      uploadedPaths.push(storagePath);
      const filePath = localFilePath(storagePath);
      await mkdir(dirname(filePath), { recursive: true });
      await writeFile(filePath, contents, { flag: "wx" });
      attachments.push({ fileName, storagePath });
    }
    return attachments;
  } catch (error) {
    if (uploadedPaths.length) {
      try {
        await removeStoredAttachments(uploadedPaths);
      } catch (cleanupError) {
        console.error("Could not remove incomplete local uploads", cleanupError);
      }
    }
    throw error;
  }
}

export async function removeStoredAttachments(paths) {
  const localPaths = paths.filter(isLocalStoragePath);
  for (const path of localPaths) {
    try {
      await unlink(localFilePath(path));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  const supabasePaths = paths.filter(isSupabaseStoragePath);
  if (supabasePaths.length) {
    const { error } = await storageBucket().remove(supabasePaths);
    if (error) throw storageError("cleanup", error);
  }
}

export async function downloadStoredAttachment(path) {
  if (isLocalStoragePath(path)) {
    try {
      const buffer = await readFile(localFilePath(path));
      const contentTypes = {
        ".pdf": "application/pdf",
        ".gif": "image/gif",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp"
      };
      return {
        buffer,
        contentType: contentTypes[extname(path).toLowerCase()] || "application/octet-stream"
      };
    } catch (error) {
      if (error.code === "ENOENT") throw httpError(404, "Attachment file not found");
      throw error;
    }
  }
  if (!isSupabaseStoragePath(path)) throw httpError(404, "Attachment file not found");
  const { data, error } = await storageBucket().download(path);
  if (error) throw storageError("download", error);
  if (!data) throw httpError(404, "Attachment file not found");
  return {
    buffer: Buffer.from(await data.arrayBuffer()),
    contentType: data.type || "application/octet-stream"
  };
}
