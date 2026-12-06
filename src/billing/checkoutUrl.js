/**
 * Builds provider-specific hosted checkout URLs passing email, workspace_id, plan, and return URL.
 */
export function buildHostedCheckoutUrl({
  provider = 'lemonsqueezy',
  baseUrl,
  workspaceId = '',
  email = '',
  plan = 'pro',
  billingCycle = 'monthly',
  domain = '',
  appUrl = 'http://127.0.0.1:3847',
}) {
  const url = new URL(baseUrl);
  const prov = String(provider || 'lemonsqueezy').toLowerCase();
  const successUrl = `${appUrl.replace(/\/+$/, '')}/activate`;

  if (prov === 'lemonsqueezy') {
    if (email) url.searchParams.set('checkout[email]', email);
    if (workspaceId) url.searchParams.set('checkout[custom][workspace_id]', workspaceId);
    url.searchParams.set('checkout[custom][plan]', plan);
    url.searchParams.set('checkout[custom][billing_cycle]', billingCycle);
    if (domain) url.searchParams.set('checkout[custom][domain]', domain);
    url.searchParams.set('checkout[success_url]', successUrl);
    return url.toString();
  }

  if (prov === 'polar') {
    if (email) url.searchParams.set('customer_email', email);
    if (workspaceId) url.searchParams.set('metadata[workspace_id]', workspaceId);
    url.searchParams.set('metadata[plan]', plan);
    url.searchParams.set('metadata[billing_cycle]', billingCycle);
    if (domain) url.searchParams.set('metadata[domain]', domain);
    return url.toString();
  }

  if (prov === 'stripe') {
    if (email) url.searchParams.set('prefilled_email', email);
    if (workspaceId) url.searchParams.set('client_reference_id', workspaceId);
    return url.toString();
  }

  return url.toString();
}
