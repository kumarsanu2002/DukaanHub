import crypto from 'node:crypto';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';

// Razorpay REST API v1. Plan payments use Razorpay Checkout (UPI only); shop
// order payments never touch this service.
const API_BASE = 'https://api.razorpay.com/v1';
const REQUEST_TIMEOUT_MS = 15_000;

export type RazorpayOrder = {
  id: string;
  amount: number;
  currency: string;
  receipt: string | null;
  status: string;
};

export type RazorpayPayment = {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  method?: string | null;
  captured?: boolean;
};

export type RazorpayWebhookEvent = {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        method?: string | null;
      };
    };
  };
};

function credentials() {
  const keyId = env.RAZORPAY_KEY_ID;
  const keySecret = env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    throw new AppError(503, 'PAYMENT_GATEWAY_NOT_CONFIGURED', 'Online plan payments are not set up yet.');
  }
  return { keyId, keySecret };
}

function authorizationHeader() {
  const { keyId, keySecret } = credentials();
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
}

async function request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        Authorization: authorizationHeader(),
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    logger.error('Razorpay request failed', { err: error instanceof Error ? error.message : String(error) });
    throw new AppError(502, 'PAYMENT_GATEWAY_ERROR', 'Razorpay could not be reached. Try again in a moment.');
  }

  const data = (await response.json().catch(() => null)) as
    | (T & { error?: { code?: string; description?: string } })
    | null;
  if (!response.ok || !data) {
    // Log Razorpay's reason on the server only; never show gateway internals to the user.
    logger.error('Razorpay returned an error', {
      status: response.status,
      code: data?.error?.code,
      description: data?.error?.description,
    });
    throw new AppError(502, 'PAYMENT_GATEWAY_ERROR', 'The payment gateway rejected the request. Try again in a moment.');
  }
  return data;
}

function timingSafeHexEqual(expectedHex: string, receivedHex: string) {
  if (!/^[a-f0-9]+$/i.test(receivedHex) || receivedHex.length % 2 !== 0) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const received = Buffer.from(receivedHex, 'hex');
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}

export const razorpayService = {
  isConfigured(): boolean {
    return Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
  },

  webhookConfigured(): boolean {
    return Boolean(env.RAZORPAY_WEBHOOK_SECRET);
  },

  keyId(): string {
    return credentials().keyId;
  },

  async createOrder(input: { amountPaise: number; receipt: string; notes: Record<string, string> }): Promise<RazorpayOrder> {
    return request<RazorpayOrder>('POST', '/orders', {
      amount: input.amountPaise,
      currency: 'INR',
      receipt: input.receipt,
      notes: input.notes,
    });
  },

  async fetchPayment(paymentId: string): Promise<RazorpayPayment> {
    return request<RazorpayPayment>('GET', `/payments/${encodeURIComponent(paymentId)}`);
  },

  async capturePayment(input: { paymentId: string; amountPaise: number; currency: string }): Promise<RazorpayPayment> {
    return request<RazorpayPayment>('POST', `/payments/${encodeURIComponent(input.paymentId)}/capture`, {
      amount: input.amountPaise,
      currency: input.currency,
    });
  },

  /** HMAC SHA256 of "order_id|payment_id" with the key secret, as Razorpay Checkout returns it. */
  verifyCheckoutSignature(input: { orderId: string; paymentId: string; signature: string }): boolean {
    const { keySecret } = credentials();
    const expected = crypto
      .createHmac('sha256', keySecret)
      .update(`${input.orderId}|${input.paymentId}`)
      .digest('hex');
    return timingSafeHexEqual(expected, input.signature);
  },

  /** HMAC SHA256 of the raw webhook body with the webhook secret (X-Razorpay-Signature). */
  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
    const secret = env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) return false;
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    return timingSafeHexEqual(expected, signature);
  },
};
