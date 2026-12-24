import { BLOOMS, LAYOUTS, fetchSource } from './prompt.js';
import { Engine } from './engine.js';
import { SAMPLES } from './samples.js';
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const MODELS = {
  better: { id: 'onnx-community/Qwen3.5-4B-ONNX-OPT', dtype: 'q4f16', name: 'Better answers', gb: 2.8 },
  quick:  { id: 'onnx-community/Qwen3.5-2B-ONNX-OPT', dtype: 'q4f16', name: 'Quicker, more mistakes', gb: 1.4 },
};
let engine = null, busy = false, card = null, asked = [], error = '', shown = [], tick;

/* ---------- controls ---------- */
for (const [k, l] of Object.entries(LAYOUTS)) $('layout').append(el('option', { value: k, textContent: l.label }));
for (const [k, b] of Object.entries(BLOOMS)) {
  const lab = el('label', {}, el('input', { type: 'radio', name: 'bloom', value: k, checked: k === 'evaluate' }), b.label, el('small', { textContent: b.verb }));
  lab.style.setProperty('--c', `var(--${k})`); $('ladder').append(lab);
}
$('samples').append('Ready-made examples, no download needed: ');
for (const s of SAMPLES) $('samples').append(el('button', { type: 'button', textContent: s.topic, onclick: () => { if (!busy) useSample(s); } }));
function useSample(s) {
  error = ''; card = { ...structuredClone(s), sample: true };
  $('topic').value = s.topic; $('layout').value = s.layout; document.querySelector(`[name=bloom][value=${s.bloom}]`).checked = true; render();
}

/* ---------- drawing ---------- */
const editable = (node, set) => { node.contentEditable = 'plaintext-only'; node.spellcheck = true; node.title = 'Click to edit'; node.oninput = () => set(node.textContent.trim()); return node; };
function drawStage(box, canEdit) {
  const c = card; box.replaceChildren(); box.dataset.layout = c.layout;
  document.documentElement.style.setProperty('--lv', `var(--${c.bloom})`);
  const q = el('p', { className: 'q', textContent: c.question || 'Thinking of a question…' });
  q.classList.toggle('long', c.question.length > 75);
  if (canEdit && c.question && !busy) editable(q, v => c.question = v);
  box.append(el('div', { className: 'tag', textContent: `${c.topic}, ${BLOOMS[c.bloom].label}` }), q);
  if (c.options.length) box.append(el('div', { className: 'opts' }, ...c.options.map((o, i) => { const d = el('div', { textContent: o }); return canEdit && !busy ? editable(d, v => c.options[i] = v) : d; })));
  if (c.layout === 'scale') box.append(el('div', { className: 'line' }, el('i', {}, ...Array.from({ length: 5 }, () => el('b'))), el('span', {}, el('em', { textContent: 'Disagree' }), el('em', { textContent: 'Agree' }))));
}
function render() {
  drawStage($('stage'), true);
  const a = $('answers'), c = card; a.replaceChildren();
  if (error) a.append(el('p', { className: 'error', textContent: error }));
  const block = (title, key) => { if (!c[key]) return ''; const p = el('p', { textContent: c[key] }); return el('div', {}, el('h2', { textContent: title }), busy ? p : editable(p, v => c[key] = v)); };
  if (c.points.length) {
    if (!c.sample) {
      const w = el('p', { className: 'warn' }, el('strong', { textContent: 'Check before use. ' }), 'A small AI wrote this and it can get facts wrong. Click any text to edit it.');
      if (c.source) w.append(' Facts looked up in ', el('a', { href: c.source.url, target: '_blank', rel: 'noopener', textContent: `${c.source.site}: ${c.source.title}` }), '.');
      a.append(w);
    }
    a.append(el('div', {}, el('h2', { textContent: 'Key points' }), el('ol', {}, ...c.points.map((p, i) => { const li = el('li', { textContent: p }); return busy ? li : editable(li, v => c.points[i] = v); }))));
  }
  a.append(block('Watch out for', 'misconception'), block('Ask next', 'followUp'));
  const sup = el('div', { className: 'support' }, block('Hint', 'hint'), block('Sentence starter', 'starter'));
  if (c.words.length) sup.append(el('div', {}, el('h2', { textContent: 'Key words' }), el('p', { textContent: c.words.join(', ') })));
  a.append(sup); buttons();
}
function buttons() {
  $('go').disabled = busy; $('go').textContent = busy ? 'Working…' : 'Make a question';
  $('present').disabled = busy || !card?.question; $('another').disabled = busy; $('redo').disabled = busy || !card?.question;
}

/* ---------- AI model ---------- */
async function gpuProblem() {
  const a = await navigator.gpu?.requestAdapter().catch(() => null);
  if (!a) return 'This browser or computer cannot run the AI (it needs WebGPU). Try an up-to-date Chrome or Edge. The examples still work.';
  if (!a.features.has('shader-f16')) return 'This computer’s graphics chip does not support the AI model. The examples still work.';
}
function drawEngine(state, extra) {
  const box = $('engine'); box.replaceChildren();
  if (state === 'off') {
    const s = el('select', { ariaLabel: 'AI model' }, ...Object.entries(MODELS).map(([k, m]) => el('option', { value: k, textContent: `${m.name} (${m.gb} GB)` })));
    s.value = localStorage.qmModel in MODELS ? localStorage.qmModel : 'better';
    const saved = localStorage.qmSaved?.split(',') || [];
    const b = el('button', { type: 'button', onclick: () => start(s.value).catch(() => {}) });
    const name = () => b.textContent = saved.includes(s.value) ? 'Start the AI' : 'Download the AI (once)';
    s.onchange = name; name(); box.append(s, b);
  } else if (state === 'loading') box.append(el('span', { id: 'loadText', textContent: 'Getting the AI ready' }), el('progress', { id: 'loadBar', max: 100, value: 0 }));
  else box.append(extra);
}
async function start(key = $('engine').querySelector('select')?.value || 'better') {
  if (engine) return engine.load();
  const bad = await gpuProblem(); if (bad) { drawEngine('msg', bad); throw new Error(bad); }
  localStorage.qmModel = key; drawEngine('loading'); navigator.storage.persist?.();
  engine = new Engine(MODELS[key]);
  try {
    await engine.load(p => {
      if (p.status !== 'progress_total' || !$('loadBar')) return;
      $('loadBar').value = p.progress;
      $('loadText').textContent = p.progress >= 99.9 ? 'Warming up' : `Loading ${(p.loaded / 1e9).toFixed(1)} of ${(p.total / 1e9).toFixed(1)} GB`;
    });
    localStorage.qmSaved = [...new Set([...(localStorage.qmSaved?.split(',') || []), key])].filter(Boolean).join(',');
    drawEngine('msg', `AI ready on this computer (${MODELS[key].name.toLowerCase()})`);
  } catch (e) {
    engine.w?.terminate(); engine = null; drawEngine('off');
    throw new Error(`The AI could not start: ${e.message}. If memory is short, close other programs or pick the quicker model.`);
  }
}

/* ---------- making a card ---------- */
async function make(keepQuestion = false) {
  if (busy) return;
  const topic = $('topic').value.trim(); if (!topic) { $('topic').focus(); return; }
  const choices = { topic, age: $('age').value, bloom: document.querySelector('[name=bloom]:checked').value, layout: $('layout').value, notes: $('notes').value.trim() };
  if (!engine && !(localStorage.qmSaved || '').split(',').includes($('engine').querySelector('select')?.value) && $('engine').querySelector('select')) {
    const m = MODELS[$('engine').querySelector('select').value];
    if (!confirm(`This needs a one-off ${m.gb} GB download from Hugging Face, saved in this browser. Download it now?`)) return;
  }
  let old = card;
  if (keepQuestion) Object.assign(choices, { topic: old.topic, bloom: old.bloom, layout: old.layout, fixed: { question: old.question, options: old.options } });
  busy = true; error = '';
  const blank = { question: '', options: [], points: [], misconception: '', followUp: '', hint: '', starter: '', words: [] };
  card = { ...blank, ...choices, ...(choices.fixed || {}) }; render();
  try {
    await start();
    let source = null;
    if (!choices.notes && $('wiki').checked) source = await fetchSource(choices.topic).catch(() => null);
    const meta = { ...choices, source };
    const done = await engine.compose({ ...choices, source: source?.text || '', avoid: asked.filter(a => a.topic === choices.topic).map(a => a.q) }, c => { card = { ...c, ...meta }; render(); });
    card = { ...done, ...meta }; asked.push({ topic: choices.topic, q: done.question });
  } catch (e) { error = e.message; if (!card.question) card.question = 'No question yet'; }
  busy = false; render();
}
$('form').onsubmit = e => { e.preventDefault(); make(); };
$('another').onclick = () => make();
$('redo').onclick = () => make(true);

/* ---------- class view ---------- */
function drawPoints() { $('showPoints').replaceChildren(...shown.map(s => el('li', { className: s.aid ? 'aid' : '', textContent: s.text }))); const left = card.points.length - shown.filter(s => !s.aid).length; $('reveal').disabled = !left; $('reveal').textContent = left ? `Reveal a point (${left} left)` : 'All points shown'; }
const aid = (label, key) => { const text = `${label}: ${card[key]}`; if (card[key] && !shown.some(s => s.text === text)) shown.unshift({ aid: true, text }); drawPoints(); };
$('present').onclick = () => { shown = []; $('show').hidden = false; drawStage($('showStage'), false); drawPoints(); $('show').requestFullscreen?.().catch(() => {}); $('reveal').focus(); };
$('reveal').onclick = () => { const n = shown.filter(s => !s.aid).length; if (card.points[n]) shown.push({ text: card.points[n] }); drawPoints(); };
$('hintBtn').onclick = () => aid('Hint', 'hint'); $('starterBtn').onclick = () => aid('Start with', 'starter');
const close = () => { if ($('show').hidden) return; $('show').hidden = true; clearInterval(tick); $('clock').textContent = ''; if (document.fullscreenElement) document.exitFullscreen(); $('present').focus(); };
$('close').onclick = close;
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) close(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
for (const b of document.querySelectorAll('[data-t]')) b.onclick = () => {
  clearInterval(tick); const end = Date.now() + b.dataset.t * 1000;
  const f = () => { const s = Math.max(0, Math.ceil((end - Date.now()) / 1000)); $('clock').textContent = s ? `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}` : 'Time!'; if (!s) clearInterval(tick); };
  f(); tick = setInterval(f, 250);
};

drawEngine('off'); useSample(SAMPLES[0]); $('topic').value = '';
gpuProblem().then(b => b && drawEngine('msg', b));
