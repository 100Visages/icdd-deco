import { useState, useEffect, useCallback } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db, OperationType } from '../lib/firebase';

const STORAGE_LIKED_IDS = 'icdd_liked_realisation_ids_v2';
const STORAGE_VISITOR_ID = 'icdd_visitor_id_v1';

interface LikesStoreState {
  likedIds: Set<string>;
  counts: Record<string, number>;
}

const listeners = new Set<() => void>();
const pendingOps = new Set<string>();
let listenersInitialized = false;
let unsubLikes: (() => void) | null = null;
let unsubVisitor: (() => void) | null = null;
let cachedVisitorId: string | null = null;

function readInitialLikedIds(): Set<string> {
  if (typeof window === 'undefined') return new Set<string>();
  try {
    const saved = window.localStorage.getItem(STORAGE_LIKED_IDS);
    if (!saved) return new Set<string>();
    const parsed = JSON.parse(saved);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((v): v is string => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(v)));
    }
    return new Set<string>();
  } catch {
    return new Set<string>();
  }
}

function getOrCreateVisitorId(): string {
  if (cachedVisitorId) return cachedVisitorId;
  if (typeof window === 'undefined') {
    cachedVisitorId = 'vis_ssr_default';
    return cachedVisitorId;
  }
  try {
    const existing = window.localStorage.getItem(STORAGE_VISITOR_ID);
    if (existing && /^[a-zA-Z0-9_-]{8,128}$/.test(existing)) {
      cachedVisitorId = existing;
      return existing;
    }
    const generated = `vis_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(STORAGE_VISITOR_ID, generated);
    cachedVisitorId = generated;
    return generated;
  } catch {
    cachedVisitorId = `vis_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    return cachedVisitorId;
  }
}

const storeState: LikesStoreState = {
  likedIds: readInitialLikedIds(),
  counts: {},
};

function persistLikedIdsLocally(likedIds: Set<string>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_LIKED_IDS, JSON.stringify(Array.from(likedIds).slice(0, 300)));
  } catch (e) {
    console.error('Error saving liked IDs locally:', e);
  }
}

function emitStoreChange() {
  listeners.forEach((listener) => listener());
}

function logFirestoreIssue(error: unknown, operationType: OperationType, path: string) {
  console.error(
    'Firestore Likes Error:',
    JSON.stringify({
      error: error instanceof Error ? error.message : String(error),
      operationType,
      path,
      userId: auth.currentUser?.uid || 'guest',
    })
  );
}

async function syncVisitorLikesToFirestore(visitorId: string, likedIds: Set<string>) {
  const visitorRef = doc(db, 'visitor_likes', visitorId);
  const sanitized = Array.from(likedIds)
    .filter((v) => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(v))
    .slice(0, 300);

  await setDoc(visitorRef, {
    visitorId,
    likedIds: sanitized,
    updatedAt: serverTimestamp(),
  });
}

function ensureListenersInitialized() {
  if (listenersInitialized || typeof window === 'undefined') return;
  listenersInitialized = true;

  const visitorId = getOrCreateVisitorId();

  // 1. Real-time public like counts for all realisations (works with or without account)
  const likesColRef = query(collection(db, 'realisation_likes'), limit(200));
  unsubLikes = onSnapshot(
    likesColRef,
    (snapshot) => {
      const nextCounts: Record<string, number> = {};
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (typeof data.count === 'number' && data.count >= 0) {
          nextCounts[docSnap.id] = Math.round(data.count);
        }
      });
      storeState.counts = nextCounts;
      emitStoreChange();
    },
    (error) => {
      logFirestoreIssue(error, OperationType.GET, 'realisation_likes');
    }
  );

  // 2. Real-time visitor liked IDs stored in Firestore without requiring an account
  const visitorDocRef = doc(db, 'visitor_likes', visitorId);
  unsubVisitor = onSnapshot(
    visitorDocRef,
    (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (Array.isArray(data.likedIds)) {
          const remoteSet = new Set(
            data.likedIds.filter(
              (v): v is string => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(v)
            )
          );
          storeState.likedIds = remoteSet;
          persistLikedIdsLocally(remoteSet);
          emitStoreChange();
        }
      } else if (storeState.likedIds.size > 0) {
        // Seed remote visitor_likes doc if visitor already liked items in localStorage
        syncVisitorLikesToFirestore(visitorId, storeState.likedIds).catch((err) => {
          logFirestoreIssue(err, OperationType.WRITE, `visitor_likes/${visitorId}`);
        });
      }
    },
    (error) => {
      logFirestoreIssue(error, OperationType.GET, `visitor_likes/${visitorId}`);
    }
  );
}

function teardownListenersIfIdle() {
  if (listeners.size > 0 || !listenersInitialized) return;
  listenersInitialized = false;
  if (unsubLikes) {
    unsubLikes();
    unsubLikes = null;
  }
  if (unsubVisitor) {
    unsubVisitor();
    unsubVisitor = null;
  }
}

export function useLikes() {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    ensureListenersInitialized();
    const handleUpdate = () => setTick((t) => t + 1);
    listeners.add(handleUpdate);
    return () => {
      listeners.delete(handleUpdate);
      teardownListenersIfIdle();
    };
  }, []);

  const isLiked = useCallback(
    (id: string): boolean => {
      void tick;
      return storeState.likedIds.has(id);
    },
    [tick]
  );

  const getLikesCount = useCallback(
    (id: string): number => {
      void tick;
      const remoteCount = storeState.counts[id] ?? 0;
      if (remoteCount === 0 && storeState.likedIds.has(id)) {
        return 1;
      }
      return Math.max(0, remoteCount);
    },
    [tick]
  );

  const toggleLike = useCallback(async (id: string) => {
    if (!id || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return;
    if (pendingOps.has(id)) return;

    const visitorId = getOrCreateVisitorId();
    const currentlyLiked = storeState.likedIds.has(id);
    pendingOps.add(id);

    // Optimistic shared state update (syncs cards & modal immediately)
    const nextLiked = new Set(storeState.likedIds);
    if (currentlyLiked) {
      nextLiked.delete(id);
    } else {
      nextLiked.add(id);
    }
    storeState.likedIds = nextLiked;
    persistLikedIdsLocally(nextLiked);

    const curLocalCount = storeState.counts[id] ?? (currentlyLiked ? 1 : 0);
    storeState.counts = {
      ...storeState.counts,
      [id]: currentlyLiked ? Math.max(0, curLocalCount - 1) : curLocalCount + 1,
    };
    emitStoreChange();

    try {
      // 1. Atomic global counter in Firestore /realisation_likes/{id}
      const docRef = doc(db, 'realisation_likes', id);
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(docRef);
        if (!snap.exists()) {
          if (!currentlyLiked) {
            tx.set(docRef, {
              itemId: id,
              count: 1,
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          const rawCount = snap.data().count;
          const cur = typeof rawCount === 'number' && rawCount >= 0 ? Math.round(rawCount) : 0;
          if (currentlyLiked && cur <= 0) {
            return;
          }
          const nextCount = currentlyLiked ? cur - 1 : cur + 1;
          tx.update(docRef, {
            itemId: id,
            count: nextCount,
            updatedAt: serverTimestamp(),
          });
        }
      });

      // 2. Persist visitor's liked list in Firestore /visitor_likes/{visitorId} (even without account)
      await syncVisitorLikesToFirestore(visitorId, nextLiked);
    } catch (error) {
      logFirestoreIssue(error, OperationType.WRITE, `realisation_likes/${id}`);
    } finally {
      pendingOps.delete(id);
    }
  }, []);

  return {
    isLiked,
    getLikesCount,
    toggleLike,
  };
}
