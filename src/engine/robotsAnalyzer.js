/**
 * RFC 9309 compliant robots.txt parser across 8 major AI Search and AI Training crawlers.
 */

export const AI_BOTS = [
  { name: 'OAI-SearchBot', role: 'search', owner: 'OpenAI ChatGPT Search', critical: true },
  { name: 'Claude-SearchBot', role: 'search', owner: 'Anthropic Claude Search', critical: true },
  { name: 'PerplexityBot', role: 'search', owner: 'Perplexity Answer Engine', critical: true },
  { name: 'Google-Extended', role: 'grounding', owner: 'Google Gemini Grounding', critical: false },
  { name: 'GPTBot', role: 'training', owner: 'OpenAI Model Training', critical: false },
  { name: 'ClaudeBot', role: 'training', owner: 'Anthropic Model Training', critical: false },
  { name: 'Applebot-Extended', role: 'training', owner: 'Apple Intelligence Training', critical: false },
  { name: 'CCBot', role: 'training', owner: 'Common Crawl Dataset', critical: false },
];

function patternToRegex(pattern) {
  let pat = pattern.trim();
  const anchoredEnd = pat.endsWith('$');
  if (anchoredEnd) pat = pat.slice(0, -1);
  const escaped = pat.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}${anchoredEnd ? '$' : ''}`);
}

/**
 * Parses robots.txt into user-agent rule groups.
 */
export function parseRobotsTxt(content = '') {
  const lines = String(content || '').split(/\r?\n/);
  const groups = [];
  let currentAgents = [];
  let currentRules = [];
  let sawRuleInGroup = false;
  const sitemaps = [];

  for (const rawLine of lines) {
    const clean = rawLine.replace(/#.*$/, '').trim();
    if (!clean) continue;
    const colon = clean.indexOf(':');
    if (colon === -1) continue;
    const field = clean.slice(0, colon).trim().toLowerCase();
    const value = clean.slice(colon + 1).trim();

    if (field === 'sitemap' && value) {
      sitemaps.push(value);
      continue;
    }

    if (field === 'user-agent') {
      if (sawRuleInGroup && currentAgents.length > 0) {
        groups.push({ agents: currentAgents, rules: currentRules });
        currentAgents = [];
        currentRules = [];
        sawRuleInGroup = false;
      }
      if (value) currentAgents.push(value.toLowerCase());
      continue;
    }

    if (field === 'allow' || field === 'disallow') {
      sawRuleInGroup = true;
      currentRules.push({ type: field, path: value });
    }
  }

  if (currentAgents.length > 0) {
    groups.push({ agents: currentAgents, rules: currentRules });
  }

  return { groups, sitemaps };
}

/**
 * Evaluates whether a bot is allowed to crawl a given path using longest-match precedence.
 */
export function evaluateBotPath(parsed, botName, targetPath = '/') {
  const bot = botName.toLowerCase();
  const specificGroups = parsed.groups.filter((g) => g.agents.includes(bot));
  const wildcardGroups = parsed.groups.filter((g) => g.agents.includes('*'));
  const activeGroups = specificGroups.length > 0 ? specificGroups : wildcardGroups;

  if (activeGroups.length === 0) {
    return { allowed: true, matchedRule: 'Implicit Allow (no matching rule)', viaWildcard: false };
  }

  let bestMatch = null;
  for (const grp of activeGroups) {
    for (const rule of grp.rules) {
      if (rule.type === 'disallow' && rule.path === '') {
        // RFC 9309: empty Disallow means allow all (0 length)
        continue;
      }
      const rx = patternToRegex(rule.path);
      if (rx.test(targetPath)) {
        const specificity = rule.path.length;
        if (
          !bestMatch ||
          specificity > bestMatch.specificity ||
          (specificity === bestMatch.specificity && rule.type === 'allow')
        ) {
          bestMatch = {
            allowed: rule.type === 'allow',
            specificity,
            matchedRule: `${rule.type === 'allow' ? 'Allow' : 'Disallow'}: ${rule.path}`,
            viaWildcard: specificGroups.length === 0,
          };
        }
      }
    }
  }

  if (!bestMatch) {
    return {
      allowed: true,
      matchedRule: 'Default Allow',
      viaWildcard: specificGroups.length === 0,
    };
  }

  return {
    allowed: bestMatch.allowed,
    matchedRule: bestMatch.matchedRule,
    viaWildcard: bestMatch.viaWildcard,
  };
}

export function analyzeRobotsTxt(robotsFetchResult) {
  const exists = Boolean(robotsFetchResult?.ok && robotsFetchResult.body.trim().length > 0);
  const parsed = exists ? parseRobotsTxt(robotsFetchResult.body) : { groups: [], sitemaps: [] };

  const matrix = AI_BOTS.map((bot) => {
    const evalRoot = evaluateBotPath(parsed, bot.name, '/');
    return {
      bot: bot.name,
      role: bot.role,
      owner: bot.owner,
      critical: bot.critical,
      allowed: evalRoot.allowed,
      matchedRule: exists ? evalRoot.matchedRule : 'robots.txt missing (implicit allow)',
      viaWildcard: evalRoot.viaWildcard,
    };
  });

  const blockedSearchBots = matrix.filter((m) => m.role === 'search' && !m.allowed);
  const blockedTrainingBots = matrix.filter((m) => m.role === 'training' && !m.allowed);
  const allowedSearchBots = matrix.filter((m) => m.role === 'search' && m.allowed);

  return {
    exists,
    status: robotsFetchResult?.status || 0,
    sitemaps: parsed.sitemaps,
    matrix,
    blockedSearchBots,
    blockedTrainingBots,
    allowedSearchBots,
    hasExplicitAiSearchAllow: exists && parsed.groups.some((g) => g.agents.includes('oai-searchbot') || g.agents.includes('perplexitybot')),
  };
}
