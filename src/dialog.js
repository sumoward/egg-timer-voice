import { ICE_BATH, INTENTS, PHASES, PRESETS } from './constants.js';
import { formatDurationSpoken, parseUtterance } from './parser.js';

export class EggTimerDialog {
  constructor(options = {}) {
    this._now = typeof options.now === 'function' ? options.now : () => Date.now();
    this.phase = PHASES.IDLE;
    this.preset = null;
    this.pausedFrom = null;
    this.endTimeMs = null;
    this.remainingMs = 0;
    this.totalDurationMs = 0;
    this.alarmActive = false;
  }

  now() {
    return this._now();
  }

  getRemainingMs(nowMs = this._now()) {
    if (this.phase === PHASES.COOKING || this.phase === PHASES.ICE_BATH) {
      if (this.endTimeMs === null) {
        return 0;
      }
      return Math.max(0, this.endTimeMs - nowMs);
    }
    if (this.phase === PHASES.PAUSED) {
      return Math.max(0, this.remainingMs);
    }
    return 0;
  }

  getProgress(nowMs = this._now()) {
    if (this.phase === PHASES.COOK_DONE || this.phase === PHASES.ICE_BATH_DONE) {
      return 1;
    }
    if (this.totalDurationMs <= 0) {
      return 0;
    }
    const remaining = this.getRemainingMs(nowMs);
    const elapsed = this.totalDurationMs - remaining;
    return Math.min(1, Math.max(0, elapsed / this.totalDurationMs));
  }

  getState(nowMs = this._now()) {
    return {
      phase: this.phase,
      preset: this.preset,
      pausedFrom: this.pausedFrom,
      endTimeMs: this.endTimeMs,
      remainingMs: this.getRemainingMs(nowMs),
      totalDurationMs: this.totalDurationMs,
      alarmActive: this.alarmActive,
      progress: this.getProgress(nowMs),
    };
  }

  tick(nowMs = this._now()) {
    if (this.phase === PHASES.COOKING && this.endTimeMs !== null && nowMs >= this.endTimeMs) {
      this.phase = PHASES.COOK_DONE;
      this.endTimeMs = null;
      this.remainingMs = 0;
      this.alarmActive = true;
      const presetInfo = this.preset ? PRESETS[this.preset] : null;
      const eggLabel = presetInfo ? `${presetInfo.label.toLowerCase()} egg` : 'egg';
      return {
        changed: true,
        event: 'cook_complete',
        speech: `Time is up! Your ${eggLabel} is done cooking. Remove it from the boiling water and say "start ice bath" when you are ready for the 2-minute ice bath.`,
        state: this.getState(nowMs),
      };
    }

    if (this.phase === PHASES.ICE_BATH && this.endTimeMs !== null && nowMs >= this.endTimeMs) {
      this.phase = PHASES.ICE_BATH_DONE;
      this.endTimeMs = null;
      this.remainingMs = 0;
      this.alarmActive = true;
      return {
        changed: true,
        event: 'ice_bath_complete',
        speech: 'Ice bath complete! Your egg is cooled and ready to peel.',
        state: this.getState(nowMs),
      };
    }

    return {
      changed: false,
      event: null,
      speech: null,
      state: this.getState(nowMs),
    };
  }

  handleUtterance(rawText, nowMs = this._now()) {
    this.tick(nowMs);
    const parsed = parseUtterance(rawText);
    return this.handleIntent(parsed, nowMs);
  }

  handleIntent(parsed, nowMs = this._now()) {
    this.tick(nowMs);
    const intent = parsed?.intent ?? INTENTS.UNKNOWN;

    switch (intent) {
      case INTENTS.START_COOK:
        return this._startCook(parsed.preset, nowMs, parsed);
      case INTENTS.START_ICE_BATH:
        return this._startIceBath(nowMs, parsed);
      case INTENTS.TIME_LEFT:
        return this._timeLeft(nowMs, parsed);
      case INTENTS.PAUSE:
        return this._pause(nowMs, parsed);
      case INTENTS.RESUME:
        return this._resume(nowMs, parsed);
      case INTENTS.STOP_ALARM:
        return this._stopAlarm(nowMs, parsed);
      case INTENTS.CANCEL:
        return this._cancel(nowMs, parsed);
      case INTENTS.HELP:
        return this._reply(
          parsed,
          'You can say "soft boiled" for 6 minutes, "medium" for 8 minutes, or "hard" for 11 minutes. You can also say "start ice bath" for 2 minutes, "how much time left", "pause", "resume", "cancel", or "stop alarm".',
          nowMs,
        );
      default:
        return this._reply(
          parsed,
          'I did not catch that. Try saying "soft boiled", "medium", "hard", "start ice bath", or "how much time left".',
          nowMs,
        );
    }
  }

  _startCook(presetId, nowMs, parsed) {
    const presetInfo = PRESETS[presetId];
    if (!presetInfo) {
      return this._reply(
        parsed,
        'Choose soft (6 minutes), medium (8 minutes), or hard (11 minutes).',
        nowMs,
      );
    }

    this.phase = PHASES.COOKING;
    this.preset = presetInfo.id;
    this.pausedFrom = null;
    this.totalDurationMs = presetInfo.durationMs;
    this.endTimeMs = nowMs + presetInfo.durationMs;
    this.remainingMs = presetInfo.durationMs;
    this.alarmActive = false;

    return this._reply(
      parsed,
      `Starting a ${presetInfo.minutes}-minute ${presetInfo.label.toLowerCase()} egg timer — ${presetInfo.description}. Lower large fridge-cold eggs into gently boiling water.`,
      nowMs,
    );
  }

  _startIceBath(nowMs, parsed) {
    this.phase = PHASES.ICE_BATH;
    this.pausedFrom = null;
    this.totalDurationMs = ICE_BATH.durationMs;
    this.endTimeMs = nowMs + ICE_BATH.durationMs;
    this.remainingMs = ICE_BATH.durationMs;
    this.alarmActive = false;

    return this._reply(
      parsed,
      'Starting the 2-minute ice bath timer to stop the cooking.',
      nowMs,
    );
  }

  _timeLeft(nowMs, parsed) {
    if (this.phase === PHASES.COOKING) {
      const spoken = formatDurationSpoken(this.getRemainingMs(nowMs));
      const label = this.preset ? `${PRESETS[this.preset].label.toLowerCase()} egg` : 'egg';
      return this._reply(parsed, `${spoken} left for your ${label}.`, nowMs);
    }

    if (this.phase === PHASES.ICE_BATH) {
      const spoken = formatDurationSpoken(this.getRemainingMs(nowMs));
      return this._reply(parsed, `${spoken} left in the ice bath.`, nowMs);
    }

    if (this.phase === PHASES.PAUSED) {
      const spoken = formatDurationSpoken(this.remainingMs);
      const stage = this.pausedFrom === PHASES.ICE_BATH ? 'ice bath' : 'egg timer';
      return this._reply(
        parsed,
        `Your ${stage} is paused with ${spoken} remaining. Say "resume" to continue.`,
        nowMs,
      );
    }

    if (this.phase === PHASES.COOK_DONE) {
      return this._reply(
        parsed,
        'Cooking is complete. Say "start ice bath" when you are ready for the 2-minute ice bath, or "stop alarm".',
        nowMs,
      );
    }

    if (this.phase === PHASES.ICE_BATH_DONE) {
      return this._reply(
        parsed,
        'The ice bath is complete. Your egg is ready to peel.',
        nowMs,
      );
    }

    return this._reply(
      parsed,
      'No timer is running. Say "soft" for 6 minutes, "medium" for 8 minutes, "hard" for 11 minutes, or "start ice bath" for 2 minutes.',
      nowMs,
    );
  }

  _pause(nowMs, parsed) {
    if (this.phase === PHASES.COOKING || this.phase === PHASES.ICE_BATH) {
      this.remainingMs = this.getRemainingMs(nowMs);
      this.pausedFrom = this.phase;
      this.phase = PHASES.PAUSED;
      this.endTimeMs = null;
      const spoken = formatDurationSpoken(this.remainingMs);
      return this._reply(parsed, `Paused with ${spoken} remaining.`, nowMs);
    }

    if (this.phase === PHASES.PAUSED) {
      return this._reply(
        parsed,
        `Already paused with ${formatDurationSpoken(this.remainingMs)} remaining.`,
        nowMs,
      );
    }

    return this._reply(parsed, 'There is no running timer to pause.', nowMs);
  }

  _resume(nowMs, parsed) {
    if (this.phase === PHASES.PAUSED && this.pausedFrom) {
      this.phase = this.pausedFrom;
      this.pausedFrom = null;
      this.endTimeMs = nowMs + this.remainingMs;
      const spoken = formatDurationSpoken(this.remainingMs);
      return this._reply(parsed, `Resumed with ${spoken} remaining.`, nowMs);
    }

    if (this.phase === PHASES.COOKING || this.phase === PHASES.ICE_BATH) {
      const spoken = formatDurationSpoken(this.getRemainingMs(nowMs));
      return this._reply(parsed, `Your timer is already running with ${spoken} left.`, nowMs);
    }

    return this._reply(parsed, 'There is no paused timer to resume.', nowMs);
  }

  _stopAlarm(nowMs, parsed) {
    if (this.alarmActive) {
      this.alarmActive = false;
      if (this.phase === PHASES.COOK_DONE) {
        return this._reply(
          parsed,
          'Alarm stopped. Say "start ice bath" whenever you are ready for the 2-minute ice bath.',
          nowMs,
        );
      }
      if (this.phase === PHASES.ICE_BATH_DONE) {
        this.phase = PHASES.IDLE;
        this.preset = null;
        this.totalDurationMs = 0;
        return this._reply(parsed, 'Alarm stopped. Enjoy your egg!', nowMs);
      }
      return this._reply(parsed, 'Alarm stopped.', nowMs);
    }

    return this._reply(
      parsed,
      'No alarm is ringing. Say "cancel" if you want to cancel a running timer.',
      nowMs,
    );
  }

  _cancel(nowMs, parsed) {
    const wasIdle = this.phase === PHASES.IDLE && !this.alarmActive;
    this.phase = PHASES.IDLE;
    this.preset = null;
    this.pausedFrom = null;
    this.endTimeMs = null;
    this.remainingMs = 0;
    this.totalDurationMs = 0;
    this.alarmActive = false;

    return this._reply(
      parsed,
      wasIdle ? 'No timer was running.' : 'Timer cancelled.',
      nowMs,
    );
  }

  _reply(parsed, speech, nowMs) {
    return {
      intent: parsed?.intent ?? INTENTS.UNKNOWN,
      preset: parsed?.preset ?? null,
      speech,
      state: this.getState(nowMs),
    };
  }

  toJSON() {
    return {
      phase: this.phase,
      preset: this.preset,
      pausedFrom: this.pausedFrom,
      endTimeMs: this.endTimeMs,
      remainingMs: this.remainingMs,
      totalDurationMs: this.totalDurationMs,
      alarmActive: this.alarmActive,
    };
  }

  static fromJSON(data, options = {}) {
    const dialog = new EggTimerDialog(options);
    if (!data || typeof data !== 'object') {
      return dialog;
    }
    const validPhases = new Set(Object.values(PHASES));
    if (validPhases.has(data.phase)) {
      dialog.phase = data.phase;
    }
    if (data.preset && PRESETS[data.preset]) {
      dialog.preset = data.preset;
    }
    if (data.pausedFrom === PHASES.COOKING || data.pausedFrom === PHASES.ICE_BATH) {
      dialog.pausedFrom = data.pausedFrom;
    }
    if (typeof data.endTimeMs === 'number' && Number.isFinite(data.endTimeMs)) {
      dialog.endTimeMs = data.endTimeMs;
    }
    if (typeof data.remainingMs === 'number' && Number.isFinite(data.remainingMs)) {
      dialog.remainingMs = Math.max(0, data.remainingMs);
    }
    if (typeof data.totalDurationMs === 'number' && Number.isFinite(data.totalDurationMs)) {
      dialog.totalDurationMs = Math.max(0, data.totalDurationMs);
    }
    dialog.alarmActive = Boolean(data.alarmActive);
    return dialog;
  }
}
