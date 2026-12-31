/**
 * The QA board: four tabs over docs/qa-board.json.
 *
 * Read-only on purpose. Until the write path exists, a button that looks like it
 * records feedback but records nothing teaches the owner the tool does not work,
 * and he stops opening it. So the board says where feedback goes, and has no
 * controls except the tabs themselves.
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

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

const ref = (id) => (/^\d+$/.test(String(id ?? '')) ? `<span class="ref">#${esc(id)}</span>` : '');

/** The whole board as HTML. Pure, so a test can call it without a browser. */
export function renderBoard(board) {
  const tabs = Array.isArray(board && board.tabs) ? board.tabs : [];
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
    .map(
      (tab, index) => `<section class="panel" role="tabpanel" id="panel-${esc(tab.id)}"
        aria-labelledby="tab-${esc(tab.id)}"${index === 0 ? '' : ' hidden'}>
        <p class="hint">${esc(tab.hint)}</p>
        <ul class="items">${(tab.items || []).length === 0 ? '<li class="item empty-row">مفيش حاجة هنا دلوقتي</li>' : ''}${(tab.items || [])
          .map(
            (item) => `<li class="item state-${esc(item.state)}">
              <span class="pill">${esc(STATE_LABELS[item.state] || item.state)}</span>
              <span class="title">${esc(item.title)}</span>${ref(item.id)}
            </li>`,
          )
          .join('')}</ul>
      </section>`,
    )
    .join('');

  const stamp = board.generatedLabel || board.updatedLabel;
  const updated = stamp ? `<p class="updated">${esc(stamp)}</p>` : '';
  return `<header class="head"><h1>${esc(board.headline)}</h1><p class="note">${esc(board.note)}</p>${updated}</header>
    <nav class="tabs" role="tablist">${nav}</nav>${panels}`;
}

function selectTab(root, id) {
  for (const tab of root.querySelectorAll('[data-tab]')) {
    const on = tab.dataset.tab === id;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
  }
  for (const panel of root.querySelectorAll('.panel')) {
    panel.hidden = panel.id !== `panel-${id}`;
  }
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
  root.innerHTML = renderBoard(board);

  // The hash picks the tab, so a link can point at one and a reload keeps its place.
  const known = new Set(Array.from(root.querySelectorAll('[data-tab]'), (tab) => tab.dataset.tab));
  const wanted = decodeURIComponent(location.hash.replace(/^#/, ''));
  if (known.has(wanted)) selectTab(root, wanted);

  root.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-tab]');
    if (!tab) return;
    selectTab(root, tab.dataset.tab);
    history.replaceState(null, '', `#${tab.dataset.tab}`);
  });
}

if (typeof document !== 'undefined') boot();
