import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');
const config = JSON.parse(read('site.config.json'));

test('PNG с QR-кодом декодируется обратно в URL из site.config.json', () => {
  const png = PNG.sync.read(fs.readFileSync(path.join(root, 'site', 'assets', 'qr.png')));
  const pixels = new Uint8ClampedArray(png.data.buffer, png.data.byteOffset, png.data.byteLength);
  const decoded = jsQR(pixels, png.width, png.height);

  assert.ok(decoded, 'QR-код не распознан');
  assert.equal(decoded.data, config.url);
  assert.ok(png.width >= 1000 && png.height === png.width, 'PNG должен быть крупным квадратом');
});

test('QR-код, разметка и site-meta.js используют один и тот же адрес', () => {
  const svg = read('site', 'assets', 'qr.svg');
  assert.match(svg, /^<svg[\s>]/);
  assert.ok(svg.length > 500, 'SVG с QR подозрительно маленький');

  const sandbox = { window: {} };
  vm.runInNewContext(read('site', 'assets', 'site-meta.js'), sandbox);
  const meta = sandbox.window.SITE_META;
  assert.equal(meta.url, config.url);
  assert.equal(meta.urlLabel, config.url.replace(/^https?:\/\//, ''));
  assert.equal(meta.appName, config.appName);

  const indexHtml = read('site', 'index.html');
  assert.ok(indexHtml.includes(`<link rel="canonical" href="${config.url}">`));
  assert.ok(indexHtml.includes(`<meta property="og:url" content="${config.url}">`));

  const qrHtml = read('site', 'qr.html');
  assert.ok(qrHtml.includes(`href="${config.url}"`));
  assert.ok(qrHtml.includes('src="assets/qr.svg"'));
  assert.ok(qrHtml.includes('assets/site-meta.js'));
  assert.ok(qrHtml.includes('assets/qr.js'));
  assert.ok(indexHtml.includes('href="qr.html"'));
});

test('страницы используют относительные пути и не тянут внешние ресурсы', () => {
  const indexHtml = read('site', 'index.html');
  const qrHtml = read('site', 'qr.html');
  const styles = read('site', 'assets', 'styles.css');
  const qrStyles = read('site', 'assets', 'qr.css');

  for (const html of [indexHtml, qrHtml]) {
    assert.doesNotMatch(html, /(?:href|src)="\/(?!\/)/, 'нельзя использовать пути от корня сайта');
    assert.doesNotMatch(html, /<script[^>]+src="https?:\/\//, 'нельзя подключать внешние скрипты');
    assert.doesNotMatch(html, /<link[^>]+rel="(?:stylesheet|preload|modulepreload|icon)"[^>]+href="https?:\/\//, 'нельзя подключать внешние стили и иконки');
    assert.doesNotMatch(html, /fonts\.googleapis|fonts\.gstatic|cdn\.|unpkg|jsdelivr/i);
    assert.ok(html.includes('href="assets/favicon.svg"'));
  }

  for (const css of [styles, qrStyles]) {
    assert.doesNotMatch(css, /@import\s+url\(\s*['"]?https?:/i);
    assert.doesNotMatch(css, /url\(\s*['"]?https?:/i);
    assert.doesNotMatch(css, /fonts\.googleapis|fonts\.gstatic|cdn\./i);
  }

  assert.ok(indexHtml.includes('src="assets/app.js"'));
  assert.ok(indexHtml.includes('href="assets/styles.css"'));
  assert.ok(qrHtml.includes('href="assets/qr.css"'));
  assert.ok(styles.includes("data:image/svg+xml"));
});

test('версия 1.1, контакт и ключевые блоки интерфейса присутствуют в разметке', () => {
  const indexHtml = read('site', 'index.html');
  const qrHtml = read('site', 'qr.html');
  const config = JSON.parse(read('site.config.json'));

  assert.ok(indexHtml.includes('версия 1.1'));
  assert.ok(indexHtml.includes('mailto:natpolymat@gmail.com'));
  assert.ok(indexHtml.includes('id="matrixSection"'));
  assert.ok(indexHtml.includes('id="modelSection"'));
  assert.ok(indexHtml.includes('id="quality"'));
  assert.ok(indexHtml.includes('id="customQuality"'));
  assert.ok(indexHtml.includes('id="aiSupport"'));
  assert.ok(indexHtml.includes('id="compatMatrix"'));
  assert.ok(indexHtml.includes('Anderson &amp; Krathwohl (2001)'));
  assert.ok(indexHtml.includes('Mollick &amp; Mollick (2023)'));
  assert.ok(indexHtml.includes('Sharples (2023)'));
  assert.ok(indexHtml.includes('UNESCO (2024)'));
  assert.ok(indexHtml.includes('методическая классификация'));
  assert.ok(qrHtml.includes('Версия 1.1'));
  assert.equal(config.qrLead.includes('качество'), true);
});

test('в текстах сайта нет упоминания зимней школы', () => {
  const files = [
    read('site', 'index.html'),
    read('site', 'qr.html'),
    read('site', 'assets', 'content.js'),
    read('site', 'assets', 'app.js'),
    read('site', 'assets', 'qr.js'),
  ];
  for (const text of files) {
    assert.doesNotMatch(text, /зимн(?:яя|ей|юю|его)\s+школ/i);
  }
});
