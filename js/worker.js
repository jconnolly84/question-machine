// Runs the model off the main thread so the page stays responsive.
import { env, AutoTokenizer, AutoModelForCausalLM, TextStreamer, InterruptableStoppingCriteria } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';

// The browser's normal cache rejects very large files, so model files are streamed to
// the browser's private file storage (OPFS) instead. A ".ok" marker means "fully saved".
const dirP = navigator.storage.getDirectory().then(r => r.getDirectoryHandle('models', { create: true }));
const nameOf = r => encodeURIComponent(typeof r === 'string' ? r : r.url).slice(-200);
env.useBrowserCache = false;
env.useCustomCache = true;
env.customCache = {
  async match(req) {
    try {
      const d = await dirP, n = nameOf(req);
      const size = Number(await (await (await d.getFileHandle(n + '.ok')).getFile()).text());
      const f = await (await d.getFileHandle(n)).getFile();
      if (f.size !== size) return undefined;
      return new Response(f.stream(), { headers: { 'content-length': String(size), 'content-type': n.endsWith('.wasm') ? 'application/wasm' : n.endsWith('js') ? 'text/javascript' : 'application/octet-stream' } });
    } catch { return undefined; }
  },
  async put(req, res, progress) {
    const d = await dirP, n = nameOf(req), total = Number(res.headers.get('content-length')) || 0;
    const w = await (await d.getFileHandle(n, { create: true })).createWritable();
    let loaded = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      await w.write(value); loaded += value.length;
      progress?.({ progress: total ? 100 * loaded / total : 0, loaded, total });
    }
    await w.close();
    const ok = await (await d.getFileHandle(n + '.ok', { create: true })).createWritable();
    await ok.write(String(loaded)); await ok.close();
  },
};

let tok, model;
const stop = new InterruptableStoppingCriteria();
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      const progress_callback = p => self.postMessage({ type: 'progress', p });
      tok = await AutoTokenizer.from_pretrained(data.model, { progress_callback });
      model = await AutoModelForCausalLM.from_pretrained(data.model, { dtype: data.dtype, device: data.device, progress_callback });
      self.postMessage({ type: 'ready' });
    } else if (data.type === 'generate') {
      stop.reset();
      // "prefill" starts the reply for the model, which keeps it on format.
      const prompt = tok.apply_chat_template(data.messages, { add_generation_prompt: true, tokenize: false, enable_thinking: false }) + data.prefill;
      const inputs = tok(prompt, { add_special_tokens: false });
      let text = '';
      const until = new RegExp(data.until);
      const streamer = new TextStreamer(tok, { skip_prompt: true, skip_special_tokens: true, callback_function: t => {
        text += t; self.postMessage({ type: 'token', id: data.id, text });
        if (until.test(text)) stop.interrupt();
      } });
      await model.generate({ ...inputs, max_new_tokens: data.max, do_sample: true, temperature: data.temperature, top_p: 0.9, repetition_penalty: 1.05, streamer, stopping_criteria: stop });
      self.postMessage({ type: 'done', id: data.id, text });
    } else if (data.type === 'stop') stop.interrupt();
  } catch (e) { self.postMessage({ type: 'error', message: String(e?.message || e) }); }
};
self.postMessage({ type: 'boot' }); // the page waits for this before sending 'load'
