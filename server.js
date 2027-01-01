import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app } from './server/api.js';

const distDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist');

const IMMUTABLE = 'public, max-age=31536000, immutable';
const NEVER_CACHE = 'no-cache, must-revalidate';

app.use(
  express.static(distDir, {
    maxAge: '1d',
    setHeaders(res, filePath) {
      // express.static calls this with (res, path, stat) - the request comes off res.req.
      const url = String(res.req?.url || '');
      const name = path.basename(filePath);

      // Anything whose name or URL carries a content hash can never go stale, so it can be cached
      // for a year. Vite already hashes /assets/*; models get a ?v=<hash> from the asset manifest.
      const hashedAsset =
        filePath.includes(`${path.sep}assets${path.sep}`) && /-[A-Za-z0-9_-]{8}\./.test(name);
      const versionedModel = filePath.includes(`${path.sep}models${path.sep}`) && /[?&]v=[0-9a-f]{8,}/.test(url);
      if (hashedAsset || versionedModel) {
        res.setHeader('Cache-Control', IMMUTABLE);
        return;
      }

      // Everything else must revalidate: the shell, the manifest, the service worker, and models
      // requested without a version. A year-long cache on an unversioned URL would pin an old build
      // on the device, which is a worse bug than a slow load.
      if (
        name === 'index.html' ||
        name === 'manifest.json' ||
        name === 'asset-manifest.json' ||
        name === 'sw.js' ||
        filePath.includes(`${path.sep}models${path.sep}`)
      ) {
        res.setHeader('Cache-Control', NEVER_CACHE);
      }
    },
  })
);

app.get('*', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`Server listening on http://localhost:${port}`);
});
