/**
 * The QA board's write path: the owner's votes and bug reports, into Firestore.
 *
 * Why the SDK comes from a CDN rather than the app's bundle: this page is served from `public/`, which
 * Vite copies byte for byte, so there is no bundler between it and the browser. Importing the app's own
 * `src/firebase.ts` would mean moving the page into the app's build and giving up the one property that
 * makes the board trustworthy - that it is a static file generated from the repo and read at page load.
 *
 * Every import of the SDK is dynamic and happens on the first write. A page that cannot reach the CDN
 * still renders the board and still says, in words, that the controls will not work. That is the whole
 * point: nothing here is allowed to fail quietly.
 */

const SDK_VERSION = '11.10.0';
const SDK_BASE = `https://www.gstatic.com/firebasejs/${SDK_VERSION}`;

/** Where the config comes from. Written next to the board by scripts/build-qa-board.mjs. */
const CONFIG_URL = './qa-firebase.json';

/**
 * One line of explanation the board can show when the controls are not usable.
 *
 * `permanent` means trying again will not help until somebody changes something, so the page stops
 * offering the controls instead of letting him tap five of them and watch five failures. The message is
 * written for him, not for us: it says what is wrong in plain Arabic and what he can do instead. It never
 * says "permission-denied", because he is not going to debug Firestore and he should not have to.
 */
export class FeedbackError extends Error {
  constructor(message, { permanent = false } = {}) {
    super(message);
    this.permanent = permanent;
  }
}

/** What he sees when the server is not ready to take a write yet. */
export const NOT_OPEN_YET =
  'الكتابة لسه مش متفتحة على السيرفر. محتاجة خطوة إعداد واحدة بتتعمل من الكمبيوتر مش من الموبايل، وهتتظبط قبل النشر. لحد ساعتها ابعت ملاحظتك في جروب pachat وهي هتوصل.';

/** What he sees when the page cannot load the tools it needs. */
export const TOOLS_UNAVAILABLE =
  'أداة الكتابة مش حملت على الصفحة دي (يمكن الشبكة). جرّب تحديث الصفحة، ولو فضلت كده ابعت ملاحظتك في جروب pachat.';

let sdkPromise = null;

function loadSdk() {
  if (!sdkPromise) {
    sdkPromise = Promise.all([
      import(`${SDK_BASE}/firebase-app.js`),
      import(`${SDK_BASE}/firebase-auth.js`),
      import(`${SDK_BASE}/firebase-firestore.js`),
    ]).catch((error) => {
      sdkPromise = null;
      throw new FeedbackError(TOOLS_UNAVAILABLE, { permanent: true });
    });
  }
  return sdkPromise;
}

let contextPromise = null;

async function context() {
  if (!contextPromise) {
    contextPromise = (async () => {
      const [config, [appMod, authMod, storeMod]] = await Promise.all([
        fetch(CONFIG_URL, { cache: 'no-store' }).then((r) => {
          if (!r.ok) throw new FeedbackError(TOOLS_UNAVAILABLE, { permanent: true });
          return r.json();
        }),
        loadSdk(),
      ]);
      const app = appMod.initializeApp(config);
      const auth = authMod.getAuth(app);
      const db = storeMod.getFirestore(app, config.firestoreDatabaseId);
      return { app, auth, db, authMod, storeMod };
    })().catch((error) => {
      contextPromise = null;
      throw error instanceof FeedbackError ? error : new FeedbackError(error?.message || String(error));
    });
  }
  return contextPromise;
}

/**
 * Who is signed in, without writing anything.
 *
 * The board and the game are the same origin, so Firebase Auth's own persistence already carries the
 * owner's session from the game to this page. When it does not - a different browser, or a session that
 * expired - this reports `signed-out` and the board offers a sign-in instead of a dead button.
 */
export async function getSession() {
  let ctx;
  try {
    ctx = await context();
  } catch (error) {
    return { state: 'unavailable', message: error.message };
  }
  const { auth, authMod } = ctx;
  const user = await new Promise((resolve) => {
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    // Firebase answers with null when nobody is signed in, but it answers asynchronously and on a slow
    // network it can take a moment; the timeout is only there so the page never hangs on it.
    const timer = setTimeout(() => done(auth.currentUser ?? null), 6000);
    authMod.onAuthStateChanged(auth, (u) => {
      clearTimeout(timer);
      done(u);
    });
  });
  if (!user) return { state: 'signed-out' };
  return { state: 'ready', uid: user.uid, email: user.email || '' };
}

/** Sign in on this page, using the same Google account the game uses. */
export async function signIn() {
  const ctx = await context();
  const { auth, authMod } = ctx;
  const provider = new authMod.GoogleAuthProvider();
  try {
    const result = await authMod.signInWithPopup(auth, provider);
    return { uid: result.user.uid, email: result.user.email || '' };
  } catch (error) {
    // A popup is blocked outright in some standalone/PWA contexts. The redirect flow works there, but
    // it leaves the page, so it is only used when the popup is what failed.
    const code = error?.code || '';
    if (/popup-blocked|popup-closed-by-user|cancelled-popup-request|operation-not-supported/i.test(code)) {
      await authMod.signInWithRedirect(auth, provider);
      throw new FeedbackError('بنحوّلك على جوجل عشان تسجّل الدخول…');
    }
    throw new FeedbackError(error?.message || String(error));
  }
}

function platform() {
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
}

/**
 * Write one piece of feedback.
 *
 * Resolves only when Firestore has accepted the document, and rejects with a message the board can put
 * on screen. There is no optimistic path: the board marks an item as sent because `addDoc` resolved,
 * not because a button was tapped.
 */
export async function submitFeedback(input) {
  const ctx = await context();
  const { db, storeMod, auth } = ctx;
  if (!auth.currentUser) throw new FeedbackError('محتاج تسجّل دخول الأول عشان اللي بتكتبه يتسجل باسمك.');

  const payload = {
    ownerId: auth.currentUser.uid,
    kind: input.kind,
    itemId: String(input.itemId || ''),
    itemTitle: String(input.itemTitle || ''),
    tab: String(input.tab || ''),
    status: 'new',
    createdAt: new Date().toISOString(),
    platform: platform(),
  };
  if (input.kind === 'vote') payload.vote = input.vote;
  if (input.kind === 'bug') payload.text = String(input.text || '');

  try {
    const created = await storeMod.addDoc(storeMod.collection(db, 'qaFeedback'), payload);
    return { id: created.id };
  } catch (error) {
    // permission-denied is the one failure worth naming: it means the rules for this collection have not
    // been published yet, and telling the owner that is more useful than the raw Firebase string.
    const code = error?.code || '';
    // permission-denied is the one failure worth naming, and the one worth giving up on: it means the
    // rules for this collection have not been published, and no amount of tapping will change that.
    if (/permission-denied/i.test(code)) throw new FeedbackError(NOT_OPEN_YET, { permanent: true });
    if (/unavailable|network-request-failed|deadline-exceeded/i.test(code)) {
      throw new FeedbackError('الشبكة مش وصلت للسيرفر. جرّب تاني بعد شوية.');
    }
    throw new FeedbackError(error?.message || String(error));
  }
}
