// Lightweight in-memory breadcrumbs ring buffer attached to crash logs & bug reports.
const MAX_BREADCRUMBS = 15;
const crumbs: string[] = [];

export function addBreadcrumb(event: string): void {
  const now = new Date();
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const mm = String(now.getUTCMinutes()).padStart(2, '0');
  const ss = String(now.getUTCSeconds()).padStart(2, '0');
  const clean = String(event || '').replace(/\s+/g, ' ').trim().slice(0, 64);
  if (!clean) return;
  crumbs.push(`${hh}:${mm}:${ss} ${clean}`);
  if (crumbs.length > MAX_BREADCRUMBS) {
    crumbs.shift();
  }
}

export function getBreadcrumbsText(): string {
  return crumbs.join(' > ').slice(0, 1200);
}

export function getViewportLabel(): string {
  if (typeof window === 'undefined') return 'unknown';
  return `${window.innerWidth}x${window.innerHeight}`;
}
