import crypto from 'node:crypto';
import { runAudit, runSiteCrawlAudit, compareAudits, buildZipBuffer, estimateRevenueAtRisk } from '../engine/index.js';
import { buildHostedCheckoutUrl } from '../billing/checkoutUrl.js';
import {
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  generateApiKey,
  hashApiKey,
  parseCookies,
} from '../billing/licensing.js';
import {
  getPlanConfig,
  canDownloadFixKit,
  canUseWhiteLabel,
  canCompareCompetitors,
  canBulkAudit,
  getMaxMonitors,
  getDailyAuditLimit,
} from '../billing/plans.js';
import { verifyWebhookSignature, processVerifiedWebhook } from '../billing/webhooks.js';
import { executeMonitorCheck } from '../monitor/scheduler.js';
import { readJsonBody, readRawBody, sendJson } from './security.js';

function getAuthContext(req, db, config) {
  const cookies = parseCookies(req.headers.cookie || '');
  const token = cookies.cg_session;
  if (token) {
    const claims = verifySessionToken(token, config.sessionSecret);
    if (claims?.userId) {
      const user = db.getUserById(claims.userId);
      const workspace = user ? db.getWorkspaceByUserId(user.id) : null;
      if (user && workspace) {
        return { user, workspace, via: 'session' };
      }
    }
  }

  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : req.headers['x-api-key'];
  if (bearer) {
    const keyRecord = db.findApiKeyByHash(hashApiKey(bearer));
    if (keyRecord) {
      const workspace = db.getWorkspaceById(keyRecord.workspace_id);
      const user = workspace ? db.getUserById(workspace.owner_user_id) : null;
      if (workspace && user) {
        db.incrementApiKeyUsage(keyRecord.id);
        return { user, workspace, via: 'api_key' };
      }
    }
  }

  return { user: null, workspace: null, via: 'anonymous' };
}

function setSessionCookie(res, user, config) {
  const token = signSessionToken(
    { userId: user.id, exp: Date.now() + 30 * 24 * 3600 * 1000 },
    config.sessionSecret
  );
  res.setHeader(
    'Set-Cookie',
    `cg_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 3600}`
  );
}

function getClientKey(req, auth) {
  if (auth.workspace) return `ws:${auth.workspace.id}`;
  const ip = req.socket?.remoteAddress || 'unknown';
  return `ip:${ip}`;
}

export async function handleApiRoute({ req, res, url, db, config }) {
  const pathname = url.pathname;
  const method = req.method || 'GET';
  const auth = getAuthContext(req, db, config);

  // 1. Health Check
  if (method === 'GET' && pathname === '/api/health') {
    const dbStatus = db.healthCheck();
    return sendJson(res, 200, {
      ok: true,
      version: config.version,
      uptimeSec: Math.round(process.uptime()),
      dbOk: dbStatus.ok,
      auditsTotal: dbStatus.auditsTotal,
      sandboxMode: config.sandboxMode,
    });
  }

  // 2. Run Audit (URL | HTML | Preset)
  if (method === 'POST' && pathname === '/api/audit') {
    try {
      const body = await readJsonBody(req);
      const mode = body.mode || 'url';
      if (mode === 'url' && (typeof body.url !== 'string' || !body.url.trim())) {
        return sendJson(res, 400, { error: 'Please enter a domain or URL to audit.' });
      }
      if (mode === 'html' && String(body.html || '').trim().length < 20) {
        return sendJson(res, 400, { error: 'Please paste at least 20 characters of HTML markup to audit.' });
      }

      const today = new Date().toISOString().slice(0, 10);
      const clientKey = getClientKey(req, auth);
      const limit = getDailyAuditLimit(auth.workspace);
      const used = db.getDailyUsage(clientKey, today);

      // Benchmark preset clicks do not punish quota; real URL/HTML checks respect daily limit
      if (mode !== 'preset' && used >= limit) {
        return sendJson(res, 429, {
          error: `Daily audit limit reached (${limit}/day on current tier). Upgrade to Pro for unlimited audits or activate your license key.`,
          limit,
          used,
        });
      }

      const result = await runAudit({
        mode: body.mode || 'url',
        url: body.url || '',
        html: body.html || '',
        domain: body.domain || '',
        preset: body.preset || '',
        allowLocalTestTargets: config.allowLocalTestTargets,
      });

      if (body.mode !== 'preset') {
        db.incrementDailyUsage(clientKey, today);
      }

      const saved = db.saveAudit({
        ...result,
        workspaceId: auth.workspace?.id || null,
        isPublic: body.isPublic !== false,
      });

      return sendJson(res, 200, { ok: true, audit: saved });
    } catch (err) {
      return sendJson(res, 400, { error: err?.message || 'Audit failed' });
    }
  }

  // 2b. Multi-Page Site Crawl Audit (Entry URL + up to 4 key subpages)
  if (method === 'POST' && pathname === '/api/audit/site') {
    try {
      const body = await readJsonBody(req);
      const today = new Date().toISOString().slice(0, 10);
      const clientKey = getClientKey(req, auth);
      const limit = getDailyAuditLimit(auth.workspace);
      const used = db.getDailyUsage(clientKey, today);
      if (used >= limit) {
        return sendJson(res, 429, { error: `Daily audit limit reached (${limit}/day).`, limit, used });
      }
      const crawl = await runSiteCrawlAudit({
        url: body.url || '',
        maxPages: body.maxPages || 5,
        allowLocalTestTargets: config.allowLocalTestTargets,
      });
      db.incrementDailyUsage(clientKey, today);
      const savedPages = crawl.pages.map((p) => {
        const saved = db.saveAudit({ ...p.audit, workspaceId: auth.workspace?.id || null, isPublic: false });
        return { url: p.url, score: p.overallScore, grade: p.grade, slug: saved.slug };
      });
      return sendJson(res, 200, {
        ok: true,
        rootDomain: crawl.rootDomain,
        pagesAudited: crawl.pagesAudited,
        siteAverageScore: crawl.siteAverageScore,
        siteGrade: crawl.siteGrade,
        weakestPage: crawl.weakestPage,
        pages: savedPages,
      });
    } catch (err) {
      return sendJson(res, 400, { error: err?.message || 'Site crawl failed' });
    }
  }

  // 3. Competitor Comparison Audit
  if (method === 'POST' && pathname === '/api/audit/compare') {
    if (!canCompareCompetitors(auth.workspace)) {
      return sendJson(res, 403, {
        error: 'Side-by-side competitor benchmarking requires Fix-Pack, Pro, Agency, or Scale.',
      });
    }
    try {
      const body = await readJsonBody(req);
      const primary = await runAudit({
        mode: body.primaryMode || 'url',
        url: body.primaryUrl || '',
        preset: body.primaryPreset || '',
        allowLocalTestTargets: config.allowLocalTestTargets,
      });
      const competitor = await runAudit({
        mode: body.competitorMode || 'url',
        url: body.competitorUrl || '',
        preset: body.competitorPreset || '',
        allowLocalTestTargets: config.allowLocalTestTargets,
      });
      const savedPrimary = db.saveAudit({ ...primary, workspaceId: auth.workspace.id, isPublic: false });
      const savedComp = db.saveAudit({ ...competitor, workspaceId: auth.workspace.id, isPublic: false });
      return sendJson(res, 200, {
        ok: true,
        comparison: compareAudits(savedPrimary, savedComp),
        primarySlug: savedPrimary.slug,
        competitorSlug: savedComp.slug,
      });
    } catch (err) {
      return sendJson(res, 400, { error: err?.message || 'Comparison failed' });
    }
  }

  // 4. Bulk Agency Audit
  if (method === 'POST' && pathname === '/api/audit/bulk') {
    if (!canBulkAudit(auth.workspace)) {
      return sendJson(res, 403, { error: 'Bulk CSV/multi-domain auditing requires Agency or Scale.' });
    }
    try {
      const body = await readJsonBody(req);
      const targets = Array.isArray(body.urls) ? body.urls.slice(0, 20) : [];
      if (targets.length === 0) {
        return sendJson(res, 400, { error: 'Provide up to 20 URLs in "urls" array.' });
      }
      const results = [];
      for (const u of targets) {
        try {
          const r = await runAudit({ mode: 'url', url: u, allowLocalTestTargets: config.allowLocalTestTargets });
          const saved = db.saveAudit({ ...r, workspaceId: auth.workspace.id, isPublic: false });
          results.push({ ok: true, domain: saved.domain, score: saved.overallScore, grade: saved.grade, slug: saved.slug });
        } catch (err) {
          results.push({ ok: false, url: u, error: err?.message || 'Failed' });
        }
      }
      return sendJson(res, 200, { ok: true, results });
    } catch (err) {
      return sendJson(res, 400, { error: err?.message || 'Bulk audit failed' });
    }
  }

  // 5. Fetch Audit + Fix Kit + ZIP Download
  const auditMatch = pathname.match(/^\/api\/audit\/([a-z0-9.-]+)(?:\/(fix-kit|fix-kit\.zip))?$/i);
  if (method === 'GET' && auditMatch) {
    const slug = auditMatch[1];
    const sub = auditMatch[2];
    const audit = db.getAuditBySlug(slug);
    if (!audit) return sendJson(res, 404, { error: 'Audit report not found.' });

    if (!sub) {
      const entitled = canDownloadFixKit(auth.workspace, audit.domain);
      return sendJson(res, 200, {
        ok: true,
        audit: {
          ...audit,
          fixKit: entitled
            ? audit.fixKit
            : { previewSnippet: audit.fixKit.previewSnippet, locked: true },
        },
      });
    }

    if (!canDownloadFixKit(auth.workspace, audit.domain)) {
      return sendJson(res, 403, {
        error: 'Unlock this Production Fix Kit with a one-time $29 Fix-Pack or Pro/Agency plan.',
        locked: true,
        previewSnippet: audit.fixKit.previewSnippet,
      });
    }

    if (sub === 'fix-kit') {
      return sendJson(res, 200, { ok: true, domain: audit.domain, files: audit.fixKit.files });
    }

    if (sub === 'fix-kit.zip') {
      const zipBuf = buildZipBuffer(audit.fixKit.files);
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="citegrid-fix-kit-${audit.domain}.zip"`,
        'Content-Length': zipBuf.length,
      });
      res.end(zipBuf);
      return;
    }
  }

  // 6. Free Micro-Tools APIs
  if (method === 'POST' && pathname === '/api/tools/llms-txt') {
    const b = await readJsonBody(req);
    const name = String(b.name || 'My Brand').trim();
    const summary = String(b.summary || 'Official product overview and documentation.').trim();
    const origin = String(b.origin || 'https://example.com').replace(/\/+$/, '');
    const linksRaw = String(b.links || 'Pricing|/pricing|Plans and pricing\nDocs|/docs|Developer documentation');
    const linkLines = linksRaw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const [label, pathOrUrl, desc] = l.split('|').map((x) => (x || '').trim());
        const fullUrl = pathOrUrl?.startsWith('http') ? pathOrUrl : `${origin}${pathOrUrl || '/'}`;
        return `- [${label || 'Page'}](${fullUrl}): ${desc || 'Official resource'}`;
      })
      .join('\n');
    const output = `# ${name}\n\n> ${summary}\n\n## Key Resources\n${linkLines}\n`;
    return sendJson(res, 200, { ok: true, output, tokenEstimate: Math.ceil(output.length / 4) });
  }

  if (method === 'POST' && pathname === '/api/tools/robots-txt') {
    const b = await readJsonBody(req);
    const origin = String(b.origin || 'https://example.com').replace(/\/+$/, '');
    const blockTraining = b.blockTraining !== false;
    const output = [
      '# Generated by CiteGrid AI robots.txt Builder',
      'User-agent: OAI-SearchBot\nAllow: /',
      'User-agent: Claude-SearchBot\nAllow: /',
      'User-agent: PerplexityBot\nAllow: /',
      'User-agent: Google-Extended\nAllow: /',
      blockTraining
        ? 'User-agent: GPTBot\nDisallow: /\n\nUser-agent: ClaudeBot\nDisallow: /\n\nUser-agent: CCBot\nDisallow: /\n\nUser-agent: Applebot-Extended\nDisallow: /'
        : 'User-agent: GPTBot\nAllow: /\n\nUser-agent: ClaudeBot\nAllow: /',
      'User-agent: *\nAllow: /',
      `Sitemap: ${origin}/sitemap.xml`,
    ].join('\n\n');
    return sendJson(res, 200, { ok: true, output });
  }

  if (method === 'POST' && pathname === '/api/tools/jsonld') {
    const b = await readJsonBody(req);
    const origin = String(b.origin || 'https://example.com').replace(/\/+$/, '');
    const name = String(b.name || 'Acme Corp').trim();
    const price = String(b.price || '49').trim();
    const faqQ = String(b.faqQ || `What does ${name} do?`).trim();
    const faqA = String(b.faqA || `${name} helps teams solve critical workflows faster.`).trim();
    const graph = {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'Organization', '@id': `${origin}/#organization`, name, url: origin },
        { '@type': 'WebSite', '@id': `${origin}/#website`, name, url: origin, publisher: { '@id': `${origin}/#organization` } },
        {
          '@type': 'SoftwareApplication',
          '@id': `${origin}/#product`,
          name,
          applicationCategory: 'BusinessApplication',
          publisher: { '@id': `${origin}/#organization` },
          offers: { '@type': 'Offer', price, priceCurrency: 'USD' },
        },
        {
          '@type': 'FAQPage',
          '@id': `${origin}/#faq`,
          mainEntity: [{ '@type': 'Question', name: faqQ, acceptedAnswer: { '@type': 'Answer', text: faqA } }],
        },
      ],
    };
    const output = `<script type="application/ld+json">\n${JSON.stringify(graph, null, 2)}\n</script>`;
    return sendJson(res, 200, { ok: true, output });
  }

  // 7. Auth & License Activation
  if (method === 'POST' && pathname === '/api/auth/register') {
    try {
      const b = await readJsonBody(req);
      if (!b.email || !String(b.email).includes('@') || !b.password || String(b.password).length < 8) {
        return sendJson(res, 400, { error: 'Valid email and password (min 8 chars) required.' });
      }
      if (db.getUserByEmail(b.email)) {
        return sendJson(res, 409, { error: 'An account with this email already exists.' });
      }
      const { user, workspace } = db.createUserWithWorkspace({
        email: b.email,
        passwordHash: hashPassword(b.password),
        name: b.name || String(b.email).split('@')[0],
      });
      setSessionCookie(res, user, config);
      return sendJson(res, 201, { ok: true, user, workspace });
    } catch (err) {
      return sendJson(res, 400, { error: err?.message || 'Registration failed' });
    }
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    try {
      const b = await readJsonBody(req);
      const user = db.getUserByEmail(b.email || '');
      if (!user || !verifyPassword(b.password || '', user.password_hash)) {
        return sendJson(res, 401, { error: 'Invalid email or password.' });
      }
      const workspace = db.getWorkspaceByUserId(user.id);
      setSessionCookie(res, user, config);
      return sendJson(res, 200, {
        ok: true,
        user: { id: user.id, email: user.email, name: user.name },
        workspace,
      });
    } catch (err) {
      return sendJson(res, 400, { error: err?.message || 'Login failed' });
    }
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    res.setHeader('Set-Cookie', 'cg_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
    return sendJson(res, 200, { ok: true });
  }

  if (method === 'GET' && pathname === '/api/auth/me') {
    const today = new Date().toISOString().slice(0, 10);
    const clientKey = getClientKey(req, auth);
    const dailyLimit = getDailyAuditLimit(auth.workspace);
    const dailyUsed = db.getDailyUsage(clientKey, today);
    return sendJson(res, 200, {
      ok: true,
      authenticated: Boolean(auth.user),
      user: auth.user,
      workspace: auth.workspace,
      quota: { dailyUsed, dailyLimit },
    });
  }

  if (method === 'POST' && pathname === '/api/auth/activate-license') {
    try {
      const b = await readJsonBody(req);
      const key = String(b.licenseKey || '').trim();
      const ws = db.getWorkspaceByLicenseKey(key);
      if (!ws) {
        return sendJson(res, 404, { error: 'License key not recognized.' });
      }
      const owner = db.getUserById(ws.owner_user_id);
      setSessionCookie(res, owner, config);
      return sendJson(res, 200, { ok: true, user: owner, workspace: ws });
    } catch (err) {
      return sendJson(res, 400, { error: err?.message || 'Activation failed' });
    }
  }

  // 8. Agency White-Label Branding
  if (method === 'POST' && pathname === '/api/workspace/branding') {
    if (!auth.workspace) return sendJson(res, 401, { error: 'Authentication required.' });
    if (!canUseWhiteLabel(auth.workspace)) {
      return sendJson(res, 403, { error: 'White-label branding requires the Agency or Scale plan.' });
    }
    const b = await readJsonBody(req);
    const rawLogo = String(b.brandLogoUrl || '').trim();
    if (rawLogo) {
      let validLogo = false;
      try {
        const u = new URL(rawLogo);
        validLogo = u.protocol === 'https:';
      } catch {
        validLogo = false;
      }
      if (!validLogo) {
        return sendJson(res, 400, { error: 'brandLogoUrl must be a valid https:// URL.' });
      }
    }
    const updated = db.updateWorkspaceBranding(auth.workspace.id, {
      brandName: String(b.brandName || '').trim().slice(0, 64),
      brandColor: /^#[0-9a-fA-F]{6}$/.test(String(b.brandColor || '')) ? b.brandColor : '#10b981',
      brandLogoUrl: rawLogo.slice(0, 300),
    });
    return sendJson(res, 200, { ok: true, workspace: updated });
  }

  // 8b. Agency Leads CSV Export (with CSV formula-injection protection)
  if (method === 'GET' && pathname === '/api/agency/leads.csv') {
    if (!auth.workspace) return sendJson(res, 401, { error: 'Authentication required.' });
    if (!canUseWhiteLabel(auth.workspace)) {
      return sendJson(res, 403, { error: 'Leads CSV export requires Agency or Scale.' });
    }
    const leads = db.listAgencyLeads(auth.workspace.id, 500);
    const safeCell = (val) => {
      let s = String(val ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const lines = ['"lead_email","scanned_domain","score","report_path","created_at"'];
    for (const l of leads) {
      lines.push([safeCell(l.lead_email), safeCell(l.scanned_domain), safeCell(l.score), safeCell(`/report/${l.audit_slug}/whitelabel`), safeCell(l.created_at)].join(','));
    }
    const csv = lines.join('\n') + '\n';
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="citegrid-agency-leads.csv"',
    });
    res.end(csv);
    return;
  }

  // 9. Continuous Monitors
  if (method === 'GET' && pathname === '/api/monitors') {
    if (!auth.workspace) return sendJson(res, 401, { error: 'Authentication required.' });
    const monitors = db.listMonitorsByWorkspace(auth.workspace.id).map((m) => ({
      ...m,
      runs: db.listMonitorRuns(m.id, 10),
    }));
    return sendJson(res, 200, { ok: true, monitors });
  }

  if (method === 'POST' && pathname === '/api/monitors') {
    if (!auth.workspace) return sendJson(res, 401, { error: 'Authentication required.' });
    const maxAllowed = getMaxMonitors(auth.workspace);
    if (maxAllowed <= 0) {
      return sendJson(res, 403, { error: 'Continuous monitoring requires Pro, Agency, or Scale.' });
    }
    const currentCount = db.countMonitorsByWorkspace(auth.workspace.id);
    if (currentCount >= maxAllowed) {
      return sendJson(res, 403, { error: `Monitor limit reached (${maxAllowed} on current plan).` });
    }
    try {
      const b = await readJsonBody(req);
      const initial = await runAudit({
        mode: 'url',
        url: b.url || '',
        allowLocalTestTargets: config.allowLocalTestTargets,
      });
      const savedAudit = db.saveAudit({ ...initial, workspaceId: auth.workspace.id, isPublic: false });
      const monitor = db.createMonitor({
        workspaceId: auth.workspace.id,
        domain: savedAudit.domain,
        targetUrl: savedAudit.targetUrl,
        webhookUrl: b.webhookUrl || null,
        minScoreThreshold: Number(b.minScoreThreshold || 75),
        lastScore: savedAudit.overallScore,
      });
      db.recordMonitorRun({
        monitorId: monitor.id,
        auditId: savedAudit.id,
        score: savedAudit.overallScore,
        delta: 0,
        alertSent: false,
      });
      return sendJson(res, 201, { ok: true, monitor, initialAudit: savedAudit });
    } catch (err) {
      return sendJson(res, 400, { error: err?.message || 'Monitor creation failed' });
    }
  }

  const monActionMatch = pathname.match(/^\/api\/monitors\/([a-z0-9_]+)(?:\/(check))?$/i);
  if (monActionMatch) {
    if (!auth.workspace) return sendJson(res, 401, { error: 'Authentication required.' });
    const monitorId = monActionMatch[1];
    const action = monActionMatch[2];
    const monitor = db.getMonitorById(monitorId);
    if (!monitor || monitor.workspace_id !== auth.workspace.id) {
      return sendJson(res, 404, { error: 'Monitor not found.' });
    }
    if (method === 'POST' && action === 'check') {
      try {
        const checkRes = await executeMonitorCheck({
          db,
          monitor,
          allowLocalTestTargets: config.allowLocalTestTargets,
        });
        return sendJson(res, 200, { ok: true, ...checkRes });
      } catch (err) {
        return sendJson(res, 400, { error: err?.message || 'Monitor check failed' });
      }
    }
    if (method === 'DELETE' && !action) {
      db.deleteMonitor(monitorId, auth.workspace.id);
      return sendJson(res, 200, { ok: true });
    }
  }

  // 10. API Keys
  if (method === 'GET' && pathname === '/api/api-keys') {
    if (!auth.workspace) return sendJson(res, 401, { error: 'Authentication required.' });
    return sendJson(res, 200, { ok: true, keys: db.listApiKeysByWorkspace(auth.workspace.id) });
  }

  if (method === 'POST' && pathname === '/api/api-keys') {
    if (!auth.workspace) return sendJson(res, 401, { error: 'Authentication required.' });
    const plan = getPlanConfig(auth.workspace.plan);
    if (plan.apiReqLimit <= 0) {
      return sendJson(res, 403, { error: 'API keys require Pro, Agency, or Scale.' });
    }
    const b = await readJsonBody(req);
    const { raw, keyPrefix, keyHash } = generateApiKey();
    const record = db.createApiKey({
      workspaceId: auth.workspace.id,
      name: String(b.name || 'Default API Key').trim().slice(0, 64),
      keyPrefix,
      keyHash,
    });
    return sendJson(res, 201, { ok: true, rawKey: raw, key: record });
  }

  const keyDelMatch = pathname.match(/^\/api\/api-keys\/([a-z0-9_]+)$/i);
  if (method === 'DELETE' && keyDelMatch) {
    if (!auth.workspace) return sendJson(res, 401, { error: 'Authentication required.' });
    db.deleteApiKey(keyDelMatch[1], auth.workspace.id);
    return sendJson(res, 200, { ok: true });
  }

  // 11. Billing Checkout, Local Sandbox & Webhooks
  if (method === 'POST' && pathname === '/api/billing/checkout') {
    const b = await readJsonBody(req);
    const plan = String(b.plan || 'pro');
    const cycle = b.billingCycle === 'yearly' ? 'yearly' : 'monthly';
    const keyName = cycle === 'yearly' && (plan === 'pro' || plan === 'agency') ? `${plan}_yearly` : plan;
    const liveUrl = config.checkoutUrls[keyName] || config.checkoutUrls[plan] || '';

    if (liveUrl) {
      const checkoutUrl = buildHostedCheckoutUrl({
        provider: config.paymentProvider,
        baseUrl: liveUrl,
        workspaceId: auth.workspace?.id || '',
        email: auth.user?.email || b.email || '',
        plan,
        billingCycle: cycle,
        domain: b.domain || '',
        appUrl: config.appUrl,
      });
      return sendJson(res, 200, {
        ok: true,
        mode: 'live',
        provider: config.paymentProvider,
        checkoutUrl,
      });
    }

    if (!config.sandboxMode) {
      return sendJson(res, 503, {
        error: 'Checkout URL is not yet configured for this plan in .env.',
      });
    }

    return sendJson(res, 200, {
      ok: true,
      mode: 'sandbox',
      plan,
      billingCycle: cycle,
      suggestedEmail: auth.user?.email || b.email || 'founder@demo.local',
    });
  }

  if (method === 'POST' && pathname === '/api/billing/sandbox-complete') {
    if (!config.sandboxMode) {
      return sendJson(res, 403, { error: 'Sandbox billing is disabled when live checkout URLs are configured.' });
    }
    const b = await readJsonBody(req);
    const payload = {
      event_id: `sb_${crypto.randomUUID()}`,
      event_name: 'checkout.completed',
      email: auth.user?.email || b.email || 'founder@demo.local',
      workspace_id: auth.workspace?.id || null,
      plan: b.plan || 'pro',
      billing_cycle: b.billingCycle || 'monthly',
      domain: b.domain || null,
    };
    const rawBuf = Buffer.from(JSON.stringify(payload), 'utf8');
    const sig = crypto.createHmac('sha256', config.webhookSecret).update(rawBuf).digest('hex');
    const verified = verifyWebhookSignature({
      provider: 'sandbox',
      rawBody: rawBuf,
      headers: { 'x-citegrid-sandbox-signature': sig },
      secret: config.webhookSecret,
      sandboxMode: config.sandboxMode,
    });
    if (!verified.ok) return sendJson(res, 403, { error: verified.reason });

    const out = processVerifiedWebhook({ db, config, provider: 'sandbox', payload });
    if (!out.ok) return sendJson(res, 400, { error: out.reason });

    const ws = db.getWorkspaceById(out.workspaceId);
    const owner = db.getUserById(ws.owner_user_id);
    setSessionCookie(res, owner, config);
    return sendJson(res, 200, out);
  }

  const whMatch = pathname.match(/^\/api\/webhooks\/(lemonsqueezy|polar|stripe|sandbox)$/i);
  if (method === 'POST' && whMatch) {
    const provider = whMatch[1].toLowerCase();
    const rawBuf = await readRawBody(req);
    const verified = verifyWebhookSignature({
      provider,
      rawBody: rawBuf,
      headers: req.headers,
      secret: config.webhookSecret,
      sandboxMode: config.sandboxMode,
    });
    if (!verified.ok) {
      return sendJson(res, 401, { error: verified.reason });
    }
    let payload;
    try {
      payload = JSON.parse(rawBuf.toString('utf8'));
    } catch {
      return sendJson(res, 400, { error: 'Invalid webhook JSON payload' });
    }
    const out = processVerifiedWebhook({ db, config, provider, payload });
    return sendJson(res, out.ok ? 200 : 400, out);
  }

  // 12. Agency Embeddable Lead-Capture Widget Endpoint
  if (method === 'POST' && pathname === '/api/embed/audit') {
    try {
      const b = await readJsonBody(req);
      if (!b.workspaceId || !b.email || !String(b.email).includes('@')) {
        return sendJson(res, 400, { error: 'workspaceId and valid email are required.' });
      }
      const ws = db.getWorkspaceById(b.workspaceId);
      if (!ws || !canUseWhiteLabel(ws)) {
        return sendJson(res, 403, { error: 'Embeddable widget belongs to an inactive or non-Agency workspace.' });
      }
      const result = await runAudit({
        mode: 'url',
        url: b.url || '',
        allowLocalTestTargets: config.allowLocalTestTargets,
      });
      const saved = db.saveAudit({ ...result, workspaceId: ws.id, isPublic: false });
      const lead = db.recordAgencyLead({
        workspaceId: ws.id,
        leadEmail: b.email,
        scannedDomain: saved.domain,
        score: saved.overallScore,
        auditSlug: saved.slug,
      });
      return sendJson(res, 200, {
        ok: true,
        leadId: lead.id,
        score: saved.overallScore,
        grade: saved.grade,
        reportPath: `/report/${saved.slug}/whitelabel`,
      });
    } catch (err) {
      return sendJson(res, 400, { error: err?.message || 'Embed audit failed' });
    }
  }

  // 13. Revenue estimator API
  if (method === 'POST' && pathname === '/api/tools/revenue-estimate') {
    const b = await readJsonBody(req);
    return sendJson(res, 200, { ok: true, estimate: estimateRevenueAtRisk(b) });
  }

  return sendJson(res, 404, { error: 'API endpoint not found.' });
}
