# Testing

`npm run check` runs the zero-dependency lint script and Node tests. The CI matrix runs lint and tests on Node 20 and 22. Tests cover utterance precedence, time jumps and pause/resume, explicit ice-bath start, and mocked/HTTP webhook flows with session continuity.

[Build PR #1](https://github.com/sumoward/egg-timer-voice/pull/1) captured the running browser UI in headless Chrome. That was not a microphone, speech recognition or speaker end-to-end test. Manually try equivalent voice and text commands in a supported browser and verify that spoken responses do not feed back into recognition. Live Alexa/Google devices and background mobile audio were not verified.
