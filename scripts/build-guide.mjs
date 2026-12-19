import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APP_VERSION,
  LEVELS,
  TYPES,
  TYPE_GROUPS,
  QUALITIES,
  QUALITY_GROUPS,
  STATUS_META,
} from '../site/assets/content.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const guideDir = path.join(root, 'site', 'guide');
const SITE_URL = 'https://bloom.natpolymat.workers.dev/';

const PAGES = [
  { file: 'levels.html', shortTitle: 'Уровни по Блуму', tab: 'Уровни' },
  { file: 'types.html', shortTitle: 'Типы заданий', tab: 'Типы' },
  { file: 'qualities.html', shortTitle: 'Качества', tab: 'Качества' },
  { file: 'matrix.html', shortTitle: 'Матрица сочетаний', tab: 'Матрица' },
];

const STATUS_DESCRIPTIONS = {
  recommended: 'Тип задания органично ведёт к выбранному уровню: роль ИИ и самостоятельное действие студента совпадают с мыслительной операцией.',
  possible: 'Сочетание работает, если преподаватель явно выстроит целевую операцию: уточнит инструкцию, критерии или ограничит помощь ИИ.',
  caution: 'Тип обычно направлен на другую мыслительную операцию. Задание можно собрать, но уровень придётся удерживать специально.',
};

const STATUS_ORDER = ['recommended', 'possible', 'caution'];

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function statusIcon(status) {
  const ring = status === 'recommended'
    ? '<circle cx="12" cy="12" r="8.5" fill="currentColor"/>'
    : status === 'possible'
      ? '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3.5a8.5 8.5 0 0 0 0 17Z" fill="currentColor"/>'
      : '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/>';
  return `<svg class="status-icon" data-status="${status}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ring}</svg>`;
}

function statusLabel(status) {
  return STATUS_META[status].label;
}

function layout({ file, shortTitle, title, description, lead, introMeta = '', content }) {
  const canonical = `${SITE_URL}guide/${file}`;
  const nav = PAGES.map((page) => {
    const current = page.file === file ? ' aria-current="page"' : '';
    return `<a href="${page.file}"${current}>${escapeHtml(page.tab)}</a>`;
  }).join('\n          ');

  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${escapeHtml(title)} — AI Task Designer</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta name="theme-color" content="#143c33">
  <link rel="canonical" href="${canonical}">
  <meta property="og:type" content="article">
  <meta property="og:locale" content="ru_RU">
  <meta property="og:title" content="${escapeHtml(title)} — AI Task Designer">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${canonical}">
  <link rel="icon" href="../assets/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="../assets/styles.css">
  <link rel="stylesheet" href="../assets/guide.css">
</head>
<body class="guide-page">
  <a class="skip-link" href="#main">Перейти к содержанию</a>

  <header class="guide-header">
    <div class="shell guide-header__inner">
      <a class="guide-brand" href="../" aria-label="AI Task Designer — вернуться в конструктор">
        <strong>AI Task <span>Designer</span></strong>
        <span class="guide-brand__version">версия ${escapeHtml(APP_VERSION)}</span>
      </a>
      <a class="guide-back" href="../">← К конструктору</a>
    </div>
  </header>

  <main id="main" class="shell guide-main">
    <nav class="guide-breadcrumbs" aria-label="Хлебные крошки">
      <a href="../">Конструктор</a>
      <span aria-hidden="true">/</span>
      <span>Справочник</span>
      <span aria-hidden="true">/</span>
      <span aria-current="page">${escapeHtml(shortTitle)}</span>
    </nav>

    <section class="guide-intro" aria-labelledby="guideTitle">
      <p class="eyebrow">Справочник методической лаборатории</p>
      <h1 id="guideTitle">${escapeHtml(title)}</h1>
      <p class="guide-intro__lead">${escapeHtml(lead)}</p>
      ${introMeta ? `<div class="guide-intro__meta">${introMeta}</div>` : ''}
    </section>

    <nav class="guide-tabs" aria-label="Разделы справочника">
      ${nav}
    </nav>

${content}

    <aside class="guide-cta" aria-labelledby="guideCtaTitle">
      <div>
        <p class="guide-cta__eyebrow">Практика</p>
        <h2 id="guideCtaTitle">Соберите задание по этим ориентирам</h2>
        <p>Черновик формы сохраняется в этом браузере. Вернитесь в конструктор — введённые дисциплина, тема, уровень, тип и качества останутся на месте.</p>
      </div>
      <a class="guide-cta__button" href="../">Собрать задание в конструкторе <span aria-hidden="true">→</span></a>
    </aside>
  </main>

  <footer class="guide-footer">
    <div class="shell guide-footer__inner">
      <p><strong>AI Task Designer</strong> · версия ${escapeHtml(APP_VERSION)} · справочник к конструктору учебных заданий с ИИ.</p>
      <a href="../">← К конструктору</a>
    </div>
  </footer>
</body>
</html>
`;
}

function renderLevelsPage() {
  const cards = LEVELS.map((level, index) => {
    const criteria = level.criteria
      .map((criterion) => `<li><strong>${escapeHtml(criterion.title)}</strong> — ${criterion.weight} баллов: ${escapeHtml(criterion.descriptor)}</li>`)
      .join('\n            ');
    const noAiExample = escapeHtml(
      level.noAiTask
        .replaceAll('{topic}', 'тема занятия')
        .replaceAll('{quality}', 'выбранное качество'),
    );
    return `      <article class="guide-card" id="level-${level.id}">
        <div class="guide-card__head">
          <span class="guide-card__num" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
          <div>
            <h2>${escapeHtml(level.label)}</h2>
            <p class="guide-card__sub">${escapeHtml(level.description)}</p>
          </div>
        </div>
        <dl class="guide-facts">
          <div><dt>Планируемый результат</dt><dd>Студент сможет ${escapeHtml(level.outcome)}.</dd></div>
          <div><dt>Глаголы уровня</dt><dd>${escapeHtml(level.verbs)}.</dd></div>
          <div><dt>Фокус промпта для ИИ</dt><dd>${escapeHtml(level.promptFocus)}</dd></div>
          <div><dt>Подготовка студента</dt><dd>${escapeHtml(level.prepHint)}</dd></div>
          <div><dt>Ориентир для продукта</dt><dd>${escapeHtml(level.productHint)}.</dd></div>
        </dl>
        <div class="guide-criteria">
          <h3>Критерии оценивания уровня</h3>
          <ul>
            ${criteria}
          </ul>
        </div>
        <div class="guide-example">
          <h3>Пример проверки без ИИ</h3>
          <p>${noAiExample}</p>
        </div>
      </article>`;
  }).join('\n');

  const content = `    <section class="guide-section" aria-labelledby="levelsListTitle">
      <div class="guide-section__head">
        <h2 id="levelsListTitle">Шесть уровней мышления</h2>
        <p>Уровень определяет, какую мыслительную операцию студент выполняет самостоятельно. От него зависят планируемый результат, фокус промпта, критерии и проверка без ИИ.</p>
      </div>
      <div class="guide-stack">
${cards}
      </div>
    </section>`;

  return layout({
    file: 'levels.html',
    shortTitle: 'Уровни по Блуму',
    title: 'Уровни по Блуму: когнитивная операция задания',
    description: 'Шесть уровней пересмотренной таксономии Блума: планируемый результат, глаголы, фокус промпта, критерии и проверка без ИИ.',
    lead: 'Когнитивная операция — первое измерение задания. Выберите уровень, который студент действительно должен выполнить сам, а не тот, который подсказывает формулировка или помощь ИИ.',
    introMeta: `<span><strong>6</strong> уровней</span><span><strong>4</strong> критерия на уровень</span><span><strong>100</strong> баллов</span>`,
    content,
  });
}

function renderTypesPage() {
  const qualityById = new Map(QUALITIES.map((quality) => [quality.id, quality]));
  const groupSections = TYPE_GROUPS.map((group) => {
    const types = TYPES.filter((type) => type.group === group.id);
    const cards = types.map((type) => {
      const qualities = type.qualities
        .map((id) => qualityById.get(id))
        .filter(Boolean)
        .map((quality) => `<a class="guide-chip" href="qualities.html#q-${quality.id}">${escapeHtml(quality.label)}</a>`)
        .join('\n              ');
      return `        <article class="guide-card" id="type-${type.id}">
          <div class="guide-card__head">
            <span class="guide-card__num" aria-hidden="true">${escapeHtml(type.code)}</span>
            <div>
              <h3>${escapeHtml(type.label)}</h3>
              <p class="guide-card__sub">${escapeHtml(type.description)}</p>
            </div>
          </div>
          <dl class="guide-facts">
            <div><dt>Роль ИИ</dt><dd><strong>${escapeHtml(type.role.title)}</strong> — ${escapeHtml(type.role.function)} <span class="guide-source">Ориентир: ${escapeHtml(type.role.source)}.</span></dd></div>
            <div><dt>ИИ делает</dt><dd>${escapeHtml(type.aiDoes)}</dd></div>
            <div><dt>Студент делает</dt><dd>${escapeHtml(type.studentDoes)}</dd></div>
            <div><dt>Что сдаёт студент</dt><dd>${escapeHtml(type.deliverable)}</dd></div>
            <div><dt>Подготовка</dt><dd>${escapeHtml(type.prep)}</dd></div>
          </dl>
          <div class="guide-example">
            <h4>Пример задания</h4>
            <p>${escapeHtml(type.example)}</p>
          </div>
          <div class="guide-related">
            <h4>Основные качества типа</h4>
            <div class="guide-chips">
              ${qualities}
            </div>
            <p class="guide-card__link"><a href="matrix.html#type-${type.id}">Посмотреть сочетания с уровнями <span aria-hidden="true">→</span></a></p>
          </div>
        </article>`;
    }).join('\n');

    return `      <section class="guide-group" aria-labelledby="typeGroup-${group.id}">
        <div class="guide-group__head">
          <h2 id="typeGroup-${group.id}">${escapeHtml(group.label)}</h2>
          <span>${types.length} ${types.length === 1 ? 'тип' : 'типа'}</span>
        </div>
        <div class="guide-stack guide-stack--cards">
${cards}
        </div>
      </section>`;
  }).join('\n');

  const content = `    <section class="guide-section" aria-labelledby="typesListTitle">
      <div class="guide-section__head">
        <h2 id="typesListTitle">14 типов заданий в 5 группах</h2>
        <p>Тип деятельности задаёт способ учебной работы и роль ИИ. Студент сохраняет за собой целевую мыслительную операцию, а ИИ действует в рамках своей роли.</p>
      </div>
${groupSections}
    </section>`;

  return layout({
    file: 'types.html',
    shortTitle: 'Типы заданий',
    title: 'Типы заданий и роли ИИ',
    description: '14 типов учебных заданий в 5 функциональных группах: описание, роль ИИ, действия студента, пример и основные качества.',
    lead: 'Тип задания — второе измерение: он определяет, как организована учебная деятельность и какую роль выполняет ИИ. Роль ИИ не заменяет мыслительную работу студента.',
    introMeta: `<span><strong>14</strong> типов</span><span><strong>5</strong> групп</span><span><strong>6</strong> уровней</span>`,
    content,
  });
}

function renderQualitiesPage() {
  const qualityCountLabel = (count) => {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return `${count} качество`;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} качества`;
    return `${count} качеств`;
  };

  const groupSections = QUALITY_GROUPS.map((group) => {
    const qualities = QUALITIES.filter((quality) => quality.group === group.id);
    const cards = qualities.map((quality) => {
      const primaryTypes = TYPES.filter((type) => type.qualities.includes(quality.id));
      const typeLinks = primaryTypes.length
        ? primaryTypes.map((type) => `<a class="guide-chip guide-chip--type" href="types.html#type-${type.id}">${escapeHtml(type.code)} ${escapeHtml(type.label)}</a>`).join('\n              ')
        : '<span class="guide-card__sub">Не закреплена как основная ни за одним типом задания.</span>';
      const reviewNote = quality.reviewNote
        ? `\n          <p class="guide-note"><strong>Примечание к словарю:</strong> ${escapeHtml(quality.reviewNote)}</p>`
        : '';
      return `        <article class="guide-card guide-card--compact" id="q-${quality.id}">
          <h3>${escapeHtml(quality.label)}</h3>
          <p class="guide-card__sub">${escapeHtml(quality.definition)}</p>
          <p class="guide-manifestation"><strong>Как проявляется:</strong> ${escapeHtml(quality.manifestation)}</p>${reviewNote}
          <div class="guide-related">
            <h4>Основные типы задания</h4>
            <div class="guide-chips">
              ${typeLinks}
            </div>
          </div>
        </article>`;
    }).join('\n');

    return `      <section class="guide-group" aria-labelledby="qualityGroup-${group.id}">
        <div class="guide-group__head">
          <h2 id="qualityGroup-${group.id}">${escapeHtml(group.label)}</h2>
          <span>${qualityCountLabel(qualities.length)}</span>
        </div>
        <p class="guide-group__desc">${escapeHtml(group.description)}</p>
        <div class="guide-stack guide-stack--cards guide-stack--qualities">
${cards}
        </div>
      </section>`;
  }).join('\n');

  const content = `    <section class="guide-section" aria-labelledby="qualitiesListTitle">
      <div class="guide-section__head">
        <h2 id="qualitiesListTitle">45 развиваемых качеств в 8 группах</h2>
        <p>Развиваемые качества — третье измерение задания: что именно мы развиваем у студента. Одно задание создаёт условия для проявления и тренировки качества, но не гарантирует формирование устойчивого качества.</p>
      </div>
      <div class="guide-callout">
        <p><strong>Как читать словарь.</strong> Определение объясняет, что это за качество; наблюдаемый признак помогает увидеть его в работе студента; основные типы заданий показывают, где оно чаще тренируется. Преподаватель может выбрать и свой вариант качества, но тогда его связь с заданием нужно явно удержать в инструкции, критериях и рефлексии.</p>
      </div>
${groupSections}
    </section>`;

  return layout({
    file: 'qualities.html',
    shortTitle: 'Качества',
    title: 'Развиваемые качества: словарь и наблюдаемые признаки',
    description: '45 развиваемых качеств в 8 группах: определения, наблюдаемые признаки проявления и основные типы учебных заданий.',
    lead: 'Развиваемые качества — третье измерение педагогического дизайна. Словарь помогает сформулировать, что именно развивает задание, и проверить, как проявление качества будет видно в работе студента.',
    introMeta: `<span><strong>45</strong> качеств</span><span><strong>8</strong> групп</span><span><strong>14</strong> типов заданий</span>`,
    content,
  });
}

function renderMatrixPage() {
  const recommendedByLevel = new Map(
    LEVELS.map((level) => [
      level.id,
      TYPES.filter((type) => type.compatibility[level.id] === 'recommended'),
    ]),
  );

  const legend = STATUS_ORDER.map((status) => `        <article class="guide-status-card" data-status="${status}">
          <div class="guide-status-card__title">${statusIcon(status)}<h3>${escapeHtml(statusLabel(status))}</h3></div>
          <p>${escapeHtml(STATUS_DESCRIPTIONS[status])}</p>
        </article>`).join('\n');

  const headCells = LEVELS.map((level) => `<th scope="col" data-level="${level.id}">${escapeHtml(level.label)}</th>`).join('');
  const bodyRows = TYPE_GROUPS.map((group) => {
    const types = TYPES.filter((type) => type.group === group.id);
    const rows = types.map((type) => {
      const cells = LEVELS.map((level) => {
        const status = type.compatibility[level.id];
        const label = `${type.label} × ${level.label}: ${statusLabel(status)}. ${type.notes[level.id]}`;
        return `<td><span class="matrix-cell guide-matrix__cell" data-status="${status}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" role="img">${statusIcon(status)}</span></td>`;
      }).join('');
      return `          <tr id="type-${type.id}"><th scope="row" class="matrix-type-head"><span class="matrix-type-code">${escapeHtml(type.code)}</span> <span class="matrix-type-name">${escapeHtml(type.label)}</span></th>${cells}</tr>`;
    }).join('\n');
    return `          <tr class="matrix-group-row"><th scope="colgroup" colspan="${LEVELS.length + 1}">${escapeHtml(group.label)}</th></tr>\n${rows}`;
  }).join('\n');

  const cautionPairs = [];
  for (const level of LEVELS) {
    for (const type of TYPES) {
      if (type.compatibility[level.id] !== 'caution') continue;
      const alternatives = TYPES.filter((candidate) => candidate.id !== type.id && candidate.compatibility[level.id] === 'recommended');
      const alternativeLinks = alternatives.length
        ? alternatives.map((candidate) => `<a href="types.html#type-${candidate.id}">${escapeHtml(candidate.label)}</a>`).join(', ')
        : 'для этого уровня нет рекомендованных типов';
      cautionPairs.push(`        <li><strong>${escapeHtml(type.label)} × ${escapeHtml(level.label)}</strong> — ${statusIcon('caution')} не типичная основная цель. Подходящие типы для уровня «${escapeHtml(level.label)}»: ${alternativeLinks}.</li>`);
    }
  }

  const explanations = TYPE_GROUPS.map((group) => {
    const types = TYPES.filter((type) => type.group === group.id);
    const items = types.map((type) => {
      const rows = LEVELS.map((level) => {
        const status = type.compatibility[level.id];
        return `            <li><span class="guide-matrix-key">${statusIcon(status)}<strong>${escapeHtml(level.label)}</strong> — ${escapeHtml(statusLabel(status))}</span><span>${escapeHtml(type.notes[level.id])}</span></li>`;
      }).join('\n');
      return `          <details class="guide-details">
            <summary>${escapeHtml(type.code)} ${escapeHtml(type.label)} <span class="guide-details__hint">6 уровней</span></summary>
            <ul class="guide-notes-list">
${rows}
            </ul>
          </details>`;
    }).join('\n');
    return `        <div class="guide-accordion-group">
          <h3>${escapeHtml(group.label)}</h3>
          <div class="guide-accordion">
${items}
          </div>
        </div>`;
  }).join('\n');

  const content = `    <section class="guide-section" aria-labelledby="matrixLegendTitle">
      <div class="guide-section__head">
        <h2 id="matrixLegendTitle">Три статуса сочетаний</h2>
        <p>Матрица «уровень × тип» показывает, насколько естественно тип задания ведёт к выбранной когнитивной операции. Это методический ориентир, а не запрет: преподаватель принимает итоговое решение.</p>
      </div>
      <div class="guide-status-grid">
${legend}
      </div>
    </section>

    <section class="guide-section" aria-labelledby="matrixHowTitle">
      <div class="guide-section__head">
        <h2 id="matrixHowTitle">Как читать матрицу и подбирать альтернативы</h2>
        <p>Сначала определите, что студент должен сделать самостоятельно, затем проверьте, поддерживает ли выбранный тип задания эту операцию.</p>
      </div>
      <ol class="guide-steps">
        <li><strong>Назовите когнитивную операцию.</strong> Уровень определяется действием студента, а не формулировкой задания и не ролью ИИ. Подробнее — в <a href="levels.html">справочнике уровней</a>.</li>
        <li><strong>Проверьте сочетание.</strong> Зелёный заполненный круг — естественное сочетание, половина круга — сочетание работает при соответствующем проектировании, контурный круг — не типичная основная цель.</li>
        <li><strong>Уточните проект или замените тип.</strong> Для статуса «подходит при проектировании» явно пропишите целевую операцию в инструкции, критериях и рефлексии. Для статуса «не типичная основная цель» выберите один из рекомендованных типов для этого уровня или сначала скорректируйте задание.</li>
        <li><strong>Сохраните границу ответственности.</strong> ИИ выполняет свою роль по типу задания, а целевую мыслительную операцию выполняет студент.</li>
      </ol>
    </section>

    <section class="guide-section" aria-labelledby="matrixTableTitle">
      <div class="guide-section__head">
        <h2 id="matrixTableTitle">Матрица «уровень × тип»</h2>
        <p>Наведите курсор на клетку, чтобы прочитать пояснение, или откройте расшифровку по типам ниже. В конструкторе эта же матрица доступна в разделе «Матрица „уровень × тип“» и позволяет сразу выбрать пару.</p>
      </div>
      <div class="matrix-scroll guide-matrix-scroll" tabindex="0" role="region" aria-label="Матрица сочетаний уровня Блума и типа задания, прокручивается по горизонтали">
        <table class="compat-matrix guide-matrix">
          <thead>
            <tr>
              <th scope="col" class="matrix-type-col">Тип задания</th>
              ${headCells}
            </tr>
          </thead>
          <tbody>
${bodyRows}
          </tbody>
        </table>
      </div>
      <p class="guide-caption">Всего 84 сочетания: 14 типов заданий × 6 уровней Блума. Пояснения к каждому сочетанию раскрыты в разделе ниже.</p>
    </section>

    <section class="guide-section" aria-labelledby="matrixAlternativesTitle">
      <div class="guide-section__head">
        <h2 id="matrixAlternativesTitle">Когда стоит подобрать другой тип</h2>
        <p>Для сочетаний со статусом «не типичная основная цель» полезно заранее видеть рекомендованные альтернативы на том же уровне.</p>
      </div>
      <ul class="guide-alternatives">
${cautionPairs.join('\n')}
      </ul>
    </section>

    <section class="guide-section" aria-labelledby="matrixNotesTitle">
      <div class="guide-section__head">
        <h2 id="matrixNotesTitle">Пояснения по всем сочетаниям</h2>
        <p>Каждое пояснение объясняет, почему сочетание работает естественно, требует проектирования или не является типичной основной целью.</p>
      </div>
      <div class="guide-accordion-groups">
${explanations}
      </div>
      <div class="guide-callout">
        <p><strong>Важно.</strong> Матрица — предварительная экспертная рекомендация проекта, а не эмпирически доказанная закономерность. Категории могут пересекаться, и одно задание может включать несколько типов деятельности. Материалы ИИ нужно проверять, а персональные данные студентов в чат-бот не передавать.</p>
      </div>
    </section>`;

  return layout({
    file: 'matrix.html',
    shortTitle: 'Матрица сочетаний',
    title: 'Матрица «уровень × тип»: как читать сочетания',
    description: 'Статусы матрицы «уровень Блума × тип задания»: естественное сочетание, проектирование и не типичная основная цель; альтернативы и пояснения для всех 84 сочетаний.',
    lead: 'Матрица помогает проверить, насколько выбранный тип задания поддерживает когнитивную операцию студента, и подобрать альтернативу, если сочетание требует особого проектирования.',
    introMeta: `<span><strong>84</strong> сочетания</span><span><strong>14</strong> типов</span><span><strong>6</strong> уровней</span>`,
    content,
  });
}

const outputs = [
  ['levels.html', renderLevelsPage()],
  ['types.html', renderTypesPage()],
  ['qualities.html', renderQualitiesPage()],
  ['matrix.html', renderMatrixPage()],
];

await fs.mkdir(guideDir, { recursive: true });
for (const [file, html] of outputs) {
  await fs.writeFile(path.join(guideDir, file), html, 'utf8');
}

console.log(`Собрано страниц справочника: ${outputs.length} → site/guide/`);
