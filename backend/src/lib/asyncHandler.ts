import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError } from './errors';

/** Wraps async route handlers so rejected promises reach the error handler. */
export function asyncHandler(handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}

/** Wraps async response helpers. */
export function handle(fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler {
  return asyncHandler(fn);
}

export function assertFound<T>(value: T | null | undefined, message = 'Resource not found'): T {
  if (value === null || value === undefined) throw AppError.notFound(message);
  return value;
}
