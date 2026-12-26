import type { Request, Response } from 'express';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
import { sendCreated, sendNoContent, sendOk } from '../lib/http';
import { authService, type SessionTokens } from '../services/auth.service';

export const REFRESH_COOKIE = 'dh_refresh';

function context(req: Request) {
  return { ip: req.ip, userAgent: req.header('user-agent') };
}

function setRefreshCookie(res: Response, tokens: SessionTokens) {
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.isProd ? 'none' : 'lax',
    path: '/api/v1/auth',
    expires: tokens.refreshExpiresAt,
  });
}

function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.isProd ? 'none' : 'lax',
    path: '/api/v1/auth',
  });
}

export const authController = {
  async register(req: Request, res: Response) {
    const { user, tokens } = await authService.register(req.body, context(req));
    setRefreshCookie(res, tokens);
    sendCreated(res, { user, accessToken: tokens.accessToken });
  },

  async login(req: Request, res: Response) {
    const { user, tokens } = await authService.login(req.body, context(req));
    setRefreshCookie(res, tokens);
    sendOk(res, { user, accessToken: tokens.accessToken });
  },

  async refresh(req: Request, res: Response) {
    const raw = (req.cookies as Record<string, string | undefined>)[REFRESH_COOKIE];
    const { user, tokens } = await authService.refresh(raw, context(req));
    setRefreshCookie(res, tokens);
    sendOk(res, { user, accessToken: tokens.accessToken });
  },

  async logout(req: Request, res: Response) {
    const raw = (req.cookies as Record<string, string | undefined>)[REFRESH_COOKIE];
    await authService.logout(raw);
    clearRefreshCookie(res);
    sendNoContent(res);
  },

  async logoutAll(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    await authService.logoutAll(req.auth.userId);
    clearRefreshCookie(res);
    sendNoContent(res);
  },

  async sendVerification(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await authService.sendVerificationEmail(req.auth.userId));
  },

  async verifyEmail(req: Request, res: Response) {
    sendOk(res, await authService.verifyEmail((req.body as { token: string }).token));
  },

  async forgotPassword(req: Request, res: Response) {
    sendOk(res, await authService.forgotPassword((req.body as { email: string }).email));
  },

  async resetPassword(req: Request, res: Response) {
    const body = req.body as { token: string; password: string };
    sendOk(res, await authService.resetPassword(body.token, body.password));
  },

  async me(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await authService.me(req.auth.userId));
  },

  async updateMe(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await authService.updateProfile(req.auth.userId, req.body));
  },
};
