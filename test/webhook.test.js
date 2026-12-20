import assert from 'node:assert/strict';
import test from 'node:test';
import { PHASES } from '../src/constants.js';
import { createAppServer } from '../src/server.js';
import {
  SessionStore,
  handleAlexaRequest,
  handleGenericUtterance,
  handleGoogleRequest,
} from '../src/webhook.js';

function createClock(startMs = 1_700_000_000_000) {
  let current = startMs;
  return {
    now: () => current,
    advance(ms) {
      current += ms;
      return current;
    },
  };
}

test('Alexa webhook handles LaunchRequest, StartEggIntent, TimeRemainingIntent, and StartIceBathIntent', () => {
  const clock = createClock(100_000);

  const launch = handleAlexaRequest(
    { request: { type: 'LaunchRequest' } },
    { now: clock.now },
  );
  assert.equal(launch.version, '1.0');
  assert.equal(launch.response.shouldEndSession, false);
  assert.match(launch.response.outputSpeech.text, /egg, exactly/i);

  const start = handleAlexaRequest(
    {
      session: { attributes: launch.sessionAttributes },
      request: {
        type: 'IntentRequest',
        intent: {
          name: 'StartEggIntent',
          slots: { doneness: { value: 'medium' } },
        },
      },
    },
    { now: clock.now },
  );
  assert.equal(start.sessionAttributes.timerState.phase, PHASES.COOKING);
  assert.equal(start.sessionAttributes.timerState.preset, 'medium');
  assert.equal(start.sessionAttributes.timerState.endTimeMs, 100_000 + 480_000);

  clock.advance(180_000);
  const remaining = handleAlexaRequest(
    {
      session: { attributes: start.sessionAttributes },
      request: {
        type: 'IntentRequest',
        intent: { name: 'TimeRemainingIntent' },
      },
    },
    { now: clock.now },
  );
  assert.match(remaining.response.outputSpeech.text, /5 minutes left/i);

  // Advance past cooking completion: must enter cook_done, never auto-start ice bath
  clock.advance(300_000);
  const doneCheck = handleAlexaRequest(
    {
      session: { attributes: remaining.sessionAttributes },
      request: {
        type: 'IntentRequest',
        intent: { name: 'TimeRemainingIntent' },
      },
    },
    { now: clock.now },
  );
  assert.equal(doneCheck.sessionAttributes.timerState.phase, PHASES.COOK_DONE);

  const ice = handleAlexaRequest(
    {
      session: { attributes: doneCheck.sessionAttributes },
      request: {
        type: 'IntentRequest',
        intent: { name: 'StartIceBathIntent' },
      },
    },
    { now: clock.now },
  );
  assert.equal(ice.sessionAttributes.timerState.phase, PHASES.ICE_BATH);
  assert.equal(ice.sessionAttributes.timerState.endTimeMs, clock.now() + 120_000);

  const ended = handleAlexaRequest(
    {
      session: { attributes: ice.sessionAttributes },
      request: { type: 'SessionEndedRequest' },
    },
    { now: clock.now },
  );
  assert.equal(ended.response.shouldEndSession, true);
});

test('Google Actions webhook handles structured intents and natural queryText', () => {
  const clock = createClock(500_000);

  const started = handleGoogleRequest(
    {
      session: { id: 'g-1', params: {} },
      handler: { name: 'start_egg' },
      intent: { params: { doneness: { resolved: 'soft' } } },
    },
    { now: clock.now },
  );
  assert.equal(started.state.phase, PHASES.COOKING);
  assert.equal(started.state.preset, 'soft');
  assert.match(started.prompt.firstSimple.speech, /6-minute soft egg/i);

  clock.advance(60_000);
  const query = handleGoogleRequest(
    {
      session: started.session,
      queryResult: { queryText: 'how much time left' },
    },
    { now: clock.now },
  );
  assert.match(query.fulfillmentText, /5 minutes left/i);
});

test('Generic utterance webhook isolates state by sessionId', () => {
  const clock = createClock(900_000);
  const store = new Map();

  const a = handleGenericUtterance(
    { sessionId: 'kitchen-a', utterance: 'soft boiled' },
    { store, now: clock.now },
  );
  const b = handleGenericUtterance(
    { sessionId: 'kitchen-b', utterance: 'hard' },
    { store, now: clock.now },
  );
  assert.equal(a.state.preset, 'soft');
  assert.equal(b.state.preset, 'hard');
});

test('Alexa and Dialogflow webhooks persist timers across sessions via SessionStore', () => {
  const clock = createClock(1_200_000);
  const store = new SessionStore({ maxEntries: 2, ttlMs: 60_000 });

  // Alexa starts in session 1, then checks remaining time in session 2 without sessionAttributes
  handleAlexaRequest(
    {
      context: { System: { user: { userId: 'amzn1.user.1' } } },
      request: {
        type: 'IntentRequest',
        intent: { name: 'StartEggIntent', slots: { doneness: { value: 'soft' } } },
      },
    },
    { store, now: clock.now },
  );
  clock.advance(30_000);
  const alexaStatus = handleAlexaRequest(
    {
      context: { System: { user: { userId: 'amzn1.user.1' } } },
      request: {
        type: 'IntentRequest',
        intent: { name: 'TimeRemainingIntent' },
      },
    },
    { store, now: clock.now },
  );
  assert.match(alexaStatus.response.outputSpeech.text, /5 minutes and 30 seconds left/i);

  // Dialogflow sends string session names across turns
  const dfSession = 'projects/egg-timer/agent/sessions/df-123';
  handleGoogleRequest(
    {
      session: dfSession,
      queryResult: { queryText: 'start medium egg' },
    },
    { store, now: clock.now },
  );
  clock.advance(20_000);
  const dfStatus = handleGoogleRequest(
    {
      session: dfSession,
      queryResult: { queryText: 'how much time left' },
    },
    { store, now: clock.now },
  );
  assert.match(dfStatus.fulfillmentText, /7 minutes and 40 seconds left/i);

  // SessionStore bounds capacity and skips idle no-op sessions
  handleGenericUtterance(
    { sessionId: 'noop-user', utterance: 'hello there' },
    { store, now: clock.now },
  );
  assert.equal(store.size, 2);

  handleGenericUtterance(
    { sessionId: 'third-user', utterance: 'hard' },
    { store, now: clock.now },
  );
  assert.equal(store.size, 2);
});

test('HTTP server serves static UI, health check, and webhook endpoints', async () => {
  const clock = createClock(1_000_000);
  const server = createAppServer({ now: clock.now });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    assert.deepEqual(await healthRes.json(), {
      status: 'ok',
      service: 'egg-timer-voice',
    });

    const uiRes = await fetch(`${baseUrl}/`);
    assert.equal(uiRes.status, 200);
    const html = await uiRes.text();
    assert.match(html, /egg, exactly\./);

    const utteranceRes = await fetch(`${baseUrl}/webhook/utterance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: 's1', utterance: 'start medium egg' }),
    });
    assert.equal(utteranceRes.status, 200);
    const payload = await utteranceRes.json();
    assert.equal(payload.state.preset, 'medium');
    assert.equal(payload.state.remainingMs, 480_000);

    const badJsonRes = await fetch(`${baseUrl}/webhook/alexa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-valid-json',
    });
    assert.equal(badJsonRes.status, 400);

    const gitRes = await fetch(`${baseUrl}/.git/HEAD`);
    assert.equal(gitRes.status, 404);

    const serverSrcRes = await fetch(`${baseUrl}/src/server.js`);
    assert.equal(serverSrcRes.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
