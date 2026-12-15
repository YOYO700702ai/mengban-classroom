import info from './api/line/info.js';
import webhook from './api/line/webhook.js';
import richMenu from './api/line/rich-menu.js';
import broadcast from './api/line/broadcast.js';
import keywords from './api/line/keywords.js';

type Env = { ASSETS: { fetch(request: Request): Promise<Response> } };

// nodejs_compat populates process.env before the existing handlers are loaded.
// Pass the original Request through: parsing it here would break LINE signatures.
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    switch (path) {
      case '/api/line/info': return info.fetch(request);
      case '/api/line/webhook': return webhook.fetch(request);
      case '/api/line/rich-menu': return richMenu.fetch(request);
      case '/api/line/broadcast': return broadcast.fetch(request);
      case '/api/line/keywords': return keywords.fetch(request);
    }
    if (path === '/api' || path.startsWith('/api/')) {
      return Response.json({ ok: false, error: 'not found' }, {
        status: 404, headers: { 'Cache-Control': 'no-store' },
      });
    }
    return env.ASSETS.fetch(request);
  },
};
