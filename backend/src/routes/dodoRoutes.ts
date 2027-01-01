import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { checkoutHandler } from '@dodopayments/express';
import usermiddleware, { type AuthedRequest } from '../services/userMiddlerware.js';
import { prisma } from '../config/prisma.js';

const router = Router();

// Validate return URL to prevent invalid URL checkout errors.
const validateReturnUrl = (url: string | undefined) => {
    return url && url.startsWith('http')
        ? url
        : (process.env.NODE_ENV === 'production' ? 'https://citrusaas.vercel.app/' : 'http://localhost:5173/');
};

const checkout = checkoutHandler({
    bearerToken: process.env.DODO_PAYMENTS_API_KEY as string,
    returnUrl: validateReturnUrl(process.env.DODO_PAYMENTS_RETURN_URL),
    environment: process.env.DODO_PAYMENTS_ENVIRONMENT as any,
    type: "session"
});

// Checkout requires login. The server — never the browser — attaches the
// buyer's identity: metadata.userId is what the webhook later trusts to
// grant premium, and customer email/name come from the JWT. Any billing
// address sent by the client is dropped; Dodo collects it at checkout.
router.post('/checkout', usermiddleware, async (req: Request, res: Response) => {
    const user = (req as AuthedRequest).user;
    let email = user.email;
    let name = user.username;
    if (!email) {
        const record = await prisma.user.findUnique({ where: { id: user.userId } });
        email = record?.email;
        name = name || record?.username;
    }
    const body = { ...(req.body ?? {}) };
    delete body.billing;
    delete body.billing_address;
    body.metadata = { ...(body.metadata ?? {}), userId: user.userId };
    if (email) body.customer = { email, ...(name ? { name } : {}) };
    req.body = body;
    return checkout(req, res);
});

/**
 * Dodo webhook — the ONLY path that grants premium.
 *
 * Signature: Standard Webhooks scheme (what Dodo sends):
 *   headers webhook-id, webhook-timestamp, webhook-signature ("v1,<base64>")
 *   signed content = `${webhook-id}.${webhook-timestamp}.${rawBody}`
 *   key = base64-decoded secret after the "whsec_" prefix
 * Configure in Dodo dashboard: Developers -> Webhooks -> add endpoint
 *   <backend-url>/api/dodo/webhook  and copy its signing secret into
 *   DODO_PAYMENTS_WEBHOOK_KEY in backend/.env.
 * The raw body is captured in app.ts before express.json() runs.
 */
function verifyDodoSignature(req: Request): boolean {
    const secret = process.env.DODO_PAYMENTS_WEBHOOK_KEY || process.env.DODO_WEBHOOK_SECRET;
    if (!secret) {
        console.error('[dodo webhook] DODO_PAYMENTS_WEBHOOK_KEY is not set; rejecting');
        return false;
    }
    const id = req.get('webhook-id');
    const timestamp = req.get('webhook-timestamp');
    const signatureHeader = req.get('webhook-signature');
    if (!id || !timestamp || !signatureHeader || !Buffer.isBuffer(req.body)) return false;

    const ts = Number(timestamp);
    if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 5 * 60) return false;

    const key = secret.startsWith('whsec_')
        ? Buffer.from(secret.slice('whsec_'.length), 'base64')
        : Buffer.from(secret, 'utf8');
    const expected = crypto
        .createHmac('sha256', key)
        .update(`${id}.${timestamp}.`)
        .update(req.body)
        .digest();

    for (const part of signatureHeader.split(' ')) {
        const [version, sig] = part.split(',');
        if (version !== 'v1' || !sig) continue;
        const given = Buffer.from(sig, 'base64');
        if (given.length === expected.length && crypto.timingSafeEqual(given, expected)) {
            return true;
        }
    }
    return false;
}

const GRANT_EVENTS = new Set(['payment.succeeded', 'subscription.active', 'subscription.renewed']);
const REVOKE_EVENTS = new Set([
    'subscription.cancelled', 'subscription.expired', 'subscription.failed',
    'refund.succeeded', 'dispute.lost',
]);

router.post('/webhook', async (req: Request, res: Response) => {
    if (!verifyDodoSignature(req)) {
        return res.status(401).json({ error: 'Invalid webhook signature' });
    }
    let payload: any;
    try {
        payload = JSON.parse((req.body as Buffer).toString('utf8'));
    } catch {
        return res.status(400).json({ error: 'Invalid webhook payload' });
    }

    const type = payload?.type as string | undefined;
    const grant = type ? GRANT_EVENTS.has(type) : false;
    const revoke = type ? REVOKE_EVENTS.has(type) : false;
    if (!grant && !revoke) return res.status(200).json({ received: true, ignored: type ?? null });

    try {
        const data = payload.data ?? {};
        const userId = data.metadata?.userId as string | undefined;
        const email = data.customer?.email as string | undefined;
        const user = userId
            ? await prisma.user.findUnique({ where: { id: userId } })
            : email
              ? await prisma.user.findUnique({ where: { email } })
              : null;
        if (!user) {
            console.error(`[dodo webhook] ${type}: no matching user (userId=${userId ?? '-'})`);
            return res.status(200).json({ received: true, matched: false });
        }
        await prisma.user.update({ where: { id: user.id }, data: { isPremium: grant } });
        return res.status(200).json({ received: true, matched: true, isPremium: grant });
    } catch (err) {
        console.error('[dodo webhook] failed to apply event', err);
        return res.status(500).json({ error: 'Failed to apply webhook event' });
    }
});

export default router;
