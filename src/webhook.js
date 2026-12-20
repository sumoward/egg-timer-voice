import { INTENTS, PHASES, PRESETS } from './constants.js';
import { EggTimerDialog } from './dialog.js';
import { parseUtterance } from './parser.js';

export const DEFAULT_MAX_SESSIONS = 500;
export const DEFAULT_SESSION_TTL_MS = 2 * 60 * 60 * 1000;

export class SessionStore {
  constructor(options = {}) {
    this._maxEntries =
      Number.isInteger(options.maxEntries) && options.maxEntries > 0
        ? options.maxEntries
        : DEFAULT_MAX_SESSIONS;
    this._ttlMs =
      typeof options.ttlMs === 'number' && options.ttlMs > 0
        ? options.ttlMs
        : DEFAULT_SESSION_TTL_MS;
    this._entries = new Map();
  }

  get size() {
    return this._entries.size;
  }

  _prune(nowMs) {
    for (const [key, entry] of this._entries) {
      if (nowMs - entry.updatedAt > this._ttlMs) {
        this._entries.delete(key);
      }
    }
  }

  get(key, nowMs = Date.now()) {
    const entry = this._entries.get(key);
    if (!entry) {
      return null;
    }
    if (nowMs - entry.updatedAt > this._ttlMs) {
      this._entries.delete(key);
      return null;
    }
    return entry.state;
  }

  set(key, state, nowMs = Date.now()) {
    this._prune(nowMs);
    if (!state || (state.phase === PHASES.IDLE && !state.alarmActive)) {
      this._entries.delete(key);
      return;
    }
    if (this._entries.has(key)) {
      this._entries.delete(key);
    }
    while (this._entries.size >= this._maxEntries) {
      const oldestKey = this._entries.keys().next().value;
      this._entries.delete(oldestKey);
    }
    this._entries.set(key, { state, updatedAt: nowMs });
  }

  delete(key) {
    this._entries.delete(key);
  }
}

function readStoredState(store, key, nowMs) {
  if (!store || !key) {
    return null;
  }
  if (store instanceof SessionStore) {
    return store.get(key, nowMs);
  }
  if (store instanceof Map) {
    return store.get(key) ?? null;
  }
  return null;
}

function writeStoredState(store, key, state, nowMs) {
  if (!store || !key) {
    return;
  }
  if (store instanceof SessionStore) {
    store.set(key, state, nowMs);
    return;
  }
  if (store instanceof Map) {
    if (!state || (state.phase === PHASES.IDLE && !state.alarmActive)) {
      store.delete(key);
    } else {
      store.set(key, state);
    }
  }
}

function resolvePresetFromSlot(rawValue) {
  if (!rawValue || typeof rawValue !== 'string') {
    return null;
  }
  const lower = rawValue.trim().toLowerCase();
  if (PRESETS[lower]) {
    return lower;
  }
  const parsed = parseUtterance(lower);
  return parsed.intent === INTENTS.START_COOK ? parsed.preset : null;
}

function mapAlexaIntent(intentObj) {
  const name = intentObj?.name ?? '';
  switch (name) {
    case 'StartEggIntent': {
      const slot = intentObj.slots?.doneness;
      const resolvedId =
        slot?.resolutions?.resolutionsPerAuthority?.[0]?.values?.[0]?.value?.id;
      const preset = resolvePresetFromSlot(resolvedId || slot?.value);
      return { intent: INTENTS.START_COOK, preset };
    }
    case 'StartIceBathIntent':
      return { intent: INTENTS.START_ICE_BATH, preset: null };
    case 'TimeRemainingIntent':
      return { intent: INTENTS.TIME_LEFT, preset: null };
    case 'PauseTimerIntent':
    case 'AMAZON.PauseIntent':
      return { intent: INTENTS.PAUSE, preset: null };
    case 'ResumeTimerIntent':
    case 'AMAZON.ResumeIntent':
      return { intent: INTENTS.RESUME, preset: null };
    case 'CancelTimerIntent':
    case 'AMAZON.CancelIntent':
      return { intent: INTENTS.CANCEL, preset: null };
    case 'StopAlarmIntent':
    case 'AMAZON.StopIntent':
      return { intent: INTENTS.STOP_ALARM, preset: null };
    case 'AMAZON.HelpIntent':
      return { intent: INTENTS.HELP, preset: null };
    default:
      return { intent: INTENTS.UNKNOWN, preset: null };
  }
}

export function handleAlexaRequest(body, options = {}) {
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  const nowMs = now();
  const store = options.store ?? null;
  const requestType = body?.request?.type ?? '';
  const alexaUserId =
    body?.context?.System?.user?.userId || body?.session?.user?.userId || null;
  const storeKey = alexaUserId ? `alexa:${alexaUserId}` : null;
  const priorState =
    body?.session?.attributes?.timerState ??
    readStoredState(store, storeKey, nowMs);
  const dialog = EggTimerDialog.fromJSON(priorState, { now });

  if (requestType === 'SessionEndedRequest') {
    const nextState = dialog.toJSON();
    writeStoredState(store, storeKey, nextState, nowMs);
    return {
      version: '1.0',
      sessionAttributes: { timerState: nextState },
      response: { shouldEndSession: true },
    };
  }

  if (requestType === 'LaunchRequest') {
    const welcome =
      'Welcome to egg, exactly. Say "soft boiled" for 6 minutes, "medium" for 8 minutes, "hard" for 11 minutes, or "start ice bath" for 2 minutes.';
    const nextState = dialog.toJSON();
    writeStoredState(store, storeKey, nextState, nowMs);
    return {
      version: '1.0',
      sessionAttributes: { timerState: nextState },
      response: {
        outputSpeech: { type: 'PlainText', text: welcome },
        reprompt: {
          outputSpeech: {
            type: 'PlainText',
            text: 'Would you like a soft, medium, or hard egg?',
          },
        },
        card: {
          type: 'Simple',
          title: 'egg, exactly.',
          content: welcome,
        },
        shouldEndSession: false,
      },
    };
  }

  if (requestType === 'IntentRequest') {
    const mapped = mapAlexaIntent(body?.request?.intent);
    const result = dialog.handleIntent(mapped, nowMs);
    const nextState = dialog.toJSON();
    writeStoredState(store, storeKey, nextState, nowMs);
    return {
      version: '1.0',
      sessionAttributes: { timerState: nextState },
      response: {
        outputSpeech: { type: 'PlainText', text: result.speech },
        reprompt: {
          outputSpeech: {
            type: 'PlainText',
            text: 'Say "how much time left", "pause", "start ice bath", or "cancel".',
          },
        },
        card: {
          type: 'Simple',
          title: 'egg, exactly.',
          content: result.speech,
        },
        shouldEndSession: false,
      },
    };
  }

  return {
    version: '1.0',
    sessionAttributes: { timerState: dialog.toJSON() },
    response: {
      outputSpeech: {
        type: 'PlainText',
        text: 'Unsupported Alexa request type.',
      },
      shouldEndSession: true,
    },
  };
}

function mapGoogleIntent(body) {
  const handlerName = body?.handler?.name || body?.intent?.name || '';
  const paramDoneness =
    body?.intent?.params?.doneness?.resolved ||
    body?.intent?.params?.doneness?.original ||
    body?.queryResult?.parameters?.doneness;

  switch (handlerName) {
    case 'start_egg':
      return {
        intent: INTENTS.START_COOK,
        preset: resolvePresetFromSlot(paramDoneness),
      };
    case 'start_ice_bath':
      return { intent: INTENTS.START_ICE_BATH, preset: null };
    case 'time_remaining':
      return { intent: INTENTS.TIME_LEFT, preset: null };
    case 'pause_timer':
      return { intent: INTENTS.PAUSE, preset: null };
    case 'resume_timer':
      return { intent: INTENTS.RESUME, preset: null };
    case 'cancel_timer':
      return { intent: INTENTS.CANCEL, preset: null };
    case 'stop_alarm':
      return { intent: INTENTS.STOP_ALARM, preset: null };
    default: {
      const queryText =
        body?.intent?.query ||
        body?.queryResult?.queryText ||
        body?.utterance ||
        '';
      return parseUtterance(queryText);
    }
  }
}

export function handleGoogleRequest(body, options = {}) {
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  const nowMs = now();
  const store = options.store ?? null;
  const sessionId =
    typeof body?.session === 'string'
      ? body.session
      : typeof body?.session?.id === 'string'
        ? body.session.id
        : 'default';
  const sessionParams =
    body?.session && typeof body.session === 'object' && body.session.params
      ? body.session.params
      : {};
  const storeKey = `google:${sessionId}`;
  const priorState =
    sessionParams.timerState ?? readStoredState(store, storeKey, nowMs);
  const dialog = EggTimerDialog.fromJSON(priorState, { now });

  const mapped = mapGoogleIntent(body);
  const result = dialog.handleIntent(mapped, nowMs);
  const nextState = dialog.toJSON();
  writeStoredState(store, storeKey, nextState, nowMs);

  return {
    session: {
      id: sessionId,
      params: {
        ...sessionParams,
        timerState: nextState,
      },
    },
    prompt: {
      override: false,
      firstSimple: {
        speech: result.speech,
        text: result.speech,
      },
    },
    fulfillmentText: result.speech,
    state: result.state,
  };
}

export function handleGenericUtterance(body, options = {}) {
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  const nowMs = now();
  const store =
    options.store instanceof SessionStore || options.store instanceof Map
      ? options.store
      : new SessionStore();
  const sessionId =
    typeof body?.sessionId === 'string' && body.sessionId.trim()
      ? body.sessionId.trim()
      : 'default';

  const existing = readStoredState(store, sessionId, nowMs);
  const dialog = EggTimerDialog.fromJSON(existing, { now });
  const result = dialog.handleUtterance(body?.utterance ?? '', nowMs);
  writeStoredState(store, sessionId, dialog.toJSON(), nowMs);

  return {
    sessionId,
    intent: result.intent,
    preset: result.preset,
    speech: result.speech,
    state: result.state,
  };
}
