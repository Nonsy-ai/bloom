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

test('архив версии 1.0 доступен на /old/ и содержит возврат к актуальной версии', () => {
  const indexHtml = read('site', 'index.html');
  const qrHtml = read('site', 'qr.html');
  const oldIndex = read('site', 'old', 'index.html');
  const oldQr = read('site', 'old', 'qr.html');
  const oldApp = read('site', 'old', 'assets', 'app.js');
  const oldStyles = read('site', 'old', 'assets', 'styles.css');
  const oldQrStyles = read('site', 'old', 'assets', 'qr.css');

  for (const file of [
    'index.html',
    'qr.html',
    'assets/app.js',
    'assets/content.js',
    'assets/generator.js',
    'assets/styles.css',
    'assets/qr.js',
    'assets/qr.css',
    'assets/qr.svg',
    'assets/qr.png',
    'assets/site-meta.js',
    'assets/favicon.svg',
  ]) {
    assert.ok(fs.existsSync(path.join(root, 'site', 'old', file)), `нет файла архива ${file}`);
  }

  assert.ok(oldIndex.includes('id="goal"'), 'архив должен содержать разметку версии 1.0');
  assert.ok(oldIndex.includes('8 типов заданий'), 'архив должен содержать подпись версии 1.0');
  assert.ok(!oldIndex.includes('id="compatMatrix"'), 'в архиве не должно быть матрицы версии 1.1');
  assert.ok(oldApp.includes("bloom-designer-draft-v1"), 'архив должен использовать черновик версии 1.0');

  assert.ok(oldIndex.includes('<meta name="robots" content="noindex, follow">'));
  assert.ok(oldIndex.includes('<link rel="canonical" href="https://bloom.natpolymat.workers.dev/old/">'));
  assert.ok(oldIndex.includes('<meta property="og:url" content="https://bloom.natpolymat.workers.dev/old/">'));
  assert.ok(oldIndex.includes('class="archive-bar"'));
  assert.ok(oldIndex.includes('href="../"'));
  assert.ok(oldIndex.includes('Вернуться к актуальной версии 1.1'));

  assert.ok(indexHtml.includes('href="old/"'));
  assert.ok(indexHtml.includes('Версия 1.0 (архив)'));
  assert.ok(qrHtml.includes('<a class="qr-back screen-only" href="./">'));
  assert.ok(qrHtml.includes('Вернуться на главную'));
  assert.ok(oldQr.includes('<a class="qr-back screen-only" href="../">'));
  assert.ok(oldQr.includes('Вернуться на главную'));

  for (const [name, css] of [['qr.css', read('site', 'assets', 'qr.css')], ['архивный qr.css', oldQrStyles]]) {
    assert.ok(css.includes('.qr-back {'), `${name}: нет стилей кнопки возврата`);
    assert.ok(css.includes('grid-area: back;'), `${name}: кнопка возврата не размещена в сетке`);
    assert.match(css, /@media print \{[\s\S]*?\.screen-only \{\s*display: none !important;/, `${name}: screen-only не скрывается при печати`);
  }

  for (const html of [oldIndex, oldQr]) {
    assert.doesNotMatch(html, /(?:href|src)="\/(?!\/)/, 'в архиве нельзя использовать пути от корня сайта');
    assert.doesNotMatch(html, /<script[^>]+src="https?:\/\//, 'в архиве нельзя подключать внешние скрипты');
    assert.doesNotMatch(html, /<link[^>]+rel="(?:stylesheet|preload|modulepreload|icon)"[^>]+href="https?:\/\//, 'в архиве нельзя подключать внешние стили и иконки');
    assert.doesNotMatch(html, /fonts\.googleapis|fonts\.gstatic|cdn\.|unpkg|jsdelivr/i);
    assert.ok(html.includes('href="assets/favicon.svg"'));
  }

  for (const css of [oldStyles, oldQrStyles]) {
    assert.doesNotMatch(css, /@import\s+url\(\s*['"]?https?:/i);
    assert.doesNotMatch(css, /url\(\s*['"]?https?:/i);
  }
});

test('лицензия — PolyForm Noncommercial 1.0.0, упоминаний MIT нет', () => {
  const license = read('LICENSE');
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const readme = read('README.md');
  const indexHtml = read('site', 'index.html');
  const oldIndexHtml = read('site', 'old', 'index.html');
  const oldQrHtml = read('site', 'old', 'qr.html');

  assert.match(license, /^# PolyForm Noncommercial License 1\.0\.0/);
  assert.ok(license.includes('Copyright (c) 2026 Natalya Polyvyannaya'));
  assert.ok(license.includes('Required Notice: Copyright (c) 2026 Natalya Polyvyannaya'));
  assert.ok(license.includes('https://polyformproject.org/licenses/noncommercial/1.0.0'));
  assert.ok(license.includes('## Noncommercial Purposes'));
  assert.ok(!/^MIT License/m.test(license));

  assert.equal(pkg.license, 'PolyForm-Noncommercial-1.0.0');
  assert.equal(lock.packages[''].license, 'PolyForm-Noncommercial-1.0.0');

  assert.ok(readme.includes('[PolyForm Noncommercial License 1.0.0](LICENSE)'));
  assert.ok(!/\[MIT\]\(LICENSE\)/.test(readme));

  assert.ok(indexHtml.includes('© 2026 Natalya Polyvyannaya · некоммерческое использование'));
  assert.doesNotMatch(indexHtml, /MIT/);
  for (const html of [oldIndexHtml, oldQrHtml]) {
    assert.doesNotMatch(html, /\bMIT\b/);
  }
});

test('в текстах сайта нет упоминания зимней школы', () => {
  const files = [
    read('site', 'index.html'),
    read('site', 'qr.html'),
    read('site', 'assets', 'content.js'),
    read('site', 'assets', 'app.js'),
    read('site', 'assets', 'qr.js'),
    read('site', 'old', 'index.html'),
    read('site', 'old', 'qr.html'),
    read('site', 'old', 'assets', 'content.js'),
    read('site', 'old', 'assets', 'app.js'),
    read('site', 'old', 'assets', 'qr.js'),
  ];
  for (const text of files) {
    assert.doesNotMatch(text, /зимн(?:яя|ей|юю|его)\s+школ/i);
  }
});
