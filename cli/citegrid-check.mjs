#!/usr/bin/env node
import fs from 'node:fs';
import { runAudit, runSiteCrawlAudit } from '../src/engine/index.js';

function parseArgs(argv) {
  const opts = { target: '', preset: '', minScore: 70, json: false, api: '', failOnBlockedBot: false, site: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--min-score' && argv[i + 1]) {
      opts.minScore = Number(argv[++i]);
    } else if (a === '--preset' && argv[i + 1]) {
      opts.preset = argv[++i];
    } else if (a === '--json') {
      opts.json = true;
    } else if (a === '--fail-on-blocked-bot') {
      opts.failOnBlockedBot = true;
    } else if (a === '--site') {
      opts.site = true;
    } else if (a === '--api' && argv[i + 1]) {
      opts.api = argv[++i];
    } else if (!a.startsWith('-')) {
      opts.target = a;
    }
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.target && !opts.preset) {
  console.error('Usage: node cli/citegrid-check.mjs <url-or-html-file> [--preset name] [--min-score 70] [--fail-on-blocked-bot] [--site] [--json] [--api http://127.0.0.1:3847]');
  process.exit(2);
}

if (opts.site && opts.target && !opts.preset) {
  const siteRes = await runSiteCrawlAudit({
    url: opts.target,
    maxPages: 5,
    allowLocalTestTargets: process.env.ALLOW_LOCAL_TEST_TARGETS === '1',
  });
  const passed = siteRes.siteAverageScore >= opts.minScore;
  if (opts.json) {
    console.log(JSON.stringify({ ...siteRes, passed }, null, 2));
  } else {
    console.log(`CiteGrid Multi-Page Site Gate — ${siteRes.rootDomain} (${siteRes.pagesAudited} pages)`);
    console.log(`Average Score: ${siteRes.siteAverageScore}/100 (${siteRes.siteGrade}) | Weakest: ${siteRes.weakestPage.url} (${siteRes.weakestPage.score})`);
  }
  process.exit(passed ? 0 : 1);
}

let result;
if (opts.api) {
  const payload = opts.preset
    ? { mode: 'preset', preset: opts.preset }
    : fs.existsSync(opts.target)
      ? { mode: 'html', domain: 'local-file.test', html: fs.readFileSync(opts.target, 'utf8') }
      : { mode: 'url', url: opts.target };

  const res = await fetch(`${opts.api.replace(/\/+$/, '')}/api/audit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    console.error('CiteGrid API error:', data.error || res.status);
    process.exit(2);
  }
  result = data.audit;
} else {
  if (opts.preset) {
    result = await runAudit({ mode: 'preset', preset: opts.preset });
  } else if (fs.existsSync(opts.target)) {
    result = await runAudit({
      mode: 'html',
      domain: 'local-file.test',
      html: fs.readFileSync(opts.target, 'utf8'),
    });
  } else {
    result = await runAudit({
      mode: 'url',
      url: opts.target,
      allowLocalTestTargets: process.env.ALLOW_LOCAL_TEST_TARGETS === '1',
    });
  }
}

const blockedSearch = (result.botsMatrix || []).filter((b) => b.role === 'search' && !b.allowed);
const botFail = opts.failOnBlockedBot && blockedSearch.length > 0;
const passed = result.overallScore >= opts.minScore && !botFail;

if (opts.json) {
  console.log(JSON.stringify({
    domain: result.domain,
    overallScore: result.overallScore,
    grade: result.grade,
    minScore: opts.minScore,
    blockedSearchBots: blockedSearch.map((b) => b.bot),
    passed,
    pillars: result.pillars,
  }, null, 2));
} else {
  console.log(`CiteGrid AI Visibility Gate — ${result.domain}`);
  console.log(`Score: ${result.overallScore}/100 (${result.grade}) | Required: >= ${opts.minScore} | Blocked Search Bots: ${blockedSearch.length} | Status: ${passed ? 'PASS' : 'FAIL'}`);
  for (const p of Object.values(result.pillars)) {
    console.log(`  - ${p.label.padEnd(26)} ${String(p.score).padStart(3)}/100 (weight ${p.weight}%)`);
  }
}

process.exit(passed ? 0 : 1);
