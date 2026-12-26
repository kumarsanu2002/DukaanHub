import { Router } from 'express';
import { authController } from '../../controllers/auth.controller';
import { asyncHandler } from '../../lib/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { authRateLimit } from '../../middleware/rateLimit';
import { validate } from '../../middleware/validate';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from '../../validators/auth.schema';

export const authRoutes = Router();

// Auth responses carry tokens or profile data. Never store them in a cache.
authRoutes.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

authRoutes.post('/register', authRateLimit, validate({ body: registerSchema }), asyncHandler(authController.register));
authRoutes.post('/login', authRateLimit, validate({ body: loginSchema }), asyncHandler(authController.login));
authRoutes.post('/refresh', authRateLimit, asyncHandler(authController.refresh));
authRoutes.post('/logout', asyncHandler(authController.logout));
authRoutes.post('/logout-all', requireAuth, asyncHandler(authController.logoutAll));

authRoutes.post('/forgot-password', authRateLimit, validate({ body: forgotPasswordSchema }), asyncHandler(authController.forgotPassword));
authRoutes.post('/reset-password', authRateLimit, validate({ body: resetPasswordSchema }), asyncHandler(authController.resetPassword));
authRoutes.post('/verify-email', authRateLimit, validate({ body: verifyEmailSchema }), asyncHandler(authController.verifyEmail));
authRoutes.post('/verify-email/send', requireAuth, authRateLimit, asyncHandler(authController.sendVerification));

authRoutes.get('/me', requireAuth, asyncHandler(authController.me));
authRoutes.patch('/me', requireAuth, validate({ body: updateProfileSchema }), asyncHandler(authController.updateMe));
