/**
 * Zero-cost organic launch & customer-acquisition copy templates bound to real audit URLs.
 */
export function buildDistributionAssets({ appUrl, sampleSlug = 'demo-saas-spa' }) {
  const reportUrl = `${appUrl}/report/${sampleSlug}`;
  return {
    showHn: {
      title: 'Show HN: CiteGrid – Deterministic 6-pillar AI search visibility scanner + Fix Kit generator',
      body: `Hey HN,

I built CiteGrid because teams are accidentally blocking OAI-SearchBot and PerplexityBot in robots.txt or shipping empty React SPA shells that AI retrieval crawlers cannot parse.

What it does (zero LLM API guesswork, pure deterministic parsing):
1. Evaluates RFC 9309 robots.txt rules across 8 AI search vs training crawlers
2. Validates /llms.txt, /llms-full.txt, and /.well-known/agent.json
3. Checks JSON-LD syntax and @id entity graph completeness
4. Measures Zero-JS SSR word density & semantic HTML extractability
5. Generates a tailored 6-file Fix Kit (.zip) + CI/CD CLI gate

Live demo report: ${reportUrl}
Free tools (no signup): ${appUrl}/tools/llms-txt-generator`,
    },
    agencyColdOutreach: {
      subject: 'Quick note: OAI-SearchBot & PerplexityBot visibility check for {{domain}}',
      body: `Hi {{first_name}},

I ran a quick automated AI-search crawl check on {{domain}} and noticed a couple of concrete gaps (for example, missing /llms.txt and incomplete Schema.org @id linking) that affect whether ChatGPT Search and Perplexity cite your brand.

Here is the full diagnostic breakdown (no login required):
${reportUrl}

We also generated the exact ready-to-paste robots.txt, llms.txt, and JSON-LD Fix Kit files if you want your dev team to ship them in 10 minutes. Happy to send the .zip over if helpful.`,
    },
    xThread: `Most SaaS & Shopify sites are invisible to ChatGPT Search and Perplexity—and don't even know it.

3 silent bugs we see every day:
1) Blocking OAI-SearchBot alongside GPTBot in robots.txt
2) Empty <div id="root"></div> SSR HTML (<50 words without JS)
3) Trailing comma breaking the entire JSON-LD block

Check your live score in 10 seconds (free, no signup): ${appUrl}`,
    githubActionYaml: `name: CiteGrid AI Visibility Gate
on: [pull_request]
jobs:
  ai-visibility:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '24'
      - name: Audit Staging AI Visibility
        run: node cli/citegrid-check.mjs https://your-staging-domain.com --min-score 80`,
  };
}
