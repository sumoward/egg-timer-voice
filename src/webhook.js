import { INTENTS, PRESETS } from './constants.js';
import { EggTimerDialog } from './dialog.js';
import { parseUtterance } from './parser.js';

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
  const requestType = body?.request?.type ?? '';
  const priorState = body?.session?.attributes?.timerState ?? null;
  const dialog = EggTimerDialog.fromJSON(priorState, { now });

  if (requestType === 'SessionEndedRequest') {
    return {
      version: '1.0',
      sessionAttributes: { timerState: dialog.toJSON() },
      response: { shouldEndSession: true },
    };
  }

  if (requestType === 'LaunchRequest') {
    const welcome =
      'Welcome to egg, exactly. Say "soft boiled" for 6 minutes, "medium" for 8 minutes, "hard" for 11 minutes, or "start ice bath" for 2 minutes.';
    return {
      version: '1.0',
      sessionAttributes: { timerState: dialog.toJSON() },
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
    const result = dialog.handleIntent(mapped);
    return {
      version: '1.0',
      sessionAttributes: { timerState: dialog.toJSON() },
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
  const priorState = body?.session?.params?.timerState ?? null;
  const dialog = EggTimerDialog.fromJSON(priorState, { now });

  const mapped = mapGoogleIntent(body);
  const result = dialog.handleIntent(mapped);

  return {
    session: {
      id: body?.session?.id ?? 'default',
      params: {
        ...(body?.session?.params ?? {}),
        timerState: dialog.toJSON(),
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
  const store = options.store instanceof Map ? options.store : new Map();
  const sessionId =
    typeof body?.sessionId === 'string' && body.sessionId.trim()
      ? body.sessionId.trim()
      : 'default';

  const existing = store.get(sessionId) ?? null;
  const dialog = EggTimerDialog.fromJSON(existing, { now });
  const result = dialog.handleUtterance(body?.utterance ?? '');
  store.set(sessionId, dialog.toJSON());

  return {
    sessionId,
    intent: result.intent,
    preset: result.preset,
    speech: result.speech,
    state: result.state,
  };
}
