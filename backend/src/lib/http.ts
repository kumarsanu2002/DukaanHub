import type { Response } from 'express';

export type PaginationMeta = {
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
};

export function sendOk<T>(res: Response, data: T, meta?: Record<string, unknown>) {
  res.status(200).json({ success: true, data, ...(meta ? { meta } : {}) });
}

export function sendCreated<T>(res: Response, data: T) {
  res.status(201).json({ success: true, data });
}

export function sendNoContent(res: Response) {
  res.status(204).end();
}

export function parsePagination(query: Record<string, unknown>, defaults = { page: 1, perPage: 20 }) {
  const rawPage = typeof query.page === 'string' ? Number(query.page) : defaults.page;
  const rawPerPage = typeof query.perPage === 'string' ? Number(query.perPage) : defaults.perPage;
  const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : defaults.page;
  const perPage = Number.isFinite(rawPerPage) && rawPerPage > 0 ? Math.min(Math.floor(rawPerPage), 100) : defaults.perPage;
  return { page, perPage, skip: (page - 1) * perPage, take: perPage };
}

export function buildPaginationMeta(page: number, perPage: number, total: number): PaginationMeta {
  return { page, perPage, total, totalPages: Math.max(1, Math.ceil(total / perPage)) };
}
