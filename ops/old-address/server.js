/**
 * What the old Cloud Run addresses answer now that the game lives on Cloudflare.
 *
 * The build they used to serve could overwrite a signed-in player's progress, so nothing of it is
 * served here any more: a page gets the notice, and everything else gets 410 Gone.
 */
import http from 'node:http';

const GAME = 'https://play.adgames-hub.workers.dev';

const page = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<link rel="canonical" href="${GAME}/">
<title>اللعبة نقلت · The game has moved</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #14181c; color: #f3f4f6; font: 17px/1.7 system-ui, sans-serif; text-align: center; }
  main { max-width: 420px; padding: 28px 22px; }
  h1 { margin: 0 0 8px; font-size: 27px; line-height: 1.35; }
  p { margin: 0 0 18px; color: #cbd2da; }
  a { display: block; margin: 22px 0 8px; padding: 15px; border-radius: 10px; background: #e5a11c; color: #17130a; font-size: 20px; font-weight: 800; text-decoration: none; }
  small { display: block; direction: ltr; color: #9aa4af; word-break: break-all; }
  section { margin-top: 30px; padding-top: 22px; border-top: 1px solid #323941; }
</style>
</head>
<body>
<main>
  <h1>اللعبة نقلت لعنوان جديد</h1>
  <p>العنوان ده اتقفل. ادخل من الزرار واحفظ العنوان الجديد عندك.</p>
  <a href="${GAME}/">العب من هنا · Play</a>
  <small>${GAME.replace('https://', '')}</small>
  <p style="margin-top:22px">لو عندك حساب، سجّل دخولك بنفس الحساب وهتلاقي تقدّمك المحفوظ عليه. اللي كان بيلعب كضيف هيبدأ من الأول.</p>
  <section lang="en" dir="ltr">
    <h1>The game has moved</h1>
    <p>This address is closed. If you have an account, sign in with it at the new address to find the progress saved to it. Guest progress starts again.</p>
  </section>
</main>
</body>
</html>`;

http
  .createServer((req, res) => {
    const wantsPage = (req.method === 'GET' || req.method === 'HEAD') && (req.headers.accept ?? '').includes('text/html');
    const isPage = wantsPage || req.url === '/';
    res.writeHead(isPage ? 200 : 410, {
      'content-type': isPage ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    res.end(isPage ? page : `Moved to ${GAME}`);
  })
  .listen(process.env.PORT ?? 8080);
