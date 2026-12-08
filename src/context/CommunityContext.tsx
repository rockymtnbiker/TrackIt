import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { getBlockStates, type BlockState } from '../lib/blocksApi';
import { getMyConnections } from '../lib/communityApi';
import { getConnectionSummaries, type ConnectionSummary } from '../lib/messagesApi';
import { receivedKudos, recentPartnerWins } from '../lib/kudosApi';
import { kudosDotId, readDotSeen, saveDotSeen, winDotId } from '../lib/kudosDot';
import type { Connection } from '../types/community';

type CommunityContextValue = {
  hasAttention: boolean;
  summaries: Map<string, ConnectionSummary>;
  /** Block state with each partner, by partner id (slice 12e). Missing means none. */
  blockStates: Map<string, BlockState>;
  refreshConnections: () => Promise<Connection[]>;
  /** Drop this connection's unread dot after it has been marked read. */
  clearUnread: (connectionId: string) => void;
  /** People opened: today's unseen kudos and unsent partner wins stop lighting the dot. */
  acknowledgeKudosDot: () => void;
};

/** Slice 13b: dot ids for unseen received kudos and recent unsent partner wins. */
async function kudosDotIds(): Promise<string[]> {
  const [kudos, wins] = await Promise.all([
    receivedKudos().catch(() => []),
    recentPartnerWins().catch(() => []),
  ]);
  return [
    ...kudos.filter((item) => item.seenAt == null).map((item) => kudosDotId(item.id)),
    ...wins.map((win) => winDotId(win.key)),
  ];
}

const CommunityContext = createContext<CommunityContextValue | null>(null);

function incomingInviteCount(connections: Connection[]): number {
  return connections.filter(
    (connection) =>
      connection.status.toLowerCase() === 'pending' && connection.incoming === true,
  ).length;
}

/**
 * Version 1 blocks (status 'blocked') until the 12e migration converts them: the blocker sees
 * the row; the blocked person never gets it.
 */
export function isV1BlockedByMe(connection: Connection): boolean {
  return connection.status.toLowerCase() === 'blocked' && connection.blockedByMe !== false;
}

/** A connection's block state: user_blocks first, then a version 1 block. */
export function blockStateOf(
  connection: Connection,
  states: Map<string, BlockState>,
): BlockState {
  const state = connection.partnerId ? states.get(connection.partnerId) : undefined;
  if (state && state !== 'none') {
    return state;
  }
  return isV1BlockedByMe(connection) ? 'by_me' : 'none';
}

/** Accepted partnerships that aren't paused by a block: only these get unread dots. */
function unblockedAcceptedIds(
  connections: Connection[],
  states: Map<string, BlockState>,
): string[] {
  return connections
    .filter(
      (connection) =>
        connection.status.toLowerCase() === 'accepted' &&
        blockStateOf(connection, states) === 'none',
    )
    .map((connection) => connection.id);
}

function seenLocally(summary: ConnectionSummary, markedAt: number | undefined): ConnectionSummary {
  if (markedAt == null || !summary.unread || !summary.lastMessage) {
    return summary;
  }
  const last = Date.parse(summary.lastMessage.createdAt);
  if (Number.isFinite(last) && last <= markedAt) {
    return { ...summary, unread: false };
  }
  return summary;
}

export function CommunityProvider({ children }: { children: ReactNode }) {
  const [baseAttention, setBaseAttention] = useState(false);
  const [kudosAttention, setKudosAttention] = useState(false);
  const hasAttention = baseAttention || kudosAttention;
  const kudosGen = useRef(0);

  // Slice 13b: lights the dot for kudos and wins People hasn't been opened for yet.
  const refreshKudosDot = useCallback(async () => {
    const gen = ++kudosGen.current;
    const [ids, seen] = await Promise.all([kudosDotIds(), readDotSeen()]);
    if (gen === kudosGen.current) {
      setKudosAttention(ids.some((id) => !seen.has(id)));
    }
  }, []);

  const acknowledgeKudosDot = useCallback(() => {
    const gen = ++kudosGen.current;
    setKudosAttention(false);
    void kudosDotIds().then(async (ids) => {
      await saveDotSeen(ids);
      if (gen === kudosGen.current) {
        setKudosAttention(false);
      }
    });
  }, []);
  const [summaries, setSummaries] = useState<Map<string, ConnectionSummary>>(() => new Map());
  const [blockStates, setBlockStates] = useState<Map<string, BlockState>>(() => new Map());
  const summariesRef = useRef(summaries);
  const incomingRef = useRef(0);
  const localReads = useRef(new Map<string, number>());
  summariesRef.current = summaries;

  const publish = useCallback((next: Map<string, ConnectionSummary>, incoming: number) => {
    summariesRef.current = next;
    incomingRef.current = incoming;
    const unread = [...next.values()].some((summary) => summary.unread);
    setSummaries(next);
    setBaseAttention(incoming > 0 || unread);
  }, []);

  const refreshConnections = useCallback(async () => {
    void refreshKudosDot().catch(() => undefined);
    const connections = await getMyConnections();
    const incoming = incomingInviteCount(connections);
    incomingRef.current = incoming;
    const partnerIds = connections
      .filter((connection) => connection.status.toLowerCase() === 'accepted')
      .map((connection) => connection.partnerId)
      .filter((id): id is string => id != null);
    const states = await getBlockStates(partnerIds).catch(() => new Map<string, BlockState>());
    setBlockStates(states);
    try {
      const loaded = await getConnectionSummaries(unblockedAcceptedIds(connections, states));
      const next = new Map<string, ConnectionSummary>();
      for (const [id, summary] of loaded) {
        next.set(id, seenLocally(summary, localReads.current.get(id)));
      }
      publish(next, incoming);
    } catch {
      setBaseAttention(incoming > 0);
    }
    return connections;
  }, [publish, refreshKudosDot]);

  const clearUnread = useCallback((connectionId: string) => {
    localReads.current.set(connectionId, Date.now());
    const next = new Map(summariesRef.current);
    const summary = next.get(connectionId);
    if (summary?.unread) {
      next.set(connectionId, { ...summary, unread: false });
    }
    publish(next, incomingRef.current);
  }, [publish]);

  useEffect(() => {
    let cancelled = false;
    void refreshConnections().catch(() => {
      if (!cancelled) {
        setBaseAttention(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [refreshConnections]);

  // Kudos and wins arrive while the app is in the background: check again on return.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshKudosDot().catch(() => undefined);
      }
    });
    return () => subscription.remove();
  }, [refreshKudosDot]);

  const value = useMemo(
    () => ({
      hasAttention,
      summaries,
      blockStates,
      refreshConnections,
      clearUnread,
      acknowledgeKudosDot,
    }),
    [hasAttention, summaries, blockStates, refreshConnections, clearUnread, acknowledgeKudosDot],
  );

  return (
    <CommunityContext.Provider value={value}>{children}</CommunityContext.Provider>
  );
}

export function useCommunity(): CommunityContextValue {
  const value = useContext(CommunityContext);
  if (!value) {
    throw new Error('useCommunity must be used within CommunityProvider.');
  }
  return value;
}
