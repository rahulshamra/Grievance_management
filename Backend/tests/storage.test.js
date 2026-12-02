import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { env } from "../src/config/env.js";
import {
  downloadStoredAttachment, removeStoredAttachments, uploadAttachments
} from "../src/services/storage.service.js";

test("attachments persist locally, download, and clean up partial uploads", async () => {
  const previousStorageDir = env.localStorageDir;
  const storageDir = await mkdtemp(join(tmpdir(), "grievance-storage-"));
  env.localStorageDir = storageDir;

  try {
    const files = await uploadAttachments([{
      originalname: "C:\\fakepath\\measurement.pdf",
      mimetype: "application/pdf",
      buffer: Buffer.from("file bytes")
    }]);
    assert.equal(files[0].fileName, "measurement.pdf");
    assert.match(files[0].storagePath, /^local\/attachments\/[0-9a-f-]+\.pdf$/i);

    const downloaded = await downloadStoredAttachment(files[0].storagePath);
    assert.equal(downloaded.buffer.toString(), "file bytes");
    assert.equal(downloaded.contentType, "application/pdf");
    assert.equal(
      (await readFile(join(storageDir, "attachments", files[0].storagePath.split("/").pop()))).toString(),
      "file bytes"
    );

    await assert.rejects(downloadStoredAttachment("local/../../outside.pdf"), error => error.status === 404);
    await removeStoredAttachments([files[0].storagePath]);
    await assert.rejects(downloadStoredAttachment(files[0].storagePath), error => error.status === 404);

    await assert.rejects(uploadAttachments([
      { originalname: "one.pdf", buffer: Buffer.from("one") },
      { originalname: "two.pdf", path: join(storageDir, "missing-upload") }
    ]), error => error.code === "ENOENT");
    assert.deepEqual(await readdir(join(storageDir, "attachments")), []);
  } finally {
    env.localStorageDir = previousStorageDir;
    await rm(storageDir, { recursive: true, force: true });
  }
});
