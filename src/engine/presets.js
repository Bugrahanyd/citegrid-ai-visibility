/**
 * Realistic instant-demo benchmark bundles for 1-click inspection and deterministic demos.
 */
export const PRESET_BUNDLES = {
  'saas-spa': {
    label: 'SaaS React SPA (Blocked Shell)',
    domain: 'novapulse-demo.io',
    targetUrl: 'https://novapulse-demo.io/',
    html: `<!doctype html>
<html lang="en">
<head>
  <title>NovaPulse Cloud</title>
  <meta name="description" content="Cloud analytics.">
</head>
<body>
  <div id="root"></div>
  <noscript>You need to enable JavaScript to run this app.</noscript>
  <script src="/assets/bundle.js"></script>
</body>
</html>`,
    robotsTxt: `User-agent: *\nDisallow: /`,
    llmsTxt: '',
    llmsFullTxt: '',
    agentJson: '',
  },
  'ecommerce-blocked': {
    label: 'Shopify Store (AI Search Blocked)',
    domain: 'nordicbrew-shop.demo',
    targetUrl: 'https://nordicbrew-shop.demo/',
    html: `<!doctype html>
<html lang="en">
<head>
  <title>NordicBrew — Precision Pour-Over Coffee Gear</title>
  <meta name="description" content="Direct-to-consumer pour-over kettles, ceramic drippers, and single-origin coffee subscriptions.">
  <link rel="canonical" href="https://nordicbrew-shop.demo/">
  <meta property="og:title" content="NordicBrew">
  <meta property="og:type" content="website">
</head>
<body>
  <header><nav><a href="/kettles">Kettles</a> <a href="/pricing">Subscriptions</a> <a href="/privacy">Privacy Policy</a></nav></header>
  <main>
    <h1>Precision Pour-Over Coffee Gear</h1>
    <p>NordicBrew engineers temperature-controlled kettles starting at $129 with 2-year warranty and free US shipping over $75.</p>
    <h2>Why Baristas Choose NordicBrew</h2>
    <ul><li>0.5°C PID thermal stability</li><li>304 surgical stainless steel</li><li>Ships in 24 hours</li></ul>
    <p>Questions? Contact support@nordicbrew-shop.demo</p>
  </main>
  <footer>NordicBrew 2026</footer>
</body>
</html>`,
    robotsTxt: `User-agent: OAI-SearchBot\nDisallow: /\n\nUser-agent: PerplexityBot\nDisallow: /\n\nUser-agent: *\nAllow: /`,
    llmsTxt: '',
    llmsFullTxt: '',
    agentJson: '',
  },
  'devtools-partial': {
    label: 'DevTools API (Partial llms.txt)',
    domain: 'vectortrace.demo',
    targetUrl: 'https://vectortrace.demo/',
    html: `<!doctype html>
<html lang="en">
<head>
  <title>VectorTrace — Real-Time LLM Observability & Trace SDK</title>
  <meta name="description" content="Open-source OpenTelemetry SDK for LLM latency, token cost attribution, and prompt regression alerts.">
  <link rel="canonical" href="https://vectortrace.demo/">
  <meta property="og:title" content="VectorTrace">
  <meta property="og:description" content="Real-Time LLM Observability">
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "name": "VectorTrace",
    "applicationCategory": "DeveloperApplication",
    "offers": { "@type": "Offer", "price": "49", "priceCurrency": "USD" }
  }
  </script>
</head>
<body>
  <header><nav><a href="/docs">Docs</a> <a href="/pricing">Pricing</a> <a href="/privacy">Privacy</a></nav></header>
  <main>
    <h1>Real-Time LLM Observability</h1>
    <p>Capture every prompt, token cost, and p95 latency spike across 14 providers in 3 lines of TypeScript.</p>
    <h2>Pricing & Plans</h2>
    <table><tr><th>Plan</th><th>Monthly</th><th>Spans</th></tr><tr><td>Free</td><td>$0</td><td>100k</td></tr><tr><td>Pro</td><td>$49</td><td>5M</td></tr></table>
    <ul><li>Sub-2ms SDK overhead</li><li>SOC 2 Type II ready</li></ul>
    <p>Support: hello@vectortrace.demo | Updated 2026</p>
  </main>
  <footer>Terms & Privacy</footer>
</body>
</html>`,
    robotsTxt: `User-agent: OAI-SearchBot\nAllow: /\nUser-agent: Claude-SearchBot\nAllow: /\nUser-agent: PerplexityBot\nAllow: /\nSitemap: https://vectortrace.demo/sitemap.xml`,
    llmsTxt: `# VectorTrace\n\n- Docs: https://vectortrace.demo/docs`,
    llmsFullTxt: '',
    agentJson: '',
  },
  'local-clinic': {
    label: 'Dental Clinic (Non-Technical SMB)',
    domain: 'harborviewdental.demo',
    targetUrl: 'https://harborviewdental.demo/',
    html: `<!doctype html>
<html lang="en">
<head>
  <title>Harborview Family Dental — Seattle Cosmetic & Emergency Dentistry</title>
  <meta name="description" content="Same-day emergency dental care, Invisalign, and preventive cleanings in downtown Seattle.">
</head>
<body>
  <main>
    <h1>Harborview Family Dental</h1>
    <p>Serving Seattle families since 2018. Transparent pricing starting at $145 for new patient exams and X-rays. Open Mon-Sat 8am to 6pm.</p>
    <h2>Common Questions</h2>
    <details><summary>Do you accept Delta Dental?</summary><p>Yes, we are in-network with Delta Dental, Cigna, and MetLife.</p></details>
    <p>Call (206) 555-0192 or email care@harborviewdental.demo</p>
  </main>
</body>
</html>`,
    robotsTxt: `User-agent: *\nAllow: /`,
    llmsTxt: '',
    llmsFullTxt: '',
    agentJson: '',
  },
};
