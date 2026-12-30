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

## What is not: the Armory screen

`LastStandGame.tsx` is checked by regular expressions over its source text
(`scripts/test-armory-attachments.mjs:13` reads the file, and the two screen tests at lines 111 and
130 assert on its text). They check that `handleBuyAttachment` calls `purchaseAttachmentWithSave`,
that the button calls the handler, that the button is disabled while saving, and that the row is
rendered in the Armory tab and not in Heroes.

That is a wiring check, not a behaviour check. A change that keeps those strings and breaks what
the screen does passes the suite. Do not describe the Armory screen as behaviourally covered until
a test drives the screen itself.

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

## The browser capture needs a funded profile

The CDP check of a real failed save needs a purchase to fail, and a fresh profile starts with 100
gold against a cheapest attachment tier of 300 (`ATTACHMENT_COSTS` is 300 / 700 / 1400). Clearing
`localStorage` and `firebaseLocalStorageDb` gives back a new profile at 100, and the build exposes
no debug hook to set gold.

A capture that depends on a hand-edited profile is fine as a one-off check and is not fine as a
repeatable gate. Whoever seeds the funded state should leave the seeding method here, and a capture
taken from a hand-made profile has to say so on the pull request it is cited in.
