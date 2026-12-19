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

const DRAFT_KEY = 'bloom-designer-draft-v2-old-1-1';
const LEGACY_DRAFT_KEY = 'bloom-designer-draft-v1-old-1-1';
const FIELD_LABELS = {
  subject: 'Дисциплина',
  topic: 'Тема',
  level: 'Уровень по Блуму',
  type: 'Тип задания',
  quality: 'Развиваемое качество',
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
const copyPromptButton = $('copyPrompt');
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

function labeledLine(label, value, tag = 'p') {
  const line = h(tag);
  line.append(h('strong', '', `${label}: `), document.createTextNode(value));
  return line;
}

function makeSection(title, children) {
  const section = h('section', 'result-section');
  section.append(h('h3', '', title), ...children);
  return section;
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
    // Приватный режим или отключённое хранилище — просто не сохраняем черновик.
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
      h('p', 'quality-hint__warning', 'Свой вариант не входит в экспертную матрицу «тип → качества»: проверьте, что задание действительно создаёт условия для его проявления.'),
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
    if (related) warning.textContent += ` Чаще его развивают: ${related}.`;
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
        const button = h('button', 'matrix-cell', meta.symbol);
        button.type = 'button';
        button.dataset.type = type.id;
        button.dataset.level = level.id;
        button.dataset.status = status;
        button.setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-label', `${type.label}, уровень «${level.label}»: ${meta.label}. ${type.notes[level.id]}`);
        button.title = `${meta.label}: ${type.notes[level.id]}`;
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

  matrixDetail.dataset.status = compatibility.status;
  matrixDetail.replaceChildren();
  const top = h('div', 'matrix-detail__top');
  top.append(
    h('p', 'matrix-detail__pair', `Уровень «${level.label}» × тип «${type.label}»`),
    h('span', 'matrix-detail__badge', `${compatibility.emoji} ${compatibility.label}`),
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
  fitBadge.textContent = compatibility.label;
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
    notice.append(h('p', 'notice__title', `${compatibility.emoji} ${compatibility.label}`));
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
    ['Качество', task.quality.label],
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

  fragment.append(makeSection('Методический паспорт', [passportBox]));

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
  fragment.append(makeSection('Психологическая цель', [
    qualityBox,
    h('p', 'section-note', 'Одно задание создаёт условия для проявления и тренировки качества, но не гарантирует формирование устойчивого личностного качества.'),
  ]));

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
  fragment.append(makeSection('Ход работы', [stepsList]));

  const studentPromptCard = h('div', 'prompt-card');
  studentPromptCard.append(h('pre', 'student-prompt', task.studentPrompt));
  fragment.append(makeSection('Промпт для студента', [
    studentPromptCard,
    h('p', 'section-note', 'Этот текст студент отправляет ИИ в чат-боте. Роль ИИ, психологическая цель, режим помощи и граница ответственности уже включены.'),
  ]));

  fragment.append(makeSection('Что сдаёт студент', [
    h('p', 'result-text', task.deliverable),
  ]));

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
  fragment.append(makeSection('Критерии оценивания', [
    criteriaBox,
    h('p', 'section-note', `Веса критериев адаптированы под уровень «${task.level.label}». Максимум — 100 баллов. Качество «${task.quality.label}» не дублирует баллы: его отслеживают по наблюдаемому признаку и рефлексии.`),
  ]));

  const checkCard = h('div', 'check-card');
  checkCard.append(h('p', '', task.noAiCheck));
  fragment.append(makeSection('Проверка без ИИ', [
    checkCard,
    h('p', 'section-note', 'Короткое задание без чат-бота помогает убедиться, что целевая мыслительная операция освоена самостоятельно.'),
  ]));

  result.replaceChildren(fragment);
}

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
    return;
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
  } else {
    openCopyDialog(text);
  }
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

copyPromptButton.addEventListener('click', () => {
  const task = ensureTask();
  if (task) copyToClipboard(task.refinementPrompt, 'Промпт скопирован');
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
