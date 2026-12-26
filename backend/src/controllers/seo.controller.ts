import type { Request, Response } from 'express';
import { notFoundProductHtml, notFoundStorefrontHtml, seoService } from '../services/seo.service';

const SEO_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data: https: http:; script-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function sendHtml(res: Response, html: string | null, notFoundHtml: string) {
  res.setHeader('Content-Security-Policy', SEO_CSP);
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (!html) {
    res.setHeader('X-Robots-Tag', 'noindex');
    res.status(404).send(notFoundHtml);
    return;
  }
  res.setHeader('X-Robots-Tag', 'index, follow');
  res.status(200).send(html);
}

export const seoController = {
  async storefront(req: Request, res: Response) {
    const html = await seoService.storefrontPage(String(req.params.slug ?? ''));
    sendHtml(res, html, notFoundStorefrontHtml);
  },

  async product(req: Request, res: Response) {
    const html = await seoService.productPage(
      String(req.params.slug ?? ''),
      String(req.params.productSlug ?? ''),
    );
    sendHtml(res, html, notFoundProductHtml);
  },

  async sitemap(_req: Request, res: Response) {
    const xml = await seoService.sitemapXml();
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).send(xml);
  },

  async robots(_req: Request, res: Response) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).send(seoService.robotsTxt());
  },
};
