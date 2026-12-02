import test from "node:test";
import assert from "node:assert/strict";
import { errorHandler } from "../src/middlewares/error.js";

test("database initialization failures return a service-unavailable response", () => {
  let statusCode;
  let responseBody;
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      responseBody = body;
    }
  };
  const originalError = console.error;
  console.error = () => {};
  try {
    errorHandler(
      Object.assign(new Error("Database authentication failed"), { name: "PrismaClientInitializationError" }),
      {},
      res,
      () => {}
    );
  } finally {
    console.error = originalError;
  }
  assert.equal(statusCode, 503);
  assert.match(responseBody.message, /Database unavailable/);
});
