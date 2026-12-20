# Setup and Build

Use Node.js 20 or later. There are no npm dependencies or build step.

```sh
npm start
```

Open http://127.0.0.1:3000. Use localhost or HTTPS for microphone access. If Web Speech is unavailable, use the text input or quick commands. `npm run check` runs the linter and tests.

The server provides local JSON endpoints for generic utterances, Alexa and Google/Dialogflow-style payloads. The files under `skill/` are integration schemas, not published skills. A live deployment requires separate verification of platform support, request authentication and HTTPS.
