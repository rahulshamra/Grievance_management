import test from "node:test";
import assert from "node:assert/strict";
import { env } from "../src/config/env.js";
import {
  downloadStoredAttachment, uploadAttachments
} from "../src/services/storage.service.js";

test("attachments upload to private storage, download, and clean up partial uploads", async () => {
  const previous = {
    fetch: globalThis.fetch,
    supabaseUrl: env.supabaseUrl,
    supabaseServiceRoleKey: env.supabaseServiceRoleKey,
    supabaseStorageBucket: env.supabaseStorageBucket
  };
  const requests = [];
  let uploadCount = 0;
  let failUploadAt = Infinity;

  env.supabaseUrl = "https://storage.test";
  env.supabaseServiceRoleKey = "server-only-test-key";
  env.supabaseStorageBucket = "private-test-bucket";
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    const method = options.method || "GET";
    requests.push({ method, pathname: url.pathname });
    if (method === "POST" && url.pathname.includes("/object/private-test-bucket/")) {
      uploadCount++;
      if (uploadCount === failUploadAt) {
        return new Response(JSON.stringify({
          statusCode: "500",
          error: "Internal Server Error",
          message: "simulated upload failure"
        }), { status: 500, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ Key: url.pathname.split("/object/private-test-bucket/")[1] }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    if (method === "DELETE") {
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    if (method === "GET" && url.pathname.includes("/object/private-test-bucket/")) {
      return new Response("stored file bytes", {
        status: 200,
        headers: { "Content-Type": "application/pdf" }
      });
    }
    return new Response(JSON.stringify({ message: "Unexpected mock request" }), {
      status: 404,
      headers: { "Content-Type": "application/json" }
    });
  };

  try {
    const files = await uploadAttachments([{
      originalname: "C:\\fakepath\\measurement.pdf",
      mimetype: "application/pdf",
      buffer: Buffer.from("file bytes")
    }]);
    assert.equal(files[0].fileName, "measurement.pdf");
    assert.match(files[0].storagePath, /^supabase\/attachments\/[0-9a-f-]+\.pdf$/i);

    const downloaded = await downloadStoredAttachment(files[0].storagePath);
    assert.equal(downloaded.buffer.toString(), "stored file bytes");
    assert.equal(downloaded.contentType, "application/pdf");

    failUploadAt = uploadCount + 2;
    await assert.rejects(uploadAttachments([
      { originalname: "one.pdf", mimetype: "application/pdf", buffer: Buffer.from("one") },
      { originalname: "two.pdf", mimetype: "application/pdf", buffer: Buffer.from("two") }
    ]), /simulated upload failure/);
    assert.ok(requests.some(request => request.method === "DELETE"));
    assert.ok(requests.some(request => request.pathname === "/storage/v1/object/private-test-bucket"));
  } finally {
    globalThis.fetch = previous.fetch;
    env.supabaseUrl = previous.supabaseUrl;
    env.supabaseServiceRoleKey = previous.supabaseServiceRoleKey;
    env.supabaseStorageBucket = previous.supabaseStorageBucket;
  }
});
