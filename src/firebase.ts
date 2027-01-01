import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { getBreadcrumbsText, getViewportLabel } from './telemetry';
import { BESTIARY } from './game/bestiary';
import { createReadCache } from './shared/readCache';
import { applyGoldGrant, mergeProfileMonotonic } from './platform/profileMerge';
import {
  accountReadKey,
  isAccountReadConfirmed,
  setAccountReadConfirmed,
  UnconfirmedProfileWriteError,
} from './platform/profileWriteGate';
import { readLeaderboardSnapshot, writeLeaderboardSnapshot, type LeaderboardSnapshot } from './shared/leaderboardSnapshot';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const u = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid,
      emailVerified: u?.emailVerified,
      isAnonymous: u?.isAnonymous,
      tenantId: u?.tenantId,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId,
        })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatSyncError(err: unknown, isAr = false): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      return isAr
        ? `تعذّر حفظ التقدم (${parsed.error}). حاول مرة تانية.`
        : `Could not sync progress (${parsed.error}). Please retry.`;
    }
  } catch {
    /* not structured JSON */
  }
  return raw;
}

export function normalizeLocalhostUrl(): string | null {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return null;
  }
  return standaloneUrl.toString();
}

export function isEmbeddedWebview(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function signInWithGoogle(): Promise<User | null> {
  const normalized = normalizeLocalhostUrl();
  if (!normalized) return null;
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function registerWithEmail(
  email: string,
  password: string,
  displayName: string
): Promise<User> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const cleanName = (displayName.trim() || 'Commander').slice(0, 40);
  await updateProfile(cred.user, { displayName: cleanName }).catch(() => undefined);
  return cred.user;
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function resetPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export function formatAuthError(err: unknown, isAr: boolean): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/email-already-in-use') {
    return isAr ? 'الإيميل ده مسجل قبل كده — جرب تسجيل الدخول.' : 'This email is already registered. Try signing in.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return isAr ? 'الإيميل أو كلمة السر غير صحيحة.' : 'Incorrect email or password.';
  }
  if (code === 'auth/weak-password') {
    return isAr ? 'كلمة السر ضعيفة — استخدم 6 أحرف على الأقل.' : 'Password is too weak (use at least 6 characters).';
  }
  if (code === 'auth/invalid-email') {
    return isAr ? 'صيغة البريد الإلكتروني غير صحيحة.' : 'Please enter a valid email address.';
  }
  if (code === 'auth/too-many-requests') {
    return isAr ? 'محاولات كتير جداً — استنى شوية وحاول تاني.' : 'Too many attempts. Please wait a moment and try again.';
  }
  return err instanceof Error ? err.message : String(err);
}

export const APP_VERSION = '3.0.0';

export type PlatformType = 'ios' | 'android' | 'desktop';

export function detectPlatform(): PlatformType {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

export interface PlayerProfileDoc {
  ownerId: string;
  displayName: string;
  gold: number;
  highestStage: number;
  totalStars: number;
  totalKills: number;
  endlessBestWave: number;
  selectedHeroId: 'marcus' | 'elena' | 'tarek' | 'sara' | 'nour';
  selectedWeaponId: 'ar_m4' | 'smg_mp5' | 'sg_m870' | 'sr_m24';
  unlockedHeroes: string[];
  unlockedWeapons: string[];
  heroLevels: Record<string, number>;
  weaponLevels: Record<string, number>;
  attachmentLevels?: { magazine?: number; tactical?: number };
  stageStars: Record<string, number>;
  battlePassXp: number;
  battlePassClaimedTier: number;
  claimedMissions?: string[];
  bestSquadReached?: number;
  /** Infected kinds faced in combat, which light their field guide entries for good. */
  discoveredZombies?: string[];
  platform?: PlatformType;
  createdAt?: string;
  lastActiveAt?: string;
  dailyStreak?: number;
  lastDailyClaimDate?: string;
  dailyDate?: string;
  dailyKills?: number;
  dailyRuns?: number;
  dailyBossKills?: number;
  dailyClaimedIds?: string[];
  updatedAt: string;
}

export interface LeaderboardEntryDoc {
  ownerId: string;
  displayName: string;
  endlessBestWave: number;
  totalStars: number;
  totalKills: number;
  highestStage: number;
  selectedHeroId: string;
  updatedAt: string;
}

export interface PlatformProfileDoc {
  ownerId: string;
  displayName: string;
  platformXp: number;
  platformLevel: number;
  totalRunsPlayed: number;
  gamesPlayed: string[];
  dailyStreak?: number;
  lastDailyClaimDate?: string;
  avatarColor?: string;
  platform?: PlatformType;
  createdAt?: string;
  lastActiveAt?: string;
  updatedAt: string;
}

export type CfHeroId = 'arthur' | 'lyra' | 'magnus' | 'selene';
export type CfWeaponId = 'bow_royal' | 'xbow_rapid' | 'warbow_tri' | 'ballista_dragon';

export interface CrownfallProfileDoc {
  ownerId: string;
  displayName: string;
  gold: number;
  highestStage: number;
  totalStars: number;
  totalKills: number;
  endlessBestWave: number;
  selectedHeroId: CfHeroId;
  selectedWeaponId: CfWeaponId;
  unlockedHeroes: string[];
  unlockedWeapons: string[];
  heroLevels: Record<string, number>;
  weaponLevels: Record<string, number>;
  attachmentLevels?: { magazine?: number; tactical?: number };
  stageStars: Record<string, number>;
  battlePassXp: number;
  battlePassClaimedTier: number;
  claimedMissions?: string[];
  bestTowersBuilt?: number;
  platform?: PlatformType;
  createdAt?: string;
  lastActiveAt?: string;
  dailyDate?: string;
  dailyKills?: number;
  dailyRuns?: number;
  dailyBossKills?: number;
  dailyClaimedIds?: string[];
  updatedAt: string;
}

export interface HeroTowerProfileDoc {
  ownerId: string;
  displayName: string;
  highestStage: number;
  totalStars: number;
  coins: number;
  stageStars: Record<string, number>;
  upgrades: {
    power: number;
    shield: number;
    bonus: number;
    critChance?: number;
    attackSpeed?: number;
  };
  dailyDate: string;
  dailyFloorsCleared: number;
  dailyPositiveGates: number;
  dailyBosses: number;
  dailyClaimed: string[];
  createdAt: string;
  updatedAt: string;
}

export interface HeroTowerLeaderboardEntryDoc {
  ownerId: string;
  displayName: string;
  highestStage: number;
  totalStars: number;
  updatedAt: string;
}

export interface RunHistoryDoc {
  id?: string;
  ownerId: string;
  gameId?: 'platform' | 'last-stand' | 'crownfall' | 'hero-tower-math' | 'crowd-clash' | 'pull-the-pin' | 'bridge-sniper';
  stageNumber: number;
  mode: 'campaign' | 'endless';
  heroId: string;
  weaponId: string;
  kills: number;
  starsEarned: number;
  goldEarned: number;
  victory: boolean;
  createdAt: string;
}

export interface CrashLogDoc {
  id?: string;
  ownerId: string;
  displayName: string;
  message: string;
  stack: string;
  context: string;
  platform: PlatformType;
  stage: number;
  appVersion: string;
  breadcrumbs?: string;
  createdAt: string;
  source?: 'firestore' | 'guest';
}

export type BugCategory = 'gameplay' | 'ui' | 'graphics' | 'audio' | 'account' | 'other';
export type BugSeverity = 'low' | 'medium' | 'high';
export type BugStatus = 'open' | 'in_progress' | 'resolved';

export interface BugReportDoc {
  id?: string;
  ownerId: string;
  displayName: string;
  category: BugCategory;
  severity: BugSeverity;
  description: string;
  status: BugStatus;
  platform: PlatformType;
  stage: number;
  gameId?: 'platform' | 'last-stand' | 'crownfall' | 'hero-tower-math' | 'crowd-clash' | 'pull-the-pin' | 'bridge-sniper';
  heroId: string;
  weaponId: string;
  appVersion: string;
  breadcrumbs?: string;
  viewport?: string;
  adminNote?: string;
  createdAt: string;
  updatedAt?: string;
  source?: 'firestore' | 'guest';
}

export interface LiveTelemetrySummary {
  liveNow: number;
  liveInCombat: number;
  liveSignedIn: number;
  liveGuests: number;
  platforms: { ios: number; android: number; desktop: number };
  liveByGame?: Record<string, number>;
  /** Per-city balance and FPS aggregates; admin only, because they are tuning data. */
  /** Beacons refused by the server's volume window; a spike here means someone is skewing the table. */
  gameplayDropped?: number;
  gameplay?: Array<{
    cityId: string;
    attempts: number;
    clears: number;
    deaths: number;
    clearRatePct: number;
    avgDeathProgressPct: number;
    p50Fps: number;
    p10Fps: number;
    p50ByTier: Record<string, number>;
  }>;
  /** Guest crash/bug entries come back only for the verified admin. */
  guestCrashCount?: number;
  guestBugCount?: number;
  guestCrashes?: Array<{
    id: string;
    message: string;
    stack: string;
    context: string;
    platform: PlatformType;
    stage: number;
    appVersion: string;
    breadcrumbs?: string;
    createdAt: string;
  }>;
  guestBugs?: Array<{
    id: string;
    gameId?: 'platform' | 'last-stand' | 'crownfall' | 'hero-tower-math' | 'crowd-clash' | 'pull-the-pin' | 'bridge-sniper';
    category: BugCategory;
    severity: BugSeverity;
    description: string;
    status: BugStatus;
    platform: PlatformType;
    stage: number;
    heroId?: string;
    weaponId?: string;
    appVersion: string;
    breadcrumbs?: string;
    viewport?: string;
    createdAt: string;
  }>;
}

export interface AdminDashboardData {
  players: PlayerProfileDoc[];
  gamePlayerCounts?: {
    platform: number;
    lastStand: number;
    crownfall: number;
    heroTower: number;
    crowdClash: number;
    pullThePin: number;
    bridgeSniper: number;
  };
  runs: RunHistoryDoc[];
  crashes: CrashLogDoc[];
  bugs: BugReportDoc[];
  live: LiveTelemetrySummary;
  fetchedAt: string;
}

/** Marks a document as read from the server. A cached snapshot never does. */
function noteServerRead(collection: string, uid: string, snap: { metadata: { fromCache: boolean } }): void {
  if (!snap.metadata.fromCache) setAccountReadConfirmed(accountReadKey(collection, uid));
}

export function subscribeToPlayerProfile(
  uid: string,
  onData: (profile: PlayerProfileDoc | null, meta?: { fromCache: boolean }) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `playerProfiles/${uid}`;
  return onSnapshot(
    doc(db, 'playerProfiles', uid),
    // Without this, a server confirmation that changes only metadata - the document is absent, or
    // unchanged - never reaches this callback, so the gate would stay closed for a new account and
    // every save would be refused for good.
    { includeMetadataChanges: true },
    (snap) => {
      noteServerRead('playerProfiles', uid, snap);
      // `fromCache` is the difference between "the account has no profile" and "this device has not
      // heard from the server yet". A dropped connection re-emits a cached snapshot, and a cached
      // miss answers exists() === false, so the caller must be told which one it got.
      const meta = { fromCache: snap.metadata.fromCache };
      if (snap.exists()) {
        const data = snap.data() as PlayerProfileDoc;
        onData(
          {
            ...data,
            claimedMissions: Array.isArray(data.claimedMissions) ? data.claimedMissions : [],
            bestSquadReached: typeof data.bestSquadReached === 'number' ? data.bestSquadReached : 1,
          },
          meta
        );
      } else {
        onData(null, meta);
      }
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeToRunHistory(
  uid: string,
  onData: (runs: RunHistoryDoc[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'runHistory'),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(15)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: RunHistoryDoc[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<RunHistoryDoc, 'id'>),
      }));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'runHistory');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

const VALID_HERO_IDS = ['marcus', 'elena', 'tarek', 'sara', 'nour'] as const;
/** The field guide is a closed set: an id that is not in the bestiary is not a discovery. */
const VALID_INFECTED_IDS = new Set<string>(BESTIARY.map((entry) => entry.id));
const VALID_WEAPON_IDS = ['ar_m4', 'smg_mp5', 'sg_m870', 'sr_m24'] as const;
const VALID_MISSION_IDS = new Set([
  'm_kills_25',
  'm_stage_1',
  'm_upgrade_1',
  'm_squad_3',
  'm_kills_100',
  'm_endless_2',
  'm_stage_3',
  'm_stars_6',
  'm_unlock_1',
  'm_kills_300',
]);

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizePlayerProfile(profile: PlayerProfileDoc, user: User): PlayerProfileDoc {
  const validHeroSet = new Set<string>(VALID_HERO_IDS);
  const validWeaponSet = new Set<string>(VALID_WEAPON_IDS);

  const selectedHeroId: PlayerProfileDoc['selectedHeroId'] = validHeroSet.has(profile.selectedHeroId)
    ? profile.selectedHeroId
    : 'marcus';
  const selectedWeaponId: PlayerProfileDoc['selectedWeaponId'] = validWeaponSet.has(
    profile.selectedWeaponId
  )
    ? profile.selectedWeaponId
    : 'ar_m4';

  const unlockedHeroes = Array.from(
    new Set([
      'marcus',
      selectedHeroId,
      ...(Array.isArray(profile.unlockedHeroes) ? profile.unlockedHeroes : []),
    ])
  ).filter((id) => validHeroSet.has(id));

  const unlockedWeapons = Array.from(
    new Set([
      'ar_m4',
      selectedWeaponId,
      ...(Array.isArray(profile.unlockedWeapons) ? profile.unlockedWeapons : []),
    ])
  ).filter((id) => validWeaponSet.has(id));

  const heroLevels: Record<string, number> = {};
  for (const hId of VALID_HERO_IDS) {
    heroLevels[hId] = clampInt(profile.heroLevels?.[hId], 1, 20, 1);
  }

  const weaponLevels: Record<string, number> = {};
  for (const wId of VALID_WEAPON_IDS) {
    weaponLevels[wId] = clampInt(profile.weaponLevels?.[wId], 1, 20, 1);
  }

  const stageStars: Record<string, number> = {};
  if (profile.stageStars && typeof profile.stageStars === 'object') {
    for (let s = 1; s <= 15; s++) {
      const k = `s${s}`;
      if (k in profile.stageStars) {
        const stars = clampInt(profile.stageStars[k], 0, 5, 0);
        if (stars > 0) stageStars[k] = stars;
      }
    }
  }

  const claimedMissions = Array.from(
    new Set(
      (Array.isArray(profile.claimedMissions) ? profile.claimedMissions : []).filter((id) =>
        VALID_MISSION_IDS.has(id)
      )
    )
  ).slice(0, 10);

  const discoveredZombies = Array.from(
    new Set(
      (Array.isArray(profile.discoveredZombies) ? profile.discoveredZombies : []).filter((id) =>
        VALID_INFECTED_IDS.has(id)
      )
    )
  );

  const rawName = (profile.displayName || user.displayName || 'Commander').trim();
  const displayName = (rawName || 'Commander').slice(0, 40);
  const nowIso = new Date().toISOString();

  return {
    ownerId: user.uid,
    displayName,
    gold: clampInt(profile.gold, 0, 9999999, 100),
    highestStage: clampInt(profile.highestStage, 1, 15, 1),
    totalStars: clampInt(profile.totalStars, 0, 75, 0),
    totalKills: clampInt(profile.totalKills, 0, 99999999, 0),
    endlessBestWave: clampInt(profile.endlessBestWave, 0, 9999, 0),
    selectedHeroId,
    selectedWeaponId,
    unlockedHeroes,
    unlockedWeapons,
    heroLevels,
    weaponLevels,
    ...(profile.attachmentLevels && typeof profile.attachmentLevels === 'object'
      ? {
          attachmentLevels: {
            magazine: clampInt(profile.attachmentLevels.magazine, 0, 3, 0),
            tactical: clampInt(profile.attachmentLevels.tactical, 0, 3, 0),
          },
        }
      : {}),
    stageStars,
    battlePassXp: clampInt(profile.battlePassXp, 0, 999999, 0),
    battlePassClaimedTier: clampInt(profile.battlePassClaimedTier, 0, 10, 0),
    claimedMissions,
    bestSquadReached: clampInt(profile.bestSquadReached, 1, 4, 1),
    discoveredZombies,
    platform: detectPlatform(),
    createdAt: isIsoString(profile.createdAt) ? profile.createdAt : nowIso,
    lastActiveAt: nowIso,
    dailyStreak: clampInt(profile.dailyStreak, 0, 7, 0),
    ...(isDateKey(profile.lastDailyClaimDate) ? { lastDailyClaimDate: profile.lastDailyClaimDate } : {}),
    ...(isDateKey(profile.dailyDate) ? { dailyDate: profile.dailyDate } : {}),
    dailyKills: clampInt(profile.dailyKills, 0, 100000, 0),
    dailyRuns: clampInt(profile.dailyRuns, 0, 1000, 0),
    dailyBossKills: clampInt(profile.dailyBossKills, 0, 1000, 0),
    dailyClaimedIds: Array.from(
      new Set((Array.isArray(profile.dailyClaimedIds) ? profile.dailyClaimedIds : []).filter((id) => VALID_DAILY_IDS.has(id)))
    ).slice(0, 3),
    updatedAt: nowIso,
  };
}

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const DATE_RE = /^20[23]\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const VALID_DAILY_IDS = new Set(['d_runs_2', 'd_kills_40', 'd_boss_1']);
function isIsoString(v: unknown): v is string {
  return typeof v === 'string' && v.length >= 10 && v.length <= 64 && ISO_RE.test(v);
}
function isDateKey(v: unknown): v is string {
  return typeof v === 'string' && v.length === 10 && DATE_RE.test(v);
}

export async function savePlayerProfile(profile: PlayerProfileDoc): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required before saving profile.');
  }
  const path = `playerProfiles/${user.uid}`;
  // No account write until a server-confirmed read has landed: a cached or failed read can leave
  // the device holding a seeded copy, and writing that over the account is how progress disappears.
  if (!isAccountReadConfirmed(accountReadKey('playerProfiles', user.uid))) throw new UnconfirmedProfileWriteError();
  const payload = sanitizePlayerProfile(profile, user);
  try {
    // Read and write in one transaction, and never write a lower counter than the one stored.
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'playerProfiles', user.uid);
      const snapshot = await tx.get(ref);
      const stored = snapshot.exists() ? (snapshot.data() as PlayerProfileDoc) : null;
      tx.set(ref, sanitizePlayerProfile(mergeProfileMonotonic(stored, payload), user));
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/**
 * Admin QA action: deletes & re-seeds the admin owner's Last Stand profile cleanly.
 *
 * The gate lives outside this function now. An address comparison in the bundle proved
 * nothing (the string was public) and the server's `/api/admin/me` is the only place that
 * can answer the question, so the caller passes its verified answer in and firestore.rules
 * stays authoritative for the write itself.
 */
/**
 * Credits Last Stand gold from a Hub reward.
 *
 * The Hub promises the player gold, so it has to land on the same profile the game reads,
 * inside the ceiling firestore.rules enforces (`gold <= prev.gold + 100000`). Returns the
 * new balance so the Hub can show it immediately instead of waiting for a snapshot.
 */
export async function grantLastStandGold(amount: number): Promise<number> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required before granting gold.');
  const granted = Math.max(0, Math.min(100000, Math.round(amount)));
  if (granted === 0) return 0;
  const path = `playerProfiles/${user.uid}`;
  try {
    if (!isAccountReadConfirmed(accountReadKey('playerProfiles', user.uid))) throw new UnconfirmedProfileWriteError();
    const snapshot = await getDoc(doc(db, 'playerProfiles', user.uid));
    // A brand-new signed-in account has no Last Stand profile yet. Throwing here would take the
    // gold away silently while the modal still says it was credited, so seed the same profile the
    // game creates on first launch, inside the create ceilings firestore.rules enforces.
    const current: PlayerProfileDoc = snapshot.exists()
      ? (snapshot.data() as PlayerProfileDoc)
      : {
          ownerId: user.uid,
          displayName: (user.displayName || 'Commander').slice(0, 40),
          gold: 0,
          highestStage: 1,
          totalStars: 0,
          totalKills: 0,
          endlessBestWave: 0,
          selectedHeroId: 'marcus',
          selectedWeaponId: 'ar_m4',
          unlockedHeroes: ['marcus'],
          unlockedWeapons: ['ar_m4'],
          heroLevels: { marcus: 1, elena: 1, tarek: 1, sara: 1 },
          weaponLevels: { ar_m4: 1, smg_mp5: 1, sg_m870: 1, sr_m24: 1 },
          stageStars: {},
          battlePassXp: 0,
          battlePassClaimedTier: 0,
          claimedMissions: [],
          bestSquadReached: 1,
          updatedAt: new Date().toISOString(),
        };
    // The balance is added inside the transaction, to whatever is stored at that moment. Computing it
    // from the getDoc above and then writing it through the merge would let the merge keep the stored
    // value and lose the grant entirely.
    let balance = Math.min(9999999, (current.gold || 0) + granted);
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'playerProfiles', user.uid);
      const fresh = await tx.get(ref);
      const stored = fresh.exists() ? (fresh.data() as PlayerProfileDoc) : null;
      const grantedProfile = applyGoldGrant(mergeProfileMonotonic(stored, current), granted);
      balance = grantedProfile.gold;
      tx.set(ref, sanitizePlayerProfile(grantedProfile, user));
    });
    return balance;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
    throw err;
  }
}

/** Ask the server who this account is. Fails closed: any error means not an admin. */
export async function resolveAdminStatus(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  try {
    const token = await user.getIdToken();
    const response = await fetch('/api/admin/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return false;
    const data = await response.json();
    return data?.isAdmin === true;
  } catch {
    return false;
  }
}

export async function adminResetPlayerProfile(
  freshProfile: PlayerProfileDoc,
  adminVerified: boolean
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !adminVerified) {
    throw new Error('Verified admin account required for QA profile reset.');
  }
  const path = `playerProfiles/${user.uid}`;
  // The one deliberate exception in spirit - it writes a fresh profile on purpose - but it still
  // waits for a server-confirmed read, so "every write path passes the gate" stays true.
  if (!isAccountReadConfirmed(accountReadKey('playerProfiles', user.uid))) throw new UnconfirmedProfileWriteError();
  try {
    await deleteDoc(doc(db, 'playerProfiles', user.uid));
    await setDoc(doc(db, 'playerProfiles', user.uid), sanitizePlayerProfile(freshProfile, user));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function recordRunHistory(
  run: Omit<RunHistoryDoc, 'id' | 'ownerId' | 'createdAt'>
): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required before recording mission log.');
  }
  const validHeroSet = new Set<string>([...VALID_HERO_IDS, 'arthur', 'lyra', 'magnus', 'selene']);
  const validWeaponSet = new Set<string>([...VALID_WEAPON_IDS, 'bow_royal', 'xbow_rapid', 'warbow_tri', 'ballista_dragon']);
  const mode = run.mode === 'endless' ? 'endless' : 'campaign';
  const payload: Omit<RunHistoryDoc, 'id'> = {
    ownerId: user.uid,
    ...(run.gameId ? { gameId: run.gameId } : {}),
    stageNumber: clampInt(run.stageNumber, 1, mode === 'campaign' ? 30 : 9999, 1),
    mode,
    heroId: validHeroSet.has(run.heroId) ? run.heroId : 'marcus',
    weaponId: validWeaponSet.has(run.weaponId) ? run.weaponId : 'ar_m4',
    kills: clampInt(run.kills, 0, 50000, 0),
    starsEarned: clampInt(run.starsEarned, 0, 5, 0),
    goldEarned: clampInt(run.goldEarned, 0, 50000, 0),
    victory: Boolean(run.victory),
    createdAt: new Date().toISOString(),
  };
  try {
    await addDoc(collection(db, 'runHistory'), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'runHistory');
  }
}

// ---------------------------------------------------------------------------
// Telemetry: live presence + crash reporting
// ---------------------------------------------------------------------------

const SESSION_ID: string = (() => {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    /* ignore */
  }
  return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
})();

export function sendPresencePing(opts: {
  gameId?: 'platform' | 'last-stand' | 'crownfall' | 'hero-tower-math' | 'crowd-clash' | 'pull-the-pin' | 'bridge-sniper';
  mode: 'lobby' | 'campaign' | 'endless' | 'run' | 'puzzle' | 'map';
  stage: number;
}): void {
  try {
    const body = JSON.stringify({
      sessionId: SESSION_ID,
      platform: detectPlatform(),
      gameId: opts.gameId || 'platform',
      mode: opts.mode,
      stage: clampInt(opts.stage, 0, 999, 0),
      signedIn: !!auth.currentUser,
    });
    fetch('/api/telemetry/ping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* never let telemetry break the game */
  }
}

let crashCount = 0;
let lastCrashMsg = '';
let lastCrashAt = 0;

export async function reportCrash(input: {
  message: string;
  stack?: string;
  context: string;
  gameId?: string;
  stage?: number;
  force?: boolean;
}): Promise<void> {
  try {
    const message = String(input.message || 'Unknown error').slice(0, 500) || 'Unknown error';
    const now = Date.now();
    if (!input.force) {
      if (crashCount >= 5) return;
      if (message === lastCrashMsg && now - lastCrashAt < 10000) return;
    }
    crashCount += 1;
    lastCrashMsg = message;
    lastCrashAt = now;

    const user = auth.currentUser;
    const validGames = ['platform', 'last-stand', 'crownfall', 'hero-tower-math', 'crowd-clash', 'pull-the-pin', 'bridge-sniper'];
    const gameId = input.gameId && validGames.includes(input.gameId) ? input.gameId : undefined;
    const payload = {
      message,
      stack: String(input.stack || '').slice(0, 2000),
      context: (String(input.context || 'unknown').slice(0, 120) || 'unknown'),
      platform: detectPlatform(),
      stage: clampInt(input.stage ?? 0, 0, 30, 0),
      appVersion: APP_VERSION,
      breadcrumbs: getBreadcrumbsText(),
      ...(gameId ? { gameId } : {}),
      signedIn: !!user,
    };

    fetch('/api/telemetry/crash', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => undefined);

    if (user) {
      const { signedIn: _s, ...rest } = payload;
      void _s;
      const docData: Omit<CrashLogDoc, 'id' | 'source'> = {
        ownerId: user.uid,
        displayName: ((user.displayName || 'Commander').trim() || 'Commander').slice(0, 100),
        ...rest,
        createdAt: new Date().toISOString(),
      };
      await addDoc(collection(db, 'crashLogs'), docData).catch((e) => {
        console.warn('Crash log write skipped:', e);
      });
    }
  } catch {
    /* swallow */
  }
}

/**
 * The summary endpoint returns guest crash/bug detail only to the verified admin,
 * so the dashboard proves who it is with the Firebase ID token. A signed-out or
 * non-admin caller gets the aggregate counts and no detail.
 */
async function telemetryAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) return {};
  try {
    const idToken = await user.getIdToken();
    return idToken ? { Authorization: `Bearer ${idToken}` } : {};
  } catch {
    return {};
  }
}

export async function fetchAdminDashboardData(): Promise<AdminDashboardData> {
  const emptyLive: LiveTelemetrySummary = {
    liveNow: 0,
    liveInCombat: 0,
    liveSignedIn: 0,
    liveGuests: 0,
    platforms: { ios: 0, android: 0, desktop: 0 },
    guestCrashes: [],
  };

  const [playersSnap, runsSnap, crashSnap, bugsSnap, platSnap, cfSnap, htSnap, ccSnap, ptpSnap, bsSnap, live] = await Promise.all([
    getDocs(query(collection(db, 'playerProfiles'), limit(500))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'playerProfiles')
    ),
    getDocs(query(collection(db, 'runHistory'), orderBy('createdAt', 'desc'), limit(50))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'runHistory')
    ),
    getDocs(query(collection(db, 'crashLogs'), orderBy('createdAt', 'desc'), limit(50))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'crashLogs')
    ),
    getDocs(query(collection(db, 'bugReports'), orderBy('createdAt', 'desc'), limit(50))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'bugReports')
    ),
    getDocs(query(collection(db, 'platformProfiles'), limit(500))).catch(() => null),
    getDocs(query(collection(db, 'crownfallProfiles'), limit(500))).catch(() => null),
    getDocs(query(collection(db, 'heroTowerProfiles'), limit(500))).catch(() => null),
    getDocs(query(collection(db, 'crowdClashProfiles'), limit(500))).catch(() => null),
    getDocs(query(collection(db, 'pullThePinProfiles'), limit(500))).catch(() => null),
    getDocs(query(collection(db, 'bridgeSniperProfiles'), limit(500))).catch(() => null),
    fetch('/api/telemetry/summary', { cache: 'no-store', headers: await telemetryAuthHeaders() })
      .then((r) => (r.ok ? (r.json() as Promise<LiveTelemetrySummary>) : emptyLive))
      .catch(() => emptyLive),
  ]);

  const players = playersSnap.docs
    .map((d) => d.data() as PlayerProfileDoc)
    .sort((a, b) => (b.lastActiveAt || b.updatedAt || '').localeCompare(a.lastActiveAt || a.updatedAt || ''));

  const gamePlayerCounts = {
    platform: platSnap ? platSnap.size : 0,
    lastStand: players.length,
    crownfall: cfSnap ? cfSnap.size : 0,
    heroTower: htSnap ? htSnap.size : 0,
    crowdClash: ccSnap ? ccSnap.size : 0,
    pullThePin: ptpSnap ? ptpSnap.size : 0,
    bridgeSniper: bsSnap ? bsSnap.size : 0,
  };

  const runs: RunHistoryDoc[] = runsSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<RunHistoryDoc, 'id'>),
  }));

  const fsCrashes: CrashLogDoc[] = crashSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<CrashLogDoc, 'id'>),
    source: 'firestore',
  }));
  const guestCrashes: CrashLogDoc[] = (live.guestCrashes || []).map((g) => ({
    ...g,
    ownerId: 'guest',
    displayName: 'Guest',
    source: 'guest',
  }));
  const crashes = [...fsCrashes, ...guestCrashes].sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );

  const fsBugs: BugReportDoc[] = bugsSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<BugReportDoc, 'id'>),
    source: 'firestore',
  }));
  const guestBugs: BugReportDoc[] = (live.guestBugs || []).map((g) => ({
    ...g,
    heroId: g.heroId || 'none',
    weaponId: g.weaponId || 'none',
    ownerId: 'guest',
    displayName: 'Guest',
    source: 'guest',
  }));
  const bugs = [...fsBugs, ...guestBugs].sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );

  return { players, gamePlayerCounts, runs, crashes, bugs, live: { ...emptyLive, ...live }, fetchedAt: new Date().toISOString() };
}

export async function submitBugReport(input: {
  gameId?: 'platform' | 'last-stand' | 'crownfall' | 'hero-tower-math' | 'crowd-clash' | 'pull-the-pin' | 'bridge-sniper';
  category: BugCategory;
  severity: BugSeverity;
  description: string;
  stage: number;
  heroId?: string;
  weaponId?: string;
}): Promise<void> {
  const user = auth.currentUser;
  const description = input.description.trim().slice(0, 600);
  if (description.length < 3) throw new Error('Description is too short.');
  const validH = new Set(['marcus', 'elena', 'tarek', 'sara', 'arthur', 'lyra', 'magnus', 'selene']);
  const validW = new Set(['ar_m4', 'smg_mp5', 'sg_m870', 'sr_m24', 'bow_royal', 'xbow_rapid', 'warbow_tri', 'ballista_dragon']);
  const base = {
    ...(input.gameId ? { gameId: input.gameId } : {}),
    category: input.category,
    severity: input.severity,
    description,
    status: 'open' as BugStatus,
    platform: detectPlatform(),
    stage: clampInt(input.stage, 0, 30, 0),
    heroId: input.heroId && validH.has(input.heroId) ? input.heroId : 'marcus',
    weaponId: input.weaponId && validW.has(input.weaponId) ? input.weaponId : 'ar_m4',
    appVersion: APP_VERSION,
    breadcrumbs: getBreadcrumbsText(),
    viewport: getViewportLabel(),
  };

  fetch('/api/telemetry/bug', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...base, signedIn: !!user }),
    keepalive: true,
  }).catch(() => undefined);

  if (user) {
    const docData: Omit<BugReportDoc, 'id' | 'source'> = {
      ownerId: user.uid,
      displayName: ((user.displayName || 'Commander').trim() || 'Commander').slice(0, 100),
      ...base,
      createdAt: new Date().toISOString(),
    };
    await addDoc(collection(db, 'bugReports'), docData);
  }
}

export async function updateBugReportStatus(id: string, status: BugStatus): Promise<void> {
  try {
    await updateDoc(doc(db, 'bugReports', id), {
      status,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `bugReports/${id}`);
  }
}

export async function deleteBugReport(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'bugReports', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `bugReports/${id}`);
  }
}

// The warm read fired when the game opens and the read the modal does are the same read. Sharing it
// means a player who taps the trophy while it is still in flight waits for one read, not two.
const leaderboardReads = createReadCache<LeaderboardEntryDoc[]>(30_000);

export async function syncLeaderboardEntry(profile: PlayerProfileDoc): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const validHeroSet = new Set<string>(VALID_HERO_IDS);
  const rawName = (profile.displayName || user.displayName || 'Commander').trim();
  const entry: LeaderboardEntryDoc = {
    ownerId: user.uid,
    displayName: (rawName || 'Commander').slice(0, 40),
    endlessBestWave: clampInt(profile.endlessBestWave, 0, 9999, 0),
    totalStars: clampInt(profile.totalStars, 0, 75, 0),
    totalKills: clampInt(profile.totalKills, 0, 99999999, 0),
    highestStage: clampInt(profile.highestStage, 1, 15, 1),
    selectedHeroId: validHeroSet.has(profile.selectedHeroId) ? profile.selectedHeroId : 'marcus',
    updatedAt: new Date().toISOString(),
  };
  await setDoc(doc(db, 'leaderboard', user.uid), entry)
    .then(() => {
      // The player's own row just changed, so a shared read is now stale for them: a run that ends
      // inside the window would otherwise open the board on the score it had before that run.
      leaderboardReads.clear();
    })
    .catch((e) => {
      console.warn('Leaderboard sync skipped:', e);
    });
}

export async function fetchLeaderboard(
  sortBy: 'endlessBestWave' | 'totalStars' = 'endlessBestWave',
  options: { fresh?: boolean } = {}
): Promise<LeaderboardEntryDoc[]> {
  if (options.fresh) leaderboardReads.clear(sortBy);
  try {
    return await leaderboardReads.read(
      sortBy,
      async () => {
        const q = query(collection(db, 'leaderboard'), orderBy(sortBy, 'desc'), limit(20));
        const snap = await getDocs(q);
        const rows = snap.docs.map((d) => d.data() as LeaderboardEntryDoc);
        // Keep what the player last saw: on a cold session the panel draws this on its first frame
        // while the live read is still opening the channel.
        writeLeaderboardSnapshot(sortBy, rows);
        return rows;
      },
      Date.now()
    );
  } catch (err) {
    console.warn('Leaderboard fetch failed:', err);
    return [];
  }
}

/** What the panel can draw before the network answers. Never a source of truth. */
export function getLeaderboardSnapshot(
  sortBy: 'endlessBestWave' | 'totalStars' = 'endlessBestWave'
): LeaderboardSnapshot<LeaderboardEntryDoc> | null {
  return readLeaderboardSnapshot<LeaderboardEntryDoc>(sortBy);
}

let leaderboardPrewarm: Promise<void> | null = null;

/**
 * Start the first leaderboard read before anyone taps the trophy.
 *
 * The cold path is dominated by the Firestore channel being built inside the tap (4.4 to 15.5s on
 * the shipped build, against 7 to 9ms once warm). This fires the same `fetchLeaderboard` the panel
 * calls, so the panel joins the in-flight read through the shared read cache instead of starting a
 * second one. Idempotent: one warm-up per session, and a failure is dropped so a later tap retries.
 */
export function prewarmLeaderboard(): Promise<void> {
  if (leaderboardPrewarm) return leaderboardPrewarm;
  leaderboardPrewarm = Promise.all([fetchLeaderboard('endlessBestWave'), fetchLeaderboard('totalStars')])
    .then(() => undefined)
    .catch(() => {
      leaderboardPrewarm = null;
    });
  return leaderboardPrewarm;
}

export async function deleteCrashLog(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'crashLogs', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `crashLogs/${id}`);
  }
}

// ---------------------------------------------------------------------------
// AdGames Unified Platform Profile + Crownfall Per-Game Cloud Sync
// ---------------------------------------------------------------------------

const VALID_CF_HERO_IDS = ['arthur', 'lyra', 'magnus', 'selene'] as const;
const VALID_CF_WEAPON_IDS = ['bow_royal', 'xbow_rapid', 'warbow_tri', 'ballista_dragon'] as const;
const VALID_CF_MISSION_IDS = new Set([
  'cf_kills_25', 'cf_stage_1', 'cf_upgrade_1', 'cf_towers_4', 'cf_kills_100',
  'cf_endless_2', 'cf_stage_3', 'cf_stars_6', 'cf_unlock_1', 'cf_kills_300',
]);

export function subscribeToPlatformProfile(
  uid: string,
  onData: (profile: PlatformProfileDoc | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'platformProfiles', uid),
    { includeMetadataChanges: true },
    (snap) => {
      noteServerRead('platformProfiles', uid, snap);
      return onData(snap.exists() ? (snap.data() as PlatformProfileDoc) : null),
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, `platformProfiles/${uid}`);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function savePlatformProfile(profile: PlatformProfileDoc): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  if (!isAccountReadConfirmed(accountReadKey('platformProfiles', user.uid))) throw new UnconfirmedProfileWriteError();
  const nowIso = new Date().toISOString();
  const rawName = (profile.displayName || user.displayName || 'Commander').trim();
  const validGames = new Set(['last-stand', 'crownfall', 'hero-tower-math', 'crowd-clash', 'pull-the-pin', 'bridge-sniper']);
  const payload: PlatformProfileDoc = {
    ownerId: user.uid,
    displayName: (rawName || 'Commander').slice(0, 40),
    platformXp: clampInt(profile.platformXp, 0, 9999999, 0),
    platformLevel: clampInt(profile.platformLevel, 1, 100, 1),
    totalRunsPlayed: clampInt(profile.totalRunsPlayed, 0, 999999, 0),
    gamesPlayed: Array.from(
      new Set((Array.isArray(profile.gamesPlayed) ? profile.gamesPlayed : []).filter((g) => validGames.has(String(g))))
    ).slice(0, 10),
    dailyStreak: clampInt(profile.dailyStreak, 0, 7, 0),
    ...(isDateKey(profile.lastDailyClaimDate) ? { lastDailyClaimDate: profile.lastDailyClaimDate } : {}),
    avatarColor: String(profile.avatarColor || '#38bdf8').slice(0, 16),
    platform: detectPlatform(),
    createdAt: isIsoString(profile.createdAt) ? profile.createdAt : nowIso,
    lastActiveAt: nowIso,
    updatedAt: nowIso,
  };
  await setDoc(doc(db, 'platformProfiles', user.uid), payload).catch((e) => {
    console.warn('Platform profile save skipped:', e);
  });
}

export function subscribeToHeroTowerProfile(
  uid: string,
  onData: (profile: HeroTowerProfileDoc | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'heroTowerProfiles', uid),
    { includeMetadataChanges: true },
    (snap) => {
      noteServerRead('heroTowerProfiles', uid, snap);
      return onData(snap.exists() ? (snap.data() as HeroTowerProfileDoc) : null),
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, `heroTowerProfiles/${uid}`);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function saveHeroTowerProfile(profile: HeroTowerProfileDoc): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  if (!isAccountReadConfirmed(accountReadKey('heroTowerProfiles', user.uid))) throw new UnconfirmedProfileWriteError();
  const nowIso = new Date().toISOString();
  const rawName = (profile.displayName || user.displayName || 'Player').trim();
  const stageStars = Object.fromEntries(
    Object.entries(profile.stageStars || {})
      .filter(([key]) => /^s([1-9]|[12][0-9]|30)$/.test(key))
      .map(([key, value]) => [key, clampInt(value, 0, 3, 0)])
  );
  const payload: HeroTowerProfileDoc = {
    ownerId: user.uid,
    displayName: (rawName || 'Player').slice(0, 50),
    highestStage: clampInt(profile.highestStage, 1, 30, 1),
    totalStars: clampInt(profile.totalStars, 0, 90, 0),
    coins: clampInt(profile.coins, 0, 9999999, 0),
    stageStars,
    upgrades: {
      power: clampInt(profile.upgrades?.power, 0, 5, 0),
      shield: clampInt(profile.upgrades?.shield, 0, 5, 0),
      bonus: clampInt(profile.upgrades?.bonus, 0, 5, 0),
      ...(profile.upgrades?.critChance !== undefined
        ? { critChance: clampInt(profile.upgrades.critChance, 0, 5, 0) }
        : {}),
      ...(profile.upgrades?.attackSpeed !== undefined
        ? { attackSpeed: clampInt(profile.upgrades.attackSpeed, 0, 5, 0) }
        : {}),
    },
    dailyDate: /^20[23]\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(profile.dailyDate || '') ? profile.dailyDate : nowIso.slice(0, 10),
    dailyFloorsCleared: clampInt(profile.dailyFloorsCleared, 0, 1000, 0),
    dailyPositiveGates: clampInt(profile.dailyPositiveGates, 0, 10000, 0),
    dailyBosses: clampInt(profile.dailyBosses, 0, 1000, 0),
    dailyClaimed: Array.from(new Set((profile.dailyClaimed || []).filter(id => ['floor_1', 'gates_5', 'boss_1'].includes(id)))).slice(0, 3),
    createdAt: isIsoString(profile.createdAt) ? profile.createdAt : nowIso,
    updatedAt: nowIso,
  };
  try {
    await setDoc(doc(db, 'heroTowerProfiles', user.uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `heroTowerProfiles/${user.uid}`);
  }
}

export async function fetchHeroTowerLeaderboard(sortBy: 'highestStage' | 'totalStars'): Promise<HeroTowerLeaderboardEntryDoc[]> {
  try {
    const q = query(collection(db, 'heroTowerLeaderboard'), orderBy(sortBy, 'desc'), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as HeroTowerLeaderboardEntryDoc);
  } catch (err) {
    console.warn('Hero Tower leaderboard fetch skipped:', err);
    return [];
  }
}

export async function syncHeroTowerLeaderboard(profile: HeroTowerProfileDoc): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const payload: HeroTowerLeaderboardEntryDoc = {
    ownerId: user.uid,
    displayName: (profile.displayName || user.displayName || 'Player').slice(0, 50),
    highestStage: clampInt(profile.highestStage, 1, 30, 1),
    totalStars: clampInt(profile.totalStars, 0, 90, 0),
    updatedAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'heroTowerLeaderboard', user.uid), payload);
  } catch (err) {
    console.warn('Hero Tower leaderboard sync skipped:', err);
  }
}

export function subscribeToCrownfallProfile(
  uid: string,
  onData: (profile: CrownfallProfileDoc | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'crownfallProfiles', uid),
    { includeMetadataChanges: true },
    (snap) => {
      noteServerRead('crownfallProfiles', uid, snap);
      return {
      if (snap.exists()) {
        const data = snap.data() as CrownfallProfileDoc;
        onData({
          ...data,
          claimedMissions: Array.isArray(data.claimedMissions) ? data.claimedMissions : [],
          bestTowersBuilt: typeof data.bestTowersBuilt === 'number' ? data.bestTowersBuilt : 0,
        });
      } else {
        onData(null);
      }
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, `crownfallProfiles/${uid}`);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

function sanitizeCrownfallProfile(profile: CrownfallProfileDoc, user: User): CrownfallProfileDoc {
  const validHeroSet = new Set<string>(VALID_CF_HERO_IDS);
  const validWeaponSet = new Set<string>(VALID_CF_WEAPON_IDS);
  const selectedHeroId: CfHeroId = validHeroSet.has(profile.selectedHeroId) ? profile.selectedHeroId : 'arthur';
  const selectedWeaponId: CfWeaponId = validWeaponSet.has(profile.selectedWeaponId) ? profile.selectedWeaponId : 'bow_royal';
  const unlockedHeroes = Array.from(new Set(['arthur', selectedHeroId, ...(Array.isArray(profile.unlockedHeroes) ? profile.unlockedHeroes : [])])).filter((id) => validHeroSet.has(id));
  const unlockedWeapons = Array.from(new Set(['bow_royal', selectedWeaponId, ...(Array.isArray(profile.unlockedWeapons) ? profile.unlockedWeapons : [])])).filter((id) => validWeaponSet.has(id));
  const heroLevels: Record<string, number> = {};
  for (const hId of VALID_CF_HERO_IDS) heroLevels[hId] = clampInt(profile.heroLevels?.[hId], 1, 20, 1);
  const weaponLevels: Record<string, number> = {};
  for (const wId of VALID_CF_WEAPON_IDS) weaponLevels[wId] = clampInt(profile.weaponLevels?.[wId], 1, 20, 1);
  const stageStars: Record<string, number> = {};
  if (profile.stageStars && typeof profile.stageStars === 'object') {
    for (let st = 1; st <= 15; st++) {
      const k = `s${st}`;
      if (k in profile.stageStars) {
        const stars = clampInt(profile.stageStars[k], 0, 5, 0);
        if (stars > 0) stageStars[k] = stars;
      }
    }
  }
  const claimedMissions = Array.from(new Set((Array.isArray(profile.claimedMissions) ? profile.claimedMissions : []).filter((id) => VALID_CF_MISSION_IDS.has(id)))).slice(0, 10);
  const rawName = (profile.displayName || user.displayName || 'King').trim();
  const nowIso = new Date().toISOString();
  return {
    ownerId: user.uid,
    displayName: (rawName || 'King').slice(0, 40),
    gold: clampInt(profile.gold, 0, 9999999, 100),
    highestStage: clampInt(profile.highestStage, 1, 15, 1),
    totalStars: clampInt(profile.totalStars, 0, 75, 0),
    totalKills: clampInt(profile.totalKills, 0, 99999999, 0),
    endlessBestWave: clampInt(profile.endlessBestWave, 0, 9999, 0),
    selectedHeroId,
    selectedWeaponId,
    unlockedHeroes,
    unlockedWeapons,
    heroLevels,
    weaponLevels,
    ...(profile.attachmentLevels && typeof profile.attachmentLevels === 'object'
      ? {
          attachmentLevels: {
            magazine: clampInt(profile.attachmentLevels.magazine, 0, 3, 0),
            tactical: clampInt(profile.attachmentLevels.tactical, 0, 3, 0),
          },
        }
      : {}),
    stageStars,
    battlePassXp: clampInt(profile.battlePassXp, 0, 999999, 0),
    battlePassClaimedTier: clampInt(profile.battlePassClaimedTier, 0, 10, 0),
    claimedMissions,
    bestTowersBuilt: clampInt(profile.bestTowersBuilt, 0, 20, 0),
    platform: detectPlatform(),
    createdAt: isIsoString(profile.createdAt) ? profile.createdAt : nowIso,
    lastActiveAt: nowIso,
    ...(isDateKey(profile.dailyDate) ? { dailyDate: profile.dailyDate } : {}),
    dailyKills: clampInt(profile.dailyKills, 0, 100000, 0),
    dailyRuns: clampInt(profile.dailyRuns, 0, 1000, 0),
    dailyBossKills: clampInt(profile.dailyBossKills, 0, 1000, 0),
    dailyClaimedIds: Array.from(new Set((Array.isArray(profile.dailyClaimedIds) ? profile.dailyClaimedIds : []).filter((id) => VALID_DAILY_IDS.has(id)))).slice(0, 3),
    updatedAt: nowIso,
  };
}

export async function saveCrownfallProfile(profile: CrownfallProfileDoc): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  if (!isAccountReadConfirmed(accountReadKey('crownfallProfiles', user.uid))) throw new UnconfirmedProfileWriteError();
  const payload = sanitizeCrownfallProfile(profile, user);
  try {
    await setDoc(doc(db, 'crownfallProfiles', user.uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `crownfallProfiles/${user.uid}`);
  }
}

export async function syncCrownfallLeaderboard(profile: CrownfallProfileDoc): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const validHeroSet = new Set<string>(VALID_CF_HERO_IDS);
  const rawName = (profile.displayName || user.displayName || 'King').trim();
  const entry: LeaderboardEntryDoc = {
    ownerId: user.uid,
    displayName: (rawName || 'King').slice(0, 40),
    endlessBestWave: clampInt(profile.endlessBestWave, 0, 9999, 0),
    totalStars: clampInt(profile.totalStars, 0, 75, 0),
    totalKills: clampInt(profile.totalKills, 0, 99999999, 0),
    highestStage: clampInt(profile.highestStage, 1, 15, 1),
    selectedHeroId: validHeroSet.has(profile.selectedHeroId) ? profile.selectedHeroId : 'arthur',
    updatedAt: new Date().toISOString(),
  };
  await setDoc(doc(db, 'crownfallLeaderboard', user.uid), entry).catch((e) => {
    console.warn('Crownfall leaderboard sync skipped:', e);
  });
}

export async function fetchCrownfallLeaderboard(
  sortBy: 'endlessBestWave' | 'totalStars' = 'endlessBestWave'
): Promise<LeaderboardEntryDoc[]> {
  try {
    const q = query(collection(db, 'crownfallLeaderboard'), orderBy(sortBy, 'desc'), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as LeaderboardEntryDoc);
  } catch (err) {
    console.warn('Crownfall leaderboard fetch failed:', err);
    return [];
  }
}

// ---------------------------------------------------------------------------
// Generic Cloud Save + Leaderboard helpers for Casual 3D Games
// ---------------------------------------------------------------------------
export interface CasualGameProfileDoc {
  ownerId: string;
  displayName: string;
  highestStage: number;
  totalStars: number;
  coins: number;
  stageStars: Record<string, number>;
  createdAt: string;
  updatedAt: string;
}

export interface CrowdClashProfileDoc extends CasualGameProfileDoc {
  upgrades: { startArmy: number; gateBonus: number; coinBoost: number };
}

export interface CasualLeaderboardEntryDoc {
  ownerId: string;
  displayName: string;
  highestStage: number;
  totalStars: number;
  updatedAt: string;
}

export function subscribeToCasualProfile<T extends CasualGameProfileDoc>(
  collectionName: 'crowdClashProfiles' | 'pullThePinProfiles' | 'bridgeSniperProfiles',
  uid: string,
  onData: (profile: T | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, collectionName, uid),
    { includeMetadataChanges: true },
    (snap) => {
      noteServerRead(collectionName, uid, snap);
      onData(snap.exists() ? (snap.data() as T) : null);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, `${collectionName}/${uid}`);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

async function saveCasualProfileBase(
  collectionName: 'crowdClashProfiles' | 'pullThePinProfiles' | 'bridgeSniperProfiles',
  maxStage: number,
  profile: CasualGameProfileDoc,
  extra?: Record<string, unknown>
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  if (!isAccountReadConfirmed(accountReadKey(collectionName, user.uid))) throw new UnconfirmedProfileWriteError();
  const nowIso = new Date().toISOString();
  const rawName = (profile.displayName || user.displayName || 'Player').trim();
  const stageStars: Record<string, number> = {};
  for (const [k, v] of Object.entries(profile.stageStars || {})) {
    const match = /^s([1-9][0-9]?)$/.exec(k);
    if (!match) continue;
    const n = Number(match[1]);
    if (n >= 1 && n <= maxStage) stageStars[k] = clampInt(v, 0, 3, 0);
  }
  const payload = {
    ownerId: user.uid,
    displayName: (rawName || 'Player').slice(0, 50),
    highestStage: clampInt(profile.highestStage, 1, maxStage, 1),
    totalStars: clampInt(profile.totalStars, 0, maxStage * 3, 0),
    coins: clampInt(profile.coins, 0, 9999999, 0),
    stageStars,
    ...(extra || {}),
    createdAt: isIsoString(profile.createdAt) ? profile.createdAt : nowIso,
    updatedAt: nowIso,
  };
  await setDoc(doc(db, collectionName, user.uid), payload).catch((err) => {
    console.warn(`${collectionName} save skipped:`, err);
  });
}

async function syncCasualLeaderboardBase(
  collectionName: 'crowdClashLeaderboard' | 'pullThePinLeaderboard' | 'bridgeSniperLeaderboard',
  maxStage: number,
  profile: CasualGameProfileDoc
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const rawName = (profile.displayName || user.displayName || 'Player').trim();
  const entry: CasualLeaderboardEntryDoc = {
    ownerId: user.uid,
    displayName: (rawName || 'Player').slice(0, 50),
    highestStage: clampInt(profile.highestStage, 1, maxStage, 1),
    totalStars: clampInt(profile.totalStars, 0, maxStage * 3, 0),
    updatedAt: new Date().toISOString(),
  };
  await setDoc(doc(db, collectionName, user.uid), entry).catch((err) => {
    console.warn(`${collectionName} sync skipped:`, err);
  });
}

export async function fetchCasualLeaderboard(
  collectionName: 'crowdClashLeaderboard' | 'pullThePinLeaderboard' | 'bridgeSniperLeaderboard',
  sortBy: 'highestStage' | 'totalStars' = 'highestStage'
): Promise<CasualLeaderboardEntryDoc[]> {
  try {
    const q = query(collection(db, collectionName), orderBy(sortBy, 'desc'), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CasualLeaderboardEntryDoc);
  } catch (err) {
    console.warn(`${collectionName} fetch skipped:`, err);
    return [];
  }
}

export const subscribeToCrowdClashProfile = (
  uid: string,
  onData: (p: CrowdClashProfileDoc | null) => void,
  onError?: (e: Error) => void
) => subscribeToCasualProfile<CrowdClashProfileDoc>('crowdClashProfiles', uid, onData, onError);

export const saveCrowdClashProfile = (profile: CrowdClashProfileDoc) =>
  saveCasualProfileBase('crowdClashProfiles', 10, profile, {
    upgrades: {
      startArmy: clampInt(profile.upgrades?.startArmy, 0, 10, 0),
      gateBonus: clampInt(profile.upgrades?.gateBonus, 0, 10, 0),
      coinBoost: clampInt(profile.upgrades?.coinBoost, 0, 10, 0),
    },
  });

export const syncCrowdClashLeaderboard = (profile: CrowdClashProfileDoc) =>
  syncCasualLeaderboardBase('crowdClashLeaderboard', 10, profile);

export const fetchCrowdClashLeaderboard = (sortBy: 'highestStage' | 'totalStars' = 'highestStage') =>
  fetchCasualLeaderboard('crowdClashLeaderboard', sortBy);

export const subscribeToPullThePinProfile = (
  uid: string,
  onData: (p: CasualGameProfileDoc | null) => void,
  onError?: (e: Error) => void
) => subscribeToCasualProfile<CasualGameProfileDoc>('pullThePinProfiles', uid, onData, onError);

export const savePullThePinProfile = (profile: CasualGameProfileDoc) =>
  saveCasualProfileBase('pullThePinProfiles', 30, profile);

export const syncPullThePinLeaderboard = (profile: CasualGameProfileDoc) =>
  syncCasualLeaderboardBase('pullThePinLeaderboard', 30, profile);

export const fetchPullThePinLeaderboard = (sortBy: 'highestStage' | 'totalStars' = 'highestStage') =>
  fetchCasualLeaderboard('pullThePinLeaderboard', sortBy);

export const subscribeToBridgeSniperProfile = (
  uid: string,
  onData: (p: CasualGameProfileDoc | null) => void,
  onError?: (e: Error) => void
) => subscribeToCasualProfile<CasualGameProfileDoc>('bridgeSniperProfiles', uid, onData, onError);

export const saveBridgeSniperProfile = (profile: CasualGameProfileDoc) =>
  saveCasualProfileBase('bridgeSniperProfiles', 12, profile);

export const syncBridgeSniperLeaderboard = (profile: CasualGameProfileDoc) =>
  syncCasualLeaderboardBase('bridgeSniperLeaderboard', 12, profile);

export const fetchBridgeSniperLeaderboard = (sortBy: 'highestStage' | 'totalStars' = 'highestStage') =>
  fetchCasualLeaderboard('bridgeSniperLeaderboard', sortBy);

export { onAuthStateChanged, type User };
