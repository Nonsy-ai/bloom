import {
  LEVELS,
  TYPES,
  TYPE_GROUPS,
  QUALITIES,
  QUALITY_GROUPS,
  AI_SUPPORT_MODES,
  STATUS_META,
  DURATIONS,
  FORMATS,
  DEFAULTS,
  LIMITS,
} from './content.js';
import {
  buildTask,
  normalizeInput,
  getCompatibility,
  getDistribution,
  migrateLegacyDraft,
  TaskValidationError,
} from './generator.js';

const DRAFT_KEY = 'bloom-designer-draft-v2';
const LEGACY_DRAFT_KEY = 'bloom-designer-draft-v1';
const FIELD_LABELS = {
  subject: 'Дисциплина',
  topic: 'Тема',
  level: 'Уровень по Блуму',
  type: 'Тип задания',
  quality: 'Развиваемые качества',
  customQuality: 'Свой вариант качества',
  aiSupport: 'Доля помощи ИИ',
  duration: 'Продолжительность',
  format: 'Формат работы',
};

const $ = (id) => document.getElementById(id);

const form = $('form');
const fields = {
  subject: $('subject'),
  topic: $('topic'),
  level: $('level'),
  type: $('type'),
  quality: $('quality'),
  customQuality: $('customQuality'),
  aiSupport: $('aiSupport'),
  duration: $('duration'),
  format: $('format'),
};
const customQualityField = $('customQualityField');
const levelNote = $('levelNote');
const typeInfo = $('typeInfo');
const fitBadge = $('fitBadge');
const typeDescription = $('typeDescription');
const typeRole = $('typeRole');
const typeExample = $('typeExample');
const fitMessage = $('fitMessage');
const fitAlternatives = $('fitAlternatives');
const qualityRecLabel = $('qualityRecLabel');
const qualityChips = $('qualityChips');
const qualityHint = $('qualityHint');
const supportNote = $('supportNote');
const aiDoes = $('aiDoes');
const studentDoes = $('studentDoes');
const levelMap = $('levelMap');
const compatMatrix = $('compatMatrix');
const matrixBody = $('matrixBody');
const matrixMobile = $('matrixMobile');
const matrixDetail = $('matrixDetail');
const result = $('result');
const resultSection = $('resultSection');
const resultTitle = $('resultTitle');
const promptEl = $('prompt');
const toast = $('toast');
const copyDialog = $('copyDialog');
const copyDialogText = $('copyDialogText');
const generateButton = $('generate');
const resetButton = $('reset');
const copyButton = $('copy');
const saveButton = $('save');
const copyRefinementButton = $('copyRefinement');
const copyDialogSelect = $('copyDialogSelect');
const copyDialogClose = $('copyDialogClose');

let currentTask = null;
let toastTimer = null;

function h(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function lowerFirst(text) {
  return text ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function createSvgIcon(paths, className) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  if (className) svg.setAttribute('class', className);
  for (const [tag, attrs] of paths) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
    svg.append(node);
  }
  return svg;
}

// Единый набор иконок статусов: он же используется в разметке легенды.
function createStatusIcon(status) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'status-icon');
  svg.setAttribute('data-status', status);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  if (status === 'recommended') {
    const disc = document.createElementNS(SVG_NS, 'circle');
    disc.setAttribute('cx', '12');
    disc.setAttribute('cy', '12');
    disc.setAttribute('r', '8.5');
    disc.setAttribute('fill', 'currentColor');
    svg.append(disc);
    return svg;
  }

  const ring = document.createElementNS(SVG_NS, 'circle');
  ring.setAttribute('cx', '12');
  ring.setAttribute('cy', '12');
  ring.setAttribute('r', '8.5');
  ring.setAttribute('fill', 'none');
  ring.setAttribute('stroke', 'currentColor');
  ring.setAttribute('stroke-width', '2');
  svg.append(ring);

  if (status === 'possible') {
    const half = document.createElementNS(SVG_NS, 'path');
    half.setAttribute('d', 'M12 3.5a8.5 8.5 0 0 0 0 17Z');
    half.setAttribute('fill', 'currentColor');
    svg.append(half);
  }

  return svg;
}

const COPY_ICON_PATHS = [
  ['rect', { x: 9, y: 9, width: 11, height: 11, rx: 2 }],
  ['path', { d: 'M5 15V6a2 2 0 0 1 2-2h9' }],
];
const CHECK_ICON_PATHS = [['path', { d: 'm5 12.5 4.5 4.5L19 7' }]];

function buildCopyIconButton(label) {
  const button = h('button', 'copy-icon-btn');
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.title = label;
  const copyIcon = createSvgIcon(COPY_ICON_PATHS, 'copy-icon-btn__icon copy-icon-btn__icon--copy');
  const checkIcon = createSvgIcon(CHECK_ICON_PATHS, 'copy-icon-btn__icon copy-icon-btn__icon--check');
  const status = h('span', 'copy-icon-btn__label');
  status.setAttribute('aria-live', 'polite');
  button.append(copyIcon, checkIcon, status);
  return button;
}

function wireCopyButton(button, { label, getText, successMessage }) {
  if (!button) return;
  const status = button.querySelector('.copy-icon-btn__label');
  const resetState = () => {
    window.clearTimeout(button._copiedTimer);
    button.classList.remove('is-copied');
    button.setAttribute('aria-label', label);
    button.title = label;
    if (status) status.textContent = '';
  };

  button.addEventListener('click', async () => {
    const text = getText();
    if (!text) return;
    const copied = await copyToClipboard(text, successMessage);
    if (!copied) return;

    window.clearTimeout(button._copiedTimer);
    button.classList.add('is-copied');
    button.setAttribute('aria-label', 'Скопировано');
    button.title = 'Скопировано';
    if (status) status.textContent = 'Скопировано';
    button._copiedTimer = window.setTimeout(resetState, 2000);
  });
}

function createCopyIconButton(options) {
  const button = buildCopyIconButton(options.label);
  if (options.copyId) button.dataset.copy = options.copyId;
  wireCopyButton(button, options);
  return button;
}

function labeledLine(label, value, tag = 'p') {
  const line = h(tag);
  line.append(h('strong', '', `${label}: `), document.createTextNode(value));
  return line;
}

function makeFold({ title, meta, children, modifier = '' }) {
  const details = h('details', modifier ? `result-fold ${modifier}` : 'result-fold');
  const summary = h('summary', 'result-fold__summary');
  summary.append(h('span', 'result-fold__title', title));
  if (meta) summary.append(h('span', 'result-fold__meta', meta));
  const chevron = h('span', 'result-fold__chevron');
  chevron.setAttribute('aria-hidden', 'true');
  summary.append(chevron);
  const body = h('div', 'result-fold__body');
  body.append(...children);
  details.append(summary, body);
  return details;
}

const getLevel = (id) => LEVELS.find((item) => item.id === id) ?? LEVELS[0];
const getType = (id) => TYPES.find((item) => item.id === id) ?? TYPES[0];
const getMode = (id) => AI_SUPPORT_MODES.find((item) => item.id === id) ?? AI_SUPPORT_MODES[1];
const getQuality = (id) => QUALITIES.find((item) => item.id === id) ?? null;

function fillSelect(select, items) {
  const fragment = document.createDocumentFragment();
  for (const item of items) {
    fragment.append(new Option(item.label, item.id));
  }
  select.replaceChildren(fragment);
}

function fillGroupedSelect(select, groups, items, getGroupId, getLabel) {
  const fragment = document.createDocumentFragment();
  for (const group of groups) {
    const groupItems = items.filter((item) => getGroupId(item) === group.id);
    if (!groupItems.length) continue;
    const optgroup = document.createElement('optgroup');
    optgroup.label = group.label;
    for (const item of groupItems) {
      optgroup.append(new Option(getLabel(item), item.id));
    }
    fragment.append(optgroup);
  }
  select.replaceChildren(fragment);
}

function buildLevelMap() {
  const fragment = document.createDocumentFragment();
  LEVELS.forEach((level, index) => {
    const item = document.createElement('li');
    item.dataset.level = level.id;
    const number = document.createElement('span');
    number.className = 'level-map__num';
    number.textContent = String(index + 1).padStart(2, '0');
    const label = document.createElement('span');
    label.textContent = level.label;
    item.append(number, label);
    fragment.append(item);
  });
  levelMap.replaceChildren(fragment);
}

function updateLevelMap(levelId) {
  for (const item of levelMap.children) {
    const active = item.dataset.level === levelId;
    item.classList.toggle('is-active', active);
    if (active) item.setAttribute('aria-current', 'true');
    else item.removeAttribute('aria-current');
  }
}

function setFormValues(values) {
  for (const key of ['subject', 'topic', 'customQuality']) {
    fields[key].value = values[key] ?? '';
    fields[key].setCustomValidity('');
  }
  for (const key of ['level', 'type', 'quality', 'aiSupport', 'duration', 'format']) {
    fields[key].value = values[key];
    fields[key].setCustomValidity('');
  }
}

function readFormValues() {
  return {
    subject: fields.subject.value,
    topic: fields.topic.value,
    level: fields.level.value,
    type: fields.type.value,
    quality: fields.quality.value,
    customQuality: fields.customQuality.value,
    aiSupport: fields.aiSupport.value,
    duration: fields.duration.value,
    format: fields.format.value,
  };
}

function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return normalizeInput({ ...DEFAULTS, ...parsed });
    }
    const legacyRaw = localStorage.getItem(LEGACY_DRAFT_KEY);
    if (legacyRaw) {
      const migrated = migrateLegacyDraft(JSON.parse(legacyRaw));
      localStorage.setItem(DRAFT_KEY, JSON.stringify(migrated));
      localStorage.removeItem(LEGACY_DRAFT_KEY);
      return migrated;
    }
    return { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

function saveDraft(values) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(normalizeInput(values)));
  } catch {
    // Приватный режим, отключённое хранилище или незаполненные поля — черновик не сохраняем.
  }
}

function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
    localStorage.removeItem(LEGACY_DRAFT_KEY);
  } catch {
    // Хранилище недоступно — сбрасывать нечего.
  }
}

let chipsTypeId = null;

function renderQualityChips(type) {
  qualityRecLabel.textContent = `Тип «${type.label}» чаще развивает:`;
  const fragment = document.createDocumentFragment();
  for (const qualityId of type.qualities) {
    const quality = getQuality(qualityId);
    if (!quality) continue;
    const button = h('button', 'chip-btn', quality.label);
    button.type = 'button';
    button.dataset.quality = quality.id;
    button.addEventListener('click', () => {
      fields.quality.value = quality.id;
      fields.quality.setCustomValidity('');
      updateQualityUI();
      saveDraft(readFormValues());
    });
    fragment.append(button);
  }
  qualityChips.replaceChildren(fragment);
}

function updateQualityUI() {
  const type = getType(fields.type.value);
  const qualityId = fields.quality.value;
  const isCustom = qualityId === 'custom';

  for (const button of qualityChips.children) {
    const active = button.dataset.quality === qualityId;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  customQualityField.hidden = !isCustom;
  fields.customQuality.required = isCustom;
  if (!isCustom) fields.customQuality.setCustomValidity('');

  qualityHint.replaceChildren();
  qualityHint.classList.remove('is-warning', 'is-custom');

  if (isCustom) {
    qualityHint.classList.add('is-custom');
    const label = fields.customQuality.value.trim() || 'Свой вариант качества';
    const head = h('div', 'quality-hint__head');
    head.append(h('p', 'quality-hint__title', label), h('span', 'quality-hint__group', 'Свой вариант'));
    qualityHint.append(
      head,
      h('p', 'quality-hint__text', 'Качество сформулировано преподавателем. Тип задания создаёт условия для его проявления, если инструкция, критерии и рефлексия явно направлены на это качество.'),
      h('p', 'quality-hint__warning', 'Свой вариант не входит в экспертную матрицу «тип → качество»: проверьте, что задание действительно создаёт условия для его проявления.'),
    );
    return;
  }

  const quality = getQuality(qualityId) ?? QUALITIES[0];
  const group = QUALITY_GROUPS.find((item) => item.id === quality.group);
  const primary = type.qualities.includes(quality.id);
  const head = h('div', 'quality-hint__head');
  head.append(h('p', 'quality-hint__title', quality.label), h('span', 'quality-hint__group', group ? group.label : ''));
  const manifestation = h('p', 'quality-hint__manifestation');
  manifestation.append(h('strong', '', 'Как проявляется: '), document.createTextNode(quality.manifestation));
  qualityHint.append(head, h('p', 'quality-hint__text', quality.definition), manifestation);

  if (primary) {
    qualityHint.append(h('p', 'quality-hint__relation', `Тип «${type.label}» входит в число заданий, которые создают условия для проявления этого качества.`));
  } else {
    qualityHint.classList.add('is-warning');
    const related = TYPES
      .filter((item) => item.qualities.includes(quality.id))
      .map((item) => `«${item.label}»`)
      .slice(0, 4)
      .join(', ');
    const warning = h('p', 'quality-hint__warning', `Качество не входит в основные для типа «${type.label}». Задание может создать для него отдельные условия, но нужен явный акцент в инструкции и рефлексии.`);
    if (related) warning.textContent += ` Чаще её развивают: ${related}.`;
    qualityHint.append(warning);
  }

  if (quality.reviewNote) {
    qualityHint.append(h('p', 'quality-hint__note', `Примечание к словарю: ${quality.reviewNote}`));
  }
}

function updateDistributionPreview() {
  const type = getType(fields.type.value);
  const mode = getMode(fields.aiSupport.value);
  const distribution = getDistribution(type.id, mode.id);
  supportNote.textContent = mode.description;
  aiDoes.textContent = distribution.ai;
  studentDoes.textContent = distribution.student;
}

function buildMobileMatrixControls() {
  if (!matrixMobile) return;
  const tabs = h('div', 'matrix-level-tabs');
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', 'Уровень по Блуму для матрицы');
  for (const level of LEVELS) {
    const tab = h('button', 'matrix-level-tab', level.label);
    tab.type = 'button';
    tab.dataset.level = level.id;
    tab.setAttribute('aria-pressed', 'false');
    tab.addEventListener('click', () => {
      if (fields.level.value === level.id) return;
      fields.level.value = level.id;
      fields.level.setCustomValidity('');
      updateInfoPanel();
      generateTask();
    });
    tabs.append(tab);
  }
  const list = h('div', 'matrix-mobile-list');
  list.setAttribute('aria-live', 'polite');
  matrixMobile.replaceChildren(tabs, list);
}

let mobileMatrixLevel = null;

function renderMobileMatrix(level, type) {
  if (!matrixMobile) return;
  for (const tab of matrixMobile.querySelectorAll('.matrix-level-tab')) {
    const active = tab.dataset.level === level.id;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  const list = matrixMobile.querySelector('.matrix-mobile-list');
  if (!list) return;

  if (mobileMatrixLevel !== level.id) {
    mobileMatrixLevel = level.id;
    const fragment = document.createDocumentFragment();
    for (const group of TYPE_GROUPS) {
      const groupTypes = TYPES.filter((item) => item.group === group.id);
      if (!groupTypes.length) continue;
      const groupBox = h('section', 'matrix-mobile-group');
      groupBox.append(h('h3', 'matrix-mobile-group__title', group.label));
      const items = h('ul', 'matrix-mobile-items');
      for (const item of groupTypes) {
        const status = item.compatibility[level.id];
        const meta = STATUS_META[status];
        const li = h('li');
        const button = h('button', 'matrix-mobile-item');
        button.type = 'button';
        button.dataset.type = item.id;
        button.dataset.status = status;
        button.setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-label', `${item.label}: ${meta.label}. ${item.notes[level.id]}`);
        button.title = `${meta.label}: ${item.notes[level.id]}`;
        const main = h('span', 'matrix-mobile-item__main');
        main.append(h('span', 'matrix-mobile-item__code', item.code), h('span', 'matrix-mobile-item__name', item.label));
        const badge = h('span', 'matrix-mobile-item__status');
        badge.append(createStatusIcon(status), h('span', '', meta.shortLabel));
        button.append(main, badge);
        button.addEventListener('click', () => {
          fields.level.value = level.id;
          fields.type.value = item.id;
          fields.level.setCustomValidity('');
          fields.type.setCustomValidity('');
          updateInfoPanel();
          generateTask();
          showToast(`Выбрано: ${item.label} × ${level.label}`);
        });
        li.append(button);
        items.append(li);
      }
      groupBox.append(items);
      fragment.append(groupBox);
    }
    list.replaceChildren(fragment);
  }

  for (const button of list.querySelectorAll('.matrix-mobile-item')) {
    const selected = button.dataset.type === type.id;
    button.classList.toggle('is-selected', selected);
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');
  }
}

function buildMatrix() {
  const fragment = document.createDocumentFragment();
  for (const group of TYPE_GROUPS) {
    const groupRow = document.createElement('tr');
    groupRow.className = 'matrix-group-row';
    const groupHead = document.createElement('th');
    groupHead.colSpan = LEVELS.length + 1;
    groupHead.scope = 'colgroup';
    groupHead.textContent = group.label;
    groupRow.append(groupHead);
    fragment.append(groupRow);

    for (const type of TYPES.filter((item) => item.group === group.id)) {
      const row = document.createElement('tr');
      row.className = 'matrix-row';
      row.dataset.type = type.id;
      const rowHead = document.createElement('th');
      rowHead.scope = 'row';
      rowHead.className = 'matrix-type-head';
      rowHead.append(h('span', 'matrix-type-code', type.code), h('span', 'matrix-type-name', type.label));
      row.append(rowHead);

      for (const level of LEVELS) {
        const status = type.compatibility[level.id];
        const meta = STATUS_META[status];
        const cell = document.createElement('td');
        const button = h('button', 'matrix-cell');
        button.type = 'button';
        button.dataset.type = type.id;
        button.dataset.level = level.id;
        button.dataset.status = status;
        button.setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-label', `${type.label}, уровень «${level.label}»: ${meta.label}. ${type.notes[level.id]}`);
        button.title = `${meta.label}: ${type.notes[level.id]}`;
        button.append(createStatusIcon(status));
        button.addEventListener('click', () => {
          fields.level.value = level.id;
          fields.type.value = type.id;
          fields.level.setCustomValidity('');
          fields.type.setCustomValidity('');
          updateInfoPanel();
          generateTask();
          showToast(`Выбрано: ${type.label} × ${level.label}`);
        });
        cell.append(button);
        row.append(cell);
      }
      fragment.append(row);
    }
  }
  matrixBody.replaceChildren(fragment);
  buildMobileMatrixControls();
}

function syncMatrix(level, type, compatibility) {
  for (const cell of matrixBody.querySelectorAll('.matrix-cell')) {
    const selected = cell.dataset.type === type.id && cell.dataset.level === level.id;
    cell.classList.toggle('is-selected', selected);
    cell.setAttribute('aria-pressed', selected ? 'true' : 'false');
  }
  for (const row of matrixBody.querySelectorAll('.matrix-row')) {
    row.classList.toggle('is-active', row.dataset.type === type.id);
  }
  for (const th of compatMatrix.querySelectorAll('thead th[data-level]')) {
    th.classList.toggle('is-active', th.dataset.level === level.id);
  }
  renderMobileMatrix(level, type);

  matrixDetail.dataset.status = compatibility.status;
  matrixDetail.replaceChildren();
  const top = h('div', 'matrix-detail__top');
  const badge = h('span', 'matrix-detail__badge');
  badge.append(createStatusIcon(compatibility.status), document.createTextNode(compatibility.label));
  top.append(
    h('p', 'matrix-detail__pair', `Уровень «${level.label}» × тип «${type.label}»`),
    badge,
  );
  const role = h('p', 'matrix-detail__role');
  role.append(h('strong', '', 'Роль ИИ: '), document.createTextNode(`«${type.role.title}» — ${lowerFirst(type.role.function)}`));
  matrixDetail.append(top, role, h('p', 'matrix-detail__reason', compatibility.reason));
  if (compatibility.alternativesText) {
    matrixDetail.append(h('p', 'matrix-detail__alt', compatibility.alternativesText));
  }
}

function updateInfoPanel() {
  const level = getLevel(fields.level.value);
  const type = getType(fields.type.value);
  const compatibility = getCompatibility(level.id, type.id);

  levelNote.textContent = `${level.description} Глаголы: ${level.verbs}.`;
  typeInfo.dataset.status = compatibility.status;
  fitBadge.replaceChildren(createStatusIcon(compatibility.status), document.createTextNode(compatibility.label));
  typeDescription.textContent = type.description;
  typeRole.textContent = `Роль ИИ: «${type.role.title}» — ${lowerFirst(type.role.function)}`;
  typeExample.textContent = `Пример задания: ${type.example}`;
  fitMessage.textContent = compatibility.reason;

  if (compatibility.alternativesText) {
    fitAlternatives.textContent = compatibility.alternativesText;
    fitAlternatives.hidden = false;
  } else {
    fitAlternatives.textContent = '';
    fitAlternatives.hidden = true;
  }

  if (chipsTypeId !== type.id) {
    renderQualityChips(type);
    chipsTypeId = type.id;
  }
  updateQualityUI();
  updateDistributionPreview();
  updateLevelMap(level.id);
  syncMatrix(level, type, compatibility);
}

function renderResult(task) {
  const fragment = document.createDocumentFragment();
  const compatibility = task.compatibility;

  if (compatibility.status !== 'recommended') {
    const notice = h('div', `notice notice--${compatibility.status}`);
    const noticeTitle = h('p', 'notice__title');
    noticeTitle.append(createStatusIcon(compatibility.status), h('span', '', compatibility.label));
    notice.append(noticeTitle);
    notice.append(h('p', 'notice__text', compatibility.reason));
    if (compatibility.alternativesText) {
      notice.append(h('p', 'notice__alt', compatibility.alternativesText));
    }
    fragment.append(notice);
  }

  const chips = h('ul', 'chips');
  chips.setAttribute('aria-label', 'Ключевые параметры задания');
  for (const [label, value] of [
    ['Блум', task.level.label],
    ['Тип', task.type.label],
    ['Развиваемые качества', task.quality.label],
    ['Помощь ИИ', task.aiSupport.label],
    ['Время', task.duration.label],
    ['Формат', task.format.label],
  ]) {
    const chip = document.createElement('li');
    chip.append(document.createTextNode(`${label}: `), h('strong', '', value));
    chips.append(chip);
  }
  fragment.append(chips);

  const outcomeCard = h('div', 'outcome-card');
  outcomeCard.append(h('p', 'outcome-card__label', 'Планируемый результат'));
  outcomeCard.append(h('p', 'outcome-card__text', task.outcome));
  const outcomeMeta = h('div', 'outcome-card__meta');
  outcomeMeta.append(
    labeledLine('Глаголы уровня', `${task.level.verbs}.`),
    labeledLine('Организация работы', task.format.roles),
    labeledLine('Объём и время', `${task.duration.scope}; ${task.timeline.summary}.`),
  );
  outcomeCard.append(outcomeMeta);
  fragment.append(outcomeCard);

  const studentPromptCopy = createCopyIconButton({
    label: 'Копировать промпт для студента',
    copyId: 'student-prompt',
    getText: () => currentTask?.studentPrompt ?? task.studentPrompt,
    successMessage: 'Промпт для студента скопирован',
  });
  const studentPromptCard = h('div', 'prompt-card prompt-surface');
  studentPromptCard.append(studentPromptCopy, h('pre', 'student-prompt', task.studentPrompt));
  const promptFold = makeFold({
    title: 'Промпт для студента',
    meta: 'текст для чат-бота',
    modifier: 'result-fold--prompt',
    children: [
      studentPromptCard,
      h('p', 'section-note', 'Этот текст студент отправляет ИИ в чат-боте. Роль ИИ, развиваемые качества, доля помощи и граница ответственности уже включены.'),
    ],
  });

  const passportBox = h('div', 'passport');
  const passportGrid = h('div', 'passport__grid');
  for (const dimension of task.passport.dimensions) {
    const card = h('article', 'passport__dim');
    card.dataset.dim = dimension.id;
    card.append(
      h('p', 'passport__dim-title', dimension.title),
      h('p', 'passport__dim-question', dimension.question),
      h('p', 'passport__dim-value', dimension.value),
      h('p', 'passport__dim-note', dimension.note),
    );
    passportGrid.append(card);
  }
  passportBox.append(passportGrid);
  passportBox.append(h('p', 'passport__summary', task.passport.summary));
  if (task.passport.risk) {
    passportBox.append(h('p', 'passport__risk', task.passport.risk));
  }
  passportBox.append(h('p', 'passport__example', `Пример задания этого типа: ${task.type.example}`));

  const resultDistribution = h('div', 'distribution distribution--result');
  const aiCol = h('div', 'distribution__col distribution__col--ai');
  aiCol.append(h('h3', '', 'ИИ делает'), h('p', '', task.distribution.ai));
  const studentCol = h('div', 'distribution__col distribution__col--student');
  studentCol.append(h('h3', '', 'Студент делает'), h('p', '', task.distribution.student));
  resultDistribution.append(aiCol, studentCol);
  passportBox.append(resultDistribution);
  const passportFold = makeFold({
    title: 'Методический паспорт',
    meta: 'как связаны параметры задания',
    children: [passportBox],
  });

  const qualityBox = h('div', 'quality-box');
  const qualityHead = h('div', 'quality-box__head');
  qualityHead.append(
    h('p', 'quality-box__name', task.quality.label),
    h('span', 'quality-box__group', task.quality.groupLabel),
  );
  qualityBox.append(qualityHead);
  qualityBox.append(h('p', 'quality-box__text', task.quality.definition));
  const manifestation = h('p', 'quality-box__text');
  manifestation.append(h('strong', '', 'Наблюдаемый признак проявления: '), document.createTextNode(task.quality.manifestation));
  qualityBox.append(manifestation);
  qualityBox.append(h('p', 'quality-box__reason', task.quality.reason));
  if (task.quality.warning) {
    qualityBox.append(h('p', 'quality-box__warning', task.quality.warning));
  }
  if (task.quality.reviewNote) {
    qualityBox.append(h('p', 'quality-box__note', `Примечание к словарю: ${task.quality.reviewNote}`));
  }
  const qualityFold = makeFold({
    title: 'Развиваемые качества',
    meta: task.quality.label,
    children: [
      qualityBox,
      h('p', 'section-note', 'Одно задание создаёт условия для проявления и тренировки качества, но не гарантирует формирование устойчивого качества.'),
    ],
  });

  const stepsList = h('ol', 'steps');
  task.steps.forEach((step, index) => {
    const item = h('li', 'step-item');
    const number = h('span', 'step-item__num', String(index + 1).padStart(2, '0'));
    number.setAttribute('aria-hidden', 'true');
    const body = h('div', 'step-item__body');
    const head = h('div', 'step-item__head');
    head.append(h('h4', '', step.title));
    if (step.timeLabel) head.append(h('span', 'step-time', step.timeLabel));
    body.append(head, h('p', '', step.text));
    item.append(number, body);
    stepsList.append(item);
  });
  const stepsFold = makeFold({
    title: 'Ход работы',
    meta: `${task.steps.length} шага · ${task.timeline.summary}`,
    children: [stepsList],
  });

  const deliverableFold = makeFold({
    title: 'Что сдаёт студент',
    meta: `формат: ${task.format.label.toLowerCase()}`,
    children: [h('p', 'result-text', task.deliverable)],
  });

  const criteriaList = h('ul', 'criteria-list');
  for (const criterion of task.criteria) {
    const item = h('li', 'criterion');
    item.append(
      h('span', 'criterion__title', criterion.title),
      h('span', 'criterion__points', `${criterion.weight} баллов`),
      h('p', 'criterion__desc', criterion.descriptor),
    );
    criteriaList.append(item);
  }
  const criteriaTotal = h('div', 'criteria-total');
  criteriaTotal.append(h('span', '', 'Итого'), h('span', '', `${task.totalWeight} баллов`));
  const criteriaBox = h('div', 'criteria-box');
  criteriaBox.append(criteriaList, criteriaTotal);
  const criteriaFold = makeFold({
    title: 'Критерии оценивания',
    meta: `${task.criteria.length} критерия · ${task.totalWeight} баллов`,
    children: [
      criteriaBox,
      h('p', 'section-note', `Веса критериев адаптированы под уровень «${task.level.label}». Максимум — 100 баллов. Качество «${task.quality.label}» не дублирует баллы: его отслеживают по наблюдаемому признаку и рефлексии.`),
    ],
  });

  const checkCard = h('div', 'check-card');
  checkCard.append(h('p', '', task.noAiCheck));
  const checkFold = makeFold({
    title: 'Проверка без ИИ',
    meta: 'короткое задание без чат-бота',
    children: [
      checkCard,
      h('p', 'section-note', 'Короткое задание без чат-бота помогает убедиться, что целевая мыслительная операция освоена самостоятельно.'),
    ],
  });

  const folds = [promptFold, passportFold, qualityFold, stepsFold, deliverableFold, criteriaFold, checkFold];
  const toggleAll = h('button', 'btn btn--ghost result-fold-toggle', 'Развернуть все');
  toggleAll.type = 'button';
  toggleAll.setAttribute('aria-expanded', 'false');
  const updateToggleLabel = () => {
    const allOpen = folds.every((fold) => fold.open);
    toggleAll.textContent = allOpen ? 'Свернуть все' : 'Развернуть все';
    toggleAll.setAttribute('aria-expanded', allOpen ? 'true' : 'false');
  };
  toggleAll.addEventListener('click', () => {
    const next = !folds.every((fold) => fold.open);
    for (const fold of folds) fold.open = next;
    updateToggleLabel();
  });
  for (const fold of folds) fold.addEventListener('toggle', updateToggleLabel);
  const controls = h('div', 'result-fold-controls');
  controls.append(h('span', 'result-fold-controls__hint', 'Подробности сценария — по разделам'), toggleAll);
  fragment.append(controls, ...folds);

  result.replaceChildren(fragment);

  if (typeof window.matchMedia === 'function' && window.matchMedia('print').matches) {
    for (const fold of folds) fold.open = true;
  }
}

let printOpenedFolds = [];

function expandFoldsForPrint() {
  printOpenedFolds = [...result.querySelectorAll('.result-fold')].filter((fold) => !fold.open);
  for (const fold of printOpenedFolds) fold.open = true;
}

function restoreFoldsAfterPrint() {
  for (const fold of printOpenedFolds) fold.open = false;
  printOpenedFolds = [];
}

window.addEventListener('beforeprint', expandFoldsForPrint);
window.addEventListener('afterprint', restoreFoldsAfterPrint);

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.classList.remove('is-visible');
  }, 2800);
}

function validateTextInputs() {
  let firstInvalid = null;
  const checked = [
    ['subject', fields.subject],
    ['topic', fields.topic],
  ];
  if (fields.quality.value === 'custom') {
    checked.push(['customQuality', fields.customQuality]);
  }

  for (const [key, input] of checked) {
    input.setCustomValidity('');
    const value = input.value.trim();
    if (!value) {
      input.setCustomValidity(`Заполните поле «${FIELD_LABELS[key]}» — оно не может состоять из одних пробелов.`);
      if (!firstInvalid) firstInvalid = input;
    } else if (key === 'customQuality' && value.length > LIMITS.customQuality) {
      input.setCustomValidity(`Поле «${FIELD_LABELS[key]}» не должно превышать ${LIMITS.customQuality} символов.`);
      if (!firstInvalid) firstInvalid = input;
    }
  }

  if (firstInvalid) {
    firstInvalid.reportValidity();
    firstInvalid.focus();
    return false;
  }
  return true;
}

function generateTask({ focusResult = false } = {}) {
  let task;
  try {
    task = buildTask(readFormValues());
  } catch (error) {
    if (error instanceof TaskValidationError) {
      const field = fields[error.field];
      if (field) {
        field.setCustomValidity(error.message);
        field.reportValidity();
        field.focus();
      } else {
        showToast(error.message);
      }
      return;
    }
    console.error(error);
    showToast('Не удалось собрать задание. Обновите страницу и попробуйте снова.');
    return;
  }

  currentTask = task;
  renderResult(task);
  promptEl.textContent = task.refinementPrompt;
  saveDraft(readFormValues());

  if (focusResult) {
    resultTitle.focus({ preventScroll: true });
    if (window.matchMedia('(max-width: 960px)').matches) {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      resultSection.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    }
    showToast('Сценарий обновлён');
  }
}

function openCopyDialog(text) {
  copyDialogText.value = text;
  if (typeof copyDialog.showModal === 'function') {
    if (!copyDialog.open) copyDialog.showModal();
  } else {
    copyDialog.setAttribute('open', '');
  }
  copyDialogText.focus();
  copyDialogText.select();
}

function closeCopyDialog() {
  if (typeof copyDialog.close === 'function') {
    if (copyDialog.open) copyDialog.close();
  } else {
    copyDialog.removeAttribute('open');
  }
}

async function copyToClipboard(text, successMessage) {
  try {
    if (!navigator.clipboard || !window.isSecureContext) {
      throw new Error('Clipboard API недоступна');
    }
    await navigator.clipboard.writeText(text);
    showToast(successMessage);
    return true;
  } catch {
    // Пробуем запасной способ через выделение текста.
  }

  const helper = document.createElement('textarea');
  helper.value = text;
  helper.setAttribute('readonly', '');
  helper.setAttribute('aria-hidden', 'true');
  helper.style.position = 'fixed';
  helper.style.top = '0';
  helper.style.left = '-9999px';
  document.body.append(helper);
  helper.focus({ preventScroll: true });
  helper.select();
  helper.setSelectionRange(0, text.length);
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  helper.remove();

  if (copied) {
    showToast(successMessage);
    return true;
  }
  openCopyDialog(text);
  return false;
}

function ensureTask() {
  if (!currentTask) generateTask();
  return currentTask;
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!validateTextInputs()) return;
  generateTask({ focusResult: true });
});

for (const key of ['subject', 'topic']) {
  fields[key].addEventListener('input', () => fields[key].setCustomValidity(''));
}

fields.customQuality.addEventListener('input', () => {
  fields.customQuality.setCustomValidity('');
  updateQualityUI();
});

fields.level.addEventListener('change', () => {
  fields.level.setCustomValidity('');
  updateInfoPanel();
});

fields.type.addEventListener('change', () => {
  fields.type.setCustomValidity('');
  updateInfoPanel();
});

fields.quality.addEventListener('change', () => {
  fields.quality.setCustomValidity('');
  updateQualityUI();
});

// Черновик сохраняется при любом изменении, чтобы переход на страницу справочника
// и обратно не терял введённые значения.
form.addEventListener('input', () => saveDraft(readFormValues()));
form.addEventListener('change', () => saveDraft(readFormValues()));

fields.aiSupport.addEventListener('change', updateDistributionPreview);

resetButton.addEventListener('click', () => {
  setFormValues({ ...DEFAULTS });
  clearDraft();
  updateInfoPanel();
  generateTask();
  showToast('Поля сброшены к значениям по умолчанию');
});

copyButton.addEventListener('click', () => {
  const task = ensureTask();
  if (task) copyToClipboard(task.scenarioText, 'Задание скопировано');
});

wireCopyButton(copyRefinementButton, {
  label: 'Копировать промпт для дальнейшей разработки',
  getText: () => currentTask?.refinementPrompt ?? promptEl.textContent,
  successMessage: 'Промпт для дальнейшей разработки скопирован',
});

saveButton.addEventListener('click', () => {
  const task = ensureTask();
  if (!task) return;
  const blob = new Blob([task.packageText], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = task.fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  showToast('Файл TXT сохраняется');
});

copyDialogSelect.addEventListener('click', () => {
  copyDialogText.focus();
  copyDialogText.select();
});

copyDialogClose.addEventListener('click', closeCopyDialog);

copyDialog.addEventListener('click', (event) => {
  if (event.target === copyDialog) closeCopyDialog();
});

function init() {
  buildLevelMap();
  fillSelect(fields.level, LEVELS);
  fillGroupedSelect(fields.type, TYPE_GROUPS, TYPES, (item) => item.group, (item) => `${item.code} ${item.label}`);
  fillGroupedSelect(fields.quality, QUALITY_GROUPS, QUALITIES, (item) => item.group, (item) => item.label);
  const customGroup = document.createElement('optgroup');
  customGroup.label = 'Свой вариант';
  customGroup.append(new Option('Свой вариант…', 'custom'));
  fields.quality.append(customGroup);
  fillSelect(fields.aiSupport, AI_SUPPORT_MODES);
  fillSelect(fields.duration, DURATIONS);
  fillSelect(fields.format, FORMATS);
  buildMatrix();

  setFormValues(loadDraft());
  updateInfoPanel();
  generateTask();

  // Кнопка доступна с клавиатуры и не зависит от порядка инициализации.
  generateButton.disabled = false;
}

init();
