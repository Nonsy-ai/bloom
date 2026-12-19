import {
  LEVELS,
  TYPES,
  TYPE_GROUPS,
  QUALITIES,
  QUALITY_GROUPS,
  AI_SUPPORT_MODES,
  DURATIONS,
  FORMATS,
  DEFAULTS,
  LIMITS,
  PHASE_TITLES,
  STATUS_META,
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

function asItem(value, collection, field, label) {
  if (value && typeof value === 'object' && 'id' in value) return value;
  return requireOption(value, collection, field, label);
}

function resolveQuality(rawQuality, rawCustomQuality) {
  if (rawQuality === 'custom') {
    const label = requireText(rawCustomQuality, 'customQuality', 'Свой вариант качества');
    return {
      id: 'custom',
      group: 'custom',
      label,
      definition: 'Качество сформулировано преподавателем как собственная психологическая цель задания.',
      manifestation: 'Студент демонстрирует качество в действии и отдельно описывает его проявление в рефлексии.',
      custom: true,
    };
  }
  const quality = requireOption(rawQuality, QUALITIES, 'quality', 'Развиваемое качество');
  return { ...quality, custom: false };
}

function resolveInput(rawInput = {}) {
  const merged = { ...DEFAULTS, ...rawInput };
  const quality = resolveQuality(merged.quality, merged.customQuality);
  const customQuality = quality.custom
    ? quality.label
    : String(merged.customQuality ?? '').replace(/\s+/g, ' ').trim();

  return {
    subject: requireText(merged.subject, 'subject', 'Дисциплина'),
    topic: requireText(merged.topic, 'topic', 'Тема'),
    quality,
    customQuality,
    level: requireOption(merged.level, LEVELS, 'level', 'Уровень по Блуму'),
    type: requireOption(merged.type, TYPES, 'type', 'Тип задания'),
    aiSupport: requireOption(merged.aiSupport, AI_SUPPORT_MODES, 'aiSupport', 'Доля помощи ИИ'),
    duration: requireOption(merged.duration, DURATIONS, 'duration', 'Продолжительность'),
    format: requireOption(merged.format, FORMATS, 'format', 'Формат работы'),
  };
}

export function normalizeInput(rawInput = {}) {
  const { subject, topic, quality, customQuality, level, type, aiSupport, duration, format } = resolveInput(rawInput);
  return {
    subject,
    topic,
    level: level.id,
    type: type.id,
    quality: quality.id,
    customQuality,
    aiSupport: aiSupport.id,
    duration: duration.id,
    format: format.id,
  };
}

export function formatMinutes(value) {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return `${value[0]}–${value[1]} мин`;
  return `${value} мин`;
}

export function getCompatibility(levelValue, typeValue) {
  const level = asItem(levelValue, LEVELS, 'level', 'Уровень по Блуму');
  const type = asItem(typeValue, TYPES, 'type', 'Тип задания');
  const status = type.compatibility[level.id];

  if (!status || !STATUS_META[status]) {
    throw new Error(`Сочетание ${type.id} × ${level.id} не описано в матрице совместимости`);
  }

  const meta = STATUS_META[status];
  const note = type.notes?.[level.id];
  if (!note) throw new Error(`Нет методического пояснения для сочетания ${type.id} × ${level.id}`);
  const reason = capitalizeFirst(note);

  const alternatives = status === 'caution'
    ? TYPES
      .filter((candidate) => candidate.id !== type.id && candidate.compatibility[level.id] === 'recommended')
      .slice(0, 3)
    : [];

  const alternativesText = alternatives.length
    ? `Подходящие типы для уровня «${level.label}»: ${alternatives.map((item) => `«${item.label}»`).join(', ')}.`
    : '';

  return {
    status,
    symbol: meta.symbol,
    emoji: meta.emoji,
    label: meta.label,
    shortLabel: meta.shortLabel,
    description: meta.description,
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

export function getSupportMode(modeValue) {
  return asItem(modeValue, AI_SUPPORT_MODES, 'aiSupport', 'Доля помощи ИИ');
}

export function getDistribution(typeValue, modeValue) {
  const type = asItem(typeValue, TYPES, 'type', 'Тип задания');
  const mode = asItem(modeValue, AI_SUPPORT_MODES, 'aiSupport', 'Доля помощи ИИ');
  return buildDistribution(type, mode);
}

export function migrateLegacyDraft(legacy = {}) {
  const raw = { ...DEFAULTS };
  for (const field of ['subject', 'topic', 'level', 'type', 'quality', 'customQuality', 'aiSupport', 'duration', 'format']) {
    if (legacy[field] !== undefined && legacy[field] !== null && legacy[field] !== '') {
      raw[field] = legacy[field];
    }
  }
  if (legacy.goal !== undefined && legacy.goal !== null) {
    const goal = String(legacy.goal).replace(/\s+/g, ' ').trim();
    const matched = QUALITIES.find((item) => item.label.toLowerCase() === goal.toLowerCase());
    if (matched) {
      raw.quality = matched.id;
      raw.customQuality = '';
    } else if (goal) {
      raw.quality = 'custom';
      raw.customQuality = goal.slice(0, LIMITS.customQuality).trim();
    }
  }
  return normalizeInput(raw);
}

export function getTypeGroup(typeValue) {
  const type = asItem(typeValue, TYPES, 'type', 'Тип задания');
  return TYPE_GROUPS.find((group) => group.id === type.group) ?? null;
}

export function getQualityGroup(qualityValue) {
  const quality = asItem(qualityValue, QUALITIES, 'quality', 'Развиваемое качество');
  return QUALITY_GROUPS.find((group) => group.id === quality.group) ?? null;
}

function buildDistribution(type, mode) {
  const core = type.studentCore.replace(/^самостоятельно\s+/i, '');
  let ai;
  let student;

  if (mode.id === 'minimal') {
    ai = 'Отвечает только на прямые вопросы, даёт короткие подсказки и проверяет попытку после того, как студент её предъявил.';
    student = `Сначала самостоятельно ${core}, затем при необходимости обращается к ИИ за короткой подсказкой или проверкой уже сделанного.`;
  } else if (mode.id === 'active') {
    ai = `${type.aiDoes} Дополнительно предлагает варианты, материалы, вопросы и расширенную обратную связь.`;
    student = `${type.studentDoes} Отбирает, проверяет и перерабатывает предложенное ИИ, обосновывает итог и сохраняет авторство.`;
  } else {
    ai = type.aiDoes;
    student = type.studentDoes;
  }

  return { ai, student };
}

function buildQualityProfile(quality, type) {
  const group = quality.custom ? null : QUALITY_GROUPS.find((item) => item.id === quality.group) ?? null;
  const relatedTypes = TYPES
    .filter((candidate) => candidate.qualities.includes(quality.id))
    .map((candidate) => candidate.label);
  const primary = !quality.custom && type.qualities.includes(quality.id);

  let reason;
  let warning = '';

  if (quality.custom) {
    reason = `Качество «${quality.label}» сформулировано преподавателем. Тип «${type.label}» создаёт условия для его проявления, если инструкция, критерии и рефлексия явно направлены на это качество.`;
    warning = 'Качество задано своим вариантом и не входит в экспертную матрицу «тип → качества». Проверьте, что задание действительно создаёт условия для его проявления.';
  } else if (primary) {
    reason = `Тип «${type.label}» входит в число заданий, которые создают условия для проявления качества «${quality.label}»: ${lowerFirst(quality.manifestation)}`;
  } else {
    reason = `Качество «${quality.label}» не входит в основные для типа «${type.label}». Задание может создать для него отдельные условия, но потребуется явный акцент в инструкции, критериях и рефлексии.`;
    warning = relatedTypes.length
      ? `Чаще это качество развивают другие типы: ${relatedTypes.slice(0, 4).map((label) => `«${label}»`).join(', ')}.`
      : 'В экспертной матрице это качество не закреплено ни за одним типом задания.';
  }

  return {
    id: quality.id,
    label: quality.label,
    custom: Boolean(quality.custom),
    groupId: quality.custom ? 'custom' : quality.group,
    groupLabel: group ? group.label : 'Свой вариант',
    definition: quality.definition,
    manifestation: quality.manifestation,
    reviewNote: quality.custom ? '' : quality.reviewNote ?? '',
    primary,
    reason,
    warning,
    relatedTypes,
  };
}

function buildPassport({ level, type, qualityProfile, mode, distribution, compatibility }) {
  const group = TYPE_GROUPS.find((item) => item.id === type.group);
  const dimensions = [
    {
      id: 'cognitive',
      title: 'Когнитивная цель',
      question: 'Что студент должен делать интеллектуально?',
      value: level.label,
      note: level.description,
    },
    {
      id: 'activity',
      title: 'Тип деятельности',
      question: 'Каким способом он будет учиться?',
      value: `${type.label} · ${group ? group.label : type.group}`,
      note: type.description,
    },
    {
      id: 'psychological',
      title: 'Психологическая цель',
      question: 'Какое качество или компетенцию мы развиваем?',
      value: qualityProfile.label,
      note: qualityProfile.custom
        ? 'Свой вариант преподавателя'
        : `${qualityProfile.groupLabel}: ${lowerFirst(qualityProfile.definition)}`,
    },
    {
      id: 'distribution',
      title: 'Распределение деятельности',
      question: 'Что делает ИИ, а что студент?',
      value: `${type.role.title} · ${mode.label}`,
      note: `ИИ: ${lowerFirst(distribution.ai)} Студент: ${lowerFirst(distribution.student)}`,
    },
  ];

  const summary = [
    `Когнитивная цель — уровень «${level.label}»: студент должен ${level.outcome}.`,
    `Тип деятельности — «${type.label}» (${group ? group.label.toLowerCase() : type.group}), где ИИ выступает в роли «${type.role.title}»: ${lowerFirst(type.role.function)}`,
    `Режим помощи — «${mode.label}»: ${lowerFirst(mode.passportNote)}`,
    `Психологическая цель — создание условий для проявления качества «${qualityProfile.label}»: ${lowerFirst(qualityProfile.reason)}`,
  ].join(' ');

  const risk = compatibility.status === 'recommended'
    ? ''
    : `Для сочетания «${level.label}» × «${type.label}» статус — «${compatibility.label.toLowerCase()}». ${compatibility.reason}`;

  return {
    dimensions,
    summary,
    risk,
    role: type.role.title,
    groupLabel: group ? group.label : type.group,
  };
}

function interpolate(template, values) {
  return template
    .replaceAll('{topic}', values.topic)
    .replaceAll('{quality}', values.quality);
}

function buildOutcome({ subject, topic, level, quality }) {
  return `Студент сможет ${level.outcome} на материале темы «${topic}» (дисциплина «${subject}»). Задание создаёт условия для проявления качества «${quality.label}», но не гарантирует его формирование.`;
}

function buildStudentPrompt({ subject, topic, quality, level, type, mode, distribution }) {
  return [
    `Дисциплина: «${subject}». Тема: «${topic}».`,
    `Когнитивная цель (уровень по Блуму): «${level.label}» — студент должен ${level.outcome}.`,
    `Тип деятельности: «${type.label}». Роль ИИ: «${type.role.title}» — ${lowerFirst(type.role.function)}`,
    `Психологическая цель: создать условия для проявления качества «${quality.label}». Одно задание не гарантирует формирование устойчивого качества.`,
    `Доля помощи ИИ: «${mode.label}».`,
    '',
    type.aiPrompt,
    level.promptFocus,
    mode.promptDirective,
    '',
    `Граница ответственности: ИИ — ${lowerFirst(distribution.ai)} Студент — ${lowerFirst(distribution.student)}`,
    'Работай по шагам. Если я прошу готовый ответ, напомни о границе ответственности и предложи подсказку или следующий вопрос.',
  ].join('\n');
}

function buildDeliverable({ level, type, format, quality }) {
  return `${type.deliverable} Доказательство уровня «${level.label}»: ${level.productHint}. Формат работы: ${format.deliverableNote} В рефлексии отметьте, как проявилось качество «${quality.label}».`;
}

function buildSteps({ level, type, quality, format, mode, timeline }) {
  const texts = [
    `${type.prep} ${level.prepHint}${format.id === 'individual' ? '' : ' Распределите роли с учётом формата работы.'} Сформулируйте, как в работе может проявиться качество «${quality.label}».`,
    `Отправьте ИИ промпт из раздела «Промпт для студента» и работайте в диалоге по его правилам. ${type.studentAction} Режим помощи: ${mode.label.toLowerCase()}.`,
    `Подготовьте итог: ${lowerFirst(type.deliverable)} Формат работы: ${format.deliverableNote}`,
    `Выполните задание для проверки без ИИ из отдельного раздела, зафиксируйте выявленные ошибки или пробелы и опишите, как в работе проявилось качество «${quality.label}».`,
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
    subject, topic, quality, level, type, aiSupport, duration, format,
    compatibility, passport, distribution, outcome, timeline, steps,
    studentPrompt, deliverable, criteria, noAiCheck,
  } = task;

  const lines = [];
  lines.push('AI TASK DESIGNER — СЦЕНАРИЙ УЧЕБНОГО ЗАДАНИЯ', '');
  lines.push('ПАРАМЕТРЫ');
  lines.push(`Дисциплина: ${subject}`);
  lines.push(`Тема: ${topic}`);
  lines.push(`Когнитивная цель (уровень по Блуму): ${level.label} — ${level.description}`);
  lines.push(`Тип деятельности: ${type.label} (группа «${type.groupLabel}») — ${type.description}`);
  lines.push(`Роль ИИ: ${type.role.title} — ${type.role.function}`);
  lines.push(`Психологическая цель (развиваемое качество): ${quality.label}`);
  lines.push(`Доля помощи ИИ: ${aiSupport.label}`);
  lines.push(`Продолжительность: ${duration.label}`);
  lines.push(`Формат работы: ${format.label}`);
  lines.push(`Совместимость: ${compatibility.label}. ${compatibility.message}`);
  lines.push('');

  lines.push('МЕТОДИЧЕСКИЙ ПАСПОРТ');
  passport.dimensions.forEach((dimension, index) => {
    lines.push(`${index + 1}. ${dimension.title} — ${dimension.value}`);
    lines.push(`   Вопрос: ${dimension.question}`);
    lines.push(`   ${capitalizeFirst(dimension.note)}`);
  });
  lines.push(`Связное объяснение: ${passport.summary}`);
  lines.push(`Режим помощи ИИ: ${aiSupport.label} — ${aiSupport.passportNote}`);
  if (passport.risk) lines.push(`Риск сочетания: ${passport.risk}`);
  lines.push(`ИИ делает: ${distribution.ai}`);
  lines.push(`Студент делает: ${distribution.student}`);
  lines.push('');

  lines.push('ПСИХОЛОГИЧЕСКАЯ ЦЕЛЬ');
  lines.push(`Качество: ${quality.label}`);
  lines.push(`Группа качеств: ${quality.groupLabel}`);
  lines.push(`Определение: ${quality.definition}`);
  lines.push(`Наблюдаемый признак проявления: ${quality.manifestation}`);
  lines.push(`Связь с типом задания: ${quality.reason}`);
  if (quality.warning) lines.push(`Ограничение: ${quality.warning}`);
  if (quality.reviewNote) lines.push(`Примечание к словарю: ${quality.reviewNote}`);
  lines.push('Оговорка: одно задание создаёт условия для проявления качества и тренировки, но не гарантирует формирование устойчивого личностного качества.');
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
  lines.push(`Как отслеживать качество: «${quality.label}» не дублирует баллы критериев. Ориентируйтесь на наблюдаемый признак (${lowerFirst(quality.manifestation)}) и на рефлексию студента.`);
  lines.push('');

  lines.push('ПРОВЕРКА БЕЗ ИИ');
  lines.push(noAiCheck);

  return lines.join('\n').trim();
}

function composeRefinementPrompt(task) {
  const { subject, topic, quality, level, type, aiSupport, duration, format, compatibility, scenarioText } = task;
  const blocks = [];

  blocks.push('Ты — эксперт по педагогическому дизайну. Конкретизируй приведённое ниже задание для реального занятия.');
  blocks.push('');
  blocks.push('Проверь:');
  blocks.push(`1. Соответствует ли задание уровню по Блуму «${level.label}» (${lowerFirst(level.description)}) и создаёт ли оно условия для проявления качества «${quality.label}». При несоответствии предложи исправление.`);
  blocks.push(`2. Понятно ли, какую мыслительную операцию студент выполняет самостоятельно, а какую работу берёт на себя ИИ в роли «${type.role.title}» при режиме «${aiSupport.label.toLowerCase()}».`);
  blocks.push(`3. Не подменяет ли помощь ИИ целевую операцию студента и достаточно ли задание для проявления качества «${quality.label}».`);
  blocks.push('');
  blocks.push('Дай:');
  blocks.push(`— предметный пример по дисциплине «${subject}» и теме «${topic}»;`);
  blocks.push('— точные инструкции для студента: что сделать до, во время и после работы с ИИ;');
  blocks.push(`— реалистичный тайминг для продолжительности «${duration.label}» в формате «${format.label}»;`);
  blocks.push('— измеримые критерии оценивания, согласованные с уровнем Блума;');
  blocks.push(`— наблюдаемый признак проявления качества «${quality.label}» и вопрос для рефлексии.`);
  blocks.push('');
  blocks.push('Ограничения:');
  blocks.push('— ИИ не выполняет целевую мыслительную операцию за студента;');
  blocks.push('— одно задание создаёт условия для проявления качества, а не гарантирует его формирование;');
  blocks.push('— не выдумывай факты и источники;');
  blocks.push('— не используй персональные данные студентов.');

  if (compatibility.status === 'caution') {
    blocks.push('');
    blocks.push('Важно: сочетание типа задания и уровня Блума помечено как «не типичная основная цель». Сначала предложи два варианта: (а) скорректировать формулировку задания под выбранный уровень; (б) заменить тип задания на более подходящий. Кратко обоснуй выбор.');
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
  const { subject, topic, quality, level, type, aiSupport, duration, format } = resolveInput(rawInput);

  const mode = getSupportMode(aiSupport);
  const group = TYPE_GROUPS.find((item) => item.id === type.group);
  const compatibility = getCompatibility(level, type);
  const timeline = getTimeline(duration);
  const criteria = buildCriteria(level);
  const qualityProfile = buildQualityProfile(quality, type);
  const distribution = buildDistribution(type, mode);
  const passport = buildPassport({ level, type, qualityProfile, mode, distribution, compatibility });
  const outcome = buildOutcome({ subject, topic, level, quality: qualityProfile });
  const steps = buildSteps({ level, type, quality: qualityProfile, format, mode, timeline });
  const studentPrompt = buildStudentPrompt({ subject, topic, quality: qualityProfile, level, type, mode, distribution });
  const deliverable = buildDeliverable({ level, type, format, quality: qualityProfile });
  const noAiCheck = interpolate(level.noAiTask, { topic, quality: qualityProfile.label });

  const task = {
    subject,
    topic,
    level: {
      id: level.id,
      label: level.label,
      description: level.description,
      verbs: level.verbs,
      productHint: level.productHint,
    },
    type: {
      id: type.id,
      code: type.code,
      label: type.label,
      description: type.description,
      example: type.example,
      group: type.group,
      groupLabel: group ? group.label : type.group,
      role: { ...type.role },
    },
    quality: qualityProfile,
    aiSupport: {
      id: mode.id,
      label: mode.label,
      shortLabel: mode.shortLabel,
      description: mode.description,
      promptDirective: mode.promptDirective,
      passportNote: mode.passportNote,
    },
    distribution,
    passport,
    duration: { id: duration.id, label: duration.label, scope: duration.scope },
    format: {
      id: format.id,
      label: format.label,
      roles: format.roles,
      deliverableNote: format.deliverableNote,
    },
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
