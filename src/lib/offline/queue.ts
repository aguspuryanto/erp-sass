/**
 * Offline queue contract.
 * IMPORTANT: only queue idempotent drafts (e.g. POS cart submission) locally.
 * Do not locally declare a transaction financially posted. Server RPC validates,
 * posts stock + FIFO cost + journal atomically, then marks the queue item synced.
 * Implement persistence with IndexedDB/Dexie in the next phase.
 */
export type QueuedOperation = {
  id: string; tenantId: string; type: "sale_draft" | "attendance_event";
  payload: Record<string, unknown>; createdAt: string; status: "pending" | "synced" | "failed";
};
