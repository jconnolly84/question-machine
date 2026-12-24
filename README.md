# The Question Machine

Type a topic, choose a thinking level from Bloom's taxonomy, and get a classroom question to project, with key points for the teacher. The AI model runs inside the teacher's browser: no server, accounts or API keys.

Live site: https://jconnolly84.github.io/question-machine/

## Host your own copy on GitHub Pages
1. Create a repository and add everything in this folder, keeping the folder structure.
2. Open **Settings > Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`.

There is no build step. To run it locally: `python -m http.server 8000`, then open http://localhost:8000.

## What a teacher needs
- An up-to-date Chrome or Edge on a computer whose graphics chip supports WebGPU with `shader-f16`.
- One download from Hugging Face, saved in the browser afterwards: about 2.8 GB ("Better answers") or 1.4 GB ("Quicker, more mistakes").
- A school network that allows `huggingface.co` and its download hosts, `cdn.jsdelivr.net`, and optionally `simple.wikipedia.org` and `en.wikipedia.org`.

Without these, the ready-made examples still work.

## Privacy
Questions, answers and pasted notes stay on the computer. If Wikipedia lookup is on, the topic is sent to Wikipedia. Hugging Face and jsDelivr see ordinary download requests.

## Accuracy
Small models get facts wrong. The key points are a draft for a teacher to check, never something to show unread.

## Files
- `js/prompt.js`: Bloom's levels, question styles, worked examples, Wikipedia lookup
- `js/engine.js`: builds a card step by step
- `js/worker.js`: runs the model and stores it in the browser
- `js/samples.js`: hand-written examples
- `bench.html`: model test page. In the browser console: `run('onnx-community/Qwen3.5-4B-ONNX-OPT')`

Models: Qwen3.5 2B and 4B (Apache 2.0), ONNX versions by onnx-community on Hugging Face.
