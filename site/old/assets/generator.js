import {
  LEVELS,
  TYPES,
  DURATIONS,
  FORMATS,
  DEFAULTS,
  LIMITS,
  PHASE_TITLES,
} from './content.js';

export class TaskValidationError extends Error {
  constructor(field, message) {
    super(message);
    this.name = 'TaskValidationError';
    this.field = field;
  }
}

function capitalizeFirst(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

function lowerFirst(text) {
  return text ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

function requireText(value, field, label) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!text) {
    throw new TaskValidationError(field, `Заполните поле «${label}».`);
  }
  if (text.length > LIMITS[field]) {
    throw new TaskValidationError(field, `Поле «${label}» не должно превышать ${LIMITS[field]} символов.`);
  }
  return text;
}

function requireOption(value, collection, field, label) {
  const item = collection.find((option) => option.id === value);
  if (!item) {
    throw new TaskValidationError(field, `Некорректное значение поля «${label}».`);
  }
  return item;
}

function resolveInput(rawInput = {}) {
  const merged = { ...DEFAULTS, ...rawInput };
  return {
    subject: requireText(merged.subject, 'subject', 'Дисциплина'),
    topic: requireText(merged.topic, 'topic', 'Тема'),
    goal: requireText(merged.goal, 'goal', 'Развиваемый навык'),
    level: requireOption(merged.level, LEVELS, 'level', 'Уровень по Блуму'),
    type: requireOption(merged.type, TYPES, 'type', 'Тип задания'),
    duration: requireOption(merged.duration, DURATIONS, 'duration', 'Продолжительность'),
    format: requireOption(merged.format, FORMATS, 'format', 'Формат работы'),
  };
}

export function normalizeInput(rawInput = {}) {
  const { subject, topic, goal, level, type, duration, format } = resolveInput(rawInput);
  return {
    subject,
    topic,
    goal,
    level: level.id,
    type: type.id,
    duration: duration.id,
    format: format.id,
  };
}

export function formatMinutes(value) {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return `${value[0]}–${value[1]} мин`;
  return `${value} мин`;
}

function asItem(value, collection, field, label) {
  if (value && typeof value === 'object' && 'id' in value) return value;
  return requireOption(value, collection, field, label);
}

export function getCompatibility(levelValue, typeValue) {
  const level = asItem(levelValue, LEVELS, 'level', 'Уровень по Блуму');
  const type = asItem(typeValue, TYPES, 'type', 'Тип задания');
  const { recommended, possible, caution } = type.compatibility;

  let status;
  let label;
  let reason;

  if (recommended.includes(level.id)) {
    status = 'recommended';
    label = 'Хорошее сочетание';
    reason = `Тип «${type.label}» хорошо сочетается с уровнем «${level.label}»: ${type.fit}`;
  } else if (possible.includes(level.id)) {
    status = 'possible';
    label = 'Допустимо с оговоркой';
    reason = capitalizeFirst(type.possibleNote);
  } else if (caution.includes(level.id)) {
    status = 'caution';
    label = 'Спорное сочетание';
    const note = type.cautionNotes?.[level.id];
    if (!note) throw new Error(`Нет методического пояснения для сочетания ${type.id} × ${level.id}`);
    reason = capitalizeFirst(note);
  } else {
    throw new Error(`Сочетание ${type.id} × ${level.id} не описано в матрице совместимости`);
  }

  const alternatives = status === 'caution'
    ? TYPES
      .filter((candidate) => candidate.id !== type.id && candidate.compatibility.recommended.includes(level.id))
      .slice(0, 3)
    : [];

  const alternativesText = alternatives.length
    ? `Подходящие типы для уровня «${level.label}»: ${alternatives.map((item) => `«${item.label}»`).join(', ')}.`
    : '';

  return {
    status,
    label,
    reason,
    alternatives: alternatives.map((item) => item.label),
    alternativeIds: alternatives.map((item) => item.id),
    alternativesText,
    message: [reason, alternativesText].filter(Boolean).join(' '),
  };
}

export function getTimeline(durationValue) {
  const duration = asItem(durationValue, DURATIONS, 'duration', 'Продолжительность');
  let totalMin = null;
  let totalMax = null;

  const phases = PHASE_TITLES.map((title, index) => {
    const raw = duration.phases ? duration.phases[index] : null;
    const minutes = raw === null ? null : Array.isArray(raw) ? [...raw] : raw;
    return {
      title,
      minutes,
      timeLabel: minutes === null ? '' : `≈ ${formatMinutes(minutes)}`,
    };
  });

  let summary;
  if (duration.phases) {
    totalMin = duration.phases.reduce((sum, value) => sum + (Array.isArray(value) ? value[0] : value), 0);
    totalMax = duration.phases.reduce((sum, value) => sum + (Array.isArray(value) ? value[1] : value), 0);
    summary = totalMin === totalMax ? `≈ ${totalMin} мин` : `≈ ${totalMin}–${totalMax} мин`;
  } else {
    summary = 'до следующего занятия, темп индивидуальный';
  }

  return {
    durationId: duration.id,
    label: duration.label,
    scope: duration.scope,
    phases,
    totalMin,
    totalMax,
    summary,
  };
}

function interpolate(template, values) {
  return template
    .replaceAll('{topic}', values.topic)
    .replaceAll('{goal}', values.goal);
}

function buildOutcome({ subject, topic, goal, level }) {
  return `Студент сможет ${level.outcome} на материале темы «${topic}» (дисциплина «${subject}»), развивая навык «${goal}».`;
}

function buildStudentPrompt({ subject, topic, goal, level, type }) {
  return [
    `Дисциплина: «${subject}». Тема: «${topic}». Развиваемый навык: «${goal}».`,
    `Уровень по Блуму: «${level.label}» — студент должен ${level.outcome}.`,
    '',
    type.aiPrompt,
    level.promptFocus,
    'Работай по шагам и не выполняй целевую мыслительную операцию за меня: не давай готовый ответ до моей попытки.',
  ].join('\n');
}

function buildDeliverable({ level, type, format }) {
  return `${type.deliverable} Доказательство уровня «${level.label}»: ${level.productHint}. Формат работы: ${format.deliverableNote}`;
}

function buildSteps({ level, type, format, timeline }) {
  const texts = [
    `${type.prep} ${level.prepHint}${format.id === 'individual' ? '' : ' Распределите роли с учётом формата работы.'}`,
    `Отправьте ИИ промпт из раздела «Промпт для студента» и работайте в диалоге по его правилам. ${type.studentAction}`,
    `Подготовьте итог: ${lowerFirst(type.deliverable)} Формат работы: ${format.deliverableNote}`,
    'Выполните задание для проверки без ИИ из отдельного раздела и кратко зафиксируйте, какие ошибки или пробелы оно выявило.',
  ];

  return timeline.phases.map((phase, index) => ({
    title: phase.title,
    text: texts[index],
    minutes: phase.minutes,
    timeLabel: phase.timeLabel,
  }));
}

function buildCriteria(level) {
  return level.criteria.map((criterion) => ({ ...criterion }));
}

function composeScenarioText(task) {
  const {
    subject, topic, goal, level, type, duration, format,
    compatibility, outcome, timeline, steps, studentPrompt,
    deliverable, criteria, noAiCheck,
  } = task;

  const lines = [];
  lines.push('AI TASK DESIGNER — СЦЕНАРИЙ УЧЕБНОГО ЗАДАНИЯ', '');
  lines.push('ПАРАМЕТРЫ');
  lines.push(`Дисциплина: ${subject}`);
  lines.push(`Тема: ${topic}`);
  lines.push(`Развиваемый навык: ${goal}`);
  lines.push(`Уровень по Блуму: ${level.label} — ${level.description}`);
  lines.push(`Тип задания: ${type.label} — ${type.description}`);
  lines.push(`Продолжительность: ${duration.label}`);
  lines.push(`Формат работы: ${format.label}`);
  lines.push(`Совместимость: ${compatibility.label}. ${compatibility.message}`);
  lines.push('');

  lines.push('ПЛАНИРУЕМЫЙ РЕЗУЛЬТАТ');
  lines.push(outcome);
  lines.push(`Глаголы уровня: ${level.verbs}.`);
  lines.push(`Организация работы: ${format.roles}`);
  lines.push(`Объём и время: ${timeline.scope}; ${timeline.summary}.`);
  lines.push('');

  lines.push('ХОД РАБОТЫ');
  steps.forEach((step, index) => {
    lines.push(`${index + 1}. ${step.title}${step.timeLabel ? ` (${step.timeLabel})` : ''}`);
    lines.push(`   ${step.text}`);
    lines.push('');
  });

  lines.push('ПРОМПТ ДЛЯ СТУДЕНТА');
  lines.push(studentPrompt);
  lines.push('');

  lines.push('ЧТО СДАЁТ СТУДЕНТ');
  lines.push(deliverable);
  lines.push('');

  lines.push('КРИТЕРИИ ОЦЕНИВАНИЯ (100 БАЛЛОВ)');
  criteria.forEach((criterion, index) => {
    lines.push(`${index + 1}. ${criterion.title} — ${criterion.weight} баллов`);
    lines.push(`   ${criterion.descriptor}`);
  });
  lines.push('ИТОГО: 100 баллов');
  lines.push('');

  lines.push('ПРОВЕРКА БЕЗ ИИ');
  lines.push(noAiCheck);

  return lines.join('\n').trim();
}

function composeRefinementPrompt(task) {
  const { subject, topic, goal, level, type, duration, format, compatibility, scenarioText } = task;
  const blocks = [];

  blocks.push('Ты — эксперт по педагогическому дизайну. Конкретизируй приведённое ниже задание для реального занятия.');
  blocks.push('');
  blocks.push('Проверь:');
  blocks.push(`1. Соответствует ли задание уровню по Блуму «${level.label}» (${lowerFirst(level.description)}) и развиваемому навыку «${goal}». При несоответствии предложи исправление.`);
  blocks.push('2. Понятно ли, какую мыслительную операцию студент выполняет самостоятельно, а какую работу берёт на себя ИИ.');
  blocks.push('');
  blocks.push('Дай:');
  blocks.push(`— предметный пример по дисциплине «${subject}» и теме «${topic}»;`);
  blocks.push('— точные инструкции для студента: что сделать до, во время и после работы с ИИ;');
  blocks.push(`— реалистичный тайминг для продолжительности «${duration.label}» в формате «${format.label}»;`);
  blocks.push('— измеримые критерии оценивания, согласованные с уровнем Блума.');
  blocks.push('');
  blocks.push('Ограничения:');
  blocks.push('— ИИ не выполняет целевую мыслительную операцию за студента;');
  blocks.push('— не выдумывай факты и источники;');
  blocks.push('— не используй персональные данные студентов.');

  if (compatibility.status === 'caution') {
    blocks.push('');
    blocks.push('Важно: сочетание типа задания и уровня Блума помечено как спорное. Сначала предложи два варианта: (а) скорректировать формулировку задания под выбранный уровень; (б) заменить тип задания на более подходящий. Кратко обоснуй выбор.');
  }

  blocks.push('');
  blocks.push('Исходное задание:');
  blocks.push('--- НАЧАЛО СЦЕНАРИЯ ---');
  blocks.push(scenarioText);
  blocks.push('--- КОНЕЦ СЦЕНАРИЯ ---');

  return blocks.join('\n');
}

function slugify(value) {
  return String(value)
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/[^a-zа-я0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '');
}

function buildFileName(subject, topic, levelLabel) {
  const parts = ['bloom-zadanie', slugify(subject), slugify(topic), slugify(levelLabel)].filter(Boolean);
  let name = parts.join('-').slice(0, 90).replace(/-+$/g, '');
  if (!name || name === 'bloom-zadanie') name = 'bloom-zadanie';
  return `${name}.txt`;
}

export function buildTask(rawInput = {}) {
  const { subject, topic, goal, level, type, duration, format } = resolveInput(rawInput);

  const compatibility = getCompatibility(level, type);
  const timeline = getTimeline(duration);
  const criteria = buildCriteria(level);
  const outcome = buildOutcome({ subject, topic, goal, level });
  const steps = buildSteps({ level, type, format, timeline });
  const studentPrompt = buildStudentPrompt({ subject, topic, goal, level, type });
  const deliverable = buildDeliverable({ level, type, format });
  const noAiCheck = interpolate(level.noAiTask, { topic, goal });

  const task = {
    subject,
    topic,
    goal,
    level: { id: level.id, label: level.label, description: level.description, verbs: level.verbs, productHint: level.productHint },
    type: { id: type.id, label: type.label, description: type.description },
    duration: { id: duration.id, label: duration.label, scope: duration.scope },
    format: { id: format.id, label: format.label, roles: format.roles, deliverableNote: format.deliverableNote },
    compatibility,
    outcome,
    timeline,
    steps,
    studentPrompt,
    deliverable,
    criteria,
    noAiCheck,
  };

  const scenarioText = composeScenarioText(task);
  const refinementPrompt = composeRefinementPrompt({ ...task, scenarioText });
  const packageText = [
    scenarioText,
    '',
    '='.repeat(60),
    'ПРОМПТ ДЛЯ ДАЛЬНЕЙШЕЙ РАЗРАБОТКИ В ЧАТ-БОТЕ',
    '='.repeat(60),
    '',
    refinementPrompt,
    '',
  ].join('\n');

  return {
    ...task,
    scenarioText,
    refinementPrompt,
    packageText,
    totalWeight: criteria.reduce((sum, criterion) => sum + criterion.weight, 0),
    fileName: buildFileName(subject, topic, level.label),
  };
}
