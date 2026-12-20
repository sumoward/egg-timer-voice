export const PRESETS = Object.freeze({
  soft: Object.freeze({
    id: 'soft',
    label: 'Soft',
    durationSeconds: 360,
    durationMs: 360_000,
    minutes: 6,
    description: 'runny & golden',
  }),
  medium: Object.freeze({
    id: 'medium',
    label: 'Medium',
    durationSeconds: 480,
    durationMs: 480_000,
    minutes: 8,
    description: 'jammy centre',
  }),
  hard: Object.freeze({
    id: 'hard',
    label: 'Hard',
    durationSeconds: 660,
    durationMs: 660_000,
    minutes: 11,
    description: 'firm all the way',
  }),
});

export const ICE_BATH = Object.freeze({
  id: 'ice_bath',
  label: 'Ice bath',
  durationSeconds: 120,
  durationMs: 120_000,
  minutes: 2,
  description: 'cold plunge to stop cooking',
});

export const PHASES = Object.freeze({
  IDLE: 'idle',
  COOKING: 'cooking',
  PAUSED: 'paused',
  COOK_DONE: 'cook_done',
  ICE_BATH: 'ice_bath',
  ICE_BATH_DONE: 'ice_bath_done',
});

export const INTENTS = Object.freeze({
  START_COOK: 'START_COOK',
  START_ICE_BATH: 'START_ICE_BATH',
  TIME_LEFT: 'TIME_LEFT',
  PAUSE: 'PAUSE',
  RESUME: 'RESUME',
  CANCEL: 'CANCEL',
  STOP_ALARM: 'STOP_ALARM',
  HELP: 'HELP',
  UNKNOWN: 'UNKNOWN',
});

export const PRESET_LIST = Object.freeze([
  PRESETS.soft,
  PRESETS.medium,
  PRESETS.hard,
]);
