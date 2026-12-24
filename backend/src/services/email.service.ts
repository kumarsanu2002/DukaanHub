import { env } from '../config/env';
import { logger } from '../lib/logger';

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
};

/**
 * Transactional email. With EMAIL_PROVIDER=resend and RESEND_API_KEY set, mail
 * goes through the Resend HTTP API. Otherwise messages are written to the log
 * so local development can copy links without a provider.
 */
export const emailService = {
  async send(message: EmailMessage): Promise<boolean> {
    if (!message.to) return false;

    if (env.EMAIL_PROVIDER !== 'resend' || !env.RESEND_API_KEY) {
      logger.info('email.console', { to: message.to, subject: message.subject, text: message.text });
      return true;
    }

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: env.EMAIL_FROM,
          to: [message.to],
          subject: message.subject,
          text: message.text,
        }),
      });
      if (!response.ok) {
        logger.warn('email.send_failed', { status: response.status, to: message.to });
        return false;
      }
      return true;
    } catch (error) {
      logger.warn('email.send_failed', {
        to: message.to,
        message: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  },

  /** Sends without throwing, so a mail problem never fails the main action. */
  async sendSafe(message: EmailMessage): Promise<boolean> {
    try {
      return await this.send(message);
    } catch {
      return false;
    }
  },
};
