/**
 * Schema.org JSON-LD entity graph analyzer and syntax-error diagnostic.
 */

function collectNodes(obj, out = []) {
  if (!obj || typeof obj !== 'object') return out;
  if (Array.isArray(obj)) {
    for (const item of obj) collectNodes(item, out);
    return out;
  }
  if (obj['@type'] || obj['@id']) {
    out.push(obj);
  }
  if (Array.isArray(obj['@graph'])) {
    collectNodes(obj['@graph'], out);
  }
  for (const [k, v] of Object.entries(obj)) {
    if (k === '@graph' || k === '@context') continue;
    if (v && typeof v === 'object') collectNodes(v, out);
  }
  return out;
}

function normalizeTypes(node) {
  const t = node?.['@type'];
  if (!t) return [];
  return (Array.isArray(t) ? t : [t]).map((x) => String(x));
}

export function analyzeSchemaGraph(jsonLdBlocks = []) {
  const nodes = [];
  const parseErrors = [];
  let validBlocksCount = 0;

  jsonLdBlocks.forEach((rawBlock, idx) => {
    try {
      const parsed = JSON.parse(rawBlock);
      validBlocksCount++;
      collectNodes(parsed, nodes);
    } catch (err) {
      const cleanedTrailing = rawBlock.replace(/,\s*([}\]])/g, '$1');
      let repairHint = 'Validate JSON brackets and double quotes; remove unescaped line breaks.';
      try {
        JSON.parse(cleanedTrailing);
        repairHint = 'Detected trailing comma(s) before } or ]. Remove trailing commas so JSON.parse() succeeds.';
      } catch {
        if (/[']/.test(rawBlock)) {
          repairHint = 'Replace single quotes with standard JSON double quotes (").';
        }
      }
      parseErrors.push({
        blockIndex: idx + 1,
        message: err?.message || 'Invalid JSON syntax',
        repairHint,
        snippet: rawBlock.slice(0, 180),
      });
    }
  });

  const typesSet = new Set();
  const idSet = new Set();
  let hasSameAs = false;
  let hasOfferPrice = false;
  let hasFaqItems = false;
  let hasAuthorOrDate = false;
  let linkedReferences = 0;

  for (const node of nodes) {
    const types = normalizeTypes(node);
    for (const t of types) typesSet.add(t);

    if (typeof node['@id'] === 'string' && node['@id'].trim()) {
      idSet.add(node['@id'].trim());
    }
    if (Array.isArray(node.sameAs) ? node.sameAs.length > 0 : typeof node.sameAs === 'string' && node.sameAs.trim()) {
      hasSameAs = true;
    }
    if (types.includes('Offer') || types.includes('AggregateOffer')) {
      if (node.price !== undefined || node.lowPrice !== undefined) hasOfferPrice = true;
    }
    if (node.offers) {
      const offersArr = Array.isArray(node.offers) ? node.offers : [node.offers];
      if (offersArr.some((o) => o && (o.price !== undefined || o.lowPrice !== undefined))) {
        hasOfferPrice = true;
      }
    }
    if (types.includes('FAQPage') && Array.isArray(node.mainEntity) && node.mainEntity.length > 0) {
      hasFaqItems = true;
    }
    if (node.author || node.dateModified || node.datePublished) {
      hasAuthorOrDate = true;
    }
    for (const v of Object.values(node)) {
      if (v && typeof v === 'object' && !Array.isArray(v) && typeof v['@id'] === 'string' && Object.keys(v).length === 1) {
        linkedReferences++;
      }
    }
  }

  const hasOrganization =
    typesSet.has('Organization') ||
    typesSet.has('Corporation') ||
    typesSet.has('LocalBusiness') ||
    typesSet.has('MedicalClinic');
  const hasWebSite = typesSet.has('WebSite');
  const hasCommercialEntity =
    typesSet.has('Product') ||
    typesSet.has('SoftwareApplication') ||
    typesSet.has('Service') ||
    typesSet.has('WebApplication');
  const hasContentEntity =
    typesSet.has('Article') ||
    typesSet.has('TechArticle') ||
    typesSet.has('BlogPosting') ||
    typesSet.has('WebPage');

  return {
    blocksFound: jsonLdBlocks.length,
    validBlocksCount,
    parseErrors,
    nodeCount: nodes.length,
    detectedTypes: Array.from(typesSet),
    idCount: idSet.size,
    linkedReferences,
    hasGraphLinking: idSet.size >= 2 && linkedReferences >= 1,
    hasSameAs,
    hasOrganization,
    hasWebSite,
    hasCommercialEntity,
    hasContentEntity,
    hasOfferPrice,
    hasFaqItems,
    hasAuthorOrDate,
  };
}
