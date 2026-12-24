import { createServer } from 'node:http';
import { app } from './app';
import { env } from './config/env';
import { prisma } from './lib/prisma';
import { logger } from './lib/logger';
import { initRealtime } from './lib/realtime';
import { subscriptionService } from './services/subscription.service';

async function main() {
  await prisma.$connect();

  const server = createServer(app);
  // Socket.IO shares the HTTP server so one origin and one port serve the API and live events.
  initRealtime(server);

  server.listen(env.PORT, '0.0.0.0', () => {
    logger.info(`DukaanHub API listening on port ${env.PORT}`, { env: env.NODE_ENV });
  });

  // Moves ended plans into the grace period and expired plans out of it.
  // The same sweep also runs lazily on subscription reads.
  const sweep = () => {
    subscriptionService.sweep().catch((error: unknown) => {
      logger.error('Subscription sweep failed', { message: error instanceof Error ? error.message : String(error) });
    });
  };
  const sweepTimer = setInterval(sweep, 10 * 60 * 1000);
  sweepTimer.unref();
  sweep();

  const shutdown = async (signal: string) => {
    logger.info('Shutting down', { signal });
    clearInterval(sweepTimer);
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch(async (error) => {
  logger.error('Failed to start API', { message: error instanceof Error ? error.message : String(error) });
  await prisma.$disconnect();
  process.exit(1);
});
