# AI Lessons Learned — egg-timer-voice

Notes from building `egg-timer-voice` with an AI coding agent.

## What worked well

- **Separating the pure dialog state machine from browser and webhook adapters**: Keeping `src/parser.js` and `src/dialog.js` free of DOM and HTTP dependencies meant I could run the exact same state machine in the browser UI, in the Alexa/Google webhook handlers, and in deterministic `node:test` unit tests with an injected clock.
- **Injecting the clock for deadline-based timing**: Passing a `now()` function into `EggTimerDialog` made it trivial to verify zero drift across long simulated delays and pause/resume cycles without flaky `setTimeout` sleeps in tests, while letting the browser use `performance.now()` and stateless webhooks use `Date.now()`.
- **Zero-dependency tooling for CI reliability**: Using Node's built-in `node:test` runner and a small `scripts/lint.js` validator avoided package-lock churn and made GitHub Actions checks fast and reproducible across Node 20 and 22.
- **Capturing a real headless Chrome screenshot**: Rendering the running app in headless Chrome caught visual polish details immediately and gave me an accurate screenshot (`docs/voice-ready.png`) without mocking the UI.

## What needed care

- **Utterance precedence in rule-based parsing**: Short commands like `"stop alarm"` vs `"stop timer"` vs `"cancel"` can collide if regex order is sloppy. Matching specific alarm-silencing phrases before generic cancel rules kept the parser predictable.
- **Never auto-starting the ice bath**: It is tempting for a voice flow to chain timers automatically, so I added an explicit unit test advancing the clock well past cooking completion to prove the dialog stays in `cook_done` until the user explicitly asks to start the 2-minute ice bath.
- **Being honest about Web Speech and smart-speaker constraints**: Browser speech recognition varies across engines and requires user gesture / secure context, and conversational webhooks cannot push background chimes without platform timer APIs. Documenting those boundaries clearly prevents surprises.

## What I would do differently next time

- Add optional `localStorage` persistence in the browser UI so a hard page refresh during a boil can optionally restore an active wall-clock deadline.
- Add an Alexa Timers API adapter alongside the conversational webhook for hands-free hardware chimes when deployed as a hosted skill.
