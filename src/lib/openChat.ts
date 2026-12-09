/**
 * Which chat is on screen right now (slice 17b), so a push about it is not shown while the app is
 * open on it. Keys: `chat:<connectionId>` and `group:<groupId>`.
 */
let openKey: string | null = null;

export function chatKey(connectionId: string): string {
  return `chat:${connectionId}`;
}

export function groupChatKey(groupId: string): string {
  return `group:${groupId}`;
}

/** Marks a chat as on screen; returns the call that clears it (for a focus effect's cleanup). */
export function markChatOpen(key: string): () => void {
  openKey = key;
  return () => {
    if (openKey === key) {
      openKey = null;
    }
  };
}

export function isChatOpen(key: string | null): boolean {
  return key != null && key === openKey;
}
