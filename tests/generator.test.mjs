import test from 'node:test';
import assert from 'node:assert/strict';

import {
  LEVELS,
  TYPES,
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
  formatMinutes,
  TaskValidationError,
} from '../site/assets/generator.js';

const ALL_STATUSES = new Set(['recommended', 'possible', 'caution']);

test('все 48 сочетаний «уровень × тип» собираются без заглушек', () => {
  for (const level of LEVELS) {
    for (const type of TYPES) {
      const task = buildTask({ ...DEFAULTS, level: level.id, type: type.id });

      assert.ok(task.scenarioText.length > 500, `${level.label} × ${type.label}: пустой сценарий`);
      assert.ok(ALL_STATUSES.has(task.compatibility.status));
      assert.ok(task.compatibility.reason.length > 20);
      assert.equal(task.criteria.length, 4);
      assert.equal(task.totalWeight, 100);
      assert.equal(task.criteria.reduce((sum, item) => sum + item.weight, 0), 100);
      assert.ok(task.criteria.every((item) => item.title && item.descriptor && item.weight > 0));
      assert.equal(task.steps.length, 4);
      assert.deepEqual(task.steps.map((step) => step.title), PHASE_TITLES);
      assert.ok(task.steps.every((step) => step.text.length > 10));

      assert.ok(task.outcome.includes(level.outcome));
      assert.ok(task.outcome.includes(DEFAULTS.topic));
      assert.ok(task.outcome.includes(DEFAULTS.subject));
      assert.ok(task.outcome.includes(DEFAULTS.goal));
      assert.ok(task.studentPrompt.includes(level.promptFocus));
      assert.ok(task.studentPrompt.includes(type.aiPrompt));
      assert.ok(task.scenarioText.includes('ПАРАМЕТРЫ'));
      assert.ok(task.scenarioText.includes('ПЛАНИРУЕМЫЙ РЕЗУЛЬТАТ'));
      assert.ok(task.scenarioText.includes('ХОД РАБОТЫ'));
      assert.ok(task.scenarioText.includes('ПРОМПТ ДЛЯ СТУДЕНТА'));
      assert.ok(task.scenarioText.includes('ЧТО СДАЁТ СТУДЕНТ'));
      assert.ok(task.scenarioText.includes('КРИТЕРИИ ОЦЕНИВАНИЯ (100 БАЛЛОВ)'));
      assert.ok(task.scenarioText.includes('ПРОВЕРКА БЕЗ ИИ'));
      assert.ok(task.scenarioText.includes('ИТОГО: 100 баллов'));

      for (const text of [task.scenarioText, task.studentPrompt, task.refinementPrompt, task.noAiCheck, task.deliverable]) {
        assert.doesNotMatch(text, /\{(?:topic|goal|subject)\}/, `${level.label} × ${type.label}: осталась заглушка`);
        assert.doesNotMatch(text, /\bundefined\b|\bnull\b|\[object Object\]/, `${level.label} × ${type.label}: технический мусор`);
      }

      if (task.compatibility.status === 'caution') {
        assert.ok(task.compatibility.alternatives.length > 0, `${level.label} × ${type.label}: нет альтернатив`);
        assert.ok(task.compatibility.alternativesText.includes('Подходящие типы'));
        assert.ok(task.refinementPrompt.includes('сочетание типа задания и уровня Блума помечено как спорное'));
      } else {
        assert.equal(task.compatibility.alternatives.length, 0);
        assert.doesNotMatch(task.refinementPrompt, /помечено как спорное/);
      }
    }
  }
});

test('матрица совместимости полна и не относит уровень к двум статусам сразу', () => {
  const levelIds = LEVELS.map((level) => level.id);

  for (const type of TYPES) {
    const { recommended, possible, caution } = type.compatibility;
    const all = [...recommended, ...possible, ...caution];

    assert.deepEqual([...all].sort(), [...levelIds].sort(), `${type.label}: не все уровни описаны`);
    assert.equal(new Set(all).size, levelIds.length, `${type.label}: уровень указан дважды`);

    for (const levelId of caution) {
      assert.ok(type.cautionNotes?.[levelId], `${type.label}: нет пояснения для спорного уровня ${levelId}`);
    }
    if (possible.length > 0) {
      assert.ok(type.possibleNote.length > 20, `${type.label}: нет пояснения для допустимых сочетаний`);
    }
    for (const levelId of levelIds) {
      const result = getCompatibility(levelId, type.id);
      assert.ok(ALL_STATUSES.has(result.status));
      assert.ok(result.label && result.reason && result.message);
      if (result.status === 'caution') {
        assert.ok(result.alternativeIds.every((id) => id !== type.id));
        for (const alternativeId of result.alternativeIds) {
          const alternative = TYPES.find((item) => item.id === alternativeId);
          assert.ok(alternative.compatibility.recommended.includes(levelId), `${type.label}: альтернатива ${alternative.label} не рекомендована для ${levelId}`);
        }
      }
    }
  }
});

test('ключевые сочетания получают ожидаемый методический статус', () => {
  assert.equal(getCompatibility('analyze', 'verification').status, 'recommended');
  assert.equal(getCompatibility('evaluate', 'competitive').status, 'recommended');
  assert.equal(getCompatibility('remember', 'adaptive').status, 'recommended');
  assert.equal(getCompatibility('remember', 'diagnostic').status, 'recommended');
  assert.equal(getCompatibility('apply', 'simulation').status, 'recommended');
  assert.equal(getCompatibility('create', 'comparative').status, 'recommended');

  const rememberCompetitive = getCompatibility('remember', 'competitive');
  assert.equal(rememberCompetitive.status, 'caution');
  assert.deepEqual(rememberCompetitive.alternatives, ['Диагностическое', 'Адаптивно-тренировочное']);

  const evaluateAdaptive = getCompatibility('evaluate', 'adaptive');
  assert.equal(evaluateAdaptive.status, 'caution');
  assert.ok(evaluateAdaptive.alternatives.length > 0);

  const createVerification = getCompatibility('create', 'verification');
  assert.equal(createVerification.status, 'caution');

  const applyDialogue = getCompatibility('apply', 'dialogue');
  assert.equal(applyDialogue.status, 'possible');
  assert.match(applyDialogue.reason, /^Допустимо/);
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
});

test('промпт для чат-бота и пакет TXT содержат полный сценарий', () => {
  const task = buildTask({ ...DEFAULTS, subject: '  Педагогика  ', topic: '  Мотивация   учения ' });
  assert.equal(task.subject, 'Педагогика');
  assert.equal(task.topic, 'Мотивация учения');

  assert.match(task.refinementPrompt, /^Ты — эксперт по педагогическому дизайну/);
  assert.match(task.refinementPrompt, /Проверь:/);
  assert.match(task.refinementPrompt, /Педагогика/);
  assert.match(task.refinementPrompt, /Мотивация учения/);
  assert.match(task.refinementPrompt, /--- НАЧАЛО СЦЕНАРИЯ ---/);
  assert.ok(task.refinementPrompt.includes(task.scenarioText));
  assert.match(task.refinementPrompt, /не выдумывай факты и источники/);
  assert.match(task.refinementPrompt, /не используй персональные данные студентов/);

  assert.ok(task.packageText.includes(task.scenarioText));
  assert.ok(task.packageText.includes(task.refinementPrompt));
  assert.match(task.packageText, /ПРОМПТ ДЛЯ ДАЛЬНЕЙШЕЙ РАЗРАБОТКИ В ЧАТ-БОТЕ/);
  assert.ok(task.packageText.endsWith('\n'));
});

test('валидация полей и вариантов формы', () => {
  const normalized = normalizeInput({ subject: '  Психология   труда ', topic: ' Тема ', goal: ' Навык ' });
  assert.deepEqual(normalized, { ...DEFAULTS, subject: 'Психология труда', topic: 'Тема', goal: 'Навык' });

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
    () => normalizeInput({ ...DEFAULTS, duration: 'unknown' }),
    (error) => error instanceof TaskValidationError && error.field === 'duration',
  );
  assert.throws(
    () => normalizeInput({ ...DEFAULTS, format: 'unknown' }),
    (error) => error instanceof TaskValidationError && error.field === 'format',
  );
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
