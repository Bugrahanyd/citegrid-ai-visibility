function escXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function scoreColor(score) {
  if (score >= 88) return '#10b981';
  if (score >= 75) return '#06b6d4';
  if (score >= 55) return '#f59e0b';
  return '#f43f5e';
}

export function renderBadgeSvg({ domain = 'site.com', score = 0, grade = 'F', style = 'classic' }) {
  const label = 'AI Visibility';
  const value = `${score}/100 (${grade})`;
  const labelW = 92;
  const valW = Math.max(82, value.length * 7.6 + 18);
  const totalW = labelW + valW;
  const color = scoreColor(Number(score));
  const rx = style === 'flat' ? 0 : 4;
  const gloss = style === 'flat'
    ? ''
    : `<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-opacity=".15"/></linearGradient>`;
  const glossRect = style === 'flat' ? '' : `<rect width="${totalW}" height="22" fill="url(#s)"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="22" role="img" aria-label="${escXml(domain)} ${escXml(label)}: ${escXml(value)}">
  ${gloss}
  <clipPath id="r"><rect width="${totalW}" height="22" rx="${rx}" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${labelW}" height="22" fill="#0f172a"/>
    <rect x="${labelW}" width="${valW}" height="22" fill="${color}"/>
    ${glossRect}
  </g>
  <g fill="#fff" text-anchor="middle" font-family="ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="11" font-weight="600">
    <text x="${labelW / 2}" y="15">${label}</text>
    <text x="${labelW + valW / 2}" y="15">${escXml(value)}</text>
  </g>
</svg>`;
}

export function renderOgCardSvg({ domain = 'site.com', score = 0, grade = 'F', pillars = {} }) {
  const accent = scoreColor(Number(score));
  const pillarRows = Object.values(pillars)
    .slice(0, 6)
    .map((p, idx) => {
      const y = 210 + idx * 58;
      const barW = Math.round((Math.max(0, Math.min(100, p.score)) / 100) * 420);
      return `
      <text x="560" y="${y}" fill="#e2e8f0" font-size="19" font-weight="600">${escXml(p.label)}</text>
      <text x="1080" y="${y}" fill="${scoreColor(p.score)}" font-size="19" font-weight="700" text-anchor="end">${p.score}/100</text>
      <rect x="560" y="${y + 12}" width="520" height="10" rx="5" fill="#1e293b"/>
      <rect x="560" y="${y + 12}" width="${Math.round((barW / 420) * 520)}" height="10" rx="5" fill="${scoreColor(p.score)}"/>`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#060913"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect x="44" y="44" width="1112" height="542" rx="22" fill="#0b1120" stroke="#1e293b" stroke-width="2"/>
  <g font-family="ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif">
    <text x="90" y="108" fill="#10b981" font-size="22" font-weight="700" letter-spacing="1.5">CITEGRID // AI VISIBILITY AUDIT</text>
    <text x="90" y="162" fill="#f8fafc" font-size="40" font-weight="800">${escXml(domain)}</text>
    <rect x="90" y="210" width="380" height="290" rx="18" fill="#111827" stroke="${accent}" stroke-width="2"/>
    <text x="280" y="268" fill="#94a3b8" font-size="20" text-anchor="middle" font-weight="600">OVERALL AI SCORE</text>
    <text x="280" y="382" fill="${accent}" font-size="112" text-anchor="middle" font-weight="800">${score}</text>
    <text x="280" y="440" fill="#e2e8f0" font-size="28" text-anchor="middle" font-weight="700">Grade ${escXml(grade)} / 100</text>
    ${pillarRows}
    <text x="90" y="555" fill="#64748b" font-size="18">Verified across OAI-SearchBot, Claude-SearchBot, PerplexityBot, llms.txt &amp; JSON-LD</text>
  </g>
</svg>`;
}
