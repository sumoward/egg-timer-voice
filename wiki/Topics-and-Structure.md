# Topics and Structure

`src/parser.js` maps utterances to intents; `src/dialog.js` owns the state machine and depends on an injected clock. `constants.js` defines the timer durations.

`src/app.js` binds the browser controls, speech recognition and the dialog; `src/audio.js` handles spoken replies and the Web Audio chime. `src/webhook.js` translates platform payloads and manages bounded, process-local session state. `src/server.js` serves the public UI assets and exposes `/webhook/utterance`, `/webhook/alexa`, `/webhook/google` and `/health`.
