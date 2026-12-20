import { INTENTS } from './constants.js';

export function normalizeUtterance(raw) {
  if (typeof raw !== 'string') {
    return '';
  }
  return raw
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseUtterance(raw) {
  const normalized = normalizeUtterance(raw);
  if (!normalized) {
    return {
      intent: INTENTS.UNKNOWN,
      preset: null,
      confidence: 0,
      normalized,
      raw: typeof raw === 'string' ? raw : '',
    };
  }

  // Stop / silence alarm
  if (
    /\b(stop|silence|quiet|mute|dismiss|turn off|shut off|kill|end)\s+(the\s+)?(alarm|chime|bell|ringing|beeping|sound|alert)\b/.test(
      normalized,
    ) ||
    /^(quiet|silence|dismiss|mute|alarm off|stop ringing|stop beeping|shut up|got it|i hear it)$/.test(
      normalized,
    )
  ) {
    return {
      intent: INTENTS.STOP_ALARM,
      preset: null,
      confidence: 0.95,
      normalized,
      raw,
    };
  }

  // Cancel / reset (checked before ice bath so "stop the ice bath" cancels instead of restarting)
  if (
    /\b(cancel|reset|abort|clear|never\s*mind|nevermind|forget\s*it)\b/.test(
      normalized,
    ) ||
    /\bstop\s+(the\s+)?(timer|cooking|egg|eggs|ice\s*bath|countdown)\b/.test(
      normalized,
    )
  ) {
    return {
      intent: INTENTS.CANCEL,
      preset: null,
      confidence: 0.95,
      normalized,
      raw,
    };
  }

  // Pause
  if (
    (/\b(pause|hold\s*on|freeze)\b/.test(normalized) ||
      /^wait(\s+(a\s+)?(sec|second|moment))?$/.test(normalized)) &&
    !/\b(unpause|resume|continue)\b/.test(normalized)
  ) {
    return {
      intent: INTENTS.PAUSE,
      preset: null,
      confidence: 0.92,
      normalized,
      raw,
    };
  }

  // Resume
  if (
    /\b(resume|continue|unpause|keep\s*going|carry\s*on|restart\s*countdown)\b/.test(
      normalized,
    )
  ) {
    return {
      intent: INTENTS.RESUME,
      preset: null,
      confidence: 0.92,
      normalized,
      raw,
    };
  }

  // Time remaining / status
  if (
    /\b(how\s*much\s*time|how\s*long|time\s*left|time\s*remaining|minutes?\s*left|seconds?\s*left|whats?\s*left|what\s*is\s*left|status|check\s*(the\s*)?timer|progress)\b/.test(
      normalized,
    )
  ) {
    return {
      intent: INTENTS.TIME_LEFT,
      preset: null,
      confidence: 0.93,
      normalized,
      raw,
    };
  }

  // Ice bath (explicitly user-started, never automatic)
  if (
    /\b(ice\s*bath|icebath|cold\s*bath|cold\s*water|cold\s*plunge|plunge|cool\s*(the\s*)?eggs?|chill\s*(the\s*)?eggs?|2\s*min(ute)?s?\s*(ice|cold|cool)?|two\s*min(ute)?s?\s*(ice|cold|cool)?)\b/.test(
      normalized,
    )
  ) {
    return {
      intent: INTENTS.START_ICE_BATH,
      preset: null,
      confidence: 0.95,
      normalized,
      raw,
    };
  }

  // Help
  if (
    /\b(help|what\s*can\s*you\s*do|commands|options|instructions)\b/.test(
      normalized,
    )
  ) {
    return {
      intent: INTENTS.HELP,
      preset: null,
      confidence: 0.9,
      normalized,
      raw,
    };
  }

  // Cooking presets: soft (6m), medium (8m), hard (11m)
  if (
    /\b(soft|runny|dippy|6\s*min(ute)?s?|six\s*min(ute)?s?)\b/.test(normalized)
  ) {
    return {
      intent: INTENTS.START_COOK,
      preset: 'soft',
      confidence: 0.96,
      normalized,
      raw,
    };
  }

  if (
    /\b(medium|jammy|8\s*min(ute)?s?|eight\s*min(ute)?s?)\b/.test(normalized)
  ) {
    return {
      intent: INTENTS.START_COOK,
      preset: 'medium',
      confidence: 0.96,
      normalized,
      raw,
    };
  }

  if (
    /\b(hard|firm|well\s*done|11\s*min(ute)?s?|eleven\s*min(ute)?s?)\b/.test(
      normalized,
    )
  ) {
    return {
      intent: INTENTS.START_COOK,
      preset: 'hard',
      confidence: 0.96,
      normalized,
      raw,
    };
  }

  // Bare "stop" defaults to stopping an alarm if one is ringing (handled by dialog)
  if (normalized === 'stop') {
    return {
      intent: INTENTS.STOP_ALARM,
      preset: null,
      confidence: 0.75,
      normalized,
      raw,
    };
  }

  return {
    intent: INTENTS.UNKNOWN,
    preset: null,
    confidence: 0,
    normalized,
    raw,
  };
}

export function formatDurationClock(ms) {
  const safeMs = Math.max(0, Number.isFinite(ms) ? ms : 0);
  const totalSeconds = Math.ceil(safeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatDurationSpoken(ms) {
  const safeMs = Math.max(0, Number.isFinite(ms) ? ms : 0);
  const totalSeconds = Math.ceil(safeMs / 1000);
  if (totalSeconds === 0) {
    return '0 seconds';
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const parts = [];
  if (minutes > 0) {
    parts.push(`${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`);
  }
  if (seconds > 0) {
    parts.push(`${seconds} ${seconds === 1 ? 'second' : 'seconds'}`);
  }
  return parts.join(' and ');
}
