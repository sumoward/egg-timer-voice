# AI Lessons Learned — Egg, exactly — Voice Assistant

## Specific controls must win over loose phrase matching

[Devin Review on PR #1](https://github.com/sumoward/egg-timer-voice/pull/1) found that ice-bath control phrases could start the bath instead of pausing or canceling it. Specific controls now precede the general ice-bath match, and a timed wait is distinguished from a standalone pause. The browser also suspends or ignores recognition while synthesized speech is playing, plus a short cooldown, to avoid interpreting its own replies as commands.

## A conversation turn is not a durable timer session

Review found Alexa and Dialogflow timer state could be lost at turn/session boundaries. The agent keyed state to the appropriate user or session and bounded the in-memory store by time and size. The same PR hardened malformed-request handling and restricted static serving to public assets.

The Node 20/22 lint/test checks verified parsers and webhook flows without vendor devices. A real headless browser capture verified the UI rendered, not that a microphone or smart speaker worked.
