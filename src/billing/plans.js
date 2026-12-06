/**
 * CiteGrid subscription & one-time Fix-Pack plan matrix and entitlement helpers.
 */
export const PLANS = {
  free: {
    id: 'free',
    name: 'Free Diagnostic',
    monthlyPrice: 0,
    yearlyPrice: 0,
    dailyAuditLimit: 5,
    maxMonitors: 0,
    apiReqLimit: 0,
    competitorCompare: false,
    bulkAudit: false,
    whiteLabel: false,
    fixKitDownload: false,
  },
  fix_pack: {
    id: 'fix_pack',
    name: 'Fix-Pack (One-Time)',
    monthlyPrice: 29,
    yearlyPrice: 29,
    oneTime: true,
    dailyAuditLimit: 15,
    maxMonitors: 0,
    apiReqLimit: 0,
    competitorCompare: true,
    bulkAudit: false,
    whiteLabel: false,
    fixKitDownload: true,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    monthlyPrice: 49,
    yearlyPrice: 39,
    dailyAuditLimit: 200,
    maxMonitors: 10,
    apiReqLimit: 1000,
    competitorCompare: true,
    bulkAudit: false,
    whiteLabel: false,
    fixKitDownload: true,
  },
  agency: {
    id: 'agency',
    name: 'Agency',
    monthlyPrice: 199,
    yearlyPrice: 159,
    dailyAuditLimit: 2000,
    maxMonitors: 100,
    apiReqLimit: 10000,
    competitorCompare: true,
    bulkAudit: true,
    whiteLabel: true,
    fixKitDownload: true,
  },
  scale: {
    id: 'scale',
    name: 'Scale',
    monthlyPrice: 799,
    yearlyPrice: 639,
    dailyAuditLimit: 20000,
    maxMonitors: 1000,
    apiReqLimit: 50000,
    competitorCompare: true,
    bulkAudit: true,
    whiteLabel: true,
    fixKitDownload: true,
  },
};

export function getPlanConfig(planId = 'free') {
  return PLANS[planId] || PLANS.free;
}

export function canDownloadFixKit(workspace, auditDomain) {
  if (!workspace) return false;
  const plan = getPlanConfig(workspace.plan);
  if (!plan.fixKitDownload) return false;
  if (workspace.plan === 'fix_pack' && workspace.fix_pack_domain) {
    return workspace.fix_pack_domain.toLowerCase() === String(auditDomain || '').toLowerCase();
  }
  return true;
}

export function canUseWhiteLabel(workspace) {
  return Boolean(workspace && getPlanConfig(workspace.plan).whiteLabel);
}

export function canCompareCompetitors(workspace) {
  return Boolean(workspace && getPlanConfig(workspace.plan).competitorCompare);
}

export function canBulkAudit(workspace) {
  return Boolean(workspace && getPlanConfig(workspace.plan).bulkAudit);
}

export function getMaxMonitors(workspace) {
  return workspace ? getPlanConfig(workspace.plan).maxMonitors : 0;
}

export function getDailyAuditLimit(workspace) {
  return workspace ? getPlanConfig(workspace.plan).dailyAuditLimit : PLANS.free.dailyAuditLimit;
}
