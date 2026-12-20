# egg, exactly. — Voice Assistant

A hands-free voice assistant egg timer in my **egg, exactly.** series. It combines a zero-dependency natural-language intent parser and deadline-based dialog state machine, a standalone browser Voice Assistant UI using the Web Speech API, and an Alexa / Google Actions-compatible webhook server.

![egg, exactly. Voice Assistant UI](docs/voice-ready.png)

## Timing specification

All presets are calibrated for **large, fridge-cold eggs lowered into gently boiling water**:

| Preset | Time | Result |
| --- | --- | --- |
| **Soft** | 6 minutes (360 s) | runny & golden |
| **Medium** | 8 minutes (480 s) | jammy centre |
| **Hard** | 11 minutes (660 s) | firm all the way |
| **Ice bath** | 2 minutes (120 s) | cold plunge to stop cooking (always started separately by the user — never auto-started) |

Timers track absolute monotonic / wall-clock deadlines (`endTimeMs`) rather than counting `setInterval` ticks, so background tab throttling, pauses, and stateless webhook turns do not drift.

## Requirements & install

- **Node.js 20+** (zero runtime or dev npm dependencies; no build step required).

```bash
git clone https://github.com/sumoward/egg-timer-voice.git
cd egg-timer-voice
npm start
```

Open `http://127.0.0.1:3000` in a browser. You can also serve the repository root from any static HTTP server if you only want the browser Voice Assistant UI without the webhook endpoints.

To run the linter and unit tests:

```bash
npm run check
```

## Supported voice commands

You can speak (push-to-talk with the button or `V`, or continuous listening) or type any natural utterance:

- **Start cooking**: `"soft boiled"`, `"start medium egg"`, `"hard"`, `"runny"`, `"jammy"`, `"firm"`
- **Ice bath**: `"start ice bath"`, `"ice bath"`, `"cool the eggs"`
- **Status**: `"how much time left"`, `"time remaining"`, `"status"`
- **Playback**: `"pause"`, `"resume"`, `"cancel"`, `"stop alarm"`
- **Help**: `"help"`, `"what can you do"`

When cooking completes, the browser UI plays a looping Web Audio chime and announces that the egg is done, waiting for you to explicitly trigger the 2-minute ice bath once the eggs leave the pot.

## Smart-speaker schemas & webhook endpoints

The included Node.js server (`src/server.js`) exposes three JSON webhook routes alongside the static UI:

- `POST /webhook/alexa` — Alexa Skills Kit (ASK) v1.0 fulfillment (`LaunchRequest`, `IntentRequest`, `SessionEndedRequest`), matching [`skill/alexa-interaction-model.json`](skill/alexa-interaction-model.json).
- `POST /webhook/google` — legacy Google Conversational Actions / Dialogflow-format demo, matching [`skill/google-actions-schema.json`](skill/google-actions-schema.json). Google retired [Conversational Actions](https://developers.google.com/assistant/ca-sunset); this is not a publishable Google Assistant integration.
- `POST /webhook/utterance` — Generic `{ "sessionId": "...", "utterance": "..." }` endpoint for local voice bridges or Home Assistant integrations.
- `GET /health` — Health check endpoint.

Example local test:

```bash
curl -s http://127.0.0.1:3000/webhook/utterance \
  -H 'Content-Type: application/json' \
  -d '{"sessionId":"kitchen","utterance":"start medium egg"}'
```

## Platform limitations

I want to be upfront about what works out of the box and where browser or voice-platform constraints apply:

- **Web Speech Recognition browser support**: `SpeechRecognition` / `webkitSpeechRecognition` is supported in Chromium-based browsers and Safari (over `https://` or `http://localhost` / `http://127.0.0.1`), and is unavailable in Firefox and headless environments. When unavailable or if microphone permission is denied, the UI automatically falls back to the text-command input and quick utterance buttons.
- **Browser audio autoplay & background tabs**: Web Audio chimes require an initial user interaction to unlock `AudioContext`, and mobile browsers may suspend background tabs completely. Deadlines stay accurate once the tab is active again, but a suspended browser tab cannot guarantee an audible alarm in the background.
- **Smart-speaker deployment**: The webhook server is a local demo; do not expose it publicly as-is. Before submitting an Alexa skill, use an ASK-compatible endpoint with request signature, timestamp and skill-ID validation, register the interaction model, and test the reminder behavior on a device. A conversational response cannot send an unsolicited completion chime after the session ends.

## Documentation

- Wiki: https://github.com/sumoward/egg-timer-voice/wiki
- AI lessons learned: https://github.com/sumoward/egg-timer-voice/wiki/AI-Lessons-Learned

Seed pages for the wiki are kept in [`wiki/`](wiki/) in this repository.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Participation is covered by [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Accessibility notes are in [ACCESSIBILITY.md](ACCESSIBILITY.md). For security issues, see [SECURITY.md](SECURITY.md).

## Licence

MIT — see [LICENSE](LICENSE).
