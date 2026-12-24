process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'postgresql://dukaanhub:dukaanhub@localhost:55432/dukaanhub_test';
process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET ?? 'test-only-secret-key-that-is-long-enough-123456';
process.env.LOG_LEVEL = 'error';
process.env.CORS_ORIGINS = 'http://localhost:3001';
process.env.RATE_LIMIT_MAX = '10000';
process.env.AUTH_RATE_LIMIT_MAX = '10000';
process.env.STORAGE_DRIVER = 'local';
process.env.UPLOAD_DIR = '/tmp/dukaanhub-test-uploads';
// Fake Razorpay credentials for tests. The HTTP calls are mocked per test.
process.env.RAZORPAY_KEY_ID = 'rzp_test_dukaanhub';
process.env.RAZORPAY_KEY_SECRET = 'test_razorpay_secret_123456';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_razorpay_webhook_secret_123456';
process.env.PUBLIC_WEB_URL = 'http://localhost:3001';
