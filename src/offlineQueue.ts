/**
 * Offline-first field inspection checklist queue for React Native / Expo.
 * Stores local mutations with idempotency keys and resolves sync retries cleanly.
 */

export type InspectionStatus = "pass" | "fail" | "na";

export interface ChecklistItem {
  id: string;
  label: string;
  status: InspectionStatus;
  notes?: string;
}

export interface OfflineSubmission {
  idempotencyKey: string;
  siteId: string;
  inspectorId: string;
  items: ChecklistItem[];
  createdAtIso: string;
  syncState: "pending" | "syncing" | "synced" | "failed";
  attempts: number;
  lastError?: string;
}

export class OfflineInspectionQueue {
  private readonly items: OfflineSubmission[] = [];

  enqueue(
    siteId: string,
    inspectorId: string,
    items: ChecklistItem[],
    nowIso: string = new Date().toISOString()
  ): OfflineSubmission {
    const idempotencyKey = `${siteId}:${inspectorId}:${nowIso}:${this.items.length}`;
    const existing = this.items.find((entry) => entry.idempotencyKey === idempotencyKey);
    if (existing) {
      return existing;
    }

    const submission: OfflineSubmission = {
      idempotencyKey,
      siteId,
      inspectorId,
      items: items.map((item) => ({ ...item })),
      createdAtIso: nowIso,
      syncState: "pending",
      attempts: 0,
    };
    this.items.push(submission);
    return submission;
  }

  getPending(): OfflineSubmission[] {
    return this.items.filter((entry) => entry.syncState === "pending" || entry.syncState === "failed");
  }

  async flush(
    transport: (submission: OfflineSubmission) => Promise<void>,
    maxAttempts: number = 3
  ): Promise<{ synced: number; failed: number }> {
    let synced = 0;
    let failed = 0;

    for (const entry of this.getPending()) {
      if (entry.attempts >= maxAttempts) {
        failed += 1;
        continue;
      }

      entry.syncState = "syncing";
      entry.attempts += 1;
      try {
        await transport(entry);
        entry.syncState = "synced";
        entry.lastError = undefined;
        synced += 1;
      } catch (err) {
        entry.syncState = "failed";
        entry.lastError = err instanceof Error ? err.message : String(err);
        failed += 1;
      }
    }

    return { synced, failed };
  }

  summary(): { total: number; pending: number; synced: number; failed: number } {
    return {
      total: this.items.length,
      pending: this.items.filter((e) => e.syncState === "pending" || e.syncState === "syncing").length,
      synced: this.items.filter((e) => e.syncState === "synced").length,
      failed: this.items.filter((e) => e.syncState === "failed").length,
    };
  }
}
