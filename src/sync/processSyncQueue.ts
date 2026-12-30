import { apiRequest, ApiRequestError } from '../api/client';
import { syncQueue, type SyncAction } from './syncQueue';

// The server refuses these however often they are sent.
const NEVER_ACCEPTED = [400, 413, 422];
const PAUSE_AFTER_TOO_MANY_MS = 60_000;

let running: Promise<void> | null = null;
let runAgain = false;
let pausedUntil = 0;

async function drainGroup(items: SyncAction[]): Promise<void> {
  for (const item of items) {
    if (Date.now() < pausedUntil) return;
    try {
      await apiRequest('/sync/queue', {
        method: 'POST',
        body: JSON.stringify(item),
      });

      syncQueue.remove(item.id);
    } catch (err) {
      const status = err instanceof ApiRequestError ? err.status : 0;
      if (NEVER_ACCEPTED.includes(status)) {
        // Keeping it would block everything queued behind it for good.
        syncQueue.remove(item.id);
        continue;
      }
      if (status === 429) pausedUntil = Date.now() + PAUSE_AFTER_TOO_MANY_MS;
      // Stop this entity's queue on first failure — a later item may depend
      // on this one's ordering (e.g. an update queued after a create) — but
      // let other entities' groups keep draining independently below.
      return;
    }
  }
}

async function drainOnce(): Promise<void> {
  const groups = new Map<string, SyncAction[]>();
  for (const item of syncQueue.all()) {
    const group = groups.get(item.entity);
    if (group) group.push(item);
    else groups.set(item.entity, [item]);
  }

  // Different entities have no ordering relationship to each other, so drain
  // them concurrently instead of one HTTP round-trip at a time for the whole
  // queue — same-entity items stay strictly ordered within their own group.
  await Promise.allSettled([...groups.values()].map(drainGroup));
}

// Every queued change asks for a run, and a scan can queue dozens at once. Only
// one may send at a time: overlapping runs each re-sent the whole queue, until
// the server refused everything else this account asked for.
export function processSyncQueue(): Promise<void> {
  if (running) {
    runAgain = true;
    return running;
  }
  // Starts on the next tick, so `running` is already set when the first send begins.
  running = Promise.resolve()
    .then(async () => {
      do {
        runAgain = false;
        await drainOnce();
      } while (runAgain && Date.now() >= pausedUntil);
    })
    .finally(() => {
      running = null;
    });
  return running;
}
