import { DurableObject } from 'cloudflare:workers';
import { handleAsNodeRequest } from 'cloudflare:node';
import { randomBytes } from 'node:crypto';

/**
 * The game on Cloudflare. The built files are served straight from the network's own cache; only
 * /api and /healthz reach this code (see `run_worker_first` in wrangler.jsonc).
 *
 * The API keeps its rate limits, live players and used run ids in memory, so it has to be one
 * process, as it was on Cloud Run with --max=1. One Durable Object is that one process.
 */
const PORT = 8080;

/**
 * Cloudflare drops an idle object and may build the next one in the same process, where the port is
 * still open. Listening again there fails, and every request after it, so the API starts once per
 * process and not once per object.
 */
let apiStarted;

async function startApi(secret) {
  process.env.ANTICHEAT_SECRET = secret;
  const { app } = await import('./server/api.js');
  app.listen(PORT);
}

export class Api extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      // Runs are signed with this, and a secret that changed on a restart would refuse honest ones.
      // It is made here once and never leaves, so nobody has to invent, copy or paste it.
      let secret = await ctx.storage.get('anticheat-secret');
      if (!secret) {
        secret = randomBytes(32).toString('hex');
        await ctx.storage.put('anticheat-secret', secret);
      }
      await (apiStarted ??= startApi(secret));
    });
  }

  fetch(request) {
    return handleAsNodeRequest(PORT, request);
  }
}

export default {
  fetch(request, env) {
    // Express reads the caller's address from this header. Cloudflare's own value replaces whatever
    // the caller sent, or the rate limits could be walked around by making addresses up.
    const headers = new Headers(request.headers);
    headers.set('X-Forwarded-For', request.headers.get('CF-Connecting-IP') ?? 'unknown');
    return env.API.getByName('api').fetch(new Request(request, { headers }));
  },
};
