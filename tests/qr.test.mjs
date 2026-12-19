import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';
import {
  LEVELS,
  TYPES,
  TYPE_GROUPS,
  QUALITIES,
  QUALITY_GROUPS,
  STATUS_META,
} from '../site/assets/content.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');
const exists = (...parts) => fs.existsSync(path.join(root, ...parts));
const config = JSON.parse(read('site.config.json'));
const GUIDE_FILES = ['levels.html', 'types.html', 'qualities.html', 'matrix.html'];
const QR_ARCHIVE_FILES = [
  'qr.html',
  'assets/qr.js',
  'assets/qr.css',
  'assets/qr.svg',
  'assets/qr.png',
  'assets/site-meta.js',
];

function assertStaticHtml(html, label, { faviconHref = 'assets/favicon.svg' } = {}) {
  assert.doesNotMatch(html, /(?:href|src)="\/(?!\/)/, `${label}: нельзя использовать пути от корня сайта`);
  assert.doesNotMatch(html, /<script[^>]+src="https?:\/\//, `${label}: нельзя подключать внешние скрипты`);
  assert.doesNotMatch(html, /<link[^>]+rel="(?:stylesheet|preload|modulepreload|icon)"[^>]+href="https?:\/\//, `${label}: нельзя подключать внешние стили и иконки`);
  assert.doesNotMatch(html, /fonts\.googleapis|fonts\.gstatic|cdn\.|unpkg|jsdelivr/i, `${label}: найдены внешние CDN или шрифты`);
  assert.ok(html.includes(`href="${faviconHref}"`), `${label}: нет локальной иконки`);
}

test('PNG с QR-кодом декодируется обратно в URL из site.config.json', () => {
  const png = PNG.sync.read(fs.readFileSync(path.join(root, 'site', 'assets', 'qr.png')));
  const pixels = new Uint8ClampedArray(png.data.buffer, png.data.byteOffset, png.data.byteLength);
  const decoded = jsQR(pixels, png.width, png.height);

  assert.ok(decoded, 'QR-код не распознан');
  assert.equal(decoded.data, config.url);
  assert.equal(decoded.data, 'https://bloom.natpolymat.workers.dev/');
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
  assert.equal(meta.qrLead, config.qrLead, 'site-meta.js должен быть пересобран из site.config.json');
  assert.ok(meta.qrLead.includes('когнитивная операция') && meta.qrLead.includes('развиваемые качества'));
  assert.ok(meta.qrLead.includes('доля помощи ИИ'));

  const indexHtml = read('site', 'index.html');
  assert.ok(indexHtml.includes(`<link rel="canonical" href="${config.url}">`));
  assert.ok(indexHtml.includes(`<meta property="og:url" content="${config.url}">`));

  const qrHtml = read('site', 'qr.html');
  assert.ok(qrHtml.includes(`href="${config.url}"`));
  assert.ok(qrHtml.includes('src="assets/qr.svg"'));
  assert.ok(qrHtml.includes('assets/site-meta.js'));
  assert.ok(qrHtml.includes('assets/qr.js'));
  assert.ok(indexHtml.includes('href="qr.html"'));
  assert.equal(config.qrLead.includes('когнитивная операция'), true);
  assert.equal(config.qrLead.includes('развиваемые качества'), true);
  assert.equal(config.qrLead.includes('доля помощи ИИ'), true);
});

test('страницы используют относительные пути и не тянут внешние ресурсы', () => {
  const indexHtml = read('site', 'index.html');
  const qrHtml = read('site', 'qr.html');
  const licenseHtml = read('site', 'license.html');
  const styles = read('site', 'assets', 'styles.css');
  const guideStyles = read('site', 'assets', 'guide.css');
  const licenseStyles = read('site', 'assets', 'license.css');
  const qrStyles = read('site', 'assets', 'qr.css');

  for (const html of [indexHtml, qrHtml]) {
    assertStaticHtml(html, 'основная или QR-страница');
  }
  assertStaticHtml(licenseHtml, 'страница условий использования');
  assert.ok(licenseHtml.includes('href="assets/license.css"'));

  for (const file of GUIDE_FILES) {
    const html = read('site', 'guide', file);
    assertStaticHtml(html, `справочник ${file}`, { faviconHref: '../assets/favicon.svg' });
    assert.ok(html.includes('href="../assets/styles.css"'));
    assert.ok(html.includes('href="../assets/guide.css"'));
  }
  assert.ok(guideStyles.includes('.guide-matrix-scroll') && guideStyles.includes('display: block;'), 'на мобильных таблица справочника матрицы должна оставаться доступной для прокрутки');

  for (const css of [styles, guideStyles, licenseStyles, qrStyles]) {
    assert.doesNotMatch(css, /@import\s+url\(\s*['"]?https?:/i);
    assert.doesNotMatch(css, /url\(\s*['"]?https?:/i);
    assert.doesNotMatch(css, /fonts\.googleapis|fonts\.gstatic|cdn\./i);
  }

  assert.ok(indexHtml.includes('src="assets/app.js"'));
  assert.ok(indexHtml.includes('href="assets/styles.css"'));
  assert.ok(qrHtml.includes('href="assets/qr.css"'));
  assert.ok(styles.includes('data:image/svg+xml'));
});

test('версия 1.2.3, терминология и ключевые блоки интерфейса присутствуют в разметке', () => {
  const indexHtml = read('site', 'index.html');
  const qrHtml = read('site', 'qr.html');
  const appJs = read('site', 'assets', 'app.js');
  const contentJs = read('site', 'assets', 'content.js');
  const generatorJs = read('site', 'assets', 'generator.js');
  const styles = read('site', 'assets', 'styles.css');
  const readme = read('README.md');
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));

  assert.equal(pkg.version, '1.2.3');
  assert.equal(lock.version, '1.2.3');
  assert.equal(lock.packages[''].version, '1.2.3');
  assert.equal(pkg.scripts['build:guide'], 'node scripts/build-guide.mjs');
  assert.ok(readme.includes('# AI Task Designer · версия 1.2.3'));

  assert.ok(indexHtml.includes('версия 1.2.3'));
  assert.ok(indexHtml.includes('mailto:natpolymat@gmail.com'));
  assert.ok(indexHtml.includes('45 развиваемых качеств'));
  assert.ok(indexHtml.includes('8 групп') || indexHtml.includes('45 развиваемых качеств'));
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
  assert.ok(qrHtml.includes('Версия 1.2.3'));

  const mainUiFiles = [
    ['site/index.html', indexHtml],
    ['site/qr.html', qrHtml],
    ['site/assets/app.js', appJs],
    ['site/assets/content.js', contentJs],
    ['site/assets/generator.js', generatorJs],
    ['README.md', readme],
    ['site.config.json', read('site.config.json')],
  ];
  const oldPhrases = [
    /Когнитивная цель/i,
    /когнитивная цель/i,
    /Психологическая цель/i,
    /психологическая цель/i,
    /Компетенции/i,
    /компетенции/i,
    /Без регистрации/i,
    /без регистрации/i,
    /регистрация не нужна/i,
    /психологическую цель/i,
    /Распределение деятельности/i,
  ];
  for (const [name, text] of mainUiFiles) {
    for (const phrase of oldPhrases) {
      assert.doesNotMatch(text, phrase, `${name}: осталась старая формулировка ${phrase}`);
    }
  }
  for (const file of GUIDE_FILES) {
    const html = read('site', 'guide', file);
    for (const phrase of oldPhrases) {
      assert.doesNotMatch(html, phrase, `guide/${file}: осталась старая формулировка ${phrase}`);
    }
  }
  assert.ok(indexHtml.includes('Когнитивная операция'));
  assert.ok(indexHtml.includes('Развиваемые качества'));
  assert.ok(indexHtml.includes('>Развиваемые качества <span'));
  assert.ok(appJs.includes('Развиваемые качества'));
  assert.ok(indexHtml.includes('Доля помощи ИИ'));
  assert.ok(indexHtml.includes('<h3>Степень поддержки ИИ</h3>'));
  assert.ok(indexHtml.includes('Четыре измерения педагогического проектирования'));
  assert.ok(generatorJs.includes('Когнитивная операция'));

  assert.ok(indexHtml.includes('class="model-sources__extra"'));
  assert.ok(indexHtml.includes('class="site-footer__license" href="license.html"'));
  assert.ok(indexHtml.includes('бесплатно для личного и некоммерческого использования.</span>'));
  assert.ok(!indexHtml.includes('model-caveats'), 'блок caveats должен быть удалён с главной');
  assert.ok(!indexHtml.includes('не обосновывает все 45 развиваемых качеств'), 'оговорка UNESCO не должна дублироваться на главной');
  assert.ok(!indexHtml.includes('model-note--prompt'));

  const heroFacts = indexHtml.slice(indexHtml.indexOf('class="hero__facts"'), indexHtml.indexOf('</ul>', indexHtml.indexOf('class="hero__facts"')));
  assert.ok(!heroFacts.includes('4 измерения'), 'тег «4 измерения» должен оставаться убранным из hero');
  assert.ok(!indexHtml.includes('по четырём измерениям'));
  assert.ok(styles.includes('.model-sources__extra'));
  assert.ok(styles.includes('.site-footer__license'));
  assert.ok(styles.includes('.site-footer__qr,\n.site-footer__license,\n.site-footer__archive'), 'ссылка лицензии должна использовать основной фирменный стиль ссылок футера');
  assert.ok(!styles.includes('.model-caveats'), 'стили caveats должны быть удалены');
  assert.ok(!styles.includes('.model-note--prompt'));
});

test('главная ведёт в справочник, а страницы справочника собраны из content.js и связаны между собой', () => {
  const indexHtml = read('site', 'index.html');
  const buildScript = read('scripts', 'build-guide.mjs');
  const workflow = read('.github', 'workflows', 'pages.yml');

  assert.ok(indexHtml.includes('href="#modelSection"'));
  assert.ok(indexHtml.includes('Как устроена модель'));
  assert.ok(indexHtml.includes('href="guide/levels.html"'));
  assert.ok(indexHtml.includes('href="guide/types.html"'));
  assert.ok(indexHtml.includes('href="guide/qualities.html"'));
  assert.ok(indexHtml.includes('href="guide/matrix.html"'));
  assert.ok(indexHtml.includes('Словарь развиваемых качеств'));
  assert.ok(buildScript.includes("from '../site/assets/content.js'"));
  assert.ok(buildScript.includes("file: 'levels.html'"));
  assert.ok(buildScript.includes("file: 'types.html'"));
  assert.ok(buildScript.includes("file: 'qualities.html'"));
  assert.ok(buildScript.includes("file: 'matrix.html'"));
  assert.ok(workflow.includes('npm run build:guide'));

  const pages = new Map(GUIDE_FILES.map((file) => [file, read('site', 'guide', file)]));
  for (const [file, html] of pages) {
    assert.ok(html.includes('aria-label="Разделы справочника"'), `${file}: нет вкладок справочника`);
    assert.ok(html.includes('aria-label="Хлебные крошки"'), `${file}: нет хлебных крошек`);
    assert.ok(html.includes('← К конструктору'), `${file}: нет ссылки возврата`);
    assert.ok(html.includes('Собрать задание в конструкторе'), `${file}: нет CTA`);
    assert.ok(html.includes('href="../"'), `${file}: нет возврата в конструктор`);
    assert.ok(html.includes('версия 1.2.3'), `${file}: нет версии`);
    assert.ok(html.includes('Черновик формы сохраняется'), `${file}: нет пояснения о черновике`);
    assert.ok(html.includes(`href="${file}" aria-current="page"`), `${file}: активная вкладка не отмечена`);
    for (const tab of [['levels.html', 'Уровни'], ['types.html', 'Типы'], ['qualities.html', 'Качества'], ['matrix.html', 'Матрица']]) {
      assert.ok(html.includes(`href="${tab[0]}"`), `${file}: нет вкладки ${tab[1]}`);
      assert.ok(html.includes(`>${tab[1]}<`), `${file}: нет подписи вкладки ${tab[1]}`);
    }
    assert.ok(html.includes(`rel="canonical" href="https://bloom.natpolymat.workers.dev/guide/${file}"`));
    assert.doesNotMatch(html, /data-status="[^"]+"[^>]*>[^<]*(?:🟢|🟡|⚪)/);
    assert.doesNotMatch(html, /[🟢🟡⚪]/);
  }

  const levelsHtml = pages.get('levels.html');
  for (const level of LEVELS) {
    assert.ok(levelsHtml.includes(`id="level-${level.id}"`), `levels: нет уровня ${level.id}`);
    assert.ok(levelsHtml.includes(level.label));
    assert.ok(levelsHtml.includes(level.outcome));
  }
  const typesHtml = pages.get('types.html');
  for (const type of TYPES) {
    assert.ok(typesHtml.includes(`id="type-${type.id}"`), `types: нет типа ${type.id}`);
    assert.ok(typesHtml.includes(type.label));
    assert.ok(typesHtml.includes(type.role.title));
  }
  for (const group of TYPE_GROUPS) {
    assert.ok(typesHtml.includes(group.label), `types: нет группы ${group.label}`);
  }
  const qualitiesHtml = pages.get('qualities.html');
  for (const quality of QUALITIES) {
    assert.ok(qualitiesHtml.includes(`id="q-${quality.id}"`), `qualities: нет качества ${quality.id}`);
    assert.ok(qualitiesHtml.includes(quality.label));
  }
  for (const group of QUALITY_GROUPS) {
    assert.ok(qualitiesHtml.includes(group.label), `qualities: нет группы ${group.label}`);
  }
  const matrixHtml = pages.get('matrix.html');
  for (const level of LEVELS) {
    assert.ok(matrixHtml.includes(level.label));
  }
  for (const type of TYPES) {
    assert.ok(matrixHtml.includes(`id="type-${type.id}"`), `matrix: нет типа ${type.id}`);
  }
  for (const status of Object.keys(STATUS_META)) {
    assert.ok(matrixHtml.includes(STATUS_META[status].label));
  }
  assert.equal((matrixHtml.match(/class="matrix-cell guide-matrix__cell"/g) ?? []).length, 84);
  assert.equal((matrixHtml.match(/class="matrix-matrix-key"/g) ?? []).length, 0);
  assert.equal((matrixHtml.match(/class="guide-matrix-key"/g) ?? []).length, 84);
});

test('готовый сценарий сворачивается, промпты копируются иконками, а печать раскрывает разделы', () => {
  const indexHtml = read('site', 'index.html');
  const styles = read('site', 'assets', 'styles.css');
  const appJs = read('site', 'assets', 'app.js');

  assert.ok(indexHtml.includes('<details class="prompt-box" id="promptBox">'));
  assert.ok(indexHtml.includes('id="copyRefinement"'));
  assert.ok(indexHtml.includes('copy-icon-btn__icon--copy'));
  assert.ok(indexHtml.includes('copy-icon-btn__icon--check'));
  assert.ok(indexHtml.includes('class="copy-icon-btn__label"'));
  assert.ok(indexHtml.includes('aria-live="polite"'));
  assert.ok(indexHtml.includes('aria-label="Копировать промпт для дальнейшей разработки"'));
  assert.ok(!indexHtml.includes('id="copyPrompt"'), 'старая нижняя кнопка копирования промпта должна быть удалена');
  assert.ok(!appJs.includes('copyPromptButton'));
  assert.ok(!appJs.includes('copyPromptIcon'));

  assert.ok(appJs.includes('function makeFold('));
  assert.ok(appJs.includes("h('details', modifier ? `result-fold ${modifier}` : 'result-fold')"));
  assert.ok(appJs.includes("modifier: 'result-fold--prompt'"), 'вкладка «Промпт для студента» должна получать модификатор выделения');
  assert.ok(styles.includes('.result-fold--prompt'));
  assert.ok(styles.includes('.result-fold--prompt > .result-fold__summary'));
  assert.ok(appJs.includes('Развернуть все'));
  assert.ok(appJs.includes('Свернуть все'));
  for (const title of ['Промпт для студента', 'Методический паспорт', 'Развиваемые качества', 'Ход работы', 'Что сдаёт студент', 'Критерии оценивания', 'Проверка без ИИ']) {
    assert.ok(appJs.includes(title), `app.js: нет раздела ${title}`);
  }
  assert.ok(appJs.includes('createCopyIconButton'));
  assert.ok(appJs.includes('wireCopyButton(copyRefinementButton'));
  assert.ok(appJs.includes('Скопировано'));
  assert.ok(appJs.includes('currentTask?.studentPrompt'));
  assert.ok(appJs.includes('currentTask?.refinementPrompt'));
  assert.ok(appJs.includes("window.addEventListener('beforeprint'"));
  assert.ok(appJs.includes("window.addEventListener('afterprint'"));
  assert.ok(appJs.includes('expandFoldsForPrint'));
  assert.ok(appJs.includes('restoreFoldsAfterPrint'));
  assert.ok(appJs.includes("fold.open = true"));
  assert.ok(appJs.includes('result-fold-toggle'));

  const copyBlock = styles.match(/\.copy-icon-btn \{[\s\S]*?\n\}/)?.[0] ?? '';
  assert.match(copyBlock, /position: absolute/);
  assert.match(copyBlock, /top: 8px/);
  assert.match(copyBlock, /right: 8px/);
  assert.match(copyBlock, /width: 44px/);
  assert.match(copyBlock, /height: 44px/);
  assert.ok(styles.includes('.copy-icon-btn.is-copied'));
  assert.ok(styles.includes('.copy-icon-btn__icon--check'));
  assert.ok(styles.includes('.result-fold'));
  assert.ok(styles.includes('.result-fold__summary'));
  assert.ok(styles.includes('.result-fold__meta'));
  assert.ok(styles.includes('.result-fold-toggle'));

  const printBlock = styles.slice(styles.indexOf('@media print'));
  assert.ok(printBlock.includes('.result-fold-controls'));
  assert.ok(printBlock.includes('.copy-icon-btn'));
  assert.ok(printBlock.includes('display: none !important'));
  assert.ok(printBlock.includes('.result-fold__body'));
  assert.ok(printBlock.includes('.result-fold__summary'));
});

test('матрица использует единые SVG-статусы и мобильный режим без горизонтальной прокрутки', () => {
  const indexHtml = read('site', 'index.html');
  const appJs = read('site', 'assets', 'app.js');
  const styles = read('site', 'assets', 'styles.css');

  assert.ok(indexHtml.includes('<details class="panel matrix-panel" id="matrixSection"'));
  assert.ok(!indexHtml.includes('<details class="panel matrix-panel" id="matrixSection" open'));
  assert.ok(indexHtml.includes('id="matrixMobile"'));
  assert.ok(indexHtml.includes('id="matrixBody"'));
  assert.equal((indexHtml.match(/class="status-icon"/g) ?? []).length, 3);
  assert.equal((indexHtml.match(/class="status-icon" data-status="recommended"/g) ?? []).length, 1);
  assert.equal((indexHtml.match(/class="status-icon" data-status="possible"/g) ?? []).length, 1);
  assert.equal((indexHtml.match(/class="status-icon" data-status="caution"/g) ?? []).length, 1);

  for (const [name, text] of [['index.html', indexHtml], ['app.js', appJs]]) {
    assert.doesNotMatch(text, /[🟢🟡⚪]/, `${name}: статусы не должны использовать эмодзи`);
  }
  assert.ok(appJs.includes('function createStatusIcon('));
  assert.ok(appJs.includes("svg.setAttribute('class', 'status-icon')"));
  assert.ok(appJs.includes("svg.setAttribute('data-status', status)"));
  assert.doesNotMatch(appJs, /\.symbol\b|\.emoji\b/);
  assert.ok(appJs.includes('function buildMobileMatrixControls('));
  assert.ok(appJs.includes('function renderMobileMatrix('));
  assert.ok(appJs.includes("h('div', 'matrix-level-tabs')"));
  assert.ok(appJs.includes("h('button', 'matrix-level-tab'"));
  assert.ok(appJs.includes("h('div', 'matrix-mobile-list')"));
  assert.ok(appJs.includes("h('section', 'matrix-mobile-group')"));
  assert.ok(appJs.includes("h('button', 'matrix-mobile-item'"));
  assert.ok(appJs.includes('generateTask();'));

  assert.ok(styles.includes('.status-icon[data-status="recommended"]'));
  assert.ok(styles.includes('.status-icon[data-status="possible"]'));
  assert.ok(styles.includes('.status-icon[data-status="caution"]'));
  assert.ok(styles.includes('position: sticky'));
  assert.ok(styles.includes('.matrix-level-tabs'));
  assert.ok(styles.includes('.matrix-mobile-item'));
  const mobileBlock = styles.slice(styles.indexOf('@media (max-width: 600px)'));
  assert.ok(mobileBlock.includes('.matrix-scroll {\n    display: none;'));
  assert.ok(mobileBlock.includes('.matrix-mobile {\n    display: block;'));
  assert.ok(styles.includes('grid-template-columns: repeat(3, minmax(0, 1fr))'));
});

test('архив версии 1.0 доступен на /old/ и содержит возврат к актуальной версии', () => {
  const indexHtml = read('site', 'index.html');
  const oldIndex = read('site', 'old', 'index.html');
  const oldApp = read('site', 'old', 'assets', 'app.js');

  for (const file of [
    'index.html',
    'assets/app.js',
    'assets/content.js',
    'assets/generator.js',
    'assets/styles.css',
    'assets/favicon.svg',
  ]) {
    assert.ok(exists('site', 'old', file), `нет файла архива 1.0 ${file}`);
  }
  for (const file of QR_ARCHIVE_FILES) {
    assert.equal(exists('site', 'old', file), false, `в архиве 1.0 не должно быть ${file}`);
  }

  assert.ok(oldIndex.includes('id="goal"'), 'архив должен содержать разметку версии 1.0');
  assert.ok(oldIndex.includes('8 типов заданий'), 'архив должен содержать подпись версии 1.0');
  assert.ok(!oldIndex.includes('id="compatMatrix"'), 'в архиве не должно быть матрицы версии 1.1');
  assert.ok(oldApp.includes("const DRAFT_KEY = 'bloom-designer-draft-v1-old-1-0'"), 'архив 1.0 должен иметь изолированный ключ черновика');

  assert.ok(oldIndex.includes('<meta name="robots" content="noindex, follow">'));
  assert.ok(oldIndex.includes('<link rel="canonical" href="https://bloom.natpolymat.workers.dev/old/">'));
  assert.ok(oldIndex.includes('<meta property="og:url" content="https://bloom.natpolymat.workers.dev/old/">'));
  assert.ok(oldIndex.includes('class="archive-bar"'));
  assert.ok(oldIndex.includes('Актуальная версия — 1.2'));
  assert.ok(oldIndex.includes('href="../"'));
  assert.ok(oldIndex.includes('← Вернуться к актуальной версии 1.2'));
  assert.ok(oldIndex.includes('class="site-footer__qr" href="../qr.html"'));

  assert.ok(indexHtml.includes('href="old/"'));
  assert.ok(indexHtml.includes('Версия 1.0 (архив)'));
  assert.ok(indexHtml.includes('href="old_1_1/"'));
  assert.ok(indexHtml.includes('Версия 1.1 (архив)'));
});

test('архив версии 1.1 доступен на /old_1_1/ и изолирован от актуальной версии', () => {
  const old11Index = read('site', 'old_1_1', 'index.html');
  const old11App = read('site', 'old_1_1', 'assets', 'app.js');

  for (const file of [
    'index.html',
    'assets/app.js',
    'assets/content.js',
    'assets/generator.js',
    'assets/styles.css',
    'assets/favicon.svg',
  ]) {
    assert.ok(exists('site', 'old_1_1', file), `нет файла архива 1.1 ${file}`);
  }
  for (const file of QR_ARCHIVE_FILES) {
    assert.equal(exists('site', 'old_1_1', file), false, `в архиве 1.1 не должно быть ${file}`);
  }

  assert.ok(old11Index.includes('AI Task Designer 1.1 (архив)'));
  assert.ok(old11Index.includes('id="compatMatrix"'), 'архив 1.1 должен сохранять матрицу версии 1.1');
  assert.ok(old11App.includes("const DRAFT_KEY = 'bloom-designer-draft-v2-old-1-1'"));
  assert.ok(old11App.includes("const LEGACY_DRAFT_KEY = 'bloom-designer-draft-v1-old-1-1'"));
  assert.ok(old11Index.includes('<meta name="robots" content="noindex, follow">'));
  assert.ok(old11Index.includes('<link rel="canonical" href="https://bloom.natpolymat.workers.dev/old_1_1/">'));
  assert.ok(old11Index.includes('<meta property="og:url" content="https://bloom.natpolymat.workers.dev/old_1_1/">'));
  assert.ok(old11Index.includes('class="archive-bar"'));
  assert.ok(old11Index.includes('Архив · версия 1.1'));
  assert.ok(old11Index.includes('Актуальная версия — 1.2'));
  assert.ok(old11Index.includes('href="../"'));
  assert.ok(old11Index.includes('← Вернуться к актуальной версии 1.2'));
  assert.ok(old11Index.includes('class="site-footer__qr" href="../qr.html"'));
  assert.ok(old11Index.includes('class="site-footer__archive" href="../"'));
});

test('в архивах нет QR-экранов, а статика архивов остаётся локальной', () => {
  for (const archive of ['old', 'old_1_1']) {
    const html = read('site', archive, 'index.html');
    assertStaticHtml(html, `архив ${archive}`);
    const app = read('site', archive, 'assets', 'app.js');
    assert.ok(!app.includes('qr.js') && !app.includes('site-meta.js'), `архив ${archive}: не должно быть ссылок на QR-скрипты`);
    assert.ok(!html.includes('assets/qr.js') && !html.includes('assets/site-meta.js'));
    assert.ok(!html.includes('assets/qr.css'));
    for (const file of ['app.js', 'content.js', 'generator.js']) {
      const js = read('site', archive, 'assets', file);
      assert.doesNotMatch(js, /fonts\.googleapis|cdn\.|unpkg|jsdelivr/i);
    }
  }
});

test('лицензия — PolyForm Noncommercial 1.0.0, упоминаний MIT нет', () => {
  const license = read('LICENSE');
  const publishedLicense = read('site', 'LICENSE.txt');
  const licenseHtml = read('site', 'license.html');
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const readme = read('README.md');
  const indexHtml = read('site', 'index.html');
  const oldIndexHtml = read('site', 'old', 'index.html');
  const old11IndexHtml = read('site', 'old_1_1', 'index.html');

  assert.match(license, /^# PolyForm Noncommercial License 1\.0\.0/);
  assert.ok(license.includes('Copyright (c) 2026 Natalya Polyvyannaya'));
  assert.ok(license.includes('Required Notice: Copyright (c) 2026 Natalya Polyvyannaya'));
  assert.ok(license.includes('https://polyformproject.org/licenses/noncommercial/1.0.0'));
  assert.ok(license.includes('## Noncommercial Purposes'));
  assert.ok(!/^MIT License/m.test(license));
  assert.equal(publishedLicense, license);
  assert.ok(licenseHtml.includes('Условия использования'));
  assert.ok(licenseHtml.includes('PolyForm Noncommercial 1.0.0'));
  assert.ok(licenseHtml.includes('Школы, колледжи, вузы и другие образовательные организации'));
  assert.ok(licenseHtml.includes('Что нельзя без письменного разрешения автора'));
  assert.ok(licenseHtml.includes('Некоммерческое распространение и перепубликация'));
  assert.ok(licenseHtml.includes('публичное размещение копий и производных работ'));
  assert.ok(licenseHtml.includes('Коммерческая перепубликация'));
  assert.ok(licenseHtml.includes('требует письменного разрешения автора'));
  assert.ok(licenseHtml.includes('обязательное уведомление об авторских правах'));
  assert.ok(!licenseHtml.includes('без публичного размещения материалов и кода'));
  assert.ok(licenseHtml.includes('href="LICENSE.txt"'));

  assert.equal(pkg.license, 'PolyForm-Noncommercial-1.0.0');
  assert.equal(lock.packages[''].license, 'PolyForm-Noncommercial-1.0.0');

  assert.ok(readme.includes('[PolyForm Noncommercial License 1.0.0](LICENSE)'));
  assert.ok(!/\[MIT\]\(LICENSE\)/.test(readme));

  assert.ok(indexHtml.includes('© 2026 Natalya Polyvyannaya · PolyForm Noncommercial 1.0.0'));
  assert.ok(indexHtml.includes('class="site-footer__license" href="license.html"'));
  assert.ok(indexHtml.includes('Условия использования'));
  assert.doesNotMatch(indexHtml, /MIT/);
  for (const html of [oldIndexHtml, old11IndexHtml]) {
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
    ...GUIDE_FILES.map((file) => read('site', 'guide', file)),
    read('site', 'old', 'index.html'),
    read('site', 'old', 'assets', 'content.js'),
    read('site', 'old', 'assets', 'app.js'),
    read('site', 'old_1_1', 'index.html'),
    read('site', 'old_1_1', 'assets', 'content.js'),
    read('site', 'old_1_1', 'assets', 'app.js'),
  ];
  for (const text of files) {
    assert.doesNotMatch(text, /зимн(?:яя|ей|юю|его)\s+школ/i);
  }
});
