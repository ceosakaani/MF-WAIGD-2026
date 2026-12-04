export type LiveEventType = "locations_added" | "itinerary_updated" | "ping";

export interface LiveEvent {
  type: LiveEventType;
  timestamp: string;
  payload?: unknown;
}

type Subscriber = (event: LiveEvent) => void;

const globalForSse = globalThis as unknown as {
  __waigdSseSubscribers?: Set<Subscriber>;
};

const subscribers =
  globalForSse.__waigdSseSubscribers ??
  (globalForSse.__waigdSseSubscribers = new Set<Subscriber>());

export function subscribeLiveEvents(fn: Subscriber): () => void {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}

export function broadcastLiveEvent(type: LiveEventType, payload?: unknown): void {
  const event: LiveEvent = {
    type,
    timestamp: new Date().toISOString(),
    payload,
  };
  for (const fn of subscribers) {
    try {
      fn(event);
    } catch {
      subscribers.delete(fn);
    }
  }
}
