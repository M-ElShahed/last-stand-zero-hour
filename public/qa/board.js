/**
 * The QA board: four tabs over docs/qa-board.json, plus the write path the owner asked for.
 *
 * Two kinds of control, both of which end in Firestore:
 *   - approve / reject on every item in the decisions tab, because that tab is the one waiting on him;
 *   - "بلّغ عن مشكلة" on any item, so a complaint lands as data instead of as a message somebody has to
 *     notice in a group chat.
 *
 * The rule this file is built around: a write either shows it landed or shows that it did not. Nothing
 * here marks an item as sent on the strength of a tap. `submitFeedback` resolving is the only thing
 * that produces "وصلت", and its rejection is printed on the item in the same place.
 */

export const STATE_LABELS = {
  live: 'لايف',
  merged: 'مستني النشر',
  review: 'مراجعة',
  planned: 'مسودة شغّالة',
  queued: 'في الكيو',
  waiting: 'مستني قرارك',
  // A decision the owner has answered. Added with the mini-boss curve, the first item to leave
  // `waiting`; without a label the board would print the raw state name at him.
  decided: 'اتقرر',
  rejected: 'مرفوض',
};

/**
 * What makes an element a tab. Not `[data-tab]`: every vote and report button carries that attribute too,
 * to say which tab its item is on, so matching on it turned each of those taps into a tab switch and
 * nothing was ever sent.
 */
export const TAB_SELECTOR = '[role="tab"]';

/**
 * Where the reader's ledger is read from. The reader commits it to `main`, not into a deploy, so the copy
 * beside this page would stay at whatever the last deploy shipped. The repo is public.
 */
export const LEDGER_URL =
  'https://raw.githubusercontent.com/M-ElShahed/last-stand-zero-hour/main/docs/qa-feedback-status.json';

/** The ledger is keyed by Firestore document id; the page needs it by board item, newest first. */
export function submissionsByItem(items) {
  const byItem = {};
  for (const [id, record] of Object.entries(items && typeof items === 'object' ? items : {})) {
    if (!record || !record.itemId) continue;
    (byItem[record.itemId] ||= []).push({ ...record, id });
  }
  for (const list of Object.values(byItem)) list.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  return byItem;
}

const VOTE_LABELS = { approve: 'موافق', reject: 'مرفوض' };

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

const ref = (id) => (/^\d+$/.test(String(id ?? '')) ? `<span class="ref">#${esc(id)}</span>` : '');

/**
 * One line per thing the owner already sent about this item.
 *
 * `outcome` is what the reader on the repo side has done with it: `new` is written but not yet picked up,
 * `raised` is a bug that became a GitHub issue, `applied` is a vote that changed the decision record.
 * A write the reader has not reached yet says so rather than looking finished.
 */
export function feedbackLine(record) {
  if (!record) return '';
  const when = record.at ? `<span class="at">${esc(String(record.at).slice(0, 16).replace('T', ' '))}</span>` : '';
  if (record.kind === 'vote') {
    const vote = VOTE_LABELS[record.vote] || record.vote || '';
    return record.outcome === 'applied'
      ? `<p class="mine ok">✓ تصويتك «${esc(vote)}» اتطبّق ${when}</p>`
      : `<p class="mine pending">✓ تصويتك «${esc(vote)}» اتسجل · لسه متطبّقش ${when}</p>`;
  }
  return record.outcome === 'raised' && record.issue
    ? `<p class="mine ok">✓ بلاغك اتسجل · اتحول لـ <span class="ref">#${esc(record.issue)}</span> ${when}</p>`
    : `<p class="mine pending">✓ بلاغك اتسجل · لسه متقرأش ${when}</p>`;
}

/** The banner that says whether the controls below it can work, and why not when they cannot. */
export function sessionBanner(session) {
  const state = session && session.state;
  if (state === 'ready') {
    return `<p class="banner ok">الكتابة متاحة${session.email ? ` · ${esc(session.email)}` : ''}</p>`;
  }
  if (state === 'signed-out') {
    return `<p class="banner">الكتابة محتاجة تسجيل دخول. <button type="button" class="act act-in" data-act="signin">سجّل دخول بجوجل</button></p>`;
  }
  if (state === 'unavailable') {
    return `<p class="banner bad">الكتابة مش متاحة دلوقتي: ${esc(session.message)}</p>`;
  }
  return '<p class="banner">بنتأكد من تسجيل الدخول…</p>';
}

/** True when the controls should be tappable. Anything else keeps them disabled with the banner saying why. */
export const canWrite = (session) => Boolean(session && session.state === 'ready');

/**
 * The whole board as HTML. Pure, so a test can call it without a browser.
 *
 * `view` carries what is known about the owner's own writes:
 *   view.session      {state, email?, message?}
 *   view.submissions  {[itemId]: record[]}
 */
export function renderBoard(board, view = {}) {
  const tabs = Array.isArray(board && board.tabs) ? board.tabs : [];
  const submissions = view.submissions && typeof view.submissions === 'object' ? view.submissions : {};
  const writable = canWrite(view.session);
  const disabled = writable ? '' : ' disabled';
  if (tabs.length === 0) return '<p class="empty">مفيش بيانات.</p>';

  const nav = tabs
    .map(
      (tab, index) => `<button class="tab" role="tab" id="tab-${esc(tab.id)}" data-tab="${esc(tab.id)}"
        aria-controls="panel-${esc(tab.id)}" aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}">
        <span class="tab-title">${esc(tab.title)}</span><span class="count">${(tab.items || []).length}</span>
      </button>`,
    )
    .join('');

  const panels = tabs
    .map((tab, index) => {
      const items = (tab.items || [])
        .map((item) => {
          const id = String(item.id ?? '');
          const attrs = `data-item="${esc(id)}" data-tab="${esc(tab.id)}" data-title="${esc(item.title)}"`;
          const votes =
            tab.id === 'decisions'
              ? `<button type="button" class="act act-yes" data-act="approve" ${attrs}${disabled}>موافق</button>
                 <button type="button" class="act act-no" data-act="reject" ${attrs}${disabled}>مرفوض</button>`
              : '';
          const records = Array.isArray(submissions[id]) ? submissions[id] : [];
          return `<li class="item state-${esc(item.state)}" data-id="${esc(id)}">
              <span class="pill">${esc(STATE_LABELS[item.state] || item.state)}</span>
              <span class="title">${esc(item.title)}</span>${ref(item.id)}
              <div class="acts">${votes}<button type="button" class="act act-bug" data-act="bug" ${attrs}${disabled}>بلّغ عن مشكلة</button></div>
              <div class="mine-slot">${records.map(feedbackLine).join('')}</div>
            </li>`;
        })
        .join('');
      return `<section class="panel" role="tabpanel" id="panel-${esc(tab.id)}"
        aria-labelledby="tab-${esc(tab.id)}"${index === 0 ? '' : ' hidden'}>
        <p class="hint">${esc(tab.hint)}</p>
        <ul class="items">${(tab.items || []).length === 0 ? '<li class="item empty-row">مفيش حاجة هنا دلوقتي</li>' : items}</ul>
      </section>`;
    })
    .join('');

  const stamp = board.generatedLabel || board.updatedLabel;
  const updated = stamp ? `<p class="updated">${esc(stamp)}</p>` : '';
  return `<header class="head"><h1>${esc(board.headline)}</h1><p class="note">${esc(board.note)}</p>${updated}</header>
    ${sessionBanner(view.session)}<nav class="tabs" role="tablist">${nav}</nav>${panels}
    <form class="bug-form" id="bug-form" hidden>
      <p class="bug-what" id="bug-what"></p>
      <textarea id="bug-text" rows="3" maxlength="1000" placeholder="إيه اللي غلط؟ جملة أو جملتين كفاية."></textarea>
      <div class="bug-acts">
        <button type="submit" class="act act-send" id="bug-send">ابعت</button>
        <button type="button" class="act" data-act="cancel">إلغاء</button>
      </div>
      <p class="bug-note" id="bug-note"></p>
    </form>`;
}

function selectTab(root, id) {
  for (const tab of root.querySelectorAll(TAB_SELECTOR)) {
    const on = tab.dataset.tab === id;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
  }
  for (const panel of root.querySelectorAll('.panel')) {
    panel.hidden = panel.id !== `panel-${id}`;
  }
}

/** The slot under an item, so a write's outcome appears where the tap happened. */
function slotFor(root, itemId) {
  return root.querySelector(`.item[data-id="${CSS.escape(itemId)}"] .mine-slot`);
}

/**
 * Turn the page's controls off and say why, in place.
 *
 * Used when a failure is not going to fix itself: the reason goes where the banner is, and every control
 * that would write stops being tappable. The line on the item that failed stays where it is, so he can
 * see which one it was.
 */
function shutDown(root, message) {
  const banner = root.querySelector('.banner');
  if (banner) {
    banner.className = 'banner bad';
    banner.textContent = message;
  }
  for (const button of root.querySelectorAll('.act[data-item]')) button.disabled = true;
}

function showLine(root, itemId, html, kind) {
  const slot = slotFor(root, itemId);
  if (!slot) return;
  let line = slot.querySelector('.mine.live');
  if (!line) {
    line = document.createElement('p');
    line.className = 'mine live';
    slot.prepend(line);
  }
  line.className = `mine live ${kind}`;
  line.innerHTML = html;
}

async function boot() {
  const root = document.getElementById('board');
  if (!root) return;
  let board;
  try {
    const response = await fetch('./qa-board.json', { cache: 'no-store' });
    board = await response.json();
  } catch {
    root.innerHTML = '<p class="empty">اللوحة مش متاحة دلوقتي. جرّب تحدّث الصفحة.</p>';
    return;
  }

  // The reader's record of what happened to each write. Missing is normal before the first one.
  let submissions = {};
  try {
    const status = await fetch(LEDGER_URL, { cache: 'no-store' });
    if (status.ok) {
      const data = await status.json();
      submissions = submissionsByItem(data && data.items);
    }
  } catch {
    submissions = {};
  }

  // The board paints before anything that can fail. If the write module never arrives - a soft 404 that
  // serves the app's HTML instead of JavaScript, a blocked CDN - he still gets the board, read-only, with
  // a sentence saying why. Waiting for the module before the first paint is how a page ends up stuck on
  // "بتحمّل…" with no explanation.
  let feedback = null;
  let session = { state: 'checking' };
  let current = null;

  const form = () => document.getElementById('bug-form');

  // The delegated click handler is attached once, to the container that survives every render.
  // Attaching it per render is how a page ends up sending the same vote three times.
  const render = () => {
    root.innerHTML = renderBoard(board, { session, submissions });
    const f = form();
    if (f) f.addEventListener('submit', onSubmit);
  };

  async function onSubmit(event) {
        event.preventDefault();
        if (!current || !feedback) return;
        const text = document.getElementById('bug-text').value.trim();
        const note = document.getElementById('bug-note');
        if (text.length < 3) {
          note.textContent = 'اكتب جملة الأول.';
          note.className = 'bug-note bad';
          return;
        }
        document.getElementById('bug-send').disabled = true;
        note.textContent = 'بنبعت…';
        note.className = 'bug-note';
        try {
          const { id } = await feedback.submitFeedback({ kind: 'bug', ...current, text });
          submissions[current.itemId] = [
            { kind: 'bug', outcome: 'new', at: new Date().toISOString(), id, text },
            ...(submissions[current.itemId] || []),
          ];
          const sentTo = current.itemId;
          f_reset();
          showLine(root, sentTo, feedbackLine({ kind: 'bug', outcome: 'new' }), 'ok');
        } catch (error) {
          note.textContent = `ماوصلتش: ${error.message}`;
          note.className = 'bug-note bad';
          if (error.permanent) shutDown(root, error.message);
        } finally {
          const send = document.getElementById('bug-send');
          if (send) send.disabled = false;
        }
  }

  function f_reset() {
    const f = form();
    if (f) f.hidden = true;
    current = null;
  }

  root.addEventListener('click', async (event) => {
      const tabButton = event.target.closest(TAB_SELECTOR);
      if (tabButton) {
        selectTab(root, tabButton.dataset.tab);
        history.replaceState(null, '', `#${tabButton.dataset.tab}`);
        return;
      }
      const button = event.target.closest('[data-act]');
      if (!button) return;
      const act = button.dataset.act;

      if (act === 'signin') {
        button.disabled = true;
        try {
          await feedback.signIn();
          session = await feedback.getSession();
        } catch (error) {
          session = { state: 'unavailable', message: error.message };
        }
        render();
        return;
      }

      if (act === 'cancel') {
        const f = form();
        if (f) f.hidden = true;
        current = null;
        return;
      }

      if (act === 'bug') {
        const f = form();
        if (!f) return;
        current = { itemId: button.dataset.item, itemTitle: button.dataset.title, tab: button.dataset.tab };
        document.getElementById('bug-what').textContent = button.dataset.title;
        document.getElementById('bug-note').textContent = '';
        document.getElementById('bug-text').value = '';
        f.hidden = false;
        document.getElementById('bug-text').focus();
        return;
      }

      if ((act === 'approve' || act === 'reject') && feedback) {
        const { item, tab, title } = button.dataset;
        for (const b of root.querySelectorAll(`.act[data-item="${CSS.escape(item)}"]`)) b.disabled = true;
        showLine(root, item, 'بنكتب…', 'pending');
        try {
          const { id } = await feedback.submitFeedback({ kind: 'vote', itemId: item, itemTitle: title, tab, vote: act });
          submissions[item] = [
            { kind: 'vote', vote: act, outcome: 'new', at: new Date().toISOString(), id },
            ...(submissions[item] || []),
          ];
          showLine(root, item, feedbackLine({ kind: 'vote', vote: act, outcome: 'new' }), 'ok');
        } catch (error) {
          showLine(root, item, `✗ ماوصلتش: ${esc(error.message)}`, 'bad');
          if (error.permanent) shutDown(root, error.message);
        } finally {
          for (const b of root.querySelectorAll(`.act[data-item="${CSS.escape(item)}"]`)) b.disabled = false;
        }
      }
    });

  render();

  // Only now does the page ask for the module that can fail, and it paints again when it has an answer.
  try {
    feedback = await import('./feedback.js');
    session = await feedback.getSession();
  } catch {
    feedback = null;
    session = {
      state: 'unavailable',
      message: 'أداة الكتابة مش حملت على الصفحة دي. جرّب تحديث الصفحة، ولو فضلت كده ابعت ملاحظتك في جروب pachat.',
    };
  }
  render();

  const known = new Set(Array.from(root.querySelectorAll(TAB_SELECTOR), (tab) => tab.dataset.tab));
  const wanted = decodeURIComponent(location.hash.replace(/^#/, ''));
  if (known.has(wanted)) selectTab(root, wanted);
}

if (typeof document !== 'undefined') boot();
