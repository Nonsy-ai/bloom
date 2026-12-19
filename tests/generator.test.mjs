import test from 'node:test';
import assert from 'node:assert/strict';

import {
  APP_VERSION,
  CONTACT_EMAIL,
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
  PHASE_TITLES,
} from '../site/assets/content.js';
import {
  buildTask,
  normalizeInput,
  getCompatibility,
  getTimeline,
  getDistribution,
  migrateLegacyDraft,
  formatMinutes,
  TaskValidationError,
} from '../site/assets/generator.js';

const ALL_STATUSES = new Set(['recommended', 'possible', 'caution']);
const LEVEL_ORDER = ['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'];

// Экспертная матрица из технического задания: 🟢 recommended, 🟡 possible, ⚪ caution.
const EXPECTED_MATRIX = {
  search: ['possible', 'recommended', 'possible', 'recommended', 'recommended', 'caution'],
  dialogue: ['possible', 'recommended', 'possible', 'recommended', 'possible', 'possible'],
  explanatory: ['recommended', 'recommended', 'recommended', 'possible', 'possible', 'possible'],
  verification: ['possible', 'possible', 'possible', 'recommended', 'recommended', 'possible'],
  diagnostic: ['caution', 'possible', 'recommended', 'recommended', 'recommended', 'possible'],
  competitive: ['caution', 'possible', 'possible', 'recommended', 'recommended', 'possible'],
  comparative: ['caution', 'recommended', 'possible', 'recommended', 'recommended', 'possible'],
  adaptive: ['recommended', 'recommended', 'recommended', 'recommended', 'possible', 'possible'],
  simulation: ['caution', 'possible', 'recommended', 'recommended', 'recommended', 'possible'],
  research: ['caution', 'possible', 'recommended', 'recommended', 'recommended', 'recommended'],
  creative: ['caution', 'possible', 'possible', 'possible', 'recommended', 'recommended'],
  design: ['caution', 'possible', 'recommended', 'recommended', 'recommended', 'recommended'],
  collaborative: ['possible', 'recommended', 'recommended', 'recommended', 'recommended', 'recommended'],
  reflective: ['possible', 'recommended', 'possible', 'recommended', 'recommended', 'possible'],
};

const EXPECTED_PRIMARY_QUALITIES = {
  search: ['curiosity', 'information-literacy', 'autonomy'],
  dialogue: ['cognitive-activity', 'depth-of-understanding', 'communication'],
  explanatory: ['clarity-of-thinking', 'metacognition', 'communication'],
  verification: ['critical-thinking', 'intellectual-honesty', 'information-literacy'],
  diagnostic: ['self-criticism', 'openness-to-feedback', 'self-control'],
  competitive: ['argumentation', 'cognitive-flexibility', 'intellectual-courage'],
  comparative: ['balanced-judgment', 'decision-making', 'analytical-thinking'],
  adaptive: ['persistence', 'self-regulation', 'self-efficacy'],
  simulation: ['empathy', 'adaptability', 'problem-solving'],
  research: ['curiosity', 'scientific-thinking', 'tolerance-of-uncertainty'],
  creative: ['imagination', 'originality', 'initiative'],
  design: ['systems-thinking', 'responsibility', 'autonomy'],
  collaborative: ['collaboration', 'communication', 'coordination'],
  reflective: ['self-awareness', 'metacognition', 'intellectual-autonomy'],
};

test('версия, контакт и реестры типов, развиваемых качеств и режимов помощи целостны', () => {
  assert.equal(APP_VERSION, '1.2.3.2');
  assert.equal(CONTACT_EMAIL, 'natpolymat@gmail.com');

  assert.equal(TYPE_GROUPS.length, 5);
  assert.equal(TYPES.length, 14);
  assert.equal(new Set(TYPES.map((type) => type.id)).size, 14);
  assert.equal(new Set(TYPES.map((type) => type.code)).size, 14);
  assert.deepEqual(TYPES.map((type) => type.code), Array.from({ length: 14 }, (_, index) => String(index + 1).padStart(2, '0')));

  const groupIds = new Set(TYPE_GROUPS.map((group) => group.id));
  const qualitiesById = new Map(QUALITIES.map((quality) => [quality.id, quality]));
  for (const type of TYPES) {
    assert.ok(groupIds.has(type.group), `${type.label}: неизвестная группа`);
    assert.ok(typeof type.label === 'string' && type.label.length >= 3, `${type.id}: пустое название`);
    for (const field of ['description', 'example', 'prep', 'aiPrompt', 'studentAction', 'deliverable', 'aiDoes', 'studentDoes', 'studentCore']) {
      assert.ok(typeof type[field] === 'string' && type[field].length > 10, `${type.label}: пустое поле ${field}`);
    }
    assert.ok(type.description.length > 30);
    assert.ok(type.example.length > 40);
    assert.ok(type.role.title && type.role.function.length > 30 && type.role.source, `${type.label}: не описана роль ИИ`);
    assert.ok(Array.isArray(type.qualities) && type.qualities.length >= 3, `${type.label}: нет основных развиваемых качеств`);
    for (const qualityId of type.qualities) {
      assert.ok(qualitiesById.has(qualityId), `${type.label}: качество ${qualityId} отсутствует в реестре`);
    }
    assert.deepEqual(type.qualities, EXPECTED_PRIMARY_QUALITIES[type.id], `${type.label}: основные качества не совпадают с матрицей`);
  }

  assert.equal(QUALITY_GROUPS.length, 8);
  assert.equal(QUALITIES.length, 45);
  assert.equal(new Set(QUALITIES.map((quality) => quality.id)).size, 45);
  const qualityGroupIds = new Set(QUALITY_GROUPS.map((group) => group.id));
  for (const group of QUALITY_GROUPS) {
    assert.ok(group.label && group.description.length > 30, `Группа качеств ${group.id} не описана`);
  }
  for (const quality of QUALITIES) {
    assert.ok(qualityGroupIds.has(quality.group), `${quality.label}: неизвестная группа качеств`);
    assert.ok(quality.label && quality.definition.length > 25 && quality.manifestation.length > 25, `${quality.label}: неполное описание`);
  }

  assert.deepEqual(AI_SUPPORT_MODES.map((mode) => mode.id), ['minimal', 'balanced', 'active']);
  for (const mode of AI_SUPPORT_MODES) {
    assert.ok(mode.label && mode.shortLabel && mode.description.length > 40, `${mode.id}: неполное описание режима`);
    assert.ok(mode.promptDirective.length > 40 && mode.passportNote.length > 40);
  }

  assert.deepEqual(Object.keys(STATUS_META).sort(), [...ALL_STATUSES].sort());
  for (const status of ALL_STATUSES) {
    const meta = STATUS_META[status];
    assert.ok(meta.symbol && meta.emoji && meta.label.length > 5 && meta.description.length > 30);
  }
});

test('матрица «уровень × тип» совпадает с экспертной таблицей и у каждой клетки есть пояснение', () => {
  const allNotes = [];

  for (const type of TYPES) {
    const expected = EXPECTED_MATRIX[type.id];
    assert.ok(expected, `${type.label}: нет ожидаемой строки матрицы`);
    assert.equal(expected.length, LEVELS.length);

    LEVEL_ORDER.forEach((levelId, index) => {
      assert.equal(type.compatibility[levelId], expected[index], `${type.label} × ${levelId}: статус не совпадает с таблицей`);
      const note = type.notes?.[levelId];
      assert.ok(typeof note === 'string' && note.length > 40, `${type.label} × ${levelId}: нет собственного пояснения`);
      allNotes.push(note);
      assert.equal(new Set(allNotes).size, allNotes.length, `${type.label} × ${levelId}: пояснение повторяет другое`);
    });
    assert.deepEqual(Object.keys(type.compatibility).sort(), [...LEVEL_ORDER].sort(), `${type.label}: описаны не все уровни`);
    assert.deepEqual(Object.keys(type.notes).sort(), [...LEVEL_ORDER].sort(), `${type.label}: пояснения есть не для всех уровней`);
  }

  assert.equal(allNotes.length, LEVELS.length * TYPES.length);

  for (const type of TYPES) {
    for (const level of LEVELS) {
      const result = getCompatibility(level.id, type.id);
      const status = type.compatibility[level.id];
      assert.equal(result.status, status);
      assert.equal(result.label, STATUS_META[status].label);
      assert.equal(result.symbol, STATUS_META[status].symbol);
      assert.ok(result.reason.length > 40 && result.message.length >= result.reason.length);

      if (status === 'caution') {
        assert.ok(result.alternativeIds.length > 0, `${type.label} × ${level.label}: нет альтернатив`);
        assert.ok(result.alternativesText.includes('Подходящие типы'));
        for (const alternativeId of result.alternativeIds) {
          const alternative = TYPES.find((item) => item.id === alternativeId);
          assert.ok(alternative, `${type.label}: альтернатива ${alternativeId} не найдена`);
          assert.notEqual(alternative.id, type.id);
          assert.equal(alternative.compatibility[level.id], 'recommended', `${type.label}: альтернатива ${alternative.label} не рекомендована для ${level.id}`);
        }
      } else {
        assert.equal(result.alternativeIds.length, 0);
        assert.equal(result.alternativesText, '');
        assert.equal(result.message, result.reason);
      }
    }
  }
});

test('все 84 сочетания «уровень × тип» собираются без заглушек', () => {
  for (const level of LEVELS) {
    for (const type of TYPES) {
      const task = buildTask({ ...DEFAULTS, level: level.id, type: type.id });
      const label = `${level.label} × ${type.label}`;

      assert.ok(task.scenarioText.length > 800, `${label}: пустой сценарий`);
      assert.ok(ALL_STATUSES.has(task.compatibility.status));
      assert.ok(task.compatibility.reason.length > 40);
      assert.equal(task.criteria.length, 4);
      assert.equal(task.totalWeight, 100);
      assert.equal(task.criteria.reduce((sum, item) => sum + item.weight, 0), 100);
      assert.ok(task.criteria.every((item) => item.title && item.descriptor && item.weight > 0));
      assert.equal(task.steps.length, 4);
      assert.deepEqual(task.steps.map((step) => step.title), PHASE_TITLES);
      assert.ok(task.steps.every((step) => step.text.length > 20));

      assert.ok(task.outcome.includes(level.outcome));
      assert.ok(task.outcome.includes(DEFAULTS.topic));
      assert.ok(task.outcome.includes(DEFAULTS.subject));
      assert.ok(task.outcome.includes(task.quality.label));
      assert.match(task.outcome, /не гарантирует/);

      assert.ok(task.studentPrompt.includes(level.promptFocus));
      assert.ok(task.studentPrompt.includes(type.aiPrompt));
      assert.ok(task.studentPrompt.includes(AI_SUPPORT_MODES[1].promptDirective));
      assert.ok(task.studentPrompt.includes(task.quality.label));
      assert.ok(task.studentPrompt.includes(type.role.title));
      assert.ok(task.studentPrompt.includes(task.aiSupport.label));

      for (const section of [
        'ПАРАМЕТРЫ',
        'МЕТОДИЧЕСКИЙ ПАСПОРТ',
        'РАЗВИВАЕМЫЕ КАЧЕСТВА',
        'ПЛАНИРУЕМЫЙ РЕЗУЛЬТАТ',
        'ХОД РАБОТЫ',
        'ПРОМПТ ДЛЯ СТУДЕНТА',
        'ЧТО СДАЁТ СТУДЕНТ',
        'КРИТЕРИИ ОЦЕНИВАНИЯ (100 БАЛЛОВ)',
        'ПРОВЕРКА БЕЗ ИИ',
        'ИТОГО: 100 баллов',
      ]) {
        assert.ok(task.scenarioText.includes(section), `${label}: нет раздела «${section}»`);
      }

      assert.ok(task.scenarioText.includes('Когнитивная операция (уровень по Блуму):'));
      assert.equal(task.passport.dimensions.length, 4);
      assert.deepEqual(task.passport.dimensions.map((dimension) => dimension.id), ['cognitive', 'activity', 'psychological', 'distribution']);
      assert.equal(task.passport.dimensions[0].title, 'Когнитивная операция');
      assert.equal(task.passport.dimensions[2].title, 'Развиваемые качества');
      assert.equal(task.passport.dimensions[3].title, 'Доля помощи ИИ');
      assert.ok(task.passport.summary.includes(level.label));
      assert.ok(task.passport.summary.includes(type.label));
      assert.ok(task.passport.summary.includes(type.role.title));
      assert.ok(task.passport.summary.includes(task.aiSupport.label));
      assert.ok(task.passport.summary.includes(task.quality.label));
      if (task.compatibility.status === 'recommended') {
        assert.equal(task.passport.risk, '');
      } else {
        assert.ok(task.passport.risk.length > 40);
      }

      assert.equal(task.distribution.ai.length > 25, true);
      assert.equal(task.distribution.student.length > 25, true);
      assert.equal(task.type.role.title, type.role.title);
      assert.equal(task.type.groupLabel, TYPE_GROUPS.find((group) => group.id === type.group).label);

      for (const text of [task.scenarioText, task.studentPrompt, task.refinementPrompt, task.noAiCheck, task.deliverable]) {
        assert.doesNotMatch(text, /\{(?:topic|goal|subject|quality)\}/, `${label}: осталась заглушка`);
        assert.doesNotMatch(text, /\bundefined\b|\bnull\b|\[object Object\]/, `${label}: технический мусор`);
      }

      if (task.compatibility.status === 'caution') {
        assert.ok(task.compatibility.alternatives.length > 0, `${label}: нет альтернатив`);
        assert.ok(task.compatibility.alternativesText.includes('Подходящие типы'));
        assert.ok(task.refinementPrompt.includes('помечено как «не типичная основная цель»'));
      } else {
        assert.equal(task.compatibility.alternatives.length, 0);
        assert.doesNotMatch(task.refinementPrompt, /помечено как «не типичная основная цель»/);
      }
    }
  }
});

test('ключевые сочетания получают ожидаемый методический статус', () => {
  assert.equal(getCompatibility('analyze', 'verification').status, 'recommended');
  assert.equal(getCompatibility('evaluate', 'competitive').status, 'recommended');
  assert.equal(getCompatibility('remember', 'adaptive').status, 'recommended');
  assert.equal(getCompatibility('understand', 'search').status, 'recommended');
  assert.equal(getCompatibility('apply', 'simulation').status, 'recommended');
  assert.equal(getCompatibility('create', 'research').status, 'recommended');
  assert.equal(getCompatibility('create', 'comparative').status, 'possible');
  assert.equal(getCompatibility('apply', 'dialogue').status, 'possible');
  assert.equal(getCompatibility('create', 'search').status, 'caution');

  const rememberDiagnostic = getCompatibility('remember', 'diagnostic');
  assert.equal(rememberDiagnostic.status, 'caution');
  assert.deepEqual(rememberDiagnostic.alternatives, ['Объяснительное', 'Адаптивно-тренировочное']);

  const rememberCompetitive = getCompatibility('remember', 'competitive');
  assert.equal(rememberCompetitive.status, 'caution');
  assert.deepEqual(rememberCompetitive.alternatives, ['Объяснительное', 'Адаптивно-тренировочное']);

  const evaluateAdaptive = getCompatibility('evaluate', 'adaptive');
  assert.equal(evaluateAdaptive.status, 'possible');

  const createVerification = getCompatibility('create', 'verification');
  assert.equal(createVerification.status, 'possible');

  const cautionStatus = getCompatibility('create', 'search');
  assert.ok(cautionStatus.alternativeIds.length > 0);
  assert.ok(cautionStatus.alternativesText.startsWith('Подходящие типы для уровня «Создавать»'));
});

test('доля помощи ИИ меняет распределение, промпт, шаги и паспорт', () => {
  const minimal = buildTask({ ...DEFAULTS, aiSupport: 'minimal' });
  const balanced = buildTask({ ...DEFAULTS, aiSupport: 'balanced' });
  const active = buildTask({ ...DEFAULTS, aiSupport: 'active' });

  assert.deepEqual([minimal.aiSupport.id, balanced.aiSupport.id, active.aiSupport.id], ['minimal', 'balanced', 'active']);
  assert.match(minimal.distribution.ai, /только на прямые вопросы/);
  assert.match(minimal.distribution.student, /Сначала самостоятельно/);
  assert.doesNotMatch(minimal.distribution.student, /самостоятельно самостоятельно/i);
  assert.match(balanced.distribution.ai, /Генерирует материал для проверки/);
  assert.match(active.distribution.ai, /расширенную обратную связь/);
  assert.match(active.distribution.student, /сохраняет авторство/);

  const tasks = [minimal, balanced, active];
  assert.equal(new Set(tasks.map((task) => task.distribution.ai)).size, 3);
  assert.equal(new Set(tasks.map((task) => task.distribution.student)).size, 3);
  assert.equal(new Set(tasks.map((task) => task.studentPrompt)).size, 3);
  assert.equal(new Set(tasks.map((task) => task.scenarioText)).size, 3);
  assert.equal(new Set(tasks.map((task) => task.steps[1].text)).size, 3);

  for (const task of tasks) {
    assert.ok(task.studentPrompt.includes(task.aiSupport.promptDirective));
    assert.ok(task.scenarioText.includes(task.aiSupport.label));
    assert.ok(task.scenarioText.includes(task.aiSupport.passportNote));
    assert.ok(task.steps[1].text.includes(`Режим помощи: ${task.aiSupport.label.toLowerCase()}`));
    const distributionDimension = task.passport.dimensions.find((dimension) => dimension.id === 'distribution');
    assert.ok(distributionDimension.value.includes(task.aiSupport.label));
    const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);
    assert.ok(distributionDimension.note.includes(lowerFirst(task.distribution.ai)));
    assert.ok(distributionDimension.note.includes(lowerFirst(task.distribution.student)));
  }

  assert.deepEqual(getDistribution('verification', 'minimal'), minimal.distribution);
  assert.deepEqual(getDistribution(TYPES.find((type) => type.id === 'verification'), AI_SUPPORT_MODES.find((mode) => mode.id === 'active')), active.distribution);
});

test('развиваемые качества: основные, неосновные и свой вариант', () => {
  const primary = buildTask({ ...DEFAULTS, type: 'verification', quality: 'critical-thinking' });
  assert.equal(primary.quality.primary, true);
  assert.equal(primary.quality.groupLabel, 'Когнитивные');
  assert.equal(primary.quality.warning, '');
  assert.match(primary.quality.reason, /создают условия для проявления качества/);
  assert.ok(primary.quality.manifestation.length > 25);
  assert.ok(primary.scenarioText.includes('РАЗВИВАЕМЫЕ КАЧЕСТВА'));
  assert.ok(primary.scenarioText.includes('Наблюдаемый признак проявления'));
  assert.ok(primary.scenarioText.includes('Развиваемое качество: Критическое мышление'));

  const secondary = buildTask({ ...DEFAULTS, type: 'verification', quality: 'empathy' });
  assert.equal(secondary.quality.primary, false);
  assert.ok(secondary.quality.warning.length > 20);
  assert.ok(secondary.quality.relatedTypes.includes('Симуляционное'));
  assert.match(secondary.quality.reason, /не входит в основные/);
  assert.ok(secondary.scenarioText.includes('Ограничение:'));
  assert.ok(secondary.scenarioText.includes(secondary.quality.warning));

  const custom = buildTask({ ...DEFAULTS, quality: 'custom', customQuality: '  Умение сомневаться  ' });
  assert.equal(custom.quality.id, 'custom');
  assert.equal(custom.quality.label, 'Умение сомневаться');
  assert.equal(custom.quality.custom, true);
  assert.equal(custom.quality.primary, false);
  assert.equal(custom.quality.groupLabel, 'Свой вариант');
  assert.ok(custom.quality.warning.length > 20);
  assert.ok(custom.scenarioText.includes('Умение сомневаться'));
  assert.ok(custom.outcome.includes('Умение сомневаться'));
  assert.ok(custom.studentPrompt.includes('Умение сомневаться'));
  assert.ok(custom.refinementPrompt.includes('Умение сомневаться'));

  const ignoredCustom = buildTask({ ...DEFAULTS, quality: 'critical-thinking', customQuality: 'Что-то своё' });
  assert.equal(ignoredCustom.quality.id, 'critical-thinking');
  assert.equal(ignoredCustom.quality.custom, false);
  assert.ok(!ignoredCustom.scenarioText.includes('Что-то своё'));
});

test('тайминг согласован с продолжительностью и фазовой моделью', () => {
  const short = getTimeline('short');
  const standard = getTimeline('standard');
  const long = getTimeline('long');
  const homework = getTimeline('homework');

  assert.deepEqual([short.totalMin, short.totalMax], [15, 19]);
  assert.deepEqual([standard.totalMin, standard.totalMax], [30, 45]);
  assert.deepEqual([long.totalMin, long.totalMax], [60, 90]);
  assert.equal(standard.phases.length, PHASE_TITLES.length);
  assert.equal(formatMinutes(standard.phases[0].minutes), '5 мин');
  assert.equal(formatMinutes(standard.phases[1].minutes), '15–22 мин');
  assert.equal(standard.phases[0].timeLabel, '≈ 5 мин');
  assert.equal(standard.phases[1].timeLabel, '≈ 15–22 мин');
  assert.equal(standard.summary, '≈ 30–45 мин');

  assert.equal(homework.totalMin, null);
  assert.equal(homework.totalMax, null);
  assert.ok(homework.phases.every((phase) => phase.minutes === null && phase.timeLabel === ''));
  assert.match(homework.summary, /до следующего занятия/);

  const task = buildTask({ ...DEFAULTS, duration: 'homework' });
  assert.ok(task.steps.every((step) => step.timeLabel === ''));
  assert.doesNotMatch(task.scenarioText, /≈ \d+ мин/);
});

test('формат работы меняет организацию, шаги и результат', () => {
  const individual = buildTask({ ...DEFAULTS, format: 'individual' });
  const pair = buildTask({ ...DEFAULTS, format: 'pair' });
  const group = buildTask({ ...DEFAULTS, format: 'group' });

  assert.match(individual.deliverable, /индивидуальный отчёт/);
  assert.match(pair.deliverable, /общий отчёт пары/);
  assert.match(group.deliverable, /общий отчёт группы/);
  assert.match(group.scenarioText, /Группа распределяет роли/);
  assert.match(pair.scenarioText, /Студенты работают в паре/);
  assert.match(group.steps[0].text, /Распределите роли/);
  assert.doesNotMatch(individual.steps[0].text, /Распределите роли/);
  assert.notEqual(individual.scenarioText, group.scenarioText);
});

test('уровень Блума меняет результат, промпт, критерии и проверку без ИИ', () => {
  const analyze = buildTask({ ...DEFAULTS, level: 'analyze', type: 'verification' });
  const evaluate = buildTask({ ...DEFAULTS, level: 'evaluate', type: 'verification' });
  const remember = buildTask({ ...DEFAULTS, level: 'remember', type: 'diagnostic' });

  assert.notEqual(analyze.outcome, evaluate.outcome);
  assert.match(analyze.studentPrompt, /выявлять элементы, связи, причины и следствия/);
  assert.match(evaluate.studentPrompt, /оценивать информацию, аргументы и решения/);
  assert.match(remember.studentPrompt, /воспроизводить ключевые факты/);
  assert.notDeepEqual(analyze.criteria, evaluate.criteria);
  assert.notEqual(analyze.noAiCheck, evaluate.noAiCheck);
  assert.notEqual(analyze.scenarioText, evaluate.scenarioText);
  assert.match(analyze.scenarioText, /Глубина анализа/);
  assert.match(evaluate.scenarioText, /Самостоятельность оценки/);
  assert.match(remember.scenarioText, /Точность воспроизведения/);
  assert.ok(analyze.noAiCheck.includes('Критическое мышление'));
  assert.doesNotMatch(analyze.noAiCheck, /\{quality\}/);
});

test('промпт для чат-бота и пакет TXT содержат полный сценарий', () => {
  const task = buildTask({ ...DEFAULTS, subject: '  Педагогика  ', topic: '  Мотивация   учения ' });
  assert.equal(task.subject, 'Педагогика');
  assert.equal(task.topic, 'Мотивация учения');

  assert.match(task.refinementPrompt, /^Ты — эксперт по педагогическому дизайну/);
  assert.match(task.refinementPrompt, /Проверь:/);
  assert.match(task.refinementPrompt, /Педагогика/);
  assert.match(task.refinementPrompt, /Мотивация учения/);
  assert.ok(task.refinementPrompt.includes(task.type.role.title));
  assert.ok(task.refinementPrompt.includes(task.quality.label));
  assert.ok(task.refinementPrompt.includes(task.aiSupport.label));
  assert.ok(task.refinementPrompt.includes('наблюдаемый признак проявления качества'));
  assert.match(task.refinementPrompt, /--- НАЧАЛО СЦЕНАРИЯ ---/);
  assert.ok(task.refinementPrompt.includes(task.scenarioText));
  assert.match(task.refinementPrompt, /не выдумывай факты и источники/);
  assert.match(task.refinementPrompt, /не используй персональные данные студентов/);
  assert.match(task.refinementPrompt, /одно задание создаёт условия для проявления качества, а не гарантирует его формирование/);

  assert.ok(task.packageText.includes(task.scenarioText));
  assert.ok(task.packageText.includes(task.refinementPrompt));
  assert.match(task.packageText, /ПРОМПТ ДЛЯ ДАЛЬНЕЙШЕЙ РАЗРАБОТКИ В ЧАТ-БОТЕ/);
  assert.ok(task.packageText.endsWith('\n'));
});

test('валидация полей и вариантов формы', () => {
  const normalized = normalizeInput({ subject: '  Психология   труда ', topic: ' Тема ', quality: 'critical-thinking' });
  assert.deepEqual(normalized, { ...DEFAULTS, subject: 'Психология труда', topic: 'Тема' });
  assert.deepEqual(normalizeInput(), { ...DEFAULTS });

  const custom = normalizeInput({ ...DEFAULTS, quality: 'custom', customQuality: '  Интеллектуальная скромность  ' });
  assert.equal(custom.quality, 'custom');
  assert.equal(custom.customQuality, 'Интеллектуальная скромность');
  assert.equal(custom.aiSupport, 'balanced');

  assert.throws(
    () => normalizeInput({ ...DEFAULTS, subject: '   ' }),
    (error) => error instanceof TaskValidationError && error.field === 'subject' && /Заполните поле/.test(error.message),
  );
  assert.throws(
    () => normalizeInput({ ...DEFAULTS, topic: 'а'.repeat(LIMITS.topic + 1) }),
    (error) => error instanceof TaskValidationError && error.field === 'topic' && /не должно превышать/.test(error.message),
  );
  assert.throws(
    () => normalizeInput({ ...DEFAULTS, level: 'unknown' }),
    (error) => error instanceof TaskValidationError && error.field === 'level',
  );
  assert.throws(
    () => normalizeInput({ ...DEFAULTS, type: 'unknown' }),
    (error) => error instanceof TaskValidationError && error.field === 'type',
  );
  assert.throws(
    () => normalizeInput({ ...DEFAULTS, quality: 'unknown' }),
    (error) => error instanceof TaskValidationError && error.field === 'quality',
  );
  assert.throws(
    () => normalizeInput({ ...DEFAULTS, quality: 'custom', customQuality: '   ' }),
    (error) => error instanceof TaskValidationError && error.field === 'customQuality' && /Заполните поле/.test(error.message),
  );
  assert.throws(
    () => normalizeInput({ ...DEFAULTS, quality: 'custom', customQuality: 'а'.repeat(LIMITS.customQuality + 1) }),
    (error) => error instanceof TaskValidationError && error.field === 'customQuality' && /не должно превышать/.test(error.message),
  );
  assert.throws(
    () => normalizeInput({ ...DEFAULTS, aiSupport: 'unknown' }),
    (error) => error instanceof TaskValidationError && error.field === 'aiSupport',
  );
  assert.throws(
    () => normalizeInput({ ...DEFAULTS, duration: 'unknown' }),
    (error) => error instanceof TaskValidationError && error.field === 'duration',
  );
  assert.throws(
    () => normalizeInput({ ...DEFAULTS, format: 'unknown' }),
    (error) => error instanceof TaskValidationError && error.field === 'format',
  );
});

test('миграция черновика v1 сохраняет предмет, тему и переносит навык в качество', () => {
  const migrated = migrateLegacyDraft({
    subject: 'Психология',
    topic: 'Эмоции',
    goal: 'Критическое мышление',
    level: 'analyze',
    type: 'comparative',
    duration: 'short',
    format: 'pair',
  });
  assert.deepEqual(migrated, {
    ...DEFAULTS,
    subject: 'Психология',
    topic: 'Эмоции',
    level: 'analyze',
    type: 'comparative',
    quality: 'critical-thinking',
    customQuality: '',
    aiSupport: 'balanced',
    duration: 'short',
    format: 'pair',
  });
  assert.equal('goal' in migrated, false);

  const matched = migrateLegacyDraft({ goal: 'Интеллектуальная скромность' });
  assert.equal(matched.quality, 'intellectual-humility');
  assert.equal(matched.customQuality, '');

  const custom = migrateLegacyDraft({ goal: 'Умение сомневаться' });
  assert.equal(custom.quality, 'custom');
  assert.equal(custom.customQuality, 'Умение сомневаться');

  const long = migrateLegacyDraft({ goal: 'а'.repeat(100) });
  assert.equal(long.quality, 'custom');
  assert.equal(long.customQuality.length, LIMITS.customQuality);

  assert.deepEqual(migrateLegacyDraft({}), normalizeInput(DEFAULTS));
  assert.throws(() => migrateLegacyDraft({ type: 'unknown' }), TaskValidationError);
});

test('имя TXT-файла безопасно и содержит тему', () => {
  const task = buildTask({ ...DEFAULTS, subject: 'Психология', topic: 'Эмоции и мотивация', level: 'analyze' });
  assert.match(task.fileName, /^bloom-zadanie-[a-zа-я0-9-]+\.txt$/u);
  assert.ok(task.fileName.includes('психология'));
  assert.ok(task.fileName.includes('эмоции-и-мотивация'));
  assert.ok(task.fileName.length <= 95);

  const punctuationOnly = buildTask({ ...DEFAULTS, subject: '!!!', topic: '???' });
  assert.match(punctuationOnly.fileName, /^bloom-zadanie-[a-zа-я0-9-]+\.txt$/u);
  assert.ok(punctuationOnly.fileName.length <= 95);
});

test('пользовательский текст с угловыми скобками остаётся данными, а не разметкой', () => {
  const task = buildTask({ ...DEFAULTS, topic: '<img src=x onerror=alert(1)>' });
  assert.ok(task.scenarioText.includes('<img src=x onerror=alert(1)>'));
  assert.equal(typeof task.scenarioText, 'string');
  assert.doesNotMatch(task.scenarioText, /<script/i);
});
