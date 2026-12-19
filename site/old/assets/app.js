import { LEVELS, TYPES, DURATIONS, FORMATS, DEFAULTS } from './content.js';
import { buildTask, normalizeInput, getCompatibility, TaskValidationError } from './generator.js';

const DRAFT_KEY = 'bloom-designer-draft-v1-old-1-0';
const TEXT_FIELDS = ['subject', 'topic', 'goal'];
const FIELD_LABELS = {
  subject: 'Дисциплина',
  topic: 'Тема',
  goal: 'Развиваемый навык',
  level: 'Уровень по Блуму',
  type: 'Тип задания',
  duration: 'Продолжительность',
  format: 'Формат работы',
};

const $ = (id) => document.getElementById(id);

const form = $('form');
const fields = {
  subject: $('subject'),
  topic: $('topic'),
  goal: $('goal'),
  level: $('level'),
  type: $('type'),
  duration: $('duration'),
  format: $('format'),
};
const levelNote = $('levelNote');
const typeInfo = $('typeInfo');
const fitBadge = $('fitBadge');
const typeDescription = $('typeDescription');
const fitMessage = $('fitMessage');
const fitAlternatives = $('fitAlternatives');
const levelMap = $('levelMap');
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

function fillSelect(select, items) {
  const fragment = document.createDocumentFragment();
  for (const item of items) {
    fragment.append(new Option(item.label, item.id));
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
  for (const key of TEXT_FIELDS) {
    fields[key].value = values[key];
    fields[key].setCustomValidity('');
  }
  for (const key of ['level', 'type', 'duration', 'format']) {
    fields[key].value = values[key];
    fields[key].setCustomValidity('');
  }
}

function readFormValues() {
  return {
    subject: fields.subject.value,
    topic: fields.topic.value,
    goal: fields.goal.value,
    level: fields.level.value,
    type: fields.type.value,
    duration: fields.duration.value,
    format: fields.format.value,
  };
}

function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw);
    return normalizeInput({ ...DEFAULTS, ...parsed });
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
  } catch {
    // Хранилище недоступно — сбрасывать нечего.
  }
}

function updateInfoPanel() {
  const level = LEVELS.find((item) => item.id === fields.level.value) ?? LEVELS[0];
  const type = TYPES.find((item) => item.id === fields.type.value) ?? TYPES[0];
  const compatibility = getCompatibility(level.id, type.id);

  levelNote.textContent = `${level.description} Глаголы: ${level.verbs}.`;
  typeInfo.dataset.status = compatibility.status;
  fitBadge.textContent = compatibility.label;
  typeDescription.textContent = type.description;
  fitMessage.textContent = compatibility.reason;

  if (compatibility.alternativesText) {
    fitAlternatives.textContent = compatibility.alternativesText;
    fitAlternatives.hidden = false;
  } else {
    fitAlternatives.textContent = '';
    fitAlternatives.hidden = true;
  }

  updateLevelMap(level.id);
}

function h(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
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

function renderResult(task) {
  const fragment = document.createDocumentFragment();
  const compatibility = task.compatibility;

  if (compatibility.status !== 'recommended') {
    const notice = h('div', `notice notice--${compatibility.status}`);
    notice.append(h('p', 'notice__title', compatibility.label));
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
    h('p', 'section-note', 'Этот текст студент отправляет ИИ в чат-боте. Правила диалога и запрет выполнять работу за студента уже включены.'),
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
    h('p', 'section-note', `Веса критериев адаптированы под уровень «${task.level.label}». Максимум — 100 баллов.`),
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
  for (const key of TEXT_FIELDS) {
    const input = fields[key];
    input.setCustomValidity('');
    if (!input.value.trim()) {
      input.setCustomValidity(`Заполните поле «${FIELD_LABELS[key]}» — оно не может состоять из одних пробелов.`);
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

for (const key of TEXT_FIELDS) {
  fields[key].addEventListener('input', () => fields[key].setCustomValidity(''));
}

fields.level.addEventListener('change', updateInfoPanel);
fields.type.addEventListener('change', updateInfoPanel);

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
  fillSelect(fields.type, TYPES);
  fillSelect(fields.duration, DURATIONS);
  fillSelect(fields.format, FORMATS);

  setFormValues(loadDraft());
  updateInfoPanel();
  generateTask();

  // Кнопка доступна с клавиатуры и не зависит от порядка инициализации.
  generateButton.disabled = false;
}

init();
