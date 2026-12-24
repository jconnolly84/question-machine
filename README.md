# The Question Machine

Type a topic, choose a thinking level from Bloom's taxonomy, and get a classroom question to project, with key points for the teacher. There are two kinds of AI to choose from: an online one (nothing to download, needs an access code) and one that is downloaded once and then runs inside the teacher's browser.

Live site: https://jconnolly84.github.io/question-machine/

## Host your own copy on GitHub Pages
1. Create a repository and add everything in this folder, keeping the folder structure.
2. Open **Settings > Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`.

There is no build step. To run it locally: `python -m http.server 8000`, then open http://localhost:8000.

## The online AI
`online/` holds a small Cloudflare Worker that passes questions to Cloudflare Workers AI. It works within Cloudflare's free daily allowance, which everyone using the site shares (roughly 400 cards a day when tested in December 2026). It keeps the account private, checks the access code, and can only make question cards.

1. Create a free Cloudflare account. In `online/wrangler.jsonc`, set `ALLOWED_ORIGINS` to your own site.
2. In the `online` folder: `npx wrangler login`, `npx wrangler deploy`, then `npx wrangler secret put ACCESS_CODE`.
3. Put the address it prints into `js/config.js`. Opening that address also shows whether a school network allows it.

Run `node online/test.mjs` to check the code without Cloudflare. To change the access code, run the `secret put` command again.

## What a teacher needs
For the online AI: any up-to-date browser, the access code, and a network that allows the Worker's address.

For the downloaded AI:
- An up-to-date Chrome or Edge on a computer whose graphics chip supports WebGPU with `shader-f16`.
- One download from Hugging Face, saved in the browser afterwards: about 2.8 GB ("Better answers") or 1.4 GB ("Quicker, more mistakes").
- A school network that allows `huggingface.co` and its download hosts, `cdn.jsdelivr.net`, and optionally `simple.wikipedia.org` and `en.wikipedia.org`.

Without these, the ready-made examples still work.

## Privacy
With the downloaded AI, questions, answers and pasted notes stay on the computer. With the online AI, the topic and any pasted notes go to Cloudflare, which says it does not train on them or keep them after answering. Do not include pupils' names or details. The access code is saved in the browser. With the downloaded AI, if Wikipedia lookup is on, the topic is sent to Wikipedia. Hugging Face and jsDelivr see ordinary download requests.

## Accuracy
AI models get facts wrong, small ones especially. The key points are a draft for a teacher to check, never something to show unread.

## Files
- `js/prompt.js`: Bloom's levels, question styles, worked examples, Wikipedia lookup
- `js/engine.js`: builds a card step by step
- `js/online.js`, `js/config.js`: use the online AI
- `online/`: the Cloudflare Worker
- `js/worker.js`: runs the model and stores it in the browser
- `js/samples.js`: hand-written examples
- `bench.html`: model test page. In the browser console: `run('onnx-community/Qwen3.5-4B-ONNX-OPT')`

Models: online, Google Gemma 4 26B on Cloudflare; downloaded, Qwen3.5 2B and 4B (Apache 2.0), ONNX versions by onnx-community on Hugging Face.
