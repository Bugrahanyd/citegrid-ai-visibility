import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { getConfig } from './config.js';
import { createDatabase } from './db/database.js';
import { seedDatabaseIfEmpty } from './db/seed.js';
import { handleApiRoute } from './routes/api.js';
import { handlePageRoute } from './routes/pages.js';
import { createRateLimiter, sendSecurityHeaders, sendJson, sendHtml } from './routes/security.js';
import { startMonitorScheduler } from './monitor/scheduler.js';

export async function createApp(overrides = {}) {
  const config = { ...getConfig(), ...overrides };
  const db = createDatabase(config.dbPath);
  await seedDatabaseIfEmpty(db);

  const checkRateLimit = createRateLimiter({ windowMs: 60000, maxRequests: 300 });

  const server = http.createServer(async (req, res) => {
    try {
      sendSecurityHeaders(res);
      const clientIp = req.socket?.remoteAddress || 'local';
      const rl = checkRateLimit(clientIp);
      if (!rl.allowed) {
        return sendJson(res, 429, { error: 'Too many requests. Please slow down.' });
      }

      const url = new URL(req.url || '/', `http://${req.headers.host || `${config.host}:${config.port}`}`);
      if (url.pathname.startsWith('/api/')) {
        await handleApiRoute({ req, res, url, db, config });
        return;
      }

      const handled = await handlePageRoute({ req, res, url, db, config });
      if (!handled) {
        sendHtml(res, 404, '<!doctype html><html><body><h1>404 Not Found</h1><a href="/">Back to CiteGrid</a></body></html>');
      }
    } catch (err) {
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'Internal server error', detail: err?.message || 'Unexpected error' });
      }
    }
  });

  let monitorTimer = null;
  if (overrides.startScheduler !== false) {
    monitorTimer = startMonitorScheduler({
      db,
      intervalMs: config.monitorIntervalMs,
      allowLocalTestTargets: config.allowLocalTestTargets,
    });
  }

  return {
    server,
    db,
    config,
    close() {
      if (monitorTimer) clearInterval(monitorTimer);
      server.close();
      db.close();
    },
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const app = await createApp();
  app.server.listen(app.config.port, app.config.host, () => {
    console.log(`CiteGrid v${app.config.version} running at http://${app.config.host}:${app.config.port}`);
  });
}
