import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '../../firebase';

export interface GameProfileSyncOptions<T extends { ownerId: string; updatedAt: string }> {
  user: User | null;
  guestStorageKey: string;
  createInitial: () => T;
  subscribe: (
    uid: string,
    onData: (remote: T | null) => void,
    onError?: (err: Error) => void
  ) => () => void;
  save: (profile: T) => Promise<void>;
  merge?: (local: T, remote: T) => T;
  sanitizeLocal?: (parsed: Partial<T>) => T;
  onSyncError?: (err: unknown) => void;
}

/**
 * Reusable guest-local + Firestore cloud profile sync hook.
 * Guarantees localStorage fallback for guests and safe first-snapshot merge on sign-in.
 */
export function useGameProfileSync<T extends { ownerId: string; updatedAt: string }>({
  user,
  guestStorageKey,
  createInitial,
  subscribe,
  save,
  merge,
  sanitizeLocal,
  onSyncError,
}: GameProfileSyncOptions<T>) {
  const [profile, setProfile] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(guestStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<T>;
        return sanitizeLocal
          ? sanitizeLocal(parsed)
          : ({ ...createInitial(), ...parsed, ownerId: '' } as T);
      }
    } catch {
      /* ignore corrupt storage */
    }
    return createInitial();
  });

  const [cloudReady, setCloudReady] = useState<boolean>(!user);
  const [saving, setSaving] = useState<boolean>(false);
  const profileRef = useRef<T>(profile);
  profileRef.current = profile;

  useEffect(() => {
    if (!user) {
      setCloudReady(true);
      return;
    }
    setCloudReady(false);
    let firstSnapshot = true;

    const unsub = subscribe(
      user.uid,
      (remote) => {
        if (remote) {
          if (firstSnapshot && merge) {
            const merged = merge(profileRef.current, remote);
            setProfile(merged);
            void save({ ...merged, ownerId: user.uid, updatedAt: new Date().toISOString() }).catch(
              (err) => onSyncError?.(err)
            );
          } else {
            setProfile(remote);
          }
          try {
            localStorage.removeItem(guestStorageKey);
          } catch {
            /* ignore */
          }
        } else if (firstSnapshot) {
          const seeded: T = {
            ...profileRef.current,
            ownerId: user.uid,
            updatedAt: new Date().toISOString(),
          };
          setProfile(seeded);
          void save(seeded)
            .then(() => {
              try {
                localStorage.removeItem(guestStorageKey);
              } catch {
                /* ignore */
              }
            })
            .catch((err) => onSyncError?.(err));
        }
        firstSnapshot = false;
        setCloudReady(true);
      },
      (err) => {
        setCloudReady(true);
        onSyncError?.(err);
      }
    );

    return unsub;
  }, [user, guestStorageKey, subscribe, save, merge, onSyncError]);

  const persist = useCallback(
    async (next: T) => {
      setProfile(next);
      if (!user) {
        try {
          localStorage.setItem(guestStorageKey, JSON.stringify(next));
        } catch {
          /* ignore quota */
        }
        return;
      }
      setSaving(true);
      try {
        await save({ ...next, ownerId: user.uid, updatedAt: new Date().toISOString() });
      } catch (err) {
        onSyncError?.(err);
      } finally {
        setSaving(false);
      }
    },
    [user, guestStorageKey, save, onSyncError]
  );

  return { profile, setProfile, persist, cloudReady, saving, profileRef };
}
