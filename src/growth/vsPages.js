/**
 * Bottom-of-funnel commercial comparison pages (/vs/*) for organic search acquisition.
 */
const VS_PAGES = [
  {
    slug: 'ahrefs',
    competitor: 'Ahrefs',
    title: 'CiteGrid vs Ahrefs: AI Search & Agent Visibility Comparison',
    summary: 'Ahrefs tracks Google backlinks and keywords starting at $129/mo. CiteGrid audits OAI-SearchBot, /llms.txt, Zero-JS SSR, and generates a 6-file Fix Kit starting at $0.',
    rows: [
      ['OAI-SearchBot vs GPTBot Split Audit', 'Yes (8-bot RFC 9309 matrix)', 'No dedicated split validator'],
      ['/llms.txt & agent.json Spec Linting', 'Yes (token budget + line lint)', 'Not supported'],
      ['Ready-to-Deploy 6-File Fix Kit (.zip)', 'Auto-generated per domain', 'Reports only'],
      ['Entry Price / One-Time Option', '$0 Free · $29 Once · $49/mo Pro', '$129/mo minimum'],
    ],
    faqQ: 'Should I replace Ahrefs with CiteGrid?',
    faqA: 'Keep Ahrefs for backlink intelligence and keyword volume, and pair it with CiteGrid to capture ChatGPT Search, Perplexity, and Claude Search citations.',
  },
  {
    slug: 'screaming-frog',
    competitor: 'Screaming Frog',
    title: 'CiteGrid vs Screaming Frog: Automated Cloud AI Auditing & Fix Kits',
    summary: 'Screaming Frog is a desktop technical crawler ($259/yr). CiteGrid delivers cloud AI-readability diagnostics, Before->After score projections, and CI/CD gates.',
    rows: [
      ['Zero-JS Non-Hydrated AI Crawler X-Ray', 'Built-in 1-click X-Ray', 'Manual user-agent switching'],
      ['Generated llms.txt + JSON-LD @graph', '6-file .zip Fix Kit', 'None'],
      ['Continuous Drift Webhooks (Slack/Discord)', 'Built-in scheduler', 'Desktop only'],
      ['Agency White-Label & Lead Capture Widget', 'Included in Agency ($199/mo)', 'Not included'],
    ],
    faqQ: 'How does CiteGrid complement Screaming Frog?',
    faqA: 'Use Screaming Frog for deep 100k-URL redirect maps and CiteGrid for instant AI discovery manifests, JSON-LD repair hints, and automated drift monitoring.',
  },
  {
    slug: 'semrush',
    competitor: 'Semrush',
    title: 'CiteGrid vs Semrush: Deterministic AI Visibility vs Expensive Suites',
    summary: 'Compare CiteGrid ($0–$49/mo) against Semrush ($139+/mo) on Zero-JS SSR verification, JSON-LD syntax repair, and automated fix generation.',
    rows: [
      ['JSON-LD Syntax Auto-Repair Hints', 'Catches trailing commas & quotes', 'Basic error flag'],
      ['X-Robots-Tag: noindex/noai Header Detection', 'Yes (HTTP header + meta)', 'Standard crawl'],
      ['Deterministic Before -> After Fix Projection', 'Exact score simulation', 'No'],
      ['No-Subscription $29 Fix-Pack Option', 'Yes', 'No'],
    ],
    faqQ: 'Why does CiteGrid score deterministically instead of guessing?',
    faqA: 'Every point in CiteGrid maps to verifiable HTTP headers, RFC 9309 robots rules, JSON.parse validation, and visible SSR word counts.',
  },
  {
    slug: 'manual-audit',
    competitor: 'Manual Agency Audit',
    title: 'CiteGrid vs Manual AI SEO Audit: 10 Seconds vs 4 Hours of Engineering',
    summary: 'Stop spending hours manually inspecting robots.txt, curl HTML word counts, and Schema.org syntax by hand. Generate verified Fix Kits in 10 seconds.',
    rows: [
      ['Audit Turnaround Time', '~1 second automated', '2–4 hours manual'],
      ['Multi-Page Root + Subpage Crawl', 'Concurrent up to 5 pages', 'Manual curl per URL'],
      ['CI/CD Pull Request Gate', 'node cli/citegrid-check.mjs', 'Manual QA'],
      ['Cost per Domain Audit', '$0 Free / $29 Fix-Pack', '$500–$2,500 consulting fee'],
    ],
    faqQ: 'Can agencies use CiteGrid to deliver client audits faster?',
    faqA: 'Yes. Agencies on the $199/mo tier generate white-label client reports, run bulk CSV audits, and embed the lead-capture widget directly on their agency website.',
  },
];

export function listVsPages() {
  return VS_PAGES;
}

export function getVsPageBySlug(slug) {
  return VS_PAGES.find((p) => p.slug === slug) || null;
}
