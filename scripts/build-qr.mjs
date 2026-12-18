import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configPath = path.join(root, 'site.config.json');
const config = JSON.parse(await fs.readFile(configPath, 'utf8'));

let url;
try {
  url = new URL(config.url);
} catch {
  throw new Error(`site.config.json: некорректный url «${config.url}»`);
}
if (url.protocol !== 'https:' && url.protocol !== 'http:') {
  throw new Error('site.config.json: url должен начинаться с https:// или http://');
}

const assetsDir = path.join(root, 'site', 'assets');
await fs.mkdir(assetsDir, { recursive: true });

const colors = { dark: '#102f28', light: '#ffffff' };
const qrOptions = {
  errorCorrectionLevel: 'M',
  margin: 4,
  color: colors,
};

const svg = await QRCode.toString(config.url, { ...qrOptions, type: 'svg' });
await fs.writeFile(path.join(assetsDir, 'qr.svg'), svg, 'utf8');

await QRCode.toFile(path.join(assetsDir, 'qr.png'), config.url, {
  ...qrOptions,
  type: 'png',
  width: 1200,
});

const meta = {
  url: config.url,
  urlLabel: config.url.replace(/^https?:\/\//, ''),
  appName: config.appName,
  qrTitle: config.qrTitle,
  qrLead: config.qrLead,
};

const metaSource = [
  '// Сгенерировано scripts/build-qr.mjs из site.config.json. Не редактируйте вручную.',
  `window.SITE_META = ${JSON.stringify(meta, null, 2)};`,
  '',
].join('\n');

await fs.writeFile(path.join(assetsDir, 'site-meta.js'), metaSource, 'utf8');

console.log(`QR-код и site-meta.js обновлены: ${config.url}`);
