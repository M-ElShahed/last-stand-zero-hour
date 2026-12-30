# Save-path tests: what bites, and what only looks like it

Scope: `scripts/test-armory-attachments.mjs`, `scripts/test-guest-save.mjs`,
`scripts/test-profile-save.mjs`, and the modules they cover
(`src/platform/profileSave.ts`, `src/platform/guestStorage.ts`, `src/platform/saveQueue.ts`,
`src/game/armoryAttachments.ts`).

## The rule

A save test is real only when the failing writer is the test input.

A test that injects `() => false` proves the caller handles a false. It proves nothing about
whether a failed write ever produces one. The published Armory bug was exactly that shape: the
guest branch caught the `setItem` throw and returned success, so the rollback the PR promised
could not run for the only kind of player the build served, and the suite stayed green through it.

So: drive the real path against a writer that actually fails, and keep a mutation that re-breaks
the path so the test is known to fail on it.

## What is behaviourally covered

- `runProfileSave` - guest branch, cloud branch, the cache write ordering, and the run record
  failing without rolling back a save that landed.
- `createSerialQueue` - a task that throws does not close the queue for the rest of the session.
- `saveGuestProfile` - quota and blocked storage are failures with their own reason.
- `armoryAttachments` - the cost table, tier ordering, the cap, and two taps in one tick.

## The Armory screen: behaviour now, not just text

This used to be the gap. `handleBuyAttachment` was the only place that knew the order of
operations, so the only test available was a regular expression over the screen's source: that the
handler called `purchaseAttachmentWithSave`, that the button called the handler, that the button was
disabled while saving, and that the row was rendered in the Armory tab. A change that kept those
strings and broke what the screen did passed the suite.

As of `c773596` that order is `requestAttachmentPurchase` in `src/game/armoryPurchaseFlow.ts`, with
its dependencies passed in, and the screen builds them and does nothing else.
`scripts/test-armory-purchase-flow.mjs` (wired as `test:armory-purchase`, in `test:all`) drives the
real function with a writer that actually fails: the rollback, the one notice, the refusal to write
anything before the save returns, a throwing writer, two taps in one tick, and a tap during an
in-flight save.

What remains a text check in `scripts/test-armory-attachments.mjs` is delegation only: that the
handler calls the flow, on the shared queue, with the live ref and the persist call, and that the
screen does not keep a second copy of the order. That is the right thing for a text check to assert.

So: the screen is behaviourally covered for the purchase path. Anything the screen does outside that
path is still only checked by text, and should be treated that way.

## The mutations that must go red

Run each one alone on a working copy, then restore the file. All five fail at least one test on
the merged save path; if one of them goes green, the protection it stands for is gone.

| Mutation | Test that must fail |
| --- | --- |
| guest branch of `runProfileSave` returns `{ ok: true }` regardless of the guest result | a guest write that fails is a failed save with the storage reason |
| cloud branch returns `{ ok: true }` on a thrown write | a cloud write that fails is a failed save, through the real path |
| `cacheAccount()` called before the cloud write lands | the cache is written only after the account write lands |
| the `.catch` removed from the queue's task chain | a task that throws does not close the queue for the session |
| `saveGuestProfile` returns `{ ok: true }` from its catch | a full device is reported as a failure, not swallowed; blocked storage is a failure with its own reason |

## The gate runs these

All three suites are in `test:all` (61 suites at the time of writing). `test:all` runs in
`.github/workflows/platform-foundation.yml`, which has no path filter, so it runs on every pull
request to `main` and every push to `main`. `test:suite-coverage` fails if a `test:` script is not
wired into `test:all`, so a suite that CI would never run cannot sit in the repository quietly.

A test file on disk that no script runs is invisible to the gate. Check the wiring, not just the
count.

## The browser capture: seeding a funded guest

The CDP check of a real failed save needs a purchase to fail. A fresh profile starts with 100 gold
against a cheapest attachment tier of 300 (`ATTACHMENT_COSTS` is 300 / 700 / 1400), so the buy
button is disabled and there is nothing to make fail.

What does not work: entering the game and then reading `last_stand_guest_profile_v1`. On `b9fed52`
that key does not exist after first load or after entering the game - a fresh profile holds only
`ls-lang`, `ls-leaderboard-snapshot-v1` and `adgames_audio_prefs_v1`, and the gold stays at 100.
The key is written only after the first successful guest save, so there is nothing to read before
that. Three attempts failed on exactly this.

### The pattern, for any guest-state test

This is the general shape, not a recipe for this one key. A guest-state test needs three things:

1. **Stop the app from quietly becoming a non-guest.** Anonymous sign-in succeeds in a fresh
   browser, and once there is a user the app takes the cloud path and your local key is never read
   or written. Block `*firestore.googleapis.com*`, `*identitytoolkit.googleapis.com*` and
   `*securetoken.googleapis.com*` over CDP before the first navigation.
2. **Write the key before the game loads, not after.** These keys are written by a save, so a
   fresh profile has none of them. Reading first and seeding second only works after a save has
   already happened, which is not the state you want to test.
3. **A partial profile is legitimate.** The stored value is merged over `createInitial()`
   (`{ ...createInitial(), ...parsed }` in `src/shared/hooks/useGameProfileSync.ts`), so seed only
   the fields the test turns on and let the rest fill themselves in.

The next key will be different. The three steps will not be.

What works, repeatably:

1. Launch Chrome with a fresh `--user-data-dir`, and block `*firestore.googleapis.com*`,
   `*identitytoolkit.googleapis.com*` and `*securetoken.googleapis.com*` over CDP so the app stays a
   guest instead of signing in anonymously.
2. Before the game loads, write the key yourself:

   ```js
   localStorage.setItem('last_stand_guest_profile_v1', JSON.stringify({
     gold: 6000,
     attachmentLevels: { magazine: 0, tactical: 0 },
   }));
   ```

   The code merges the stored profile over the initial one
   (`{ ...createInitial(), ...parsed }` in `src/shared/hooks/useGameProfileSync.ts`), so the fields
   left out fill themselves in.
3. `Page.reload()`, enter the game, then replace `Storage.prototype.setItem` with a function that
   throws `new DOMException('quota', 'QuotaExceededError')` and press the `MAG` buy button.

Result on `main` `b9fed52`, 390x844: before the press, 6,000 gold and both buttons enabled at
`MAG 0->1` (300). After the press with the throwing writer, gold still 6,000, tier still 0, and a
visible notice, "The save failed - your gold and tier are unchanged." With `setItem` restored, a
second press took the gold to 5,700 and the button to `MAG 1->2` (700), and a reload kept 5,700 and
tier 1.

A capture that depends on a hand-edited profile is fine as a one-off and is not fine as a repeatable
gate. If a state has to be made by hand, say so on the pull request it is cited in. The seed above is
two lines of JSON and needs no hand-editing.

## Who produced which evidence

- `shihab` - the CDP captures on `13cba0a` and `6cbf1d5`, including the two-taps-in-one-tick run at
  6,000 gold and the first quota-throw rollback.
- `سيف-مراجعة` - the five mutations and the restored 28/28 run, the gate wiring check, and the CDP
  capture on `b9fed52` described above.
- `Zaki` - the review that sent the first version back, the cloud-branch mutation, and the
  reproduction of the guest-branch bug reaching the player.
- `سيف-تنفيذ` - the tests and the code under test.
