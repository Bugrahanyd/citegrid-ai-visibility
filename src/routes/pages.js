import fs from 'node:fs';
import path from 'node:path';
import { escHtml, sendHtml, sendJson } from './security.js';
import { renderLayout } from '../web/layout.js';
import { DICT, getLangFromCookies } from '../web/i18n.js';
import { parseCookies, verifySessionToken } from '../billing/licensing.js';
import { PLANS, canUseWhiteLabel, getDailyAuditLimit } from '../billing/plans.js';
import { PRESET_BUNDLES } from '../engine/index.js';
import { renderBadgeSvg, renderOgCardSvg } from '../growth/badgeSvg.js';
import { listSeoGuides, getSeoGuideBySlug } from '../growth/seoGuides.js';
import { listVsPages, getVsPageBySlug } from '../growth/vsPages.js';
import { buildOpenApiSpec } from '../growth/openApi.js';
import {
  buildSelfRobotsTxt,
  buildSelfLlmsTxt,
  buildSelfLlmsFullTxt,
  buildSelfAgentJson,
  buildSitemapXml,
} from '../growth/selfManifests.js';
import { buildDistributionAssets } from '../growth/distributionPack.js';

function getSessionAuth(req, db, config) {
  const cookies = parseCookies(req.headers.cookie || '');
  const lang = getLangFromCookies(cookies);
  const claims = verifySessionToken(cookies.cg_session, config.sessionSecret);
  if (!claims?.userId) return { user: null, workspace: null, lang };
  const user = db.getUserById(claims.userId);
  const workspace = user ? db.getWorkspaceByUserId(user.id) : null;
  return { user, workspace, lang };
}

function scoreColor(score) {
  if (score >= 88) return '#10b981';
  if (score >= 75) return '#06b6d4';
  if (score >= 55) return '#f59e0b';
  return '#f43f5e';
}

function renderHomePage({ auth, config }) {
  const t = DICT[auth.lang] || DICT.en;
  const presetOptions = Object.entries(PRESET_BUNDLES)
    .map(([k, v]) => `<option value="${escHtml(k)}">${escHtml(v.label)}</option>`)
    .join('');

  const content = `
  <section class="hero">
    <span class="pill">${escHtml(t.heroBadge)}</span>
    <h1>${escHtml(t.heroTitle)}</h1>
    <p class="hero-sub">${escHtml(t.heroSub)}</p>

    <div class="card scanner-box">
      <form id="scannerForm">
        <div class="mode-tabs" role="tablist">
          <button type="button" class="tab-btn active" data-mode="url">${escHtml(t.modeUrl)}</button>
          <button type="button" class="tab-btn" data-mode="html">${escHtml(t.modeHtml)}</button>
          <button type="button" class="tab-btn" data-mode="site">${escHtml(t.modeSite)}</button>
          <button type="button" class="tab-btn" data-mode="preset">${escHtml(t.modePreset)}</button>
        </div>

        <div id="panelUrl">
          <div class="input-row">
            <input type="text" id="urlInput" placeholder="https://yourcompany.com" aria-label="Website URL to audit">
            <button type="submit" class="btn btn-primary" id="runAuditBtn" data-label="${escHtml(t.runAuditBtn)}">${escHtml(t.runAuditBtn)}</button>
          </div>
          <p class="muted" style="font-size:0.82rem;margin:8px 0 0;">Free 5 live audits/day · No login required · SSRF-protected honest crawler (CiteGridBot/1.0)</p>
        </div>

        <div id="panelHtml" class="hidden">
          <input type="text" id="htmlDomainInput" placeholder="yourcompany.com" style="margin-bottom:10px;" aria-label="Domain name">
          <textarea id="htmlCodeInput" rows="5" placeholder="Paste raw HTML source (works even behind Cloudflare WAF or local staging)..."></textarea>
          <div style="margin-top:10px;display:flex;justify-content:flex-end;">
            <button type="submit" class="btn btn-primary">${escHtml(t.runAuditBtn)}</button>
          </div>
        </div>

        <div id="panelSite" class="hidden">
          <div class="input-row">
            <input type="text" id="siteUrlInput" placeholder="https://yourcompany.com (crawls root + pricing/docs/nav pages)" aria-label="Site root URL">
            <button type="submit" class="btn btn-primary">Crawl Up to 5 Pages</button>
          </div>
          <p class="muted" style="font-size:0.82rem;margin:8px 0 0;">Finds weakest subpages automatically across /pricing, /docs, /about, and top navigation links.</p>
        </div>

        <div id="panelPreset" class="hidden">
          <div class="input-row">
            <select id="presetSelect" aria-label="Benchmark preset">${presetOptions}</select>
            <button type="submit" class="btn btn-primary">Inspect Demo Report</button>
          </div>
        </div>

        <div class="preset-row">
          <span class="muted" style="font-size:0.82rem;align-self:center;">Instant demos:</span>
          <button type="button" class="btn btn-sm" data-preset-run="saas-spa">SaaS Empty SPA</button>
          <button type="button" class="btn btn-sm" data-preset-run="ecommerce-blocked">Shopify Blocked</button>
          <button type="button" class="btn btn-sm" data-preset-run="devtools-partial">DevTools Partial</button>
          <button type="button" class="btn btn-sm" data-preset-run="local-clinic">Local Clinic</button>
        </div>
        <div id="scannerError" class="badge badge-critical hidden" style="margin-top:12px;padding:10px 14px;border-radius:10px;display:block;"></div>
      </form>
    </div>

    <div id="liveAuditResult" class="hidden" style="text-align:left;"></div>
  </section>

  <section class="section">
    <div class="grid-3">
      <div class="card">
        <h3>1. AI Search vs Training Bot Split</h3>
        <p class="muted">Evaluates RFC 9309 <code>robots.txt</code> rules and HTTP <code>X-Robots-Tag</code> headers across 8 bots so you welcome <code>OAI-SearchBot</code>, <code>Claude-SearchBot</code>, and <code>PerplexityBot</code>.</p>
      </div>
      <div class="card">
        <h3>2. /llms.txt, X-Ray &amp; @id Graph</h3>
        <p class="muted">Validates <code>/llms.txt</code> token budgets, exposes a Zero-JS Crawler X-Ray view, and catches trailing commas or disconnected Schema.org JSON-LD blocks.</p>
      </div>
      <div class="card">
        <h3>3. Production 6-File Fix Kit (.zip)</h3>
        <p class="muted">Generates stack-tailored <code>llms.txt</code>, <code>llms-full.txt</code>, <code>robots.txt</code>, <code>schema-graph.jsonld</code>, <code>agent.json</code>, and deterministic score projections.</p>
      </div>
    </div>
  </section>

  <section class="section" id="calculator">
    <div class="card" id="revenueCalc">
      <h2 class="section-title">${escHtml(t.calcHeading)}</h2>
      <p class="muted">Every assumption is exposed in plain math below so CFOs and growth leads can inspect conservative, base, and upside cases.</p>
      <div class="grid-4" style="margin-top:14px;">
        <div><label class="muted" style="font-size:0.82rem;">Monthly Organic Visits</label><input type="number" id="calcTraffic" value="25000"></div>
        <div><label class="muted" style="font-size:0.82rem;">Conversion Rate (%)</label><input type="number" step="0.1" id="calcCvr" value="2.2"></div>
        <div><label class="muted" style="font-size:0.82rem;">Avg Customer Value ($)</label><input type="number" id="calcAcv" value="99"></div>
        <div><label class="muted" style="font-size:0.82rem;">Current AI Score (0-100)</label><input type="number" id="calcScore" value="38"></div>
      </div>
      <div style="margin-top:14px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px;">
        <div style="min-width:220px;">
          <label class="muted" style="font-size:0.82rem;">Discovery Share Scenario</label>
          <select id="calcScenario">
            <option value="conservative">Conservative (12% AI Share)</option>
            <option value="base" selected>Base Case (22% AI Share)</option>
            <option value="upside">High-Intent SaaS (35% AI Share)</option>
          </select>
        </div>
        <div style="text-align:right;">
          <div class="muted" style="font-size:0.82rem;">Estimated Revenue at Risk</div>
          <div style="font-size:1.75rem;font-weight:900;color:var(--warn);" id="calcOutMonthly">$0/mo</div>
          <div class="muted" style="font-size:0.86rem;" id="calcOutAnnual">$0/yr</div>
        </div>
      </div>
      <div class="muted" style="margin-top:10px;font-size:0.8rem;">Formula: <code id="calcOutFormula"></code></div>
    </div>
  </section>

  <section class="section" id="compare">
    <div class="card">
      <h2 class="section-title">${escHtml(t.compareHeading)}</h2>
      <p class="muted">Compare your domain directly against your #1 category competitor across all 6 AI pillars (Pro, Agency, Scale, and Fix-Pack).</p>
      <form id="compareForm" class="grid-3" style="margin-top:14px;align-items:end;">
        <div><label class="muted" style="font-size:0.82rem;">Your Domain / URL</label><input type="text" id="cmpPrimary" placeholder="https://yoursite.com"></div>
        <div><label class="muted" style="font-size:0.82rem;">Competitor URL</label><input type="text" id="cmpCompetitor" placeholder="https://competitor.com"></div>
        <div><button type="submit" class="btn btn-primary" style="width:100%;">Compare AI Visibility</button></div>
      </form>
      <div id="compareResult" class="hidden" style="margin-top:16px;"></div>
    </div>
  </section>

  <section class="section" id="comparison">
    <h2 class="section-title">${escHtml(t.vsMatrixHeading)}</h2>
    <div class="card" style="overflow-x:auto;">
      <table>
        <thead>
          <tr><th>Capability</th><th>CiteGrid</th><th>Ahrefs / Semrush</th><th>Screaming Frog</th></tr>
        </thead>
        <tbody>
          <tr><td>OAI-SearchBot vs GPTBot Split Audit</td><td><span class="badge badge-pass">Built-In (8 Bots)</span></td><td>Limited</td><td>Manual Config</td></tr>
          <tr><td>/llms.txt &amp; /.well-known/agent.json Spec</td><td><span class="badge badge-pass">Deterministic + Token Count</span></td><td>No</td><td>No</td></tr>
          <tr><td>Zero-JS Empty SPA Shell Detection</td><td><span class="badge badge-pass">Instant Raw-HTML X-Ray</span></td><td>Partial</td><td>Requires JS Render</td></tr>
          <tr><td>Ready-to-Deploy 6-File Fix Kit (.zip)</td><td><span class="badge badge-pass">Auto-Generated</span></td><td>Reports Only</td><td>Reports Only</td></tr>
          <tr><td>One-Time Fix-Pack Option (No Sub)</td><td><span class="badge badge-pass">$29 Once</span></td><td>No ($129+/mo)</td><td>$259/yr</td></tr>
        </tbody>
      </table>
      <div style="margin-top:12px;display:flex;gap:12px;flex-wrap:wrap;font-size:0.85rem;">
        <a href="/vs/ahrefs">CiteGrid vs Ahrefs</a> ·
        <a href="/vs/screaming-frog">CiteGrid vs Screaming Frog</a> ·
        <a href="/vs/semrush">CiteGrid vs Semrush</a> ·
        <a href="/vs/manual-audit">CiteGrid vs Manual Audit</a>
      </div>
    </div>
  </section>

  <section class="section" id="pricing">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:18px;">
      <div>
        <h2 class="section-title" style="margin-bottom:4px;">${escHtml(t.pricingTitle)}</h2>
        <p class="muted" style="margin:0;">Merchant-of-Record global checkout (VAT/GST handled automatically). Cancel anytime with 1 click.</p>
      </div>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
        <input type="email" id="checkoutEmailInput" placeholder="Billing email (for license key)" style="width:240px;padding:8px 12px;">
        <button type="button" class="btn btn-sm" id="billingCycleToggle">Switch to Yearly (Save 20%)</button>
      </div>
    </div>
    <div id="checkoutStatusBanner" class="card hidden" style="margin-bottom:16px;border-color:var(--accent);"></div>

    <div class="grid-4">
      <div class="card">
        <div class="muted" style="font-size:0.82rem;">FREE DIAGNOSTIC</div>
        <div style="font-size:2rem;font-weight:900;margin:6px 0;">$0</div>
        <ul style="padding-left:18px;font-size:0.88rem;color:var(--muted);">
          <li>5 live audits / day</li>
          <li>Full 6-pillar score &amp; findings</li>
          <li>3 free standalone generators</li>
          <li>Shareable report &amp; SVG badge</li>
        </ul>
        <a href="#scannerForm" class="btn" style="width:100%;margin-top:10px;">Run Free Audit</a>
      </div>

      <div class="card" style="border-color:rgba(6,182,212,0.5);">
        <div class="badge badge-info">ONE-TIME OPTION</div>
        <div style="font-size:2rem;font-weight:900;margin:6px 0;">$29 <span class="muted" style="font-size:0.85rem;">once</span></div>
        <ul style="padding-left:18px;font-size:0.88rem;color:var(--muted);">
          <li>Full 6-file Production Fix Kit (.zip)</li>
          <li>1 domain + stack-specific handoff</li>
          <li>1-on-1 competitor benchmark</li>
          <li>Zero recurring subscription</li>
        </ul>
        <button type="button" class="btn" style="width:100%;margin-top:10px;" data-checkout="fix_pack">Buy $29 Fix-Pack</button>
      </div>

      <div class="card" style="border-color:var(--accent);">
        <div class="badge badge-pass">MOST POPULAR</div>
        <div style="font-size:2rem;font-weight:900;margin:6px 0;" data-price-monthly="$49/mo" data-price-yearly="$39/mo">$49/mo</div>
        <ul style="padding-left:18px;font-size:0.88rem;color:var(--muted);">
          <li>Unlimited Fix Kits &amp; audits</li>
          <li>10 continuously monitored domains</li>
          <li>Slack/Discord drift webhook alerts</li>
          <li>1,000 API requests/mo + CLI</li>
        </ul>
        <button type="button" class="btn btn-primary" style="width:100%;margin-top:10px;" data-checkout="pro">Start Pro</button>
      </div>

      <div class="card">
        <div class="muted" style="font-size:0.82rem;">AGENCY WHITE-LABEL</div>
        <div style="font-size:2rem;font-weight:900;margin:6px 0;" data-price-monthly="$199/mo" data-price-yearly="$159/mo">$199/mo</div>
        <ul style="padding-left:18px;font-size:0.88rem;color:var(--muted);">
          <li>100 monitored domains</li>
          <li>White-label client PDF/HTML reports</li>
          <li>Bulk CSV scanner + embed lead widget</li>
          <li>10,000 API requests/mo</li>
        </ul>
        <button type="button" class="btn" style="width:100%;margin-top:10px;" data-checkout="agency">Start Agency</button>
      </div>
    </div>

    <div class="card" style="margin-top:16px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:16px;">
      <div>
        <span class="badge badge-info">ENTERPRISE / SCALE</span>
        <h3 style="margin:6px 0 4px;">Scale Plan — $799/mo</h3>
        <p class="muted" style="margin:0;font-size:0.9rem;">1,000 monitored domains · 50,000 API req/mo · CI/CD team gates · Multi-brand white-label · Portfolio export</p>
      </div>
      <button type="button" class="btn btn-primary" data-checkout="scale">Start Scale ($799/mo)</button>
    </div>
  </section>

  <section class="section" id="security">
    <div class="card">
      <h2 class="section-title">${escHtml(t.securityHeading)}</h2>
      <div class="grid-3" style="margin-top:12px;">
        <div>
          <strong>SSRF &amp; Network Isolation</strong>
          <p class="muted" style="font-size:0.88rem;">Strict DNS resolution checks block loopback, private RFC1918 ranges, cloud metadata (169.254.169.254), and credentialed URLs before outbound fetch.</p>
        </div>
        <div>
          <strong>Zero-Data-Retention Crawling</strong>
          <p class="muted" style="font-size:0.88rem;">CiteGrid parses only public HTTP HTML, robots.txt, llms.txt, and JSON-LD in memory. We never store raw third-party HTML bodies or PII.</p>
        </div>
        <div>
          <strong>HMAC-SHA256 &amp; CSP</strong>
          <p class="muted" style="font-size:0.88rem;">All billing webhooks require raw-body HMAC-SHA256 signature validation, idempotent replay protection, scrypt passwords, and strict Content-Security-Policy headers.</p>
        </div>
      </div>
    </div>
  </section>

  <section class="section">
    <h2 class="section-title">${escHtml(t.freeToolsTitle)}</h2>
    <div class="grid-3">
      <a class="card" href="/tools/llms-txt-generator"><strong>/llms.txt Generator</strong><p class="muted" style="margin:6px 0 0;">Build an llmstxt.org compliant index with live token count.</p></a>
      <a class="card" href="/tools/ai-robots-builder"><strong>AI robots.txt Builder</strong><p class="muted" style="margin:6px 0 0;">Separate live AI search citations from training scrapers.</p></a>
      <a class="card" href="/tools/jsonld-entity-graph"><strong>JSON-LD Entity Graph Builder</strong><p class="muted" style="margin:6px 0 0;">Generate @id-linked Organization, Product &amp; FAQ schemas.</p></a>
    </div>
  </section>

  <section class="section">
    <h2 class="section-title">Frequently Asked Questions</h2>
    <div class="card">
      <details open style="margin-bottom:12px;">
        <summary><strong>Does CiteGrid inspect my site using real crawlers or fake LLM guesses?</strong></summary>
        <p class="muted">Every audit fetches your real HTML, /robots.txt, /llms.txt, /llms-full.txt, and /.well-known/agent.json over HTTP and runs 100% deterministic parsers with zero hallucinated scores.</p>
      </details>
      <details style="margin-bottom:12px;">
        <summary><strong>What if Cloudflare WAF blocks automated scanners?</strong></summary>
        <p class="muted">Switch to the Paste HTML tab above to inspect your rendered DOM directly, and use our Cloudflare WAF guide to whitelist verified AI Search bots safely.</p>
      </details>
      <details>
        <summary><strong>How does the CI/CD CLI gate work?</strong></summary>
        <p class="muted">Run <code>node cli/citegrid-check.mjs https://staging.example.com --min-score 80 --fail-on-blocked-bot</code> in GitHub Actions to fail pull requests before a bad deploy blocks OAI-SearchBot.</p>
      </details>
    </div>
  </section>`;

  return renderLayout({
    title: 'CiteGrid — AI Search & Agent Visibility Engine',
    description: 'Deterministic 6-pillar AI search audit for OAI-SearchBot, PerplexityBot, /llms.txt, JSON-LD graphs, and Zero-JS SSR readiness.',
    canonicalPath: '/',
    appUrl: config.appUrl,
    lang: auth.lang,
    user: auth.user,
    workspace: auth.workspace,
    content,
  });
}

function renderReportPage({ audit, whiteLabelWorkspace, auth, config }) {
  const color = scoreColor(audit.overallScore);
  const isWl = Boolean(whiteLabelWorkspace);
  const wlBrand = isWl
    ? {
        brandName: whiteLabelWorkspace.brand_name || whiteLabelWorkspace.name,
        brandColor: whiteLabelWorkspace.brand_color || '#10b981',
      }
    : null;

  const proj = audit.meta?.projectedImpact;
  const xray = audit.meta?.xray;
  const stack = audit.meta?.detectedStack;

  const pillarBars = Object.values(audit.pillars)
    .map((p) => {
      const checksHtml = Array.isArray(p.checks)
        ? `<ul style="margin:6px 0 0;padding-left:18px;font-size:0.8rem;" class="muted">${p.checks
            .map((c) => `<li>${c.passed ? 'PASS' : 'MISS'}: ${escHtml(c.label)} (${c.points}/${c.maxPoints})</li>`)
            .join('')}</ul>`
        : '';
      return `
      <div style="margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;">
          <span><strong>${escHtml(p.label)}</strong> <span class="muted">(${p.weight}%)</span></span>
          <strong style="color:${scoreColor(p.score)}">${p.score}/100</strong>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${p.score}%;background:${scoreColor(p.score)}"></div></div>
        ${checksHtml}
      </div>`;
    })
    .join('');

  const botRows = (audit.botsMatrix || [])
    .map(
      (b) => `
    <tr>
      <td><strong>${escHtml(b.bot)}</strong><div class="muted" style="font-size:0.78rem;">${escHtml(b.owner)}</div></td>
      <td>${escHtml(b.role)}</td>
      <td><span class="badge ${b.allowed ? 'badge-pass' : 'badge-critical'}">${b.allowed ? 'ALLOWED' : 'BLOCKED'}</span></td>
      <td class="muted">${escHtml(b.matchedRule)}</td>
    </tr>`
    )
    .join('');

  const findingCards = (audit.findings || [])
    .map(
      (f) => `
    <div class="card" style="margin-bottom:12px;">
      <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <div><span class="badge badge-${escHtml(f.severity)}">${escHtml(f.severity).toUpperCase()}</span> <strong style="margin-left:8px;">${escHtml(f.title)}</strong></div>
        ${f.impactPoints ? `<span class="muted">+${f.impactPoints} pts upside</span>` : ''}
      </div>
      <p style="margin:8px 0 4px;">${escHtml(f.plainEnglishDetail)}</p>
      <p class="muted" style="margin:0 0 6px;font-size:0.85rem;">Technical evidence: ${escHtml(f.technicalDetail)}</p>
      <div style="color:var(--accent);font-size:0.9rem;">Recommended action: ${escHtml(f.fixAction)}</div>
    </div>`
    )
    .join('');

  const fixFiles = audit.fixKit?.files || {};
  const fixKeys = Object.keys(fixFiles);
  const fixTabsHtml = fixKeys
    .map((k, idx) => `<button type="button" class="tab-btn ${idx === 0 ? 'active' : ''}" data-fix-tab="${escHtml(k)}">${escHtml(k)}</button>`)
    .join('');
  const fixPanesHtml = fixKeys
    .map(
      (k, idx) => `
      <div class="${idx === 0 ? '' : 'hidden'}" data-fix-pane="${escHtml(k)}">
        <pre class="code-block" id="repFix_${idx}">${escHtml(fixFiles[k])}</pre>
        <button type="button" class="btn btn-sm" data-copy-target="repFix_${idx}">Copy ${escHtml(k)}</button>
      </div>`
    )
    .join('');

  const badgeMarkdown = `[![CiteGrid AI Visibility](${config.appUrl}/badge/${encodeURIComponent(audit.domain)}.svg)](${config.appUrl}/report/${audit.slug})`;
  const topFixes = (audit.findings || [])
    .filter((f) => f.severity !== 'pass')
    .slice(0, 4)
    .map((f, i) => `${i + 1}. ${f.title} -> ${f.fixAction}`)
    .join('\n');
  const devEmailText = `Subject: Quick AI Search visibility fixes for ${audit.domain} (${audit.overallScore}/100)\n\nHi team,\n\nI ran an automated AI Search audit on ${audit.domain} (ChatGPT Search, Perplexity, Claude Search) and we scored ${audit.overallScore}/100 (Grade ${audit.grade}).\n\nTop priorities:\n${topFixes || '1. Maintain current AI discovery manifests.'}\n\nFull diagnostic report:\n${config.appUrl}/report/${audit.slug}\n\nWe can deploy the generated robots.txt, llms.txt, agent.json, and JSON-LD Fix Kit files directly from the report.`;

  const content = `
  <section class="section">
    ${
      proj
        ? `<div class="card" style="background:rgba(16,185,129,0.08);border-color:rgba(16,185,129,0.4);margin-bottom:16px;padding:14px 18px;">
            <strong>Projected Score After Deploying Fix Kit:</strong> ${proj.currentScore}/100 → <strong style="color:var(--accent);">${proj.projectedScore}/100 (Grade ${escHtml(proj.projectedGrade)}, +${proj.projectedGain} pts)</strong>
          </div>`
        : ''
    }

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:20px;">
        <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap;">
          <div class="score-ring" style="border-color:${color}">
            <div class="num" style="color:${color}">${audit.overallScore}</div>
            <div class="grd">Grade ${escHtml(audit.grade)}</div>
          </div>
          <div>
            ${audit.isBenchmarkDemo ? '<span class="badge badge-info">BENCHMARK DEMO</span>' : ''}
            ${stack ? `<span class="badge badge-info" style="margin-left:6px;">${escHtml(stack)}</span>` : ''}
            <h1 style="margin:6px 0;font-size:2rem;text-align:left;">${escHtml(audit.domain)}</h1>
            <p class="muted" style="margin:0;">Target: ${escHtml(audit.targetUrl)} · Mode: ${escHtml(audit.inputMode)}</p>
          </div>
        </div>
        <div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-sm" onclick="window.print()">Print / Save PDF</button>
          ${
            !isWl
              ? `<a class="btn btn-sm btn-primary" href="/api/audit/${escHtml(audit.slug)}/fix-kit.zip">Download Fix Kit (.zip)</a>
                 <button type="button" class="btn btn-sm" data-checkout="fix_pack" data-domain="${escHtml(audit.domain)}">Unlock $29 Fix-Pack</button>`
              : ''
          }
        </div>
      </div>
    </div>

    <div class="grid-2" style="margin-top:18px;">
      <div class="card">
        <h2>6-Pillar Diagnostic Breakdown</h2>
        ${pillarBars}
      </div>
      <div class="card">
        <h2>AI Crawler Policy Matrix</h2>
        <div style="overflow-x:auto;">
          <table><thead><tr><th>Bot</th><th>Role</th><th>Status</th><th>Rule</th></tr></thead><tbody>${botRows}</tbody></table>
        </div>
        ${
          xray
            ? `<div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);">
                <h3>AI Crawler X-Ray (Zero-JS Raw View)</h3>
                <p class="muted" style="font-size:0.85rem;">${xray.rawHtmlKb} KB HTML · ${xray.extractedWords} visible words (~${xray.estimatedTokens} tokens) · ${xray.textToHtmlPct}% text ratio · Truncation risk: <strong>${escHtml(xray.truncationRisk).toUpperCase()}</strong></p>
                <pre class="code-block">${escHtml((xray.excerpt200Words || '').slice(0, 500))}</pre>
              </div>`
            : ''
        }
      </div>
    </div>

    ${
      fixKeys.length > 0
        ? `<div class="card no-print" style="margin-top:18px;" data-fix-viewer="1">
            <h2>Production 6-File Fix Kit Preview</h2>
            <div class="mode-tabs" style="margin-top:10px;">${fixTabsHtml}</div>
            ${fixPanesHtml}
          </div>`
        : ''
    }

    <div style="margin-top:18px;">
      <h2>Findings &amp; Remediation Plan</h2>
      ${findingCards}
    </div>

    ${
      !isWl
        ? `<div class="card no-print" style="margin-top:18px;">
            <h3>Forward to Your Developer (Zero-Jargon Email Draft)</h3>
            <p class="muted" style="font-size:0.88rem;">Not technical? Copy this ready-to-send email with exact instructions for your developer or web agency.</p>
            <pre class="code-block" id="devEmailDraft">${escHtml(devEmailText)}</pre>
            <button type="button" class="btn btn-sm btn-primary" data-copy-target="devEmailDraft">Copy Email to Developer</button>
          </div>
          <div class="card no-print" style="margin-top:18px;">
            <h3>Verified AI Visibility Badge (Embed in README or Footer)</h3>
            <div style="margin:10px 0;"><img src="/badge/${escHtml(audit.domain)}.svg" alt="AI Visibility Badge"></div>
            <pre class="code-block" id="badgeSnippet">${escHtml(badgeMarkdown)}</pre>
            <button type="button" class="btn btn-sm" data-copy-target="badgeSnippet">Copy Markdown Badge</button>
          </div>`
        : ''
    }
  </section>`;

  return renderLayout({
    title: `${audit.domain} — ${audit.overallScore}/100 (${audit.grade}) AI Visibility Report`,
    description: `Full 6-pillar AI search audit report for ${audit.domain}.`,
    canonicalPath: `/report/${audit.slug}`,
    appUrl: config.appUrl,
    lang: auth.lang,
    user: auth.user,
    workspace: auth.workspace,
    whiteLabel: wlBrand,
    content,
  });
}

function renderToolPage({ toolKey, auth, config }) {
  const configs = {
    'llms-txt-generator': {
      title: 'Free /llms.txt Generator — CiteGrid',
      heading: 'Free /llms.txt Manifest Generator',
      desc: 'Create an llmstxt.org compliant Markdown index with instant token estimation.',
      formHtml: `
        <div class="grid-2">
          <div>
            <label class="muted">Brand / Product Name</label><input id="tName" value="Acme Cloud" style="margin-bottom:10px;">
            <label class="muted">Primary Origin URL</label><input id="tOrigin" value="https://acme.example.com" style="margin-bottom:10px;">
            <label class="muted">1-Sentence Blockquote Summary</label><input id="tSummary" value="Deterministic infrastructure monitoring for distributed teams." style="margin-bottom:10px;">
            <label class="muted">Key Links (Label|Path|Description per line)</label>
            <textarea id="tLinks" rows="4">Pricing|/pricing|Transparent monthly plans\nDocs|/docs|API reference and SDK quickstarts\nSecurity|/security|SOC 2 and privacy controls</textarea>
            <button type="button" class="btn btn-primary" id="runToolBtn" style="margin-top:12px;">Generate /llms.txt</button>
          </div>
          <div>
            <label class="muted">Generated Output</label>
            <pre class="code-block" id="toolOut"># Click Generate to preview your llms.txt</pre>
            <button type="button" class="btn btn-sm" data-copy-target="toolOut">Copy Output</button>
          </div>
        </div>
        <script>
        document.getElementById('runToolBtn').addEventListener('click', async () => {
          const r = await fetch('/api/tools/llms-txt', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: document.getElementById('tName').value,
              origin: document.getElementById('tOrigin').value,
              summary: document.getElementById('tSummary').value,
              links: document.getElementById('tLinks').value
            })
          });
          const d = await r.json();
          document.getElementById('toolOut').textContent = d.output + '\\n# Est. tokens: ' + d.tokenEstimate;
        });
        </script>`,
    },
    'ai-robots-builder': {
      title: 'Free AI robots.txt Builder — CiteGrid',
      heading: 'AI Search vs Training robots.txt Builder',
      desc: 'Allow live AI citation bots (OAI-SearchBot, Claude-SearchBot, PerplexityBot) while optionally blocking training scrapers.',
      formHtml: `
        <div class="grid-2">
          <div>
            <label class="muted">Primary Origin URL</label><input id="tOrigin" value="https://acme.example.com" style="margin-bottom:12px;">
            <label style="display:flex;align-items:center;gap:8px;margin-bottom:14px;">
              <input type="checkbox" id="tBlockTrain" checked style="width:auto;"> Block model-training scrapers (GPTBot, ClaudeBot, CCBot)
            </label>
            <button type="button" class="btn btn-primary" id="runToolBtn">Generate robots.txt</button>
          </div>
          <div>
            <label class="muted">Generated Output</label>
            <pre class="code-block" id="toolOut"># Click Generate to build your AI-safe robots.txt</pre>
            <button type="button" class="btn btn-sm" data-copy-target="toolOut">Copy Output</button>
          </div>
        </div>
        <script>
        document.getElementById('runToolBtn').addEventListener('click', async () => {
          const r = await fetch('/api/tools/robots-txt', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              origin: document.getElementById('tOrigin').value,
              blockTraining: document.getElementById('tBlockTrain').checked
            })
          });
          const d = await r.json();
          document.getElementById('toolOut').textContent = d.output;
        });
        </script>`,
    },
    'jsonld-entity-graph': {
      title: 'Free JSON-LD Entity Graph Builder — CiteGrid',
      heading: 'Linked JSON-LD Knowledge Graph Builder',
      desc: 'Generate a zero-syntax-error @graph connecting Organization, WebSite, SoftwareApplication Offer, and FAQPage via @id.',
      formHtml: `
        <div class="grid-2">
          <div>
            <label class="muted">Brand Name</label><input id="tName" value="Acme Cloud" style="margin-bottom:10px;">
            <label class="muted">Origin URL</label><input id="tOrigin" value="https://acme.example.com" style="margin-bottom:10px;">
            <label class="muted">Starting USD Price</label><input id="tPrice" value="49" style="margin-bottom:10px;">
            <label class="muted">FAQ Question</label><input id="tFaqQ" value="How fast does Acme Cloud deploy?" style="margin-bottom:10px;">
            <label class="muted">FAQ Answer</label><input id="tFaqA" value="Deploy in under 5 minutes with zero code changes." style="margin-bottom:12px;">
            <button type="button" class="btn btn-primary" id="runToolBtn">Generate JSON-LD</button>
          </div>
          <div>
            <label class="muted">Generated Script Tag</label>
            <pre class="code-block" id="toolOut">&lt;!-- Click Generate to build your JSON-LD graph --&gt;</pre>
            <button type="button" class="btn btn-sm" data-copy-target="toolOut">Copy Script</button>
          </div>
        </div>
        <script>
        document.getElementById('runToolBtn').addEventListener('click', async () => {
          const r = await fetch('/api/tools/jsonld', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: document.getElementById('tName').value,
              origin: document.getElementById('tOrigin').value,
              price: document.getElementById('tPrice').value,
              faqQ: document.getElementById('tFaqQ').value,
              faqA: document.getElementById('tFaqA').value
            })
          });
          const d = await r.json();
          document.getElementById('toolOut').textContent = d.output;
        });
        </script>`,
    },
  };

  const cfg = configs[toolKey];
  const content = `
  <section class="section">
    <h1>${escHtml(cfg.heading)}</h1>
    <p class="muted">${escHtml(cfg.desc)}</p>
    <div class="card" style="margin-top:18px;">${cfg.formHtml}</div>
    <div style="margin-top:16px;display:flex;gap:12px;flex-wrap:wrap;">
      <a class="btn btn-sm" href="/tools/llms-txt-generator">llms.txt Generator</a>
      <a class="btn btn-sm" href="/tools/ai-robots-builder">robots.txt Builder</a>
      <a class="btn btn-sm" href="/tools/jsonld-entity-graph">JSON-LD Builder</a>
      <a class="btn btn-sm btn-primary" href="/">Run Full 6-Pillar Audit</a>
    </div>
  </section>`;

  return renderLayout({
    title: cfg.title,
    description: cfg.desc,
    canonicalPath: `/tools/${toolKey}`,
    appUrl: config.appUrl,
    lang: auth.lang,
    user: auth.user,
    workspace: auth.workspace,
    content,
  });
}

function renderActivatePage({ auth, config }) {
  const ws = auth.workspace;
  const content = `
  <section class="section">
    <div class="card" style="max-width:680px;margin:0 auto;">
      <span class="badge badge-pass">LICENSE &amp; RECEIPT PORTAL</span>
      <h1 style="text-align:left;font-size:1.9rem;margin:10px 0;">Activate Your CiteGrid Plan</h1>
      ${
        ws
          ? `<p>Active Workspace: <strong>${escHtml(ws.name)}</strong> · Plan: <strong>${escHtml(ws.plan.toUpperCase())}</strong></p>
             ${ws.license_key ? `<p>Your License Key: <code id="actKeyCode">${escHtml(ws.license_key)}</code> <button type="button" class="btn btn-sm" data-copy-target="actKeyCode">Copy Key</button></p>` : ''}
             <div style="display:flex;gap:10px;margin-top:14px;flex-wrap:wrap;">
               <a href="/dashboard" class="btn btn-primary">Open Workspace Console</a>
               <button type="button" class="btn" onclick="window.print()">Print Receipt</button>
             </div>`
          : `<p class="muted">Paste the license key from your purchase confirmation email below to unlock your workspace immediately.</p>
             <div style="display:flex;gap:10px;margin-top:12px;">
               <input id="actLicInput" placeholder="CG-PRO-...">
               <button type="button" class="btn btn-primary" id="actLicBtn">Activate Now</button>
             </div>
             <div id="actLicMsg" class="muted" style="margin-top:10px;"></div>
             <script>
               document.getElementById('actLicBtn').onclick = async () => {
                 const r = await fetch('/api/auth/activate-license', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ licenseKey: actLicInput.value }) });
                 const d = await r.json();
                 if (!r.ok) { actLicMsg.textContent = d.error || 'Invalid key'; return; }
                 window.location.reload();
               };
             </script>`
      }
    </div>
  </section>`;

  return renderLayout({
    title: 'Activate License — CiteGrid',
    description: 'Activate your CiteGrid Fix-Pack, Pro, Agency, or Scale license key.',
    canonicalPath: '/activate',
    appUrl: config.appUrl,
    lang: auth.lang,
    user: auth.user,
    workspace: auth.workspace,
    content,
  });
}

function renderDashboardPage({ auth, config, db }) {
  if (!auth.user || !auth.workspace) {
    const content = `
    <section class="section">
      <h1>Workspace Sign In &amp; License Activation</h1>
      <p class="muted">Create a free workspace, sign in, or paste a license key from your purchase email.</p>
      <div class="grid-3" style="margin-top:18px;">
        <div class="card">
          <h3>Sign In</h3>
          <input id="loginEmail" type="email" placeholder="you@company.com" style="margin-bottom:10px;">
          <input id="loginPass" type="password" placeholder="Password" style="margin-bottom:12px;">
          <button type="button" class="btn btn-primary" id="loginBtn" style="width:100%;">Sign In</button>
          <div id="loginMsg" class="muted" style="margin-top:8px;font-size:0.85rem;"></div>
        </div>
        <div class="card">
          <h3>Create Free Account</h3>
          <input id="regName" placeholder="Your Name" style="margin-bottom:10px;">
          <input id="regEmail" type="email" placeholder="you@company.com" style="margin-bottom:10px;">
          <input id="regPass" type="password" placeholder="Password (8+ chars)" style="margin-bottom:12px;">
          <button type="button" class="btn" id="regBtn" style="width:100%;">Create Workspace</button>
          <div id="regMsg" class="muted" style="margin-top:8px;font-size:0.85rem;"></div>
        </div>
        <div class="card">
          <h3>Activate License Key</h3>
          <input id="licInput" placeholder="CG-PRO-..." style="margin-bottom:12px;">
          <button type="button" class="btn btn-primary" id="licBtn" style="width:100%;">Activate License</button>
          <div id="licMsg" class="muted" style="margin-top:8px;font-size:0.85rem;"></div>
        </div>
      </div>
      <script>
        async function postAuth(url, body, msgEl) {
          const r = await fetch(url, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body) });
          const d = await r.json();
          if (!r.ok) { msgEl.textContent = d.error || 'Error'; return; }
          window.location.reload();
        }
        document.getElementById('loginBtn').onclick = () => postAuth('/api/auth/login', { email: loginEmail.value, password: loginPass.value }, loginMsg);
        document.getElementById('regBtn').onclick = () => postAuth('/api/auth/register', { name: regName.value, email: regEmail.value, password: regPass.value }, regMsg);
        document.getElementById('licBtn').onclick = () => postAuth('/api/auth/activate-license', { licenseKey: licInput.value }, licMsg);
      </script>
    </section>`;
    return renderLayout({
      title: 'Console Sign In — CiteGrid',
      description: 'Sign in or activate your CiteGrid license key.',
      canonicalPath: '/dashboard',
      appUrl: config.appUrl,
      lang: auth.lang,
      content,
    });
  }

  const ws = auth.workspace;
  const monitors = db.listMonitorsByWorkspace(ws.id);
  const apiKeys = db.listApiKeysByWorkspace(ws.id);
  const audits = db.listWorkspaceAudits(ws.id, 15);
  const leads = db.listAgencyLeads(ws.id, 50);
  const plan = PLANS[ws.plan] || PLANS.free;
  const today = new Date().toISOString().slice(0, 10);
  const dailyUsed = db.getDailyUsage(`ws:${ws.id}`, today);
  const dailyLimit = getDailyAuditLimit(ws);

  const monRows = monitors.length
    ? monitors
        .map((m) => {
          const runs = db.listMonitorRuns(m.id, 3);
          const lastRun = runs[0];
          const deltaLabel = lastRun ? `${lastRun.delta >= 0 ? '+' : ''}${lastRun.delta}` : '0';
          return `<tr>
            <td><strong>${escHtml(m.domain)}</strong><div class="muted" style="font-size:0.78rem;">Last delta: ${escHtml(deltaLabel)}</div></td>
            <td>${m.last_score ?? '-'}</td>
            <td>${m.min_score_threshold}</td>
            <td style="display:flex;gap:6px;">
              <button class="btn btn-sm" onclick="checkMonitor('${escHtml(m.id)}')">Run</button>
              <button class="btn btn-sm btn-danger" onclick="deleteMonitor('${escHtml(m.id)}')">Delete</button>
            </td>
          </tr>`;
        })
        .join('')
    : '<tr><td colspan="4" class="muted">No active monitors yet.</td></tr>';

  const auditRows = audits.length
    ? audits
        .map(
          (a) => `<tr>
          <td><a href="/report/${escHtml(a.slug)}">${escHtml(a.domain)}</a></td>
          <td>${a.overall_score}/100 (${escHtml(a.grade)})</td>
          <td>${canUseWhiteLabel(ws) ? `<a href="/report/${escHtml(a.slug)}/whitelabel">White-Label View</a>` : '<span class="muted">Agency only</span>'}</td>
        </tr>`
        )
        .join('')
    : '<tr><td colspan="3" class="muted">No workspace audits yet.</td></tr>';

  const leadRows = leads.length
    ? leads
        .map(
          (l) => `<tr>
          <td>${escHtml(l.lead_email)}</td>
          <td>${escHtml(l.scanned_domain)}</td>
          <td>${l.score}/100</td>
          <td><a href="/report/${escHtml(l.audit_slug)}/whitelabel">Report</a></td>
        </tr>`
        )
        .join('')
    : '<tr><td colspan="4" class="muted">No captured agency leads yet.</td></tr>';

  const content = `
  <section class="section">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
      <div>
        <h1 style="text-align:left;margin:0;font-size:1.9rem;">${escHtml(ws.name)}</h1>
        <p class="muted" style="margin:4px 0 0;">Plan: <strong>${escHtml(plan.name)}</strong> · Daily Quota: <strong>${dailyUsed}/${dailyLimit}</strong> ${ws.license_key ? `· License: <code>${escHtml(ws.license_key)}</code>` : ''}</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-sm" data-checkout="pro">Upgrade Pro</button>
        <button class="btn btn-sm btn-primary" data-checkout="agency">Upgrade Agency</button>
        <button class="btn btn-sm btn-danger" id="logoutBtn">Sign Out</button>
      </div>
    </div>

    <div class="grid-2" style="margin-top:20px;">
      <div class="card">
        <h3>Continuous Domain Monitors (${monitors.length}/${plan.maxMonitors})</h3>
        <div style="display:flex;gap:8px;margin-bottom:12px;">
          <input id="monUrl" placeholder="https://yourdomain.com">
          <input id="monHook" placeholder="Slack/Discord webhook URL (optional)">
          <button class="btn btn-primary btn-sm" id="addMonBtn">Add</button>
        </div>
        <table><thead><tr><th>Domain</th><th>Score</th><th>Min</th><th>Actions</th></tr></thead><tbody>${monRows}</tbody></table>
      </div>

      <div class="card">
        <h3>API Keys (${apiKeys.length} active · ${plan.apiReqLimit} req/mo)</h3>
        <div style="display:flex;gap:8px;margin-bottom:12px;">
          <input id="keyName" placeholder="CI/CD Token Name">
          <button class="btn btn-primary btn-sm" id="addKeyBtn">Create Key</button>
        </div>
        <div id="newKeyBanner" class="badge badge-pass hidden" style="margin-bottom:10px;padding:8px 12px;"></div>
        <ul style="padding-left:18px;">
          ${apiKeys.map((k) => `<li style="margin-bottom:6px;"><code>${escHtml(k.key_prefix)}...</code> (${escHtml(k.name)}) · ${k.requests_month} calls <button class="btn btn-sm btn-danger" onclick="deleteApiKey('${escHtml(k.id)}')">Revoke</button></li>`).join('') || '<li class="muted">No API keys created.</li>'}
        </ul>
      </div>
    </div>

    <div class="grid-2" style="margin-top:20px;">
      <div class="card">
        <h3>Agency Bulk Multi-Domain Scanner (up to 20 URLs)</h3>
        <textarea id="bulkUrlsInput" rows="4" placeholder="https://client1.com&#10;https://client2.com"></textarea>
        <button class="btn btn-primary btn-sm" id="runBulkBtn" style="margin-top:10px;">Run Bulk Scan</button>
        <div id="bulkResultBox" style="margin-top:10px;font-size:0.86rem;"></div>
      </div>

      <div class="card">
        <h3>Agency White-Label &amp; Lead Capture Widget</h3>
        <input id="wlName" value="${escHtml(ws.brand_name || '')}" placeholder="Agency Brand Name" style="margin-bottom:8px;">
        <input id="wlColor" value="${escHtml(ws.brand_color || '#10b981')}" placeholder="#10b981" style="margin-bottom:8px;">
        <input id="wlLogo" value="${escHtml(ws.brand_logo_url || '')}" placeholder="https://agency.com/logo.png (optional)" style="margin-bottom:8px;">
        <button class="btn btn-sm btn-primary" id="saveWlBtn">Save White-Label Brand</button>
        <p class="muted" style="font-size:0.82rem;margin-top:12px;">Embed widget snippet (${leads.length} captured leads):</p>
        <pre class="code-block">&lt;script src="${escHtml(config.appUrl)}/embed/widget.js" data-ws="${escHtml(ws.id)}"&gt;&lt;/script&gt;</pre>
      </div>
    </div>

    <div class="grid-2" style="margin-top:20px;">
      <div class="card">
        <h3>Recent Workspace Audits</h3>
        <table><thead><tr><th>Domain</th><th>Score</th><th>White-Label</th></tr></thead><tbody>${auditRows}</tbody></table>
      </div>

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <h3 style="margin:0;">Captured Agency Leads (${leads.length})</h3>
          ${canUseWhiteLabel(ws) ? '<a href="/api/agency/leads.csv" class="btn btn-sm">Export CSV</a>' : ''}
        </div>
        <table><thead><tr><th>Email</th><th>Domain</th><th>Score</th><th>Report</th></tr></thead><tbody>${leadRows}</tbody></table>
      </div>
    </div>

    <script>
      document.getElementById('logoutBtn').onclick = async () => { await fetch('/api/auth/logout', { method: 'POST' }); window.location.reload(); };
      document.getElementById('addMonBtn').onclick = async () => {
        const r = await fetch('/api/monitors', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ url: monUrl.value, webhookUrl: monHook.value || undefined }) });
        const d = await r.json(); if (!r.ok) return alert(d.error); window.location.reload();
      };
      window.checkMonitor = async (id) => {
        const r = await fetch('/api/monitors/' + id + '/check', { method:'POST' });
        const d = await r.json(); if (!r.ok) return alert(d.error); window.location.reload();
      };
      window.deleteMonitor = async (id) => {
        const r = await fetch('/api/monitors/' + id, { method:'DELETE' });
        if (r.ok) window.location.reload();
      };
      document.getElementById('addKeyBtn').onclick = async () => {
        const r = await fetch('/api/api-keys', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name: keyName.value }) });
        const d = await r.json(); if (!r.ok) return alert(d.error);
        newKeyBanner.textContent = 'Copy now: ' + d.rawKey; newKeyBanner.classList.remove('hidden');
      };
      window.deleteApiKey = async (id) => {
        const r = await fetch('/api/api-keys/' + id, { method:'DELETE' });
        if (r.ok) window.location.reload();
      };
      document.getElementById('saveWlBtn').onclick = async () => {
        const r = await fetch('/api/workspace/branding', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ brandName: wlName.value, brandColor: wlColor.value, brandLogoUrl: wlLogo.value }) });
        const d = await r.json(); if (!r.ok) return alert(d.error); alert('Branding saved');
      };
      document.getElementById('runBulkBtn').onclick = async () => {
        const urls = bulkUrlsInput.value.split(/\\r?\\n/).map((x) => x.trim()).filter(Boolean);
        bulkResultBox.textContent = 'Scanning ' + urls.length + ' domains...';
        const r = await fetch('/api/audit/bulk', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ urls }) });
        const d = await r.json();
        if (!r.ok) { bulkResultBox.textContent = d.error; return; }
        bulkResultBox.innerHTML = (d.results || []).map((x) => x.ok ? ('<div>' + x.domain + ': <strong>' + x.score + '/100</strong></div>') : ('<div>' + x.url + ': ' + x.error + '</div>')).join('');
      };
    </script>
  </section>`;

  return renderLayout({
    title: 'Console — CiteGrid',
    description: 'Manage continuous AI visibility monitors, bulk scans, captured leads, white-label branding, and API keys.',
    canonicalPath: '/dashboard',
    appUrl: config.appUrl,
    lang: auth.lang,
    user: auth.user,
    workspace: auth.workspace,
    content,
  });
}

export async function handlePageRoute({ req, res, url, db, config }) {
  const pathname = url.pathname;
  const auth = getSessionAuth(req, db, config);

  // Static assets
  if (pathname === '/assets/styles.css') {
    const css = fs.readFileSync(path.join(config.rootDir, 'src', 'web', 'styles.css'), 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
    res.end(css);
    return true;
  }
  if (pathname === '/assets/app.js') {
    const js = fs.readFileSync(path.join(config.rootDir, 'src', 'web', 'app.js'), 'utf8');
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
    res.end(js);
    return true;
  }

  // Machine-readable manifests & OpenAPI 3.1
  if (pathname === '/robots.txt') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(buildSelfRobotsTxt(config.appUrl));
    return true;
  }
  if (pathname === '/llms.txt') {
    res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8' });
    res.end(buildSelfLlmsTxt(config.appUrl));
    return true;
  }
  if (pathname === '/llms-full.txt') {
    res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8' });
    res.end(buildSelfLlmsFullTxt(config.appUrl));
    return true;
  }
  if (pathname === '/.well-known/agent.json') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(buildSelfAgentJson(config.appUrl));
    return true;
  }
  if (pathname === '/openapi.json') {
    return sendJson(res, 200, buildOpenApiSpec(config.appUrl));
  }
  if (pathname === '/sitemap.xml') {
    const publicAudits = db.listPublicAudits(50);
    res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8' });
    res.end(buildSitemapXml(config.appUrl, publicAudits));
    return true;
  }

  // SVG Badges (classic & flat) & OpenGraph cards
  const flatBadgeMatch = pathname.match(/^\/badge\/([^/]+)\/flat\.svg$/i);
  if (flatBadgeMatch) {
    const domain = decodeURIComponent(flatBadgeMatch[1]).toLowerCase();
    const latest = db.getLatestAuditByDomain(domain);
    const svg = renderBadgeSvg({
      domain,
      score: latest?.overallScore ?? 0,
      grade: latest?.grade ?? 'N/A',
      style: 'flat',
    });
    res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=120' });
    res.end(svg);
    return true;
  }

  const badgeMatch = pathname.match(/^\/badge\/([^/]+)\.svg$/i);
  if (badgeMatch) {
    const domain = decodeURIComponent(badgeMatch[1]).toLowerCase();
    const latest = db.getLatestAuditByDomain(domain);
    const svg = renderBadgeSvg({
      domain,
      score: latest?.overallScore ?? 0,
      grade: latest?.grade ?? 'N/A',
      style: 'classic',
    });
    res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=120' });
    res.end(svg);
    return true;
  }

  const ogMatch = pathname.match(/^\/og\/([^/]+)\.svg$/i);
  if (ogMatch) {
    const audit = db.getAuditBySlug(decodeURIComponent(ogMatch[1]));
    if (!audit) return false;
    const svg = renderOgCardSvg(audit);
    res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
    res.end(svg);
    return true;
  }

  // Embeddable Agency Lead-Capture Widget JS
  if (pathname === '/embed/widget.js') {
    const widgetJs = `(function(){
      var s=document.currentScript; var ws=s&&s.getAttribute('data-ws'); if(!ws) return;
      var box=document.createElement('div'); box.style.cssText='border:1px solid #1e293b;background:#0b1120;color:#f1f5f9;padding:16px;border-radius:12px;font-family:system-ui,sans-serif;max-width:420px;';
      box.innerHTML='<div style="font-weight:700;margin-bottom:8px;">Free AI Visibility Audit</div><input id="cgWUrl" placeholder="https://yoursite.com" style="width:100%;padding:8px;margin-bottom:8px;border-radius:6px;border:1px solid #334155;background:#020617;color:#fff;"><input id="cgWEmail" type="email" placeholder="Work email for report" style="width:100%;padding:8px;margin-bottom:8px;border-radius:6px;border:1px solid #334155;background:#020617;color:#fff;"><button id="cgWGo" style="width:100%;padding:10px;border:none;border-radius:6px;background:#10b981;color:#041219;font-weight:700;cursor:pointer;">Scan My Website</button><div id="cgWOut" style="margin-top:8px;font-size:13px;"></div>';
      s.parentNode.insertBefore(box, s.nextSibling);
      box.querySelector('#cgWGo').onclick=async function(){
        var r=await fetch('${config.appUrl}/api/embed/audit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({workspaceId:ws,url:box.querySelector('#cgWUrl').value,email:box.querySelector('#cgWEmail').value})});
        var d=await r.json(); box.querySelector('#cgWOut').textContent=r.ok?('Score: '+d.score+'/100 ('+d.grade+')'):(d.error||'Error');
      };
    })();`;
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
    res.end(widgetJs);
    return true;
  }

  // Home & Activate
  if (pathname === '/') {
    sendHtml(res, 200, renderHomePage({ auth, config }));
    return true;
  }
  if (pathname === '/activate') {
    sendHtml(res, 200, renderActivatePage({ auth, config }));
    return true;
  }

  // Comparison /vs/:slug pages
  const vsMatch = pathname.match(/^\/vs\/([a-z0-9-]+)$/i);
  if (vsMatch) {
    const vp = getVsPageBySlug(vsMatch[1]);
    if (!vp) return false;
    const vsSchema = {
      '@type': 'FAQPage',
      '@id': `${config.appUrl}/vs/${vp.slug}#faq`,
      mainEntity: [{ '@type': 'Question', name: vp.faqQ, acceptedAnswer: { '@type': 'Answer', text: vp.faqA } }],
    };
    const rowsHtml = vp.rows
      .map((r) => `<tr><td><strong>${escHtml(r[0])}</strong></td><td><span class="badge badge-pass">${escHtml(r[1])}</span></td><td class="muted">${escHtml(r[2])}</td></tr>`)
      .join('');
    const content = `<section class="section">
      <h1>${escHtml(vp.title)}</h1>
      <p class="muted">${escHtml(vp.summary)}</p>
      <div class="card" style="margin-top:18px;overflow-x:auto;">
        <table><thead><tr><th>Dimension</th><th>CiteGrid</th><th>${escHtml(vp.competitor)}</th></tr></thead><tbody>${rowsHtml}</tbody></table>
        <div style="margin-top:18px;"><h3>${escHtml(vp.faqQ)}</h3><p class="muted">${escHtml(vp.faqA)}</p></div>
        <a href="/" class="btn btn-primary" style="margin-top:10px;">Run Free 10-Second Audit</a>
      </div>
    </section>`;
    sendHtml(
      res,
      200,
      renderLayout({
        title: `${vp.title} — CiteGrid`,
        description: vp.summary,
        canonicalPath: `/vs/${vp.slug}`,
        appUrl: config.appUrl,
        lang: auth.lang,
        user: auth.user,
        workspace: auth.workspace,
        extraJsonLd: vsSchema,
        content,
      })
    );
    return true;
  }

  // Reports (/report/:slug and /report/:slug/whitelabel)
  const repMatch = pathname.match(/^\/report\/([a-z0-9.-]+)(\/whitelabel)?$/i);
  if (repMatch) {
    const audit = db.getAuditBySlug(repMatch[1]);
    if (!audit) {
      sendHtml(res, 404, renderLayout({ title: 'Report Not Found', appUrl: config.appUrl, content: '<section class="section"><h1>Report Not Found</h1></section>' }));
      return true;
    }
    let wlWs = null;
    if (repMatch[2]) {
      const ws = audit.workspaceId ? db.getWorkspaceById(audit.workspaceId) : auth.workspace;
      if (ws && canUseWhiteLabel(ws)) wlWs = ws;
    }
    sendHtml(res, 200, renderReportPage({ audit, whiteLabelWorkspace: wlWs, auth, config }));
    return true;
  }

  // Free Micro-Tools
  const toolMatch = pathname.match(/^\/tools\/(llms-txt-generator|ai-robots-builder|jsonld-entity-graph)$/);
  if (toolMatch) {
    sendHtml(res, 200, renderToolPage({ toolKey: toolMatch[1], auth, config }));
    return true;
  }

  // Programmatic SEO Guides
  if (pathname === '/guides') {
    const guides = listSeoGuides();
    const cards = guides
      .map(
        (g) => `<a class="card" href="/guides/${escHtml(g.slug)}">
        <span class="badge badge-info">${escHtml(g.category)}</span>
        <h3 style="margin:10px 0 6px;">${escHtml(g.title)}</h3>
        <p class="muted" style="margin:0;font-size:0.88rem;">${escHtml(g.summary)}</p>
      </a>`
      )
      .join('');
    sendHtml(
      res,
      200,
      renderLayout({
        title: 'AI Search & GEO Engineering Guides — CiteGrid',
        description: '18 technical implementation guides for Next.js, Shopify, Cloudflare WAF, /llms.txt, and JSON-LD.',
        canonicalPath: '/guides',
        appUrl: config.appUrl,
        lang: auth.lang,
        user: auth.user,
        workspace: auth.workspace,
        content: `<section class="section"><h1>AI Search &amp; Agent Engineering Guides</h1><div class="grid-3" style="margin-top:18px;">${cards}</div></section>`,
      })
    );
    return true;
  }

  const guideMatch = pathname.match(/^\/guides\/([a-z0-9-]+)$/i);
  if (guideMatch) {
    const g = getSeoGuideBySlug(guideMatch[1]);
    if (!g) return false;
    const guideSchema = {
      '@type': 'TechArticle',
      '@id': `${config.appUrl}/guides/${g.slug}#article`,
      headline: g.title,
      description: g.summary,
      dateModified: '2026-12-02',
      author: { '@id': `${config.appUrl}/#organization` },
    };
    const content = `<section class="section">
      <a href="/guides" class="muted">Back to all guides</a>
      <h1 style="text-align:left;margin-top:12px;">${escHtml(g.title)}</h1>
      <p class="muted">${escHtml(g.summary)}</p>
      <div class="card" style="margin-top:18px;">
        <h3>Implementation Snippet</h3>
        <pre class="code-block" id="guideCode">${escHtml(g.codeSnippet)}</pre>
        <button type="button" class="btn btn-sm" data-copy-target="guideCode">Copy Snippet</button>
        <h3 style="margin-top:18px;">Verification Checklist</h3>
        <ul>${g.checklist.map((c) => `<li>${escHtml(c)}</li>`).join('')}</ul>
        <div style="margin-top:18px;"><a href="/" class="btn btn-primary">Test Your Site on CiteGrid Scanner</a></div>
      </div>
    </section>`;
    sendHtml(
      res,
      200,
      renderLayout({
        title: `${g.title} — CiteGrid`,
        description: g.summary,
        canonicalPath: `/guides/${g.slug}`,
        appUrl: config.appUrl,
        lang: auth.lang,
        user: auth.user,
        workspace: auth.workspace,
        extraJsonLd: guideSchema,
        content,
      })
    );
    return true;
  }

  // Benchmark Leaderboard (/index)
  if (pathname === '/index') {
    const audits = db.listPublicAudits(40);
    const sorted = [...audits].sort((a, b) => b.overallScore - a.overallScore);
    const rows = sorted
      .map(
        (a, idx) => `<tr>
        <td>#${idx + 1}</td>
        <td><a href="/report/${escHtml(a.slug)}">${escHtml(a.domain)}</a> ${a.isBenchmarkDemo ? '<span class="badge badge-info">Demo</span>' : ''}</td>
        <td><strong style="color:${scoreColor(a.overallScore)}">${a.overallScore}/100 (${escHtml(a.grade)})</strong></td>
        <td>${escHtml(a.inputMode)}</td>
        <td><a href="/#compare" class="btn btn-sm">Compare</a></td>
      </tr>`
      )
      .join('');
    sendHtml(
      res,
      200,
      renderLayout({
        title: 'AI Visibility Benchmark Leaderboard — CiteGrid',
        description: 'Ranked public AI visibility leaderboard across SaaS, e-commerce, developer tools, and local businesses.',
        canonicalPath: '/index',
        appUrl: config.appUrl,
        lang: auth.lang,
        user: auth.user,
        workspace: auth.workspace,
        content: `<section class="section"><h1>Public AI Visibility Leaderboard</h1><p class="muted">Live scores ranked from highest AI search readiness to lowest.</p><div class="card" style="margin-top:16px;overflow-x:auto;"><table><thead><tr><th>Rank</th><th>Domain</th><th>Score</th><th>Mode</th><th>Action</th></tr></thead><tbody>${rows}</tbody></table></div></section>`,
      })
    );
    return true;
  }

  if (pathname === '/dashboard') {
    sendHtml(res, 200, renderDashboardPage({ auth, config, db }));
    return true;
  }

  if (pathname === '/growth') {
    const assets = buildDistributionAssets({ appUrl: config.appUrl });
    const content = `<section class="section">
      <h1>Zero-Cost Organic Distribution Kit</h1>
      <p class="muted">Ready-to-publish launch assets bound to live CiteGrid reports.</p>
      <div class="grid-2" style="margin-top:18px;">
        <div class="card"><h3>Show HN Launch Copy</h3><pre class="code-block" id="gHn">${escHtml(assets.showHn.title + '\n\n' + assets.showHn.body)}</pre><button class="btn btn-sm" data-copy-target="gHn">Copy Show HN</button></div>
        <div class="card"><h3>Agency Cold Audit Email</h3><pre class="code-block" id="gCold">${escHtml('Subject: ' + assets.agencyColdOutreach.subject + '\n\n' + assets.agencyColdOutreach.body)}</pre><button class="btn btn-sm" data-copy-target="gCold">Copy Email</button></div>
        <div class="card"><h3>X / LinkedIn Thread</h3><pre class="code-block" id="gX">${escHtml(assets.xThread)}</pre><button class="btn btn-sm" data-copy-target="gX">Copy Post</button></div>
        <div class="card"><h3>GitHub Actions PR Gate</h3><pre class="code-block" id="gGh">${escHtml(assets.githubActionYaml)}</pre><button class="btn btn-sm" data-copy-target="gGh">Copy YAML</button></div>
      </div>
    </section>`;
    sendHtml(
      res,
      200,
      renderLayout({
        title: 'Growth & Distribution Kit — CiteGrid',
        description: 'Ready-to-publish zero-CAC launch assets and GitHub Action CI/CD gate.',
        canonicalPath: '/growth',
        appUrl: config.appUrl,
        lang: auth.lang,
        user: auth.user,
        workspace: auth.workspace,
        content,
      })
    );
    return true;
  }

  return false;
}
