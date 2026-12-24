export type ProductionConfigInput = {
  NODE_ENV: string;
  COOKIE_SECURE?: boolean;
  CORS_ORIGINS?: string;
  JWT_ACCESS_SECRET?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  PUBLIC_WEB_URL?: string;
  EMAIL_PROVIDER?: string;
  RESEND_API_KEY?: string;
  STORAGE_DRIVER?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
};

const PLACEHOLDER_SECRET = /change[-_ ]?me|changeme|example|replace[-_ ]?me|your[-_ ]?secret/i;
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/**
 * Extra environment checks that only apply to NODE_ENV=production. Development
 * and test stay flexible so local work needs no certificates or keys.
 */
export function productionConfigIssues(input: ProductionConfigInput): string[] {
  if (input.NODE_ENV !== 'production') return [];
  const issues: string[] = [];

  if (input.COOKIE_SECURE === false) {
    issues.push('COOKIE_SECURE must not be false in production');
  }

  const origins = (input.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (origins.length === 0) {
    issues.push('CORS_ORIGINS must list the public web origin in production');
  }
  for (const origin of origins) {
    if (origin === '*') {
      issues.push('CORS_ORIGINS must not contain * in production');
    } else if (origin.startsWith('http://') && !LOCAL_ORIGIN.test(origin)) {
      issues.push(`CORS_ORIGINS entry ${origin} must use https in production`);
    }
  }

  if (input.JWT_ACCESS_SECRET && PLACEHOLDER_SECRET.test(input.JWT_ACCESS_SECRET)) {
    issues.push('JWT_ACCESS_SECRET looks like a placeholder; use a long random value');
  }

  const hasPublicKey = Boolean(input.VAPID_PUBLIC_KEY?.trim());
  const hasPrivateKey = Boolean(input.VAPID_PRIVATE_KEY?.trim());
  if (hasPublicKey !== hasPrivateKey) {
    issues.push('Set both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, or neither');
  }

  const hasRazorpayKeyId = Boolean(input.RAZORPAY_KEY_ID?.trim());
  const hasRazorpayKeySecret = Boolean(input.RAZORPAY_KEY_SECRET?.trim());
  if (hasRazorpayKeyId !== hasRazorpayKeySecret) {
    issues.push('Set both RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET, or neither');
  }

  if (input.EMAIL_PROVIDER === 'resend' && !input.RESEND_API_KEY?.trim()) {
    issues.push('RESEND_API_KEY is required when EMAIL_PROVIDER=resend');
  }

  if (input.STORAGE_DRIVER === 'supabase') {
    if (!input.SUPABASE_URL?.trim()) {
      issues.push('SUPABASE_URL is required when STORAGE_DRIVER=supabase');
    }
    if (!input.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
      issues.push('SUPABASE_SERVICE_ROLE_KEY is required when STORAGE_DRIVER=supabase');
    }
  }

  if (input.PUBLIC_WEB_URL && input.PUBLIC_WEB_URL.startsWith('http://') && !LOCAL_ORIGIN.test(input.PUBLIC_WEB_URL)) {
    issues.push('PUBLIC_WEB_URL must use https in production');
  }

  return issues;
}
