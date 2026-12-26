import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89; // A4 portrait
const CENTER_X = PAGE_WIDTH / 2;

const TEAL = rgb(13 / 255, 109 / 255, 98 / 255);
const TEAL_BG = rgb(0.9, 0.96, 0.95);
const DARK = rgb(23 / 255, 33 / 255, 38 / 255);
const MUTED = rgb(0.39, 0.45, 0.46);
const WHITE = rgb(1, 1, 1);
const PAGE_BG = rgb(0.975, 0.988, 0.985);
const SHADOW = rgb(0.89, 0.93, 0.92);
const LINE = rgb(0.84, 0.9, 0.89);

export type ShopQrPosterInput = {
  shopName: string;
  city?: string | null;
  url: string;
  /** PNG bytes of the QR code for the shop store URL. */
  qrPng: Buffer;
};

/** Standard PDF fonts cover WinAnsi only; drop symbols they cannot draw. */
function safeText(value: string) {
  const cleaned = value
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/[^\x20-\x7E]/g, '')
    .trim();
  return cleaned;
}

function fitText(text: string, font: PDFFont, size: number, maxWidth: number) {
  if (font.widthOfTextAtSize(text, size) <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && font.widthOfTextAtSize(`${trimmed}...`, size) > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed.trimEnd()}...`;
}

/** y in this file is measured from the top of the page, like CSS. */
const fromTop = (top: number) => PAGE_HEIGHT - top;

function drawRoundedBox(
  page: PDFPage,
  options: { x: number; top: number; width: number; height: number; radius: number; color: ReturnType<typeof rgb> },
) {
  const { x, top, width, height, radius, color } = options;
  const r = Math.min(radius, width / 2, height / 2);
  const bottom = fromTop(top + height);
  page.drawRectangle({ x: x + r, y: bottom, width: width - 2 * r, height, color });
  page.drawRectangle({ x, y: bottom + r, width, height: height - 2 * r, color });
  page.drawCircle({ x: x + r, y: bottom + r, size: r, color });
  page.drawCircle({ x: x + width - r, y: bottom + r, size: r, color });
  page.drawCircle({ x: x + r, y: bottom + height - r, size: r, color });
  page.drawCircle({ x: x + width - r, y: bottom + height - r, size: r, color });
}

function drawLogo(page: PDFPage, x: number, top: number, size: number) {
  const scale = size / 48;
  drawRoundedBox(page, { x, top, width: size, height: size, radius: 12 * scale, color: WHITE });
  const bagWidth = 26 * scale;
  const bagHeight = 20 * scale;
  const bagX = x + (size - bagWidth) / 2;
  const bagTop = top + 17 * scale;
  drawRoundedBox(page, {
    x: bagX,
    top: bagTop,
    width: bagWidth,
    height: bagHeight,
    radius: 3 * scale,
    color: TEAL,
  });
  page.drawCircle({
    x: x + size / 2,
    y: fromTop(bagTop + bagHeight / 2),
    size: 3.2 * scale,
    color: WHITE,
  });
}

function drawCentered(
  page: PDFPage,
  text: string,
  options: { font: PDFFont; size: number; color: ReturnType<typeof rgb>; topBaseline: number },
) {
  const { font, size, color, topBaseline } = options;
  const width = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: (PAGE_WIDTH - width) / 2, y: fromTop(topBaseline), size, font, color });
}

/**
 * Builds the A4 DukaanHub QR poster. The layout is fixed; only the shop
 * name, city, link and QR image change per shop.
 */
export async function renderShopQrPoster(input: ShopQrPosterInput): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${safeText(input.shopName) || 'Shop'} - DukaanHub QR poster`);
  pdf.setAuthor('DukaanHub');
  pdf.setSubject('Scan to order online');

  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const qrImage = await pdf.embedPng(input.qrPng);

  const shopName = safeText(input.shopName) || 'Our shop';
  const city = safeText(input.city ?? '');
  const url = safeText(input.url);

  // Page background.
  page.drawRectangle({ x: 0, y: 0, width: PAGE_WIDTH, height: PAGE_HEIGHT, color: PAGE_BG });

  // Brand header.
  page.drawRectangle({
    x: 0,
    y: fromTop(150),
    width: PAGE_WIDTH,
    height: 150,
    color: TEAL,
  });
  page.drawRectangle({
    x: 0,
    y: fromTop(158),
    width: PAGE_WIDTH,
    height: 8,
    color: rgb(247 / 255, 144 / 255, 10 / 255),
  });
  drawLogo(page, 48, 38, 48);
  page.drawText('DukaanHub', { x: 108, y: fromTop(68), size: 30, font: bold, color: WHITE });
  page.drawText('Online shops for every business', {
    x: 109,
    y: fromTop(88),
    size: 10.5,
    font: regular,
    color: WHITE,
    opacity: 0.85,
  });
  const headerRight = 'SCAN. ORDER. PAY.';
  const headerRightWidth = bold.widthOfTextAtSize(headerRight, 11);
  page.drawText(headerRight, {
    x: PAGE_WIDTH - 48 - headerRightWidth,
    y: fromTop(68),
    size: 11,
    font: bold,
    color: WHITE,
  });
  const headerSub = 'Official store QR poster';
  page.drawText(headerSub, {
    x: PAGE_WIDTH - 48 - regular.widthOfTextAtSize(headerSub, 9.5),
    y: fromTop(86),
    size: 9.5,
    font: regular,
    color: WHITE,
    opacity: 0.8,
  });

  // Scan badge.
  const badgeText = 'SCAN TO ORDER ONLINE';
  const badgeWidth = bold.widthOfTextAtSize(badgeText, 10) + 40;
  drawRoundedBox(page, {
    x: CENTER_X - badgeWidth / 2,
    top: 188,
    width: badgeWidth,
    height: 25,
    radius: 12.5,
    color: TEAL_BG,
  });
  drawCentered(page, badgeText, { font: bold, size: 10, color: TEAL, topBaseline: 204.5 });

  // Shop identity.
  drawCentered(page, fitText(shopName, bold, 30, 495), { font: bold, size: 30, color: DARK, topBaseline: 262 });
  const subline = fitText(city ? `${city}  |  Order online from this shop` : 'Order online from this shop', regular, 12.5, 480);
  drawCentered(page, subline, { font: regular, size: 12.5, color: MUTED, topBaseline: 286 });

  // QR frame (the only per-shop element in the template).
  const frameSize = 300;
  const frameX = CENTER_X - frameSize / 2;
  drawRoundedBox(page, {
    x: frameX + 3,
    top: 309,
    width: frameSize,
    height: frameSize,
    radius: 20,
    color: SHADOW,
  });
  drawRoundedBox(page, { x: frameX, top: 306, width: frameSize, height: frameSize, radius: 20, color: TEAL });
  drawRoundedBox(page, {
    x: frameX + 3,
    top: 309,
    width: frameSize - 6,
    height: frameSize - 6,
    radius: 17,
    color: WHITE,
  });
  const qrSize = 270;
  page.drawImage(qrImage, {
    x: CENTER_X - qrSize / 2,
    y: fromTop(321 + qrSize),
    width: qrSize,
    height: qrSize,
  });

  // Scan instructions.
  drawCentered(page, 'Scan to order online', { font: bold, size: 26, color: DARK, topBaseline: 654 });
  drawCentered(page, 'Open your phone camera and point it at the QR code.', {
    font: regular,
    size: 12.5,
    color: MUTED,
    topBaseline: 680,
  });
  drawCentered(page, 'Add products to your cart and pay by UPI.', {
    font: regular,
    size: 12.5,
    color: MUTED,
    topBaseline: 698,
  });
  drawCentered(page, fitText(url, regular, 11, 480), { font: regular, size: 11, color: TEAL, topBaseline: 722 });

  // Footer brand block.
  page.drawLine({
    start: { x: 48, y: fromTop(738) },
    end: { x: PAGE_WIDTH - 48, y: fromTop(738) },
    thickness: 1,
    color: LINE,
  });
  drawLogo(page, 48, 750, 30);
  page.drawText('Powered by DukaanHub', { x: 88, y: fromTop(763), size: 13.5, font: bold, color: DARK });
  page.drawText('Create your own online shop in minutes.', {
    x: 88,
    y: fromTop(780),
    size: 10,
    font: regular,
    color: MUTED,
  });
  const footerTag = 'Your shop online';
  page.drawText(footerTag, {
    x: PAGE_WIDTH - 48 - bold.widthOfTextAtSize(footerTag, 10.5),
    y: fromTop(768),
    size: 10.5,
    font: bold,
    color: TEAL,
  });

  // Bottom brand strip.
  page.drawRectangle({ x: 0, y: 0, width: PAGE_WIDTH, height: 34, color: TEAL });
  drawCentered(page, 'DukaanHub  |  Online shops for every business', {
    font: regular,
    size: 10,
    color: WHITE,
    topBaseline: 822,
  });

  const bytes = await pdf.save();
  return Buffer.from(bytes);
}
