// Loads the model and builds a question card step by step.
import { buildMessages, clean, LAYOUTS } from './prompt.js';
export const MODEL = { id: 'onnx-community/Qwen3.5-2B-ONNX-OPT', dtype: 'q4f16' };
export class Engine {
  constructor(model = MODEL) { this.model = model; this.jobs = new Map(); this.n = 0; }
  load(onProgress = () => {}) {
    return this.ready ||= new Promise((resolve, reject) => {
      const w = this.w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      w.onerror = e => reject(new Error(e.message || 'The AI engine could not start.'));
      w.onmessage = ({ data: d }) => {
        if (d.type === 'boot') w.postMessage({ type: 'load', model: this.model.id, dtype: this.model.dtype, device: 'webgpu' });
        else if (d.type === 'progress') onProgress(d.p);
        else if (d.type === 'ready') resolve();
        else if (d.type === 'token') this.jobs.get(d.id)?.onText?.(d.text);
        else if (d.type === 'done') { this.jobs.get(d.id)?.resolve(d.text); this.jobs.delete(d.id); }
        else if (d.type === 'error') { const e = new Error(d.message); reject(e); for (const j of this.jobs.values()) j.reject(e); this.jobs.clear(); }
      };
    });
  }
  generate(messages, prefill, { until = '\\n', max = 70, temperature = 0.5, onText } = {}) {
    const id = ++this.n;
    return new Promise((resolve, reject) => { this.jobs.set(id, { resolve, reject, onText }); this.w.postMessage({ type: 'generate', id, messages, prefill, until, max, temperature }); });
  }
  // choices: topic, age, bloom, layout, notes (teacher's own), source (looked up), avoid, fixed {question, options}
  async compose(choices, onUpdate = () => {}) {
    const { layout, notes = '', source = '', fixed } = choices, need = LAYOUTS[layout].options;
    const card = { question: '', options: [], points: [], misconception: '', followUp: '', hint: '', starter: '', words: [] };
    const upd = () => onUpdate(structuredClone(card));
    const first = s => clean(s.split('\n').find(x => x.trim()) || '');
    // Step 1: the question. A looked-up source is left out here: it makes questions sound like comprehension tests.
    let msgs = buildMessages({ ...choices, source: notes }), sofar = '';
    const line = async (label, start = '', opt = {}) => {
      const pre = `${label}:${start ? ' ' + start : ''}`;
      const t = first(await this.generate(msgs, sofar + pre, opt));
      const val = clean((start ? start + ' ' : '') + t);
      sofar += `${label}: ${val}\n`;
      return val;
    };
    if (fixed) { card.question = fixed.question; card.options = [...fixed.options]; }
    else {
      card.question = layout === 'odd' ? 'Which is the odd one out, and why?' : await line('QUESTION', '', { temperature: 0.8 });
      if (layout === 'odd') sofar = `QUESTION: ${card.question}\n`;
      upd();
      for (let i = 0; i < need; i++) { card.options.push(await line('OPTION', '', { max: 20 })); upd(); }
    }
    // Step 2: the answers, now with the source text.
    msgs = buildMessages({ ...choices, source: notes || source });
    sofar = `QUESTION: ${card.question}\n` + card.options.map(o => `OPTION: ${o}\n`).join('');
    const starts = layout === 'scale' ? ['Agree:', 'Agree:', 'Disagree:', 'Disagree:'] : ['', '', '', ''];
    for (const s of starts) { const p = await line('POINT', s); if (p && !card.points.includes(p)) card.points.push(p); upd(); }
    card.misconception = await line('MISCONCEPTION', 'Pupils may think'); upd();
    card.followUp = await line('FOLLOW-UP'); upd();
    card.hint = await line('HINT'); upd();
    card.starter = (await line('STARTER', '', { max: 30 })).replace(/[.…\s]*$/, ' …'); upd();
    card.words = (await line('WORDS', '', { max: 30 })).split(/[,;]/).map(clean).filter(Boolean).slice(0, 5); upd();
    return card;
  }
}
