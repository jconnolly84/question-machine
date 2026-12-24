// Makes cards with the online AI. Same load() and compose() as Engine, but nothing is downloaded.
import { clean, LAYOUTS } from './prompt.js';
const SAY = {
  code: 'That access code is not right.',
  busy: 'Too many requests from this network. Wait a minute and try again.',
  daily: 'Today’s free allowance has run out. It resets at midnight UTC. The examples still work.',
  ai: 'The online AI had a problem. Try again in a moment.',
};
const LABELS = { MISCONCEPTION: 'misconception', 'FOLLOW-UP': 'followUp', HINT: 'hint', STARTER: 'starter' };
export function parseCard(text, { layout, fixed }) {
  const card = { question: '', options: [], points: [], misconception: '', followUp: '', hint: '', starter: '', words: [] };
  // Some models write FOLLOW-UP with a special hyphen.
  for (const l of text.replace(/[\u2010\u2011]/g, '-').split('\n')) {
    const m = l.match(/^[\s*#\-•\d.]*(QUESTION|OPTION|POINT|MISCONCEPTION|FOLLOW-UP|HINT|STARTER|WORDS)\b[\s*\dA-D]*:(.*)$/i); if (!m) continue;
    const k = m[1].toUpperCase(), v = clean(m[2]); if (!v) continue;
    if (k === 'QUESTION') card.question ||= v;
    else if (k === 'OPTION') { if (card.options.length < LAYOUTS[layout].options) card.options.push(v); }
    else if (k === 'POINT') { if (card.points.length < 6) card.points.push(v); }
    else if (k === 'WORDS') card.words = v.split(/[,;]/).map(clean).filter(Boolean).slice(0, 6);
    else card[LABELS[k]] = k === 'STARTER' ? v.replace(/[.…\s]*$/, ' …') : v;
  }
  if (fixed) { card.question = fixed.question; card.options = [...fixed.options]; }
  return card;
}
export class OnlineEngine {
  constructor(url, code) { this.url = url.replace(/\/$/, ''); this.code = code; }
  async post(path, body = {}) {
    let r;
    try { r = await fetch(this.url + path, { method: 'POST', headers: { authorization: `Bearer ${this.code}`, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(90000) }); }
    catch (e) { throw new Error(e.name === 'TimeoutError' ? 'The online AI took too long. Try again.' : 'Could not reach the online AI. Check the internet connection, or the school network may be blocking it.'); }
    if (r.ok) return r;
    const why = (await r.json().catch(() => ({}))).error;
    throw Object.assign(new Error(SAY[why] || 'The online AI could not answer. A school filter may be blocking it.'), { why });
  }
  async load() {
    // A filter's block page can come back as a normal page, so check for our own reply.
    const j = await (await this.post('/check')).json().catch(() => null);
    if (!j?.ok) throw new Error('The school network seems to be blocking the online AI.');
  }
  // Now and then a card comes back unfinished, so try once more before giving up.
  async compose(choices, onUpdate) {
    const whole = c => c.hint && c.starter && c.words.length;
    const first = await this.attempt(choices, onUpdate).catch(e => { if (e.why !== 'part') throw e; });
    return first && whole(first) ? first : this.attempt(choices, onUpdate).catch(e => { if (first) return first; throw e; });
  }
  async attempt({ topic, age, bloom, layout, notes = '', source = '', avoid = [], fixed }, onUpdate = () => {}) {
    const r = await this.post('/card', { topic, age, bloom, layout, source: notes || source, avoid: avoid.slice(-3), fixed });
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader(); let text = '';
    try { for (;;) { const { done, value } = await reader.read(); if (done) break; text += value; onUpdate(parseCard(text, { layout, fixed })); } }
    catch { throw new Error('The connection dropped before the card was finished. Try again.'); }
    const card = parseCard(text, { layout, fixed });
    if (!card.question || card.points.length < 2 || !card.followUp || card.options.length < LAYOUTS[layout].options) throw Object.assign(new Error('The AI’s answer was incomplete. Try again.'), { why: 'part' });
    return card;
  }
}
