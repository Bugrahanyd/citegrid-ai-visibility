/**
 * Generates an OpenAPI 3.1.0 machine-readable specification for AI agents and developers.
 */
export function buildOpenApiSpec(appUrl) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'CiteGrid AI Search & Agent Visibility API',
      version: '4.0.0',
      description: 'Deterministic 6-pillar AI search audit, multi-page site crawl, Fix Kit generation, and continuous drift monitoring API.',
    },
    servers: [{ url: appUrl }],
    paths: {
      '/api/health': {
        get: {
          summary: 'Service and SQLite database health check',
          responses: { '200': { description: 'Healthy service status' } },
        },
      },
      '/api/audit': {
        post: {
          summary: 'Run deterministic 6-pillar AI visibility audit (url, html, or preset)',
          responses: { '200': { description: 'Complete audit report with Fix Kit preview and projected score' } },
        },
      },
      '/api/audit/site': {
        post: {
          summary: 'Crawl and score entry URL plus up to 4 same-origin key pages',
          responses: { '200': { description: 'Multi-page average score and weakest page report' } },
        },
      },
      '/api/audit/compare': {
        post: {
          summary: 'Compare two domains side-by-side across all 6 pillars',
          responses: { '200': { description: 'Pillar-by-pillar win/loss delta' } },
        },
      },
      '/api/monitors': {
        get: { summary: 'List active continuous monitors', responses: { '200': { description: 'Monitor list' } } },
        post: { summary: 'Create a new continuous domain drift monitor', responses: { '201': { description: 'Created monitor' } } },
      },
    },
  };
}
