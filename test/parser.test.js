import assert from 'node:assert/strict';
import test from 'node:test';
import { INTENTS } from '../src/constants.js';
import {
  formatDurationClock,
  formatDurationSpoken,
  normalizeUtterance,
  parseUtterance,
} from '../src/parser.js';

test('normalizeUtterance strips punctuation and collapses spaces', () => {
  assert.equal(normalizeUtterance("  Start Medium-Egg!  "), 'start medium egg');
  assert.equal(normalizeUtterance("What's left?"), 'whats left');
  assert.equal(normalizeUtterance(null), '');
});

test('parseUtterance recognizes all required natural utterances', () => {
  assert.deepEqual(
    { intent: parseUtterance('soft boiled').intent, preset: parseUtterance('soft boiled').preset },
    { intent: INTENTS.START_COOK, preset: 'soft' },
  );
  assert.deepEqual(
    {
      intent: parseUtterance('start medium egg').intent,
      preset: parseUtterance('start medium egg').preset,
    },
    { intent: INTENTS.START_COOK, preset: 'medium' },
  );
  assert.deepEqual(
    { intent: parseUtterance('hard').intent, preset: parseUtterance('hard').preset },
    { intent: INTENTS.START_COOK, preset: 'hard' },
  );
  assert.equal(parseUtterance('start ice bath').intent, INTENTS.START_ICE_BATH);
  assert.equal(parseUtterance('how much time left').intent, INTENTS.TIME_LEFT);
  assert.equal(parseUtterance('pause').intent, INTENTS.PAUSE);
  assert.equal(parseUtterance('resume').intent, INTENTS.RESUME);
  assert.equal(parseUtterance('cancel').intent, INTENTS.CANCEL);
  assert.equal(parseUtterance('stop alarm').intent, INTENTS.STOP_ALARM);
});

test('parseUtterance handles natural synonyms and variations', () => {
  assert.equal(parseUtterance('I want a runny yolk please').preset, 'soft');
  assert.equal(parseUtterance('boil an 8 minute jammy egg').preset, 'medium');
  assert.equal(parseUtterance('firm hard-boiled eggs').preset, 'hard');
  assert.equal(parseUtterance('cool the eggs in cold water').intent, INTENTS.START_ICE_BATH);
  assert.equal(parseUtterance('How long is left on the timer?').intent, INTENTS.TIME_LEFT);
  assert.equal(parseUtterance('hold on').intent, INTENTS.PAUSE);
  assert.equal(parseUtterance('continue cooking').intent, INTENTS.RESUME);
  assert.equal(parseUtterance('never mind').intent, INTENTS.CANCEL);
  assert.equal(parseUtterance('silence the chime').intent, INTENTS.STOP_ALARM);
  assert.equal(parseUtterance('what can you do').intent, INTENTS.HELP);
  assert.equal(parseUtterance('play some jazz').intent, INTENTS.UNKNOWN);
  assert.equal(parseUtterance('   ').intent, INTENTS.UNKNOWN);
});

test('parseUtterance prioritizes timer controls over ice bath start', () => {
  assert.equal(parseUtterance('pause the ice bath').intent, INTENTS.PAUSE);
  assert.equal(parseUtterance('resume the ice bath').intent, INTENTS.RESUME);
  assert.equal(parseUtterance('stop the ice bath').intent, INTENTS.CANCEL);
  assert.equal(
    parseUtterance('how much time left in the ice bath').intent,
    INTENTS.TIME_LEFT,
  );
  assert.equal(parseUtterance('wait').intent, INTENTS.PAUSE);
  assert.equal(parseUtterance('wait two minutes').intent, INTENTS.START_ICE_BATH);
});

test('formatDurationClock and formatDurationSpoken format edge cases cleanly', () => {
  assert.equal(formatDurationClock(360_000), '06:00');
  assert.equal(formatDurationClock(480_000), '08:00');
  assert.equal(formatDurationClock(660_000), '11:00');
  assert.equal(formatDurationClock(120_000), '02:00');
  assert.equal(formatDurationClock(61_200), '01:02');
  assert.equal(formatDurationClock(0), '00:00');
  assert.equal(formatDurationClock(-500), '00:00');

  assert.equal(formatDurationSpoken(360_000), '6 minutes');
  assert.equal(formatDurationSpoken(61_000), '1 minute and 1 second');
  assert.equal(formatDurationSpoken(45_000), '45 seconds');
  assert.equal(formatDurationSpoken(0), '0 seconds');
});
