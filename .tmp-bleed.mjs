import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
const out = {};
for (const [w, h] of [[360, 640], [375, 667], [390, 844], [414, 896], [320, 568]]) {
  for (const lang of ['en', 'ar']) {
    const p = await b.newPage();
    await p.setViewport({ width: w, height: h, deviceScaleFactor: 2 });
    await p.goto('http://localhost:4173/', { waitUntil: 'networkidle2', timeout: 60000 });
    await p.addStyleTag({ content: '.ls-asset-download{display:none!important}' });
    await new Promise((r) => setTimeout(r, 1500));
    if (lang === 'ar') { await p.evaluate(() => [...document.querySelectorAll('.hub-icon-btn')].find((el) => el.getAttribute('aria-label') === 'Language')?.click()); await new Promise((r) => setTimeout(r, 1000)); }
    await p.click('.hub-hero-card').catch(() => {});
    await new Promise((r) => setTimeout(r, 7000));
    await p.evaluate(() => [...document.querySelectorAll('.hc-toggle')].find((el) => /خريطة|Map/i.test((el.getAttribute('title') || '') + el.textContent))?.click());
    await new Promise((r) => setTimeout(r, 1200));
    const res = await p.evaluate(() => {
      const stage = document.querySelector('.wm-stage');
      if (!stage) return { error: 'no stage' };
      const s = stage.getBoundingClientRect();
      const bleeding = [];
      for (const el of document.querySelectorAll('.map-screen *')) {
        if (stage.contains(el)) continue;
        if (!el.textContent?.trim()) continue;
        if (el.children.length > 2) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const overlaps = !(r.right <= s.left || r.left >= s.right || r.bottom <= s.top || r.top >= s.bottom);
        if (overlaps) bleeding.push({ cls: el.className?.toString().slice(0, 30), text: el.textContent.trim().slice(0, 18), y: Math.round(r.top), h: Math.round(r.height) });
      }
      const tabs = [...document.querySelectorAll('.wm-tabs')].map((el) => { const r = el.getBoundingClientRect(); return { y: Math.round(r.top), h: Math.round(r.height), scrollW: el.scrollWidth, clientW: el.clientWidth }; });
      return { stage: { y: Math.round(s.top), h: Math.round(s.height) }, bleeding, tabs };
    });
    out[`${w}x${h}-${lang}`] = res;
    await p.close();
  }
}
for (const k of Object.keys(out)) {
  const r = out[k];
  console.log(k, 'stage', JSON.stringify(r.stage), 'bleeding', JSON.stringify(r.bleeding), 'tabs', JSON.stringify(r.tabs));
}
await b.close();
