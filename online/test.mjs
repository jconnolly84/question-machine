// Checks the Worker and the page's reader without Cloudflare: node online/test.mjs
import assert from 'node:assert/strict';
import worker, { readChoices, messagesFor } from './worker.js';
import { OnlineEngine, parseCard } from '../js/online.js';

const CARD = `QUESTION: Which matters more: warmth or light?
OPTION: Warmth
OPTION: Light
POINT: Plants need light to make food.
POINT: Most seeds need warmth to sprout.
POINT: Too much heat can harm a plant.
POINT: Some plants grow well in shade.
MISCONCEPTION: Pupils may think soil is a plant’s food, but plants make their own.
FOLLOW\u2011UP: What would you test first?
HINT: Think about a cupboard.
STARTER: I think plants need ...
WORDS: light, warmth, seed`;
export function fakeAI({ reply = CARD, error, seen = [] } = {}) {
  return { run: async (model, input) => {
    seen.push({ model, input }); if (error) throw new Error(error);
    const enc = new TextEncoder(), ev = o => `data: ${JSON.stringify(o)}\n\n`;
    // Half in each reply format, some thinking to be hidden, cut into awkward byte pieces (splits the ’ character too).
    const h = reply.length >> 1;
    const all = enc.encode(ev({ choices: [{ delta: { reasoning_content: 'SECRET THOUGHT' } }] }) + ev({ choices: [{ delta: { content: reply.slice(0, h) } }] }) + ev({ response: reply.slice(h) }) + 'data: [DONE]\n\n');
    let i = 0;
    return new ReadableStream({ async pull(c) { if (i >= all.length) return c.close(); c.enqueue(all.slice(i, i += 7)); await new Promise(r => setTimeout(r, input.slow || 0)); } });
  } };
}
export const fakeEnv = (o = {}) => ({ MODEL: 'test-model', ALLOWED_ORIGINS: 'http://ok.test', ACCESS_CODE: 'right-code', LIMIT: { limit: async () => ({ success: !o.limited }) }, AI: fakeAI(o) });

if (import.meta.main) {
  const good = { topic: 'Plants', age: 'ages 7 to 11', bloom: 'evaluate', layout: 'versus' };
  const viaPage = (env, code = 'right-code', origin = 'http://ok.test') => {
    globalThis.fetch = (u, o) => worker.fetch(new Request(u, { ...o, headers: { ...o.headers, origin } }), env);
    return new OnlineEngine('http://w.test/', code);
  };
  const why = (p, w) => assert.rejects(p, e => e.why === w);

  const seen = []; let updates = 0;
  const env = fakeEnv({ seen }), page = viaPage(env); await page.load();
  const c = await page.compose({ ...good, notes: 'my notes', source: 'wiki' }, () => updates++);
  assert.equal(c.options.length, 2); assert.equal(c.points.length, 4); assert.match(c.misconception, /plant’s/); assert.equal(c.starter, 'I think plants need …');
  assert.equal(c.followUp, 'What would you test first?');
  assert.ok(!JSON.stringify(c).includes('SECRET')); assert.ok(updates > 1);
  assert.match(seen[0].input.messages.at(-1).content, /my notes/); assert.doesNotMatch(seen[0].input.messages.at(-1).content, /wiki/);

  const fixed = { question: 'My own?', options: ['A', 'B'] };
  assert.equal((await page.compose({ ...good, fixed })).question, 'My own?');
  assert.match(seen[1].input.messages.at(-1).content, /QUESTION: My own\?\nOPTION: A/);

  await why(viaPage(fakeEnv(), 'wrong').load(), 'code');
  await why(viaPage({ ...fakeEnv(), ACCESS_CODE: undefined }, '').load(), 'code');
  await why(viaPage(fakeEnv(), 'right-code', 'http://bad.test').load(), 'origin');
  await why(viaPage(fakeEnv({ limited: true })).load(), 'busy');
  await why(viaPage(fakeEnv({ error: '4006: you have used up your daily free allocation of 10,000 neurons' })).compose(good), 'daily');
  await why(viaPage(fakeEnv({ error: 'boom' })).compose(good), 'ai');
  await why(page.compose({ ...good, layout: 'constructor' }), 'request');
  await assert.rejects(viaPage(fakeEnv({ reply: 'QUESTION: Half a card' })).compose(good), /incomplete/);
  const half = [], retry = viaPage(fakeEnv({ seen: half }));
  retry.attempt = (a => function (...x) { return half.tries++ ? a.apply(this, x) : Promise.reject(Object.assign(new Error('x'), { why: 'part' })); })(OnlineEngine.prototype.attempt); half.tries = 0;
  assert.equal((await retry.compose(good)).points.length, 4); assert.equal(half.tries, 2);
  const once = []; await why(viaPage(fakeEnv({ seen: once, error: 'boom' })).compose(good), 'ai'); assert.equal(once.length, 1);
  assert.equal(readChoices({ ...good, bloom: 'nope' }), null); assert.equal(readChoices(null), null);
  assert.equal(messagesFor(readChoices(good)).length, 4);
  assert.equal(parseCard('**QUESTION:** Hi?\n1. POINT: x\nOPTION A: y', { layout: 'versus' }).options[0], 'y');
  const pre = await worker.fetch(new Request('http://w.test/card', { method: 'OPTIONS', headers: { origin: 'http://ok.test' } }), fakeEnv());
  assert.equal(pre.status, 204); assert.equal(pre.headers.get('access-control-allow-origin'), 'http://ok.test');
  assert.match(await (await worker.fetch(new Request('http://w.test/'), fakeEnv())).text(), /It works/);
  console.log('All checks passed');
}
