import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadTsGraph } from './lib-load-ts.mjs';

// Load the real module graph, the same way the save tests do, so the flow under test is the one the
// screen imports and not a copy of it.
const { mod: flowModule } = await loadTsGraph('../src/game/armoryPurchaseFlow.ts');
const { mod: queueModule } = await loadTsGraph('../src/platform/saveQueue.ts');
const { requestAttachmentPurchase } = flowModule;
const { createSerialQueue } = queueModule;

const screen = await readFile(new URL('../src/games/last-stand/LastStandGame.tsx', import.meta.url), 'utf8');

function deps(overrides = {}) {
  const events = [];
  const state = {
    profile: { gold: 6000, attachmentLevels: { magazine: 0, tactical: 0 } },
    ref: { gold: 6000, attachmentLevels: { magazine: 0, tactical: 0 } },
    rendered: null,
    notices: [],
    purchased: 0,
    saves: [],
  };
  const d = {
    queue: createSerialQueue(),
    readProfile: () => state.ref,
    writeProfileRef: (p) => {
      events.push(['ref', p.gold, p.attachmentLevels.magazine]);
      state.ref = p;
    },
    applyProfile: (p) => {
      events.push(['apply', p.gold, p.attachmentLevels.magazine]);
      state.rendered = p;
    },
    waitForSaveIdle: async () => true,
    save: async (next) => {
      state.saves.push({ gold: next.gold, magazine: next.attachmentLevels.magazine });
      return true;
    },
    onNotice: (n) => {
      events.push(['notice', n]);
      state.notices.push(n);
    },
    onPurchased: () => {
      state.purchased += 1;
    },
    ...overrides,
  };
  return { d, state, events };
}

test('a purchase that saves moves the gold and the tier once', async () => {
  const { d, state } = deps();
  await requestAttachmentPurchase('magazine', d);
  assert.equal(state.saves.length, 1);
  assert.equal(state.saves[0].gold, 5700, 'the save carries the reduced gold');
  assert.equal(state.saves[0].magazine, 1, 'and the new tier');
  assert.equal(state.ref.gold, 5700);
  assert.equal(state.purchased, 1);
});

test('a save that fails gives the gold and the tier back, and says so', async () => {
  const { d, state, events } = deps({ save: async () => false });
  await requestAttachmentPurchase('magazine', d);
  assert.equal(state.ref.gold, 6000, 'the ref never keeps a purchase that did not save');
  assert.equal(state.ref.attachmentLevels.magazine, 0);
  assert.equal(state.rendered.gold, 6000, 'the screen is put back to the profile it came in with');
  assert.deepEqual(state.notices, ['save_failed']);
  assert.equal(state.purchased, 0, 'no purchase sound for a purchase that did not happen');
  const applied = events.filter((e) => e[0] === 'apply');
  assert.equal(applied.length, 1, 'exactly one rollback, not a rollback per step');
});

test('nothing is applied and no ref moves before the save settles', async () => {
  const { d, events } = deps({
    save: async () => {
      assert.deepEqual(events, [], 'the save runs before anything is written locally');
      return true;
    },
  });
  await requestAttachmentPurchase('magazine', d);
  assert.equal(events[0][0], 'ref', 'the ref moves only after the save returned');
});

test('a real writer that throws is a failed save, not a lost purchase', async () => {
  const { d, state } = deps({
    save: async () => {
      throw new DOMException('quota', 'QuotaExceededError');
    },
  });
  await requestAttachmentPurchase('magazine', d);
  assert.equal(state.ref.gold, 6000, 'a thrown write leaves the gold alone');
  assert.equal(state.rendered.gold, 6000, 'and the screen is put back');
  assert.deepEqual(state.notices, ['save_failed'], 'a throw is a failed save the player is told about');
  assert.equal(state.purchased, 0);
});

test('two taps in the same tick both land, and both are saved', async () => {
  const { d, state } = deps();
  await Promise.all([requestAttachmentPurchase('magazine', d), requestAttachmentPurchase('magazine', d)]);
  assert.equal(state.saves.length, 2);
  assert.equal(state.saves[0].magazine, 1);
  assert.equal(state.saves[1].magazine, 2, 'the second purchase reads the profile the first one saved');
  assert.equal(state.ref.attachmentLevels.magazine, 2);
});

test('a save already in flight refuses the tap instead of applying it locally', async () => {
  const { d, state } = deps({ waitForSaveIdle: async () => false });
  await requestAttachmentPurchase('magazine', d);
  assert.equal(state.saves.length, 0, 'no save, because there was no purchase');
  assert.equal(state.ref.gold, 6000);
  assert.deepEqual(state.notices, ['busy']);
});

test('the screen buys through this flow, not through its own copy of the order', () => {
  const handler = /const handleBuyAttachment = \(slot: AttachmentSlot\) => \{[\s\S]{0,900}requestAttachmentPurchase\(slot, \{/.exec(screen);
  assert.ok(handler, 'the handler has to call the tested flow');
  assert.match(screen, /onClick=\{\(\) => handleBuyAttachment\(slot\)\}/, 'the button has to call the handler');
  assert.match(screen, /queue: purchaseQueueRef\.current/, 'the flow has to run on the shared purchase queue');
  assert.match(screen, /writeProfileRef: \(next\) => \{/, 'and move the ref through the flow');
  assert.ok(!/purchaseAttachmentWithSave\(/.test(screen), 'the screen must not keep its own copy of the buy-then-save order');
});
