import assert from "node:assert/strict";
import { test } from "node:test";
import { OfflineInspectionQueue } from "./src/offlineQueue.ts";

test("enqueues offline inspections and syncs idempotently", async () => {
  const queue = new OfflineInspectionQueue();
  queue.enqueue(
    "site-qtr-01",
    "insp-gustavo",
    [
      { id: "extinguisher", label: "Fire extinguisher pressure", status: "pass" },
      { id: "breaker", label: "Breaker panel sealed", status: "fail", notes: "Latch loose" },
    ],
    "2026-12-23T09:00:00Z"
  );

  assert.equal(queue.summary().pending, 1);

  const result = await queue.flush(async () => {
    // Simulated successful upload
  });

  assert.deepEqual(result, { synced: 1, failed: 0 });
  assert.equal(queue.summary().synced, 1);
  assert.equal(queue.getPending().length, 0);
});

test("marks failed uploads for retry and stops after maxAttempts", async () => {
  const queue = new OfflineInspectionQueue();
  queue.enqueue("site-sp-02", "insp-ana", [{ id: "ppe", label: "PPE check", status: "pass" }]);

  const failTransport = async () => {
    throw new Error("Network offline");
  };

  await queue.flush(failTransport, 2);
  await queue.flush(failTransport, 2);
  const third = await queue.flush(failTransport, 2);

  assert.deepEqual(third, { synced: 0, failed: 1 });
  assert.equal(queue.summary().failed, 1);
});
