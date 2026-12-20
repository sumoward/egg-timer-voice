import assert from 'node:assert/strict';
import test from 'node:test';
import { ICE_BATH, PHASES, PRESETS } from '../src/constants.js';
import { EggTimerDialog } from '../src/dialog.js';

function createClock(startMs = 1_700_000_000_000) {
  let current = startMs;
  return {
    now: () => current,
    advance(ms) {
      current += ms;
      return current;
    },
  };
}

test('preset durations match exact egg, exactly. specification', () => {
  assert.equal(PRESETS.soft.durationSeconds, 360);
  assert.equal(PRESETS.medium.durationSeconds, 480);
  assert.equal(PRESETS.hard.durationSeconds, 660);
  assert.equal(ICE_BATH.durationSeconds, 120);
});

test('starts cooking presets with exact wall-clock deadlines', () => {
  const clock = createClock(10_000);
  const dialog = new EggTimerDialog({ now: clock.now });

  const softRes = dialog.handleUtterance('soft boiled');
  assert.equal(softRes.state.phase, PHASES.COOKING);
  assert.equal(softRes.state.preset, 'soft');
  assert.equal(softRes.state.endTimeMs, 10_000 + 360_000);
  assert.equal(softRes.state.remainingMs, 360_000);

  const medRes = dialog.handleUtterance('start medium egg');
  assert.equal(medRes.state.preset, 'medium');
  assert.equal(medRes.state.endTimeMs, 10_000 + 480_000);

  const hardRes = dialog.handleUtterance('hard');
  assert.equal(hardRes.state.preset, 'hard');
  assert.equal(hardRes.state.endTimeMs, 10_000 + 660_000);
});

test('absolute deadlines do not drift across long delays and pause/resume cycles', () => {
  const clock = createClock(1_000_000);
  const dialog = new EggTimerDialog({ now: clock.now });

  dialog.handleUtterance('start medium egg'); // 480,000 ms
  clock.advance(123_456);
  assert.equal(dialog.getRemainingMs(), 480_000 - 123_456);

  const paused = dialog.handleUtterance('pause');
  assert.equal(paused.state.phase, PHASES.PAUSED);
  assert.equal(paused.state.remainingMs, 356_544);
  assert.equal(paused.state.endTimeMs, null);

  // Elapsed time while paused must not consume remaining time
  clock.advance(600_000);
  assert.equal(dialog.getRemainingMs(), 356_544);

  const resumed = dialog.handleUtterance('resume');
  assert.equal(resumed.state.phase, PHASES.COOKING);
  assert.equal(resumed.state.endTimeMs, clock.now() + 356_544);

  clock.advance(56_544);
  const left = dialog.handleUtterance('how much time left');
  assert.equal(left.state.remainingMs, 300_000);
  assert.match(left.speech, /5 minutes left for your medium egg/i);
});

test('cooking completion raises alarm and NEVER auto-starts the ice bath', () => {
  const clock = createClock(50_000);
  const dialog = new EggTimerDialog({ now: clock.now });

  dialog.handleUtterance('soft boiled');
  clock.advance(360_000);

  const tickRes = dialog.tick();
  assert.equal(tickRes.changed, true);
  assert.equal(tickRes.event, 'cook_complete');
  assert.equal(tickRes.state.phase, PHASES.COOK_DONE);
  assert.equal(tickRes.state.alarmActive, true);
  assert.match(tickRes.speech, /start ice bath/i);

  // Even after waiting another 5 minutes, ice bath must NOT auto-start
  clock.advance(300_000);
  const laterTick = dialog.tick();
  assert.equal(laterTick.changed, false);
  assert.equal(dialog.getState().phase, PHASES.COOK_DONE);
  assert.equal(dialog.getState().alarmActive, true);

  // User can stop alarm without starting ice bath
  const silenced = dialog.handleUtterance('stop alarm');
  assert.equal(silenced.state.phase, PHASES.COOK_DONE);
  assert.equal(silenced.state.alarmActive, false);

  // User explicitly starts the 2-minute ice bath
  const iceRes = dialog.handleUtterance('start ice bath');
  assert.equal(iceRes.state.phase, PHASES.ICE_BATH);
  assert.equal(iceRes.state.remainingMs, 120_000);
  assert.equal(iceRes.state.alarmActive, false);

  // Ice bath completes after 120s
  clock.advance(120_000);
  const iceDone = dialog.tick();
  assert.equal(iceDone.changed, true);
  assert.equal(iceDone.event, 'ice_bath_complete');
  assert.equal(iceDone.state.phase, PHASES.ICE_BATH_DONE);
  assert.equal(iceDone.state.alarmActive, true);

  const doneStopped = dialog.handleUtterance('stop alarm');
  assert.equal(doneStopped.state.phase, PHASES.IDLE);
  assert.equal(doneStopped.state.alarmActive, false);
});

test('cancel resets any active or alarmed state to idle', () => {
  const clock = createClock(1000);
  const dialog = new EggTimerDialog({ now: clock.now });

  dialog.handleUtterance('hard');
  const cancelled = dialog.handleUtterance('cancel');
  assert.equal(cancelled.state.phase, PHASES.IDLE);
  assert.equal(cancelled.state.preset, null);
  assert.equal(cancelled.state.remainingMs, 0);
  assert.equal(cancelled.state.alarmActive, false);
});

test('toJSON and fromJSON round-trip preserves absolute deadlines', () => {
  const clock = createClock(2_000_000);
  const dialog = new EggTimerDialog({ now: clock.now });
  dialog.handleUtterance('soft boiled');

  const snapshot = dialog.toJSON();
  clock.advance(60_000);

  const restored = EggTimerDialog.fromJSON(snapshot, { now: clock.now });
  assert.equal(restored.getState().phase, PHASES.COOKING);
  assert.equal(restored.getState().preset, 'soft');
  assert.equal(restored.getRemainingMs(), 300_000);
});
