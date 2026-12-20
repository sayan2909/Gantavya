import { get, set } from "idb-keyval";
import {
  submitFareReport,
  submitProblemReport,
  submitTripFeedback,
  type FareReportPayload,
  type Journey,
  type ProblemReportPayload,
  type TripFeedbackPayload,
} from "@/lib/api";

const SAVED_TRIPS_KEY = "gantavya_saved_trips";
const OFFLINE_QUEUE_KEY = "gantavya_offline_queue";
const DATA_SAVER_KEY = "gantavya_data_saver";

export interface SavedTripEntry {
  snapshotHash: string;
  savedAt: string;
  journey: Journey;
  serverId?: string;
}

export type QueuedMutation =
  | { id: string; kind: "fare"; createdAt: string; payload: FareReportPayload }
  | { id: string; kind: "feedback"; createdAt: string; payload: TripFeedbackPayload }
  | { id: string; kind: "report"; createdAt: string; payload: ProblemReportPayload };

export function computeJourneySnapshotHash(journey: Journey): string {
  const sig = journey.legs
    .map(
      (leg) =>
        `${leg.leg_id ?? "walk"}:${leg.mode}:${leg.from.lat.toFixed(4)},${leg.from.lng.toFixed(4)}->${leg.to.lat.toFixed(4)},${leg.to.lng.toFixed(4)}`,
    )
    .join("|");
  let hash = 0;
  for (let i = 0; i < sig.length; i += 1) {
    hash = (hash * 31 + sig.charCodeAt(i)) >>> 0;
  }
  return `h-${hash.toString(16)}-${journey.total_minutes}`;
}

export async function listSavedTripsOffline(): Promise<SavedTripEntry[]> {
  if (typeof window === "undefined") return [];
  try {
    const items = await get<SavedTripEntry[]>(SAVED_TRIPS_KEY);
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export async function saveTripOffline(
  journey: Journey,
  serverId?: string,
): Promise<SavedTripEntry[]> {
  const snapshotHash = computeJourneySnapshotHash(journey);
  const existing = await listSavedTripsOffline();
  const filtered = existing.filter((item) => item.snapshotHash !== snapshotHash);
  const next: SavedTripEntry[] = [
    {
      snapshotHash,
      savedAt: new Date().toISOString(),
      journey,
      serverId,
    },
    ...filtered,
  ];
  await set(SAVED_TRIPS_KEY, next);
  return next;
}

export async function deleteSavedTripOffline(snapshotHash: string): Promise<SavedTripEntry[]> {
  const existing = await listSavedTripsOffline();
  const next = existing.filter((item) => item.snapshotHash !== snapshotHash);
  await set(SAVED_TRIPS_KEY, next);
  return next;
}

export async function isTripSavedOffline(journey: Journey): Promise<boolean> {
  const hash = computeJourneySnapshotHash(journey);
  const existing = await listSavedTripsOffline();
  return existing.some((item) => item.snapshotHash === hash);
}

export async function setSavedTripsOffline(entries: SavedTripEntry[]): Promise<void> {
  await set(SAVED_TRIPS_KEY, entries);
}

export async function listOfflineQueue(): Promise<QueuedMutation[]> {
  if (typeof window === "undefined") return [];
  try {
    const items = await get<QueuedMutation[]>(OFFLINE_QUEUE_KEY);
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export async function enqueueOfflineMutation(
  entry: Omit<QueuedMutation, "id" | "createdAt">,
): Promise<QueuedMutation[]> {
  const existing = await listOfflineQueue();
  const record = {
    ...entry,
    id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  } as QueuedMutation;
  const next = [...existing, record];
  await set(OFFLINE_QUEUE_KEY, next);
  return next;
}

export async function setOfflineQueue(items: QueuedMutation[]): Promise<void> {
  await set(OFFLINE_QUEUE_KEY, items);
}

export async function flushOfflineQueue(): Promise<number> {
  if (typeof window === "undefined" || !window.navigator.onLine) {
    return 0;
  }
  const queue = await listOfflineQueue();
  if (queue.length === 0) {
    return 0;
  }

  const remaining: QueuedMutation[] = [];
  let flushed = 0;

  for (const item of queue) {
    try {
      if (item.kind === "fare") {
        await submitFareReport(item.payload);
      } else if (item.kind === "feedback") {
        await submitTripFeedback(item.payload);
      } else if (item.kind === "report") {
        await submitProblemReport(item.payload);
      }
      flushed += 1;
    } catch {
      remaining.push(item);
    }
  }

  await setOfflineQueue(remaining);
  if (flushed > 0) {
    window.dispatchEvent(new Event("gantavya-queue-change"));
  }
  return flushed;
}

export function getDataSaverMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(DATA_SAVER_KEY) === "true";
  } catch {
    return false;
  }
}

export function setDataSaverMode(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DATA_SAVER_KEY, enabled ? "true" : "false");
    window.dispatchEvent(new Event("gantavya-data-saver-change"));
  } catch {
    // ignore storage failures
  }
}
