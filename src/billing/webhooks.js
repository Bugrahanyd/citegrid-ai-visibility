import crypto from 'node:crypto';
import { generateLicenseKey } from './licensing.js';
import { PLANS } from './plans.js';

function timingSafeHexEqual(aHex, bHex) {
  if (!aHex || !bHex) return false;
  const a = Buffer.from(String(aHex).toLowerCase(), 'utf8');
  const b = Buffer.from(String(bHex).toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Verifies raw-body HMAC signatures across Lemon Squeezy, Polar, Stripe, and local Sandbox.
 */
export function verifyWebhookSignature({ provider, rawBody, headers, secret, sandboxMode }) {
  const prov = String(provider || '').toLowerCase();
  if (!secret) return { ok: false, reason: 'Webhook secret not configured' };

  if (prov === 'sandbox') {
    if (!sandboxMode) {
      return { ok: false, reason: 'Sandbox webhook endpoint is disabled when live checkout is active' };
    }
    const sig = headers['x-citegrid-sandbox-signature'];
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    return timingSafeHexEqual(sig, expected)
      ? { ok: true }
      : { ok: false, reason: 'Invalid sandbox HMAC signature' };
  }

  if (prov === 'lemonsqueezy') {
    const sig = headers['x-signature'];
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    return timingSafeHexEqual(sig, expected)
      ? { ok: true }
      : { ok: false, reason: 'Invalid Lemon Squeezy X-Signature' };
  }

  if (prov === 'polar') {
    const sigHeader = String(headers['webhook-signature'] || '');
    const sigPart = sigHeader.replace(/^v1,?/i, '').trim();
    const expectedHex = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const expectedB64 = crypto.createHmac('sha256', secret).update(rawBody).digest('base64');
    if (timingSafeHexEqual(sigPart, expectedHex) || sigPart === expectedB64) {
      return { ok: true };
    }
    return { ok: false, reason: 'Invalid Polar webhook signature' };
  }

  if (prov === 'stripe') {
    const header = String(headers['stripe-signature'] || '');
    const parts = Object.fromEntries(
      header.split(',').map((kv) => {
        const [k, v] = kv.split('=');
        return [k?.trim(), v?.trim()];
      })
    );
    if (!parts.t || !parts.v1) {
      return { ok: false, reason: 'Missing Stripe-Signature timestamp or v1 digest' };
    }
    const signedPayload = `${parts.t}.${rawBody.toString('utf8')}`;
    const expected = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex');
    return timingSafeHexEqual(parts.v1, expected)
      ? { ok: true }
      : { ok: false, reason: 'Invalid Stripe v1 signature' };
  }

  return { ok: false, reason: `Unsupported payment provider "${prov}"` };
}

/**
 * Normalizes provider payloads into canonical CiteGrid billing events.
 */
export function normalizeWebhookEvent(provider, payload) {
  const prov = String(provider || '').toLowerCase();

  if (prov === 'lemonsqueezy') {
    const meta = payload?.meta || {};
    const custom = meta.custom_data || {};
    const attrs = payload?.data?.attributes || {};
    const eventName = meta.event_name || 'order_created';
    const eventId = `ls_${meta.webhook_id || payload?.data?.id || crypto.randomUUID()}_${eventName}`;
    return {
      eventId,
      eventName,
      email: custom.email || attrs.user_email || '',
      workspaceId: custom.workspace_id || null,
      plan: PLANS[custom.plan] ? custom.plan : 'pro',
      billingCycle: custom.billing_cycle || 'monthly',
      fixPackDomain: custom.domain || null,
      isCancellation: ['subscription_cancelled', 'subscription_expired', 'order_refunded'].includes(eventName),
    };
  }

  if (prov === 'stripe') {
    const type = payload?.type || 'checkout.session.completed';
    const obj = payload?.data?.object || {};
    const md = obj.metadata || {};
    return {
      eventId: `st_${payload?.id || crypto.randomUUID()}`,
      eventName: type,
      email: md.email || obj.customer_details?.email || obj.customer_email || '',
      workspaceId: md.workspace_id || null,
      plan: PLANS[md.plan] ? md.plan : 'pro',
      billingCycle: md.billing_cycle || 'monthly',
      fixPackDomain: md.domain || null,
      isCancellation: ['customer.subscription.deleted', 'charge.refunded'].includes(type),
    };
  }

  // Polar & Sandbox canonical format
  const data = payload?.data || payload || {};
  const md = data.metadata || payload?.metadata || {};
  const eventName = payload?.type || payload?.event_name || 'checkout.completed';
  const eventId = payload?.event_id || payload?.id || `${prov}_${crypto.randomUUID()}`;

  return {
    eventId,
    eventName,
    email: md.email || data.email || payload?.email || '',
    workspaceId: md.workspace_id || data.workspace_id || payload?.workspace_id || null,
    plan: PLANS[md.plan || data.plan || payload?.plan] ? (md.plan || data.plan || payload?.plan) : 'pro',
    billingCycle: md.billing_cycle || data.billing_cycle || 'monthly',
    fixPackDomain: md.domain || data.domain || null,
    isCancellation: ['subscription.canceled', 'subscription.revoked', 'order.refunded'].includes(eventName),
  };
}

/**
 * Processes an already-verified webhook payload idempotently against the SQLite DB.
 */
export function processVerifiedWebhook({ db, config, provider, payload }) {
  const evt = normalizeWebhookEvent(provider, payload);
  const recorded = db.recordWebhookEvent({
    eventId: evt.eventId,
    provider,
    eventName: evt.eventName,
    payload,
  });

  if (!recorded) {
    return { ok: true, idempotentDuplicate: true, eventId: evt.eventId };
  }

  if (evt.isCancellation) {
    if (evt.workspaceId) {
      const ws = db.updateWorkspacePlan(evt.workspaceId, { plan: 'free', billingCycle: 'monthly' });
      return { ok: true, downgraded: true, workspace: ws, eventId: evt.eventId };
    }
    if (evt.email) {
      const user = db.getUserByEmail(evt.email);
      if (user) {
        const ws = db.getWorkspaceByUserId(user.id);
        if (ws) {
          const updated = db.updateWorkspacePlan(ws.id, { plan: 'free', billingCycle: 'monthly' });
          return { ok: true, downgraded: true, workspace: updated, eventId: evt.eventId };
        }
      }
    }
    return { ok: true, ignored: true, reason: 'No matching workspace to downgrade', eventId: evt.eventId };
  }

  const licenseKey = generateLicenseKey(evt.plan, config.sessionSecret);
  let updatedWorkspace = null;

  if (evt.workspaceId) {
    const existing = db.getWorkspaceById(evt.workspaceId);
    if (existing) {
      updatedWorkspace = db.updateWorkspacePlan(existing.id, {
        plan: evt.plan,
        billingCycle: evt.billingCycle,
        licenseKey,
        fixPackDomain: evt.plan === 'fix_pack' ? evt.fixPackDomain : null,
      });
    }
  }

  if (!updatedWorkspace && evt.email) {
    const res = db.assignOrCreateLicenseWorkspace({
      email: evt.email,
      plan: evt.plan,
      billingCycle: evt.billingCycle,
      licenseKey,
      fixPackDomain: evt.plan === 'fix_pack' ? evt.fixPackDomain : null,
    });
    updatedWorkspace = res.workspace;
  }

  if (!updatedWorkspace) {
    return { ok: false, reason: 'Webhook missing workspace_id and email' };
  }

  return {
    ok: true,
    eventId: evt.eventId,
    plan: evt.plan,
    licenseKey: updatedWorkspace.license_key,
    workspaceId: updatedWorkspace.id,
  };
}
