import { runAudit } from '../engine/index.js';
import { validatePublicUrl } from '../engine/ssrf.js';

/**
 * Executes a single continuous monitor check, records drift history, and dispatches
 * webhook alerts (Slack/Discord/custom JSON) when score drops or search bots get blocked.
 */
export async function executeMonitorCheck({ db, monitor, allowLocalTestTargets = false }) {
  const result = await runAudit({
    mode: 'url',
    url: monitor.target_url,
    allowLocalTestTargets,
  });

  const savedAudit = db.saveAudit({
    ...result,
    workspaceId: monitor.workspace_id,
    isPublic: false,
  });

  const prevScore = monitor.last_score !== null && monitor.last_score !== undefined
    ? Number(monitor.last_score)
    : savedAudit.overallScore;
  const delta = savedAudit.overallScore - prevScore;
  const blockedSearch = result.botsMatrix.filter((b) => b.role === 'search' && !b.allowed);

  const reasons = [];
  if (savedAudit.overallScore < monitor.min_score_threshold) {
    reasons.push(`Score ${savedAudit.overallScore} dropped below threshold ${monitor.min_score_threshold}`);
  }
  if (delta <= -10) {
    reasons.push(`Score regressed by ${delta} points (${prevScore} -> ${savedAudit.overallScore})`);
  }
  if (blockedSearch.length > 0) {
    reasons.push(`AI Search bot(s) blocked: ${blockedSearch.map((b) => b.bot).join(', ')}`);
  }
  const alertReason = reasons.join('; ');

  let alertSent = false;
  if (alertReason && monitor.webhook_url) {
    try {
      await validatePublicUrl(monitor.webhook_url, { allowLocalTestTargets });
      const payload = {
        event: 'citegrid.monitor.alert',
        domain: monitor.domain,
        score: savedAudit.overallScore,
        previousScore: prevScore,
        delta,
        threshold: monitor.min_score_threshold,
        reason: alertReason,
        reportPath: `/report/${savedAudit.slug}`,
        text: `[CiteGrid Alert] ${monitor.domain} scored ${savedAudit.overallScore}/100 (${alertReason})`,
        timestamp: new Date().toISOString(),
      };
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(monitor.webhook_url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(t);
      alertSent = res.ok;
    } catch {
      alertSent = false;
    }
  }

  const run = db.recordMonitorRun({
    monitorId: monitor.id,
    auditId: savedAudit.id,
    score: savedAudit.overallScore,
    delta,
    alertSent,
    alertReason: alertReason || null,
  });

  return { audit: savedAudit, run, alertSent, alertReason };
}

export function startMonitorScheduler({ db, intervalMs = 300000, allowLocalTestTargets = false }) {
  const timer = setInterval(async () => {
    const monitors = db.listActiveMonitors();
    for (const mon of monitors) {
      const lastMs = mon.last_checked_at ? Date.parse(mon.last_checked_at) : 0;
      if (Date.now() - lastMs >= intervalMs) {
        try {
          await executeMonitorCheck({ db, monitor: mon, allowLocalTestTargets });
        } catch {
          // Keep scheduler resilient on transient target failures
        }
      }
    }
  }, Math.min(60000, Math.max(15000, intervalMs)));
  timer.unref();
  return timer;
}
