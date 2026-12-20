import { PHASES, PRESETS } from './constants.js';
import { EggTimerDialog } from './dialog.js';
import { formatDurationClock } from './parser.js';
import { AlarmChime, VoiceSpeaker } from './audio.js';

const RING_CIRCUMFERENCE = 2 * Math.PI * 86;

const dialog = new EggTimerDialog({
  now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
});
const chime = new AlarmChime();

let recognition = null;
let isListening = false;
let continuousMode = false;
let suppressRecognition = false;
let resumeListeningTimer = null;

const speaker = new VoiceSpeaker({
  onStart: () => {
    suppressRecognition = true;
    if (resumeListeningTimer !== null) {
      clearTimeout(resumeListeningTimer);
      resumeListeningTimer = null;
    }
    if (recognition && isListening) {
      try {
        recognition.abort();
      } catch {
        // Ignore abort race
      }
    }
  },
  onEnd: () => {
    if (resumeListeningTimer !== null) {
      clearTimeout(resumeListeningTimer);
    }
    resumeListeningTimer = setTimeout(() => {
      suppressRecognition = false;
      resumeListeningTimer = null;
      if (continuousMode && recognition && !isListening) {
        try {
          recognition.continuous = true;
          recognition.start();
        } catch {
          // Ignore restart race
        }
      }
    }, 350);
  },
});

const els = {
  phasePill: document.getElementById('phase-pill'),
  ringProgress: document.getElementById('ring-progress'),
  clockReadout: document.getElementById('clock-readout'),
  clockSub: document.getElementById('clock-sub'),
  presetBtns: Array.from(document.querySelectorAll('.preset-btn')),
  btnIceBath: document.getElementById('btn-ice-bath'),
  btnPauseResume: document.getElementById('btn-pause-resume'),
  btnStopAlarm: document.getElementById('btn-stop-alarm'),
  btnCancel: document.getElementById('btn-cancel'),
  btnPtt: document.getElementById('btn-ptt'),
  pttLabel: document.getElementById('ptt-label'),
  toggleContinuous: document.getElementById('toggle-continuous'),
  toggleTts: document.getElementById('toggle-tts'),
  speechBanner: document.getElementById('speech-banner'),
  commandForm: document.getElementById('command-form'),
  commandInput: document.getElementById('command-input'),
  chips: Array.from(document.querySelectorAll('.chip')),
  transcriptLog: document.getElementById('transcript-log'),
};

const SpeechRecognitionCtor =
  window.SpeechRecognition || window.webkitSpeechRecognition || null;

function appendLog(role, text) {
  const entry = document.createElement('div');
  entry.className = `log-entry ${role}`;
  const label = document.createElement('span');
  label.className = 'log-role';
  label.textContent = role === 'user' ? 'You' : 'Assistant';
  entry.appendChild(label);
  entry.appendChild(document.createTextNode(text));
  els.transcriptLog.appendChild(entry);
  while (els.transcriptLog.children.length > 10) {
    els.transcriptLog.removeChild(els.transcriptLog.firstChild);
  }
  els.transcriptLog.scrollTop = els.transcriptLog.scrollHeight;
}

function setBanner(text, state = 'ready') {
  els.speechBanner.textContent = text;
  els.speechBanner.dataset.state = state;
}

function updateListeningUi(listening) {
  isListening = listening;
  els.btnPtt.dataset.listening = String(listening);
  els.pttLabel.textContent = listening ? 'Listening…' : 'Push to talk';
}

function phaseLabel(state) {
  switch (state.phase) {
    case PHASES.COOKING: {
      const preset = state.preset ? PRESETS[state.preset] : null;
      return preset ? `Cooking · ${preset.label}` : 'Cooking';
    }
    case PHASES.PAUSED:
      return state.pausedFrom === PHASES.ICE_BATH ? 'Paused · Ice bath' : 'Paused';
    case PHASES.COOK_DONE:
      return 'Cooking complete';
    case PHASES.ICE_BATH:
      return 'Ice bath · 2 min';
    case PHASES.ICE_BATH_DONE:
      return 'Ready to peel';
    default:
      return 'Ready';
  }
}

function phaseSubtitle(state) {
  switch (state.phase) {
    case PHASES.COOKING: {
      const preset = state.preset ? PRESETS[state.preset] : null;
      return preset ? preset.description : 'Gentle boil';
    }
    case PHASES.PAUSED:
      return 'Say "resume" to continue';
    case PHASES.COOK_DONE:
      return 'Remove eggs, then start 2-min ice bath';
    case PHASES.ICE_BATH:
      return 'Cold plunge to stop cooking';
    case PHASES.ICE_BATH_DONE:
      return 'Cooled and ready to peel';
    default:
      return 'Say soft, medium, or hard';
  }
}

function render() {
  const state = dialog.getState();

  els.phasePill.textContent = phaseLabel(state);
  els.phasePill.dataset.phase = state.phase;

  els.clockReadout.textContent = formatDurationClock(state.remainingMs);
  els.clockSub.textContent = phaseSubtitle(state);

  const offset = RING_CIRCUMFERENCE * (1 - state.progress);
  els.ringProgress.style.strokeDasharray = String(RING_CIRCUMFERENCE);
  els.ringProgress.style.strokeDashoffset = String(offset);
  els.ringProgress.dataset.phase = state.phase;

  els.presetBtns.forEach((btn) => {
    const active =
      state.preset === btn.dataset.preset &&
      (state.phase === PHASES.COOKING ||
        state.phase === PHASES.PAUSED ||
        state.phase === PHASES.COOK_DONE);
    btn.setAttribute('aria-pressed', String(active));
  });

  const canPause = state.phase === PHASES.COOKING || state.phase === PHASES.ICE_BATH;
  const canResume = state.phase === PHASES.PAUSED;
  els.btnPauseResume.disabled = !(canPause || canResume);
  els.btnPauseResume.textContent = canResume ? 'Resume' : 'Pause';

  els.btnCancel.disabled = state.phase === PHASES.IDLE && !state.alarmActive;

  els.btnStopAlarm.hidden = !state.alarmActive;
  els.btnIceBath.classList.toggle('highlight', state.phase === PHASES.COOK_DONE);

  if (state.alarmActive) {
    chime.startLoop();
  } else {
    chime.stop();
  }
}

function submitUtterance(utterance, { logUser = true } = {}) {
  const trimmed = utterance.trim();
  if (!trimmed) {
    return;
  }
  chime.unlock();
  if (logUser) {
    appendLog('user', trimmed);
  }
  const result = dialog.handleUtterance(trimmed);
  appendLog('assistant', result.speech);
  speaker.speak(result.speech);
  render();
}

function setupSpeechRecognition() {
  if (!SpeechRecognitionCtor) {
    els.btnPtt.disabled = true;
    els.toggleContinuous.disabled = true;
    setBanner(
      'Web Speech Recognition is unavailable in this browser. Use the text-command input or quick buttons below.',
      'fallback',
    );
    return;
  }

  recognition = new SpeechRecognitionCtor();
  recognition.lang = 'en-US';
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    updateListeningUi(true);
    setBanner(
      continuousMode
        ? 'Continuous listening active — speak any egg timer command.'
        : 'Listening… say a command like "soft boiled" or "how much time left".',
      'listening',
    );
  };

  recognition.onresult = (event) => {
    if (suppressRecognition || speaker.isSpeaking()) {
      return;
    }
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const transcript = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        submitUtterance(transcript);
      } else {
        interim += transcript;
      }
    }
    if (interim) {
      setBanner(`Hearing: “${interim.trim()}”`, 'listening');
    }
  };

  recognition.onerror = (event) => {
    if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
      continuousMode = false;
      els.toggleContinuous.checked = false;
      setBanner(
        'Microphone permission denied. You can still type commands or tap the buttons below.',
        'fallback',
      );
    } else if (event.error !== 'no-speech') {
      setBanner(`Voice input paused (${event.error}). Try again or type a command.`, 'ready');
    }
  };

  recognition.onend = () => {
    updateListeningUi(false);
    if (continuousMode && !suppressRecognition && !speaker.isSpeaking()) {
      try {
        recognition.continuous = true;
        recognition.start();
      } catch {
        // Ignore rapid restart race
      }
    } else if (!suppressRecognition) {
      setBanner('Voice ready. Click Push to talk (or press V) to speak a command.', 'ready');
    }
  };

  setBanner('Voice ready. Click Push to talk (or press V) to speak a command.', 'ready');
}

function startPushToTalk() {
  if (!recognition) {
    return;
  }
  chime.unlock();
  if (isListening) {
    recognition.stop();
    return;
  }
  recognition.continuous = continuousMode;
  try {
    recognition.start();
  } catch {
    // Already started
  }
}

els.presetBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    submitUtterance(`start ${btn.dataset.preset} egg`);
  });
});

els.btnIceBath.addEventListener('click', () => {
  submitUtterance('start ice bath');
});

els.btnPauseResume.addEventListener('click', () => {
  const state = dialog.getState();
  submitUtterance(state.phase === PHASES.PAUSED ? 'resume' : 'pause');
});

els.btnStopAlarm.addEventListener('click', () => {
  submitUtterance('stop alarm');
});

els.btnCancel.addEventListener('click', () => {
  submitUtterance('cancel');
});

els.btnPtt.addEventListener('click', () => {
  startPushToTalk();
});

els.toggleContinuous.addEventListener('change', (event) => {
  continuousMode = event.target.checked;
  if (!recognition) {
    return;
  }
  if (continuousMode) {
    recognition.continuous = true;
    if (!isListening) {
      startPushToTalk();
    }
  } else if (isListening) {
    recognition.stop();
  }
});

els.toggleTts.addEventListener('change', (event) => {
  speaker.enabled = event.target.checked;
  if (!speaker.enabled) {
    speaker.stop();
  }
});

els.commandForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const value = els.commandInput.value;
  if (value.trim()) {
    submitUtterance(value);
    els.commandInput.value = '';
  }
});

els.chips.forEach((chip) => {
  chip.addEventListener('click', () => {
    submitUtterance(chip.dataset.utterance);
  });
});

window.addEventListener('keydown', (event) => {
  if (
    event.key.toLowerCase() === 'v' &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    document.activeElement !== els.commandInput
  ) {
    event.preventDefault();
    startPushToTalk();
  }
});

function tickLoop() {
  const tickResult = dialog.tick();
  if (tickResult.changed && tickResult.speech) {
    appendLog('assistant', tickResult.speech);
    speaker.speak(tickResult.speech);
  }
  render();
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    tickLoop();
  }
});

setupSpeechRecognition();
render();
setInterval(tickLoop, 200);
