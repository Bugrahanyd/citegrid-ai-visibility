/**
 * Validates /llms.txt, /llms-full.txt, and /.well-known/agent.json against emerging standards.
 */
export function analyzeLlmsManifests(llmsResult, llmsFullResult, agentJsonResult) {
  const llmsExists = Boolean(llmsResult?.ok && llmsResult.body.trim().length > 0);
  const llmsFullExists = Boolean(llmsFullResult?.ok && llmsFullResult.body.trim().length > 0);

  let hasH1 = false;
  let hasBlockquote = false;
  let h2Count = 0;
  let validLinksCount = 0;
  let invalidLinksCount = 0;
  let tokenEstimate = 0;
  let bloatWarning = false;
  const sections = [];

  if (llmsExists) {
    const body = llmsResult.body;
    tokenEstimate = Math.ceil(body.length / 4);
    bloatWarning = tokenEstimate > 4000;
    const lines = body.split(/\r?\n/);

    for (const line of lines) {
      const trimmed = line.trim();
      if (!hasH1 && /^#\s+\S+/.test(trimmed)) hasH1 = true;
      if (!hasBlockquote && /^>\s+\S+/.test(trimmed)) hasBlockquote = true;
      const h2Match = trimmed.match(/^##\s+(.+)/);
      if (h2Match) {
        h2Count++;
        sections.push(h2Match[1].trim());
      }
      if (/^[-*]\s+\[/.test(trimmed)) {
        if (/^[-*]\s+\[[^\]]+\]\(https?:\/\/[^)]+\)/.test(trimmed)) {
          validLinksCount++;
        } else {
          invalidLinksCount++;
        }
      }
    }
  }

  let agentJsonValid = false;
  let agentJsonData = null;
  if (agentJsonResult?.ok && agentJsonResult.body.trim()) {
    try {
      const parsed = JSON.parse(agentJsonResult.body);
      if (parsed && typeof parsed === 'object' && (parsed.name || parsed.url || parsed.capabilities)) {
        agentJsonValid = true;
        agentJsonData = parsed;
      }
    } catch {
      agentJsonValid = false;
    }
  }

  const llmsSpecScore = !llmsExists
    ? 0
    : (hasH1 ? 25 : 0) +
      (hasBlockquote ? 20 : 0) +
      (h2Count >= 2 ? 20 : h2Count === 1 ? 10 : 0) +
      (validLinksCount >= 3 ? 25 : validLinksCount > 0 ? 12 : 0) +
      (!bloatWarning ? 10 : 0);

  const lintErrors = [];
  if (!llmsExists) {
    lintErrors.push('File /llms.txt returned HTTP 404 or empty body.');
  } else {
    if (!hasH1) lintErrors.push('Missing top-level H1 brand heading (# Brand Name).');
    if (!hasBlockquote) lintErrors.push('Missing 1-sentence blockquote summary (> Summary).');
    if (h2Count < 2) lintErrors.push(`Only ${h2Count} H2 section(s) found; add at least 2 (e.g. ## Core Pages, ## Docs).`);
    if (invalidLinksCount > 0) lintErrors.push(`${invalidLinksCount} link(s) do not use strict Markdown format: - [Title](https://url): description.`);
    if (validLinksCount < 3) lintErrors.push(`Only ${validLinksCount} valid Markdown link(s) found; include at least 3 high-intent links.`);
    if (bloatWarning) lintErrors.push(`Estimated ${tokenEstimate} tokens exceeds 4,000-token budget; move verbose copy to /llms-full.txt.`);
  }

  return {
    llmsExists,
    llmsFullExists,
    hasH1,
    hasBlockquote,
    h2Count,
    sections,
    validLinksCount,
    invalidLinksCount,
    tokenEstimate,
    bloatWarning,
    llmsSpecScore,
    lintErrors,
    agentJsonExists: Boolean(agentJsonResult?.ok),
    agentJsonValid,
    agentJsonData,
  };
}
