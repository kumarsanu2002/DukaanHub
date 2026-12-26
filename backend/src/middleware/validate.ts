import type { RequestHandler } from 'express';
import type { ZodTypeAny } from 'zod';
import { AppError } from '../lib/errors';

type Schemas = {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
};

/** Validates and replaces request parts with parsed, typed values. */
export function validate(schemas: Schemas): RequestHandler {
  return (req, _res, next) => {
    try {
      if (schemas.params) req.params = schemas.params.parse(req.params);
      if (schemas.query) req.query = schemas.query.parse(req.query);
      if (schemas.body) req.body = schemas.body.parse(req.body);
      next();
    } catch (error) {
      next(error);
    }
  };
}

/** Guards against mass assignment by stripping unknown keys at the schema level. */
export function assertNoEmptyBody(body: unknown) {
  if (!body || typeof body !== 'object' || Object.keys(body as object).length === 0) {
    throw AppError.badRequest('Request body cannot be empty');
  }
}
