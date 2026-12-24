// Generates PWA icons from the brand SVG. Run: npm run icons --workspace frontend
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '../public/icons');
await mkdir(outDir, { recursive: true });

const bag = `
  <path d="M9 12.5h14l-1.3 10.1a1.6 1.6 0 0 1-1.6 1.4H11.9a1.6 1.6 0 0 1-1.6-1.4L9 12.5Z" fill="#ffffff" fill-opacity="0.95"/>
  <path d="M12.4 13.3v-1.9a3.6 3.6 0 0 1 7.2 0v1.9" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round" fill="none"/>
  <circle cx="16" cy="18.4" r="1.7" fill="#0f766e"/>
`;

function svg({ rounded, padding }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
    ${rounded ? '<rect width="32" height="32" rx="9" fill="#0f766e"/>' : '<rect width="32" height="32" fill="#0f766e"/>'}
    <g transform="translate(16 16) scale(${padding}) translate(-16 -16)">${bag}</g>
  </svg>`;
}

const targets = [
  { file: 'icon-192.png', size: 192, rounded: true, padding: 1 },
  { file: 'icon-512.png', size: 512, rounded: true, padding: 1 },
  { file: 'maskable-512.png', size: 512, rounded: false, padding: 0.62 },
];

for (const target of targets) {
  const source = Buffer.from(svg(target));
  await sharp(source).resize(target.size, target.size).png().toFile(join(outDir, target.file));
  console.log(`wrote icons/${target.file}`);
}
