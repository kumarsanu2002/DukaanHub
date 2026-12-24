import { Router } from 'express';
import { asyncHandler } from '../../lib/asyncHandler';
import { subscriptionController } from '../../controllers/subscription.controller';
import { publicCache } from '../../middleware/cache';

export const subscriptionRoutes = Router();

// Public plan list. Owner and admin subscription routes live under /owner and /admin.
subscriptionRoutes.get('/plans', publicCache(300), asyncHandler(subscriptionController.plans));

// Razorpay calls this URL directly. The signature over the raw body is checked
// in the service before any plan is activated.
subscriptionRoutes.post('/razorpay/webhook', asyncHandler(subscriptionController.razorpayWebhook));
