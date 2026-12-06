import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

/**
 * Initializes SQLite database (WAL mode, FK enforced) and exposes repository helpers.
 */
export function createDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      plan TEXT NOT NULL DEFAULT 'free',
      billing_cycle TEXT NOT NULL DEFAULT 'monthly',
      license_key TEXT UNIQUE,
      fix_pack_domain TEXT,
      brand_name TEXT,
      brand_color TEXT DEFAULT '#10b981',
      brand_logo_url TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audits (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      workspace_id TEXT,
      domain TEXT NOT NULL,
      target_url TEXT NOT NULL,
      input_mode TEXT NOT NULL,
      overall_score INTEGER NOT NULL,
      grade TEXT NOT NULL,
      pillar_scores_json TEXT NOT NULL,
      findings_json TEXT NOT NULL,
      bots_matrix_json TEXT NOT NULL,
      fix_kit_json TEXT NOT NULL,
      meta_json TEXT NOT NULL,
      is_public INTEGER NOT NULL DEFAULT 1,
      is_benchmark_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audits_domain ON audits(domain);
    CREATE INDEX IF NOT EXISTS idx_audits_created ON audits(created_at DESC);

    CREATE TABLE IF NOT EXISTS monitors (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      domain TEXT NOT NULL,
      target_url TEXT NOT NULL,
      webhook_url TEXT,
      min_score_threshold INTEGER NOT NULL DEFAULT 75,
      last_score INTEGER,
      last_checked_at TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS monitor_runs (
      id TEXT PRIMARY KEY,
      monitor_id TEXT NOT NULL,
      audit_id TEXT NOT NULL,
      score INTEGER NOT NULL,
      delta INTEGER NOT NULL DEFAULT 0,
      alert_sent INTEGER NOT NULL DEFAULT 0,
      alert_reason TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (monitor_id) REFERENCES monitors(id) ON DELETE CASCADE,
      FOREIGN KEY (audit_id) REFERENCES audits(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS webhook_events (
      event_id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      event_name TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      processed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      name TEXT NOT NULL,
      key_prefix TEXT NOT NULL,
      key_hash TEXT NOT NULL UNIQUE,
      requests_month INTEGER NOT NULL DEFAULT 0,
      last_used_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS agency_leads (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      lead_email TEXT NOT NULL,
      scanned_domain TEXT NOT NULL,
      score INTEGER NOT NULL,
      audit_slug TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS usage_daily (
      key_id TEXT NOT NULL,
      day TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (key_id, day)
    );
  `);

  const nowIso = () => new Date().toISOString();
  const uid = (prefix) => `${prefix}_${crypto.randomBytes(8).toString('hex')}`;

  function hydrateAudit(row) {
    if (!row) return null;
    return {
      id: row.id,
      slug: row.slug,
      workspaceId: row.workspace_id,
      domain: row.domain,
      targetUrl: row.target_url,
      inputMode: row.input_mode,
      overallScore: row.overall_score,
      grade: row.grade,
      pillars: JSON.parse(row.pillar_scores_json),
      findings: JSON.parse(row.findings_json),
      botsMatrix: JSON.parse(row.bots_matrix_json),
      fixKit: JSON.parse(row.fix_kit_json),
      meta: JSON.parse(row.meta_json),
      isPublic: Boolean(row.is_public),
      isBenchmarkDemo: Boolean(row.is_benchmark_demo),
      createdAt: row.created_at,
    };
  }

  return {
    raw: db,
    close() {
      db.close();
    },
    healthCheck() {
      const r = db.prepare('SELECT COUNT(*) AS cnt FROM audits').get();
      return { ok: true, auditsTotal: Number(r.cnt) };
    },
    createUserWithWorkspace({ email, passwordHash, name, workspaceName }) {
      const normalizedEmail = email.trim().toLowerCase();
      const userId = uid('usr');
      const wsId = uid('ws');
      const ts = nowIso();
      db.prepare(
        'INSERT INTO users (id, email, password_hash, name, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(userId, normalizedEmail, passwordHash, name.trim(), ts);
      db.prepare(
        `INSERT INTO workspaces (id, owner_user_id, name, plan, billing_cycle, created_at, updated_at)
         VALUES (?, ?, ?, 'free', 'monthly', ?, ?)`
      ).run(wsId, userId, workspaceName || `${name.trim()} Workspace`, ts, ts);
      return {
        user: this.getUserById(userId),
        workspace: this.getWorkspaceById(wsId),
      };
    },
    getUserByEmail(email) {
      return db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase()) || null;
    },
    getUserById(id) {
      return db.prepare('SELECT id, email, name, created_at FROM users WHERE id = ?').get(id) || null;
    },
    getWorkspaceByUserId(userId) {
      return db.prepare('SELECT * FROM workspaces WHERE owner_user_id = ? LIMIT 1').get(userId) || null;
    },
    getWorkspaceById(id) {
      return db.prepare('SELECT * FROM workspaces WHERE id = ?').get(id) || null;
    },
    getWorkspaceByLicenseKey(licenseKey) {
      return db.prepare('SELECT * FROM workspaces WHERE license_key = ?').get(licenseKey.trim()) || null;
    },
    updateWorkspacePlan(workspaceId, { plan, billingCycle, licenseKey, fixPackDomain }) {
      const ts = nowIso();
      db.prepare(
        `UPDATE workspaces
         SET plan = ?, billing_cycle = ?, license_key = COALESCE(?, license_key),
             fix_pack_domain = COALESCE(?, fix_pack_domain), updated_at = ?
         WHERE id = ?`
      ).run(plan, billingCycle || 'monthly', licenseKey || null, fixPackDomain || null, ts, workspaceId);
      return this.getWorkspaceById(workspaceId);
    },
    updateWorkspaceBranding(workspaceId, { brandName, brandColor, brandLogoUrl }) {
      const ts = nowIso();
      db.prepare(
        `UPDATE workspaces
         SET brand_name = ?, brand_color = ?, brand_logo_url = ?, updated_at = ?
         WHERE id = ?`
      ).run(brandName || null, brandColor || '#10b981', brandLogoUrl || null, ts, workspaceId);
      return this.getWorkspaceById(workspaceId);
    },
    assignOrCreateLicenseWorkspace({ email, plan, billingCycle, licenseKey, fixPackDomain }) {
      const normalizedEmail = email.trim().toLowerCase();
      let user = this.getUserByEmail(normalizedEmail);
      let ws;
      if (!user) {
        const placeholderPass = `unclaimed_${crypto.randomBytes(24).toString('hex')}`;
        const created = this.createUserWithWorkspace({
          email: normalizedEmail,
          passwordHash: placeholderPass,
          name: normalizedEmail.split('@')[0],
          workspaceName: `${normalizedEmail.split('@')[0]} Workspace`,
        });
        user = created.user;
        ws = created.workspace;
      } else {
        ws = this.getWorkspaceByUserId(user.id);
      }
      ws = this.updateWorkspacePlan(ws.id, { plan, billingCycle, licenseKey, fixPackDomain });
      return { user, workspace: ws };
    },
    saveAudit(audit) {
      const id = audit.id || uid('aud');
      const ts = audit.createdAt || nowIso();
      const baseSlug = (audit.domain || 'site')
        .toLowerCase()
        .replace(/[^a-z0-9.-]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 32);
      const slug = audit.slug || `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;
      db.prepare(
        `INSERT INTO audits (
          id, slug, workspace_id, domain, target_url, input_mode,
          overall_score, grade, pillar_scores_json, findings_json,
          bots_matrix_json, fix_kit_json, meta_json, is_public, is_benchmark_demo, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        slug,
        audit.workspaceId || null,
        audit.domain,
        audit.targetUrl,
        audit.inputMode || 'url',
        audit.overallScore,
        audit.grade,
        JSON.stringify(audit.pillars),
        JSON.stringify(audit.findings),
        JSON.stringify(audit.botsMatrix),
        JSON.stringify(audit.fixKit),
        JSON.stringify(audit.meta || {}),
        audit.isPublic === false ? 0 : 1,
        audit.isBenchmarkDemo ? 1 : 0,
        ts
      );
      return this.getAuditBySlug(slug);
    },
    getAuditBySlug(slug) {
      const row = db.prepare('SELECT * FROM audits WHERE slug = ?').get(slug);
      return hydrateAudit(row);
    },
    getLatestAuditByDomain(domain) {
      const row = db
        .prepare('SELECT * FROM audits WHERE domain = ? ORDER BY created_at DESC LIMIT 1')
        .get(domain.toLowerCase());
      return hydrateAudit(row);
    },
    listPublicAudits(limit = 30) {
      const rows = db
        .prepare(
          `SELECT id, slug, domain, target_url, input_mode, overall_score, grade,
                  pillar_scores_json, is_benchmark_demo, created_at
           FROM audits
           WHERE is_public = 1
           ORDER BY created_at DESC
           LIMIT ?`
        )
        .all(limit);
      return rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        domain: r.domain,
        targetUrl: r.target_url,
        inputMode: r.input_mode,
        overallScore: r.overall_score,
        grade: r.grade,
        pillars: JSON.parse(r.pillar_scores_json),
        isBenchmarkDemo: Boolean(r.is_benchmark_demo),
        createdAt: r.created_at,
      }));
    },
    listWorkspaceAudits(workspaceId, limit = 25) {
      const rows = db
        .prepare(
          `SELECT id, slug, domain, target_url, overall_score, grade, created_at
           FROM audits WHERE workspace_id = ? ORDER BY created_at DESC LIMIT ?`
        )
        .all(workspaceId, limit);
      return rows;
    },
    recordWebhookEvent({ eventId, provider, eventName, payload }) {
      const existing = db
        .prepare('SELECT event_id FROM webhook_events WHERE event_id = ?')
        .get(eventId);
      if (existing) return false;
      db.prepare(
        `INSERT INTO webhook_events (event_id, provider, event_name, payload_json, processed_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(eventId, provider, eventName, JSON.stringify(payload), nowIso());
      return true;
    },
    createMonitor({ workspaceId, domain, targetUrl, webhookUrl, minScoreThreshold = 75, lastScore = null }) {
      const id = uid('mon');
      const ts = nowIso();
      db.prepare(
        `INSERT INTO monitors (id, workspace_id, domain, target_url, webhook_url, min_score_threshold, last_score, last_checked_at, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
      ).run(id, workspaceId, domain, targetUrl, webhookUrl || null, Number(minScoreThreshold), lastScore, lastScore !== null ? ts : null, ts);
      return this.getMonitorById(id);
    },
    getMonitorById(id) {
      return db.prepare('SELECT * FROM monitors WHERE id = ?').get(id) || null;
    },
    listMonitorsByWorkspace(workspaceId) {
      return db
        .prepare('SELECT * FROM monitors WHERE workspace_id = ? ORDER BY created_at DESC')
        .all(workspaceId);
    },
    listActiveMonitors() {
      return db.prepare("SELECT * FROM monitors WHERE status = 'active'").all();
    },
    countMonitorsByWorkspace(workspaceId) {
      const r = db
        .prepare('SELECT COUNT(*) AS cnt FROM monitors WHERE workspace_id = ?')
        .get(workspaceId);
      return Number(r.cnt);
    },
    deleteMonitor(id, workspaceId) {
      const res = db
        .prepare('DELETE FROM monitors WHERE id = ? AND workspace_id = ?')
        .run(id, workspaceId);
      return res.changes > 0;
    },
    recordMonitorRun({ monitorId, auditId, score, delta, alertSent, alertReason }) {
      const id = uid('run');
      const ts = nowIso();
      db.prepare(
        `INSERT INTO monitor_runs (id, monitor_id, audit_id, score, delta, alert_sent, alert_reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(id, monitorId, auditId, score, delta, alertSent ? 1 : 0, alertReason || null, ts);
      db.prepare(
        'UPDATE monitors SET last_score = ?, last_checked_at = ? WHERE id = ?'
      ).run(score, ts, monitorId);
      return db.prepare('SELECT * FROM monitor_runs WHERE id = ?').get(id);
    },
    listMonitorRuns(monitorId, limit = 15) {
      return db
        .prepare('SELECT * FROM monitor_runs WHERE monitor_id = ? ORDER BY created_at DESC LIMIT ?')
        .all(monitorId, limit);
    },
    createApiKey({ workspaceId, name, keyPrefix, keyHash }) {
      const id = uid('ak');
      const ts = nowIso();
      db.prepare(
        `INSERT INTO api_keys (id, workspace_id, name, key_prefix, key_hash, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(id, workspaceId, name, keyPrefix, keyHash, ts);
      return db.prepare('SELECT id, workspace_id, name, key_prefix, requests_month, last_used_at, created_at FROM api_keys WHERE id = ?').get(id);
    },
    listApiKeysByWorkspace(workspaceId) {
      return db
        .prepare(
          'SELECT id, workspace_id, name, key_prefix, requests_month, last_used_at, created_at FROM api_keys WHERE workspace_id = ? ORDER BY created_at DESC'
        )
        .all(workspaceId);
    },
    findApiKeyByHash(keyHash) {
      return db.prepare('SELECT * FROM api_keys WHERE key_hash = ?').get(keyHash) || null;
    },
    incrementApiKeyUsage(id) {
      db.prepare(
        'UPDATE api_keys SET requests_month = requests_month + 1, last_used_at = ? WHERE id = ?'
      ).run(nowIso(), id);
    },
    deleteApiKey(id, workspaceId) {
      const res = db
        .prepare('DELETE FROM api_keys WHERE id = ? AND workspace_id = ?')
        .run(id, workspaceId);
      return res.changes > 0;
    },
    recordAgencyLead({ workspaceId, leadEmail, scannedDomain, score, auditSlug }) {
      const id = uid('lead');
      db.prepare(
        `INSERT INTO agency_leads (id, workspace_id, lead_email, scanned_domain, score, audit_slug, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(id, workspaceId, leadEmail.trim().toLowerCase(), scannedDomain, score, auditSlug, nowIso());
      return db.prepare('SELECT * FROM agency_leads WHERE id = ?').get(id);
    },
    listAgencyLeads(workspaceId, limit = 50) {
      return db
        .prepare('SELECT * FROM agency_leads WHERE workspace_id = ? ORDER BY created_at DESC LIMIT ?')
        .all(workspaceId, limit);
    },
    getDailyUsage(keyId, day) {
      const r = db
        .prepare('SELECT count FROM usage_daily WHERE key_id = ? AND day = ?')
        .get(keyId, day);
      return r ? Number(r.count) : 0;
    },
    incrementDailyUsage(keyId, day) {
      db.prepare(
        `INSERT INTO usage_daily (key_id, day, count) VALUES (?, ?, 1)
         ON CONFLICT(key_id, day) DO UPDATE SET count = count + 1`
      ).run(keyId, day);
      return this.getDailyUsage(keyId, day);
    },
  };
}
