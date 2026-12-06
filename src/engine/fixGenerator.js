/**
 * Generates ready-to-deploy production Fix Kit files tailored to the audited site and stack.
 */
function getStackSpecificGuidance(stack = 'Custom HTML / SSR') {
  switch (stack) {
    case 'Next.js':
      return 'Place `robots.txt`, `llms.txt`, `llms-full.txt`, and `.well-known/agent.json` inside `public/`. Inject `schema-graph.jsonld` inside `app/layout.tsx` using `<script type="application/ld+json">`.';
    case 'Shopify':
      return 'Edit `templates/robots.txt.liquid` to allow AI search bots, paste `schema-graph.jsonld` into `layout/theme.liquid` before `</head>`, and proxy `/llms.txt` via Cloudflare Worker or Shopify App Proxy.';
    case 'WordPress':
      return 'Upload `robots.txt`, `llms.txt`, `llms-full.txt`, and `.well-known/agent.json` into `public_html/` via SFTP/File Manager, and add `schema-graph.jsonld` in Header Scripts.';
    case 'Webflow':
      return 'Set custom `robots.txt` in Site Settings -> SEO, paste `schema-graph.jsonld` in Custom Head Code, and serve `/llms.txt` via Cloudflare Workers or 301 asset hosting.';
    default:
      return 'Deploy `robots.txt`, `llms.txt`, `llms-full.txt`, and `.well-known/agent.json` to your web root and paste `schema-graph.jsonld` inside `<head>`.';
  }
}

export function generateFixKit({ domain, targetUrl, htmlDoc, robots, schema }) {
  const origin = (() => {
    try {
      return new URL(targetUrl).origin;
    } catch {
      return `https://${domain}`;
    }
  })();

  const brandName = (htmlDoc.title || domain)
    .split(/[|\-—:]/)[0]
    .trim()
    .slice(0, 64) || domain;
  const summary =
    htmlDoc.description ||
    `${brandName} provides verified products, documentation, and transparent pricing at ${origin}.`;

  // Prioritize clean nav/hub links instead of long card titles
  const allLinks = htmlDoc.internalLinks || [];
  const cleanHubLinks = allLinks.filter((l) => l.inNav || l.isCleanHub);
  const selectedLinks = (cleanHubLinks.length >= 3 ? cleanHubLinks : allLinks).slice(0, 8);

  const formattedLinks =
    selectedLinks.length > 0
      ? selectedLinks
          .map((l) => `- [${l.label.slice(0, 48)}](${l.url}): Official ${l.path} section for ${brandName}`)
          .join('\n')
      : `- [Home](${origin}/): Official overview and core offering for ${brandName}\n- [Pricing](${origin}/pricing): Plans and commercial terms\n- [Documentation](${origin}/docs): Technical documentation and FAQs`;

  const llmsTxt = `# ${brandName}

> ${summary}

## Core Pages
${formattedLinks}

## Machine-Readable Endpoints
- [Sitemap](${origin}/sitemap.xml): Canonical URL index
- [Agent Manifest](${origin}/.well-known/agent.json): Structured discovery metadata
- [Full Context Brief](${origin}/llms-full.txt): Expanded factual summary for LLM grounding
`;

  const headingsText =
    (htmlDoc.headings || [])
      .slice(0, 10)
      .map((h) => `- (${h.level.toUpperCase()}) ${h.text}`)
      .join('\n') || '- Core offering overview';

  const llmsFullTxt = `# ${brandName} — Complete AI Grounding Brief

> ${summary}

Canonical Origin: ${origin}
Detected Stack: ${htmlDoc.detectedStack || 'Custom HTML / SSR'}
Primary Title: ${htmlDoc.title || brandName}
Detected Schema Types: ${(schema.detectedTypes || []).join(', ') || 'Pending deployment'}

## Document Outline
${headingsText}

## Key Links
${formattedLinks}

## Key Factual Summary
${htmlDoc.visibleTextSample || summary}
`;

  const sitemapLine = robots?.sitemaps?.[0] || `${origin}/sitemap.xml`;
  const robotsTxt = `# CiteGrid AI-Search-Friendly robots.txt for ${domain}
# Allows live AI Search & Citation bots while optionally restricting model-training scrapers.

User-agent: OAI-SearchBot
Allow: /

User-agent: Claude-SearchBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Google-Extended
Allow: /

# Optional: Block bulk model-training crawlers without hurting AI search visibility
User-agent: GPTBot
Disallow: /

User-agent: ClaudeBot
Disallow: /

User-agent: CCBot
Disallow: /

User-agent: Applebot-Extended
Disallow: /

User-agent: *
Allow: /

Sitemap: ${sitemapLine}
`;

  const schemaGraphObj = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${origin}/#organization`,
        name: brandName,
        url: origin,
        sameAs: [],
      },
      {
        '@type': 'WebSite',
        '@id': `${origin}/#website`,
        url: origin,
        name: brandName,
        description: summary,
        publisher: { '@id': `${origin}/#organization` },
      },
      {
        '@type': 'WebPage',
        '@id': `${origin}/#webpage`,
        url: targetUrl,
        name: htmlDoc.title || brandName,
        description: summary,
        isPartOf: { '@id': `${origin}/#website` },
        about: { '@id': `${origin}/#organization` },
      },
      {
        '@type': 'FAQPage',
        '@id': `${origin}/#faq`,
        mainEntity: [
          {
            '@type': 'Question',
            name: `What does ${brandName} do?`,
            acceptedAnswer: {
              '@type': 'Answer',
              text: summary,
            },
          },
          {
            '@type': 'Question',
            name: `Where can AI agents and users find official documentation for ${brandName}?`,
            acceptedAnswer: {
              '@type': 'Answer',
              text: `Official documentation and machine-readable grounding files are published at ${origin}/llms.txt and ${origin}/.well-known/agent.json.`,
            },
          },
        ],
      },
    ],
  };

  const schemaJsonLd = `<script type="application/ld+json">\n${JSON.stringify(schemaGraphObj, null, 2)}\n</script>`;

  const agentJson = JSON.stringify(
    {
      schema_version: '1.0',
      name: brandName,
      url: origin,
      description: summary,
      documentation_url: `${origin}/llms.txt`,
      full_context_url: `${origin}/llms-full.txt`,
      sitemap_url: sitemapLine,
      capabilities: ['search_grounding', 'entity_verification'],
      updated_at: new Date().toISOString().slice(0, 10),
    },
    null,
    2
  );

  const stackGuide = getStackSpecificGuidance(htmlDoc.detectedStack);
  const developerHandoff = `# CiteGrid Production Fix Kit — ${domain}

Generated for: ${targetUrl}
Detected Tech Stack: ${htmlDoc.detectedStack || 'Custom HTML / SSR'}

## Tailored Deployment Instructions (${htmlDoc.detectedStack || 'Web'})
${stackGuide}

## Quick Checklist (10 Minutes to 90+ AI Visibility Score)
1. Upload \`robots.txt\` to \`${origin}/robots.txt\` (allows OAI-SearchBot, Claude-SearchBot, PerplexityBot).
2. Upload \`llms.txt\` and \`llms-full.txt\` to your public root (\`${origin}/llms.txt\`).
3. Upload \`agent.json\` to \`${origin}/.well-known/agent.json\`.
4. Paste \`schema-graph.jsonld\` inside your site's \`<head>\` layout.
`;

  return {
    previewSnippet: llmsTxt.split('\n').slice(0, 9).join('\n') + '\n\n# ... Unlock full 6-file Production Fix Kit (.zip) to deploy ...',
    files: {
      'llms.txt': llmsTxt,
      'llms-full.txt': llmsFullTxt,
      'robots.txt': robotsTxt,
      'schema-graph.jsonld': schemaJsonLd,
      'agent.json': agentJson,
      'DEVELOPER-HANDOFF.md': developerHandoff,
    },
  };
}
