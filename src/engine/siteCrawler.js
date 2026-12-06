import { runAudit } from './index.js';
import { scoreToGrade } from './scoringEngine.js';

const PRIORITY_PATHS = ['/pricing', '/docs', '/about', '/features', '/deals'];

/**
 * Crawls and audits the entry URL plus up to 4 high-intent subpages on the same origin.
 */
export async function runSiteCrawlAudit({ url, maxPages = 5, allowLocalTestTargets = false }) {
  const cap = Math.max(1, Math.min(5, Number(maxPages) || 5));
  const rootAudit = await runAudit({ mode: 'url', url, allowLocalTestTargets });

  const origin = (() => {
    try {
      return new URL(rootAudit.targetUrl).origin;
    } catch {
      return `https://${rootAudit.domain}`;
    }
  })();

  const candidateUrls = new Set();
  for (const p of PRIORITY_PATHS) {
    candidateUrls.add(`${origin}${p}`);
  }
  for (const link of rootAudit.meta?.navLinks || []) {
    if (link.url && link.url !== rootAudit.targetUrl) {
      candidateUrls.add(link.url);
    }
  }

  const toScan = Array.from(candidateUrls)
    .filter((u) => u !== rootAudit.targetUrl && u.startsWith(origin))
    .slice(0, cap - 1);

  const subResults = await Promise.allSettled(
    toScan.map((subUrl) => runAudit({ mode: 'url', url: subUrl, allowLocalTestTargets }))
  );

  const pages = [
    {
      url: rootAudit.targetUrl,
      domain: rootAudit.domain,
      overallScore: rootAudit.overallScore,
      grade: rootAudit.grade,
      pillars: rootAudit.pillars,
      audit: rootAudit,
    },
  ];

  for (const r of subResults) {
    if (r.status === 'fulfilled') {
      pages.push({
        url: r.value.targetUrl,
        domain: r.value.domain,
        overallScore: r.value.overallScore,
        grade: r.value.grade,
        pillars: r.value.pillars,
        audit: r.value,
      });
    }
  }

  const totalScore = pages.reduce((acc, p) => acc + p.overallScore, 0);
  const siteAverageScore = Math.round(totalScore / pages.length);
  const weakest = [...pages].sort((a, b) => a.overallScore - b.overallScore)[0];

  return {
    rootDomain: rootAudit.domain,
    pagesAudited: pages.length,
    siteAverageScore,
    siteGrade: scoreToGrade(siteAverageScore),
    weakestPage: {
      url: weakest.url,
      score: weakest.overallScore,
      grade: weakest.grade,
    },
    pages,
  };
}
