import test from "node:test";
import assert from "node:assert/strict";
import { enqueueNotification } from "../src/services/notification.service.js";

test("a notification event is recorded for in-app and email delivery", async () => {
  let inserted;
  const tx = {
    notificationOutbox: {
      async createMany({ data }) {
        inserted = data;
        return { count: data.length };
      }
    }
  };
  await enqueueNotification(tx, {
    userId: "user-1",
    grievanceId: "grievance-1",
    event: "STATUS_CHANGED",
    message: "Grievance status changed"
  });
  assert.deepEqual(inserted.map(record => record.channel), ["IN_APP", "EMAIL"]);
  assert.ok(inserted.every(record => record.event === "STATUS_CHANGED"));
});
