import { runAudit } from '../engine/index.js';

/**
 * Seeds 3 clearly labeled benchmark demo audits on initial empty boot.
 */
export async function seedDatabaseIfEmpty(db) {
  const { auditsTotal } = db.healthCheck();
  if (auditsTotal > 0) return;

  const demos = [
    { preset: 'saas-spa', slug: 'demo-saas-spa' },
    { preset: 'ecommerce-blocked', slug: 'demo-ecommerce-blocked' },
    { preset: 'devtools-partial', slug: 'demo-devtools-partial' },
  ];

  for (const item of demos) {
    const result = await runAudit({ mode: 'preset', preset: item.preset });
    db.saveAudit({
      ...result,
      slug: item.slug,
      isPublic: true,
      isBenchmarkDemo: true,
    });
  }
}
