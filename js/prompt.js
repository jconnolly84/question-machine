// Turns the teacher's choices into a prompt, and the model's reply into data.
export const BLOOMS = {
  remember:   { label: 'Remember',   verb: 'recall',  brief: 'recall specific facts, names or terms', stems: 'What is, Name three, List, Which' },
  understand: { label: 'Understand', verb: 'explain', brief: 'explain an idea in their own words', stems: 'Why does, Explain how, What is the difference between' },
  apply:      { label: 'Apply',      verb: 'use',     brief: 'use what they know in a new, concrete, everyday situation', stems: 'How would you use, What would happen if, Work out' },
  analyse:    { label: 'Analyse',    verb: 'examine', brief: 'break something into parts, compare, or find causes and patterns', stems: 'How does X affect Y, Compare, What is the link between' },
  evaluate:   { label: 'Evaluate',   verb: 'judge',   brief: 'make a judgement and defend it with reasons', stems: 'Should, How far do you agree, Which matters most' },
  create:     { label: 'Create',     verb: 'invent',  brief: 'design or invent something new', stems: 'Design, Invent, How could you improve' },
};
export const LAYOUTS = {
  big:   { label: 'Big question',   rule: 'Write one open question.', options: 0 },
  versus:{ label: 'This or that',   rule: 'Write one question that makes pupils choose between two options. Both options must be defensible.', options: 2 },
  odd:   { label: 'Odd one out',    rule: 'Give four short items linked to the topic and ask which is the odd one out and why. Three items must share something that the fourth does not.', options: 4 },
  scale: { label: 'Agree or disagree', rule: 'The QUESTION must be a bold statement, not a question, that pupils could agree or disagree with.', options: 0 },
};
// One worked example per layout: small models copy a good example far better than they follow rules.
const EXAMPLES = {
  big: ['Zoos', 'Analyse', `QUESTION: How does living in a zoo change the way an animal behaves?
POINT: Animals in zoos do not need to hunt or search for food, so they may be less active.
POINT: Small enclosures can lead to repeated behaviours such as pacing.
POINT: Good zoos add puzzles, climbing areas and hidden food to encourage natural behaviour.
POINT: Animals born in zoos may not learn the skills needed to survive in the wild.`],
  versus: ['Zoos', 'Evaluate', `QUESTION: Which matters more: protecting a species, or the freedom of one animal?
OPTION: Protect the species
OPTION: Freedom for the animal
POINT: Zoo breeding programmes have helped to save some species from extinction.
POINT: Captive animals cannot roam or choose how they live.
POINT: Some animals bred in zoos can later be released into the wild.
POINT: Protecting wild habitats could help the species without keeping animals captive.`],
  odd: ['Zoos', 'Analyse', `QUESTION: Which is the odd one out, and why?
OPTION: Lion
OPTION: Tiger
OPTION: Penguin
OPTION: Leopard
POINT: Penguin is the odd one out because it is a bird and the others are big cats.
POINT: Lions, tigers and leopards are all mammals.
POINT: Penguins lay eggs, but big cats give birth to live young.
POINT: Another answer is possible if pupils give a good reason, such as lions living in groups.`],
  scale: ['Zoos', 'Evaluate', `QUESTION: Every zoo should be closed within ten years.
POINT: Agree: captive animals cannot live as they would in the wild.
POINT: Agree: some zoos put visitors before animal welfare.
POINT: Disagree: zoos have helped to save some species from extinction.
POINT: Disagree: zoos teach visitors why wildlife needs protecting.`],
};
const EXAMPLE_END = `
MISCONCEPTION: Pupils may think all zoo animals were caught in the wild, but many were born in captivity.
FOLLOW-UP: What would have to change for you to alter your answer?
HINT: Think about what the animal can and cannot do each day.
STARTER: Living in a zoo might affect an animal because ...
WORDS: captivity, conservation, habitat, welfare`;

const ask = (topic, age, level, brief, rule, source) => `${source ? `SOURCE TEXT:\n${source}\n\n` : ''}Topic: ${topic}
Pupils: ${age}
Thinking level: ${level}${brief ? ` (pupils must ${brief})` : ''}
Style: ${rule}
Use short sentences and words these pupils know.${source ? ' Use the source text for facts. Never mention the source text itself.' : ''}`;

export function buildMessages({ topic, age, bloom, layout, source = '', avoid = [] }) {
  const b = BLOOMS[bloom], l = LAYOUTS[layout], [et, el, ex] = EXAMPLES[layout];
  return [
    { role: 'system', content: 'You are an expert teacher. You write one short, thought-provoking classroom question with accurate key points that answer it. Use plain British English, no markdown. Use exactly the same labels and order as the example.' },
    { role: 'user', content: ask(et, 'ages 11 to 14', el, '', l.rule, '') },
    { role: 'assistant', content: ex + EXAMPLE_END },
    { role: 'user', content: ask(topic, age, b.label, b.brief, l.rule, source.trim().slice(0, 2500)) + (avoid.length ? `\nAsk something different from: ${avoid.slice(-3).join(' | ')}` : '') },
  ];
}
export const clean = s => s.replace(/<\/?[a-z_|]+>|\*\*|__|[<>]/gi, '').replace(/^[\s"“\-•]+|[\s"”]+$/g, '').trim();

// Looks the topic up on Simple English Wikipedia (then full Wikipedia). Only the topic is sent.
export async function fetchSource(topic) {
  for (const host of ['simple', 'en']) {
    const u = `https://${host}.wikipedia.org/w/api.php?` + new URLSearchParams({ action: 'query', generator: 'search', gsrsearch: topic, gsrlimit: '1', prop: 'extracts|info', inprop: 'url', explaintext: '1', exsectionformat: 'plain', exchars: '1200', redirects: '1', format: 'json', origin: '*' });
    const pages = (await (await fetch(u, { signal: AbortSignal.timeout(6000) })).json()).query?.pages;
    const p = pages && Object.values(pages)[0];
    if (p?.extract?.length > 250) return { title: p.title, url: p.fullurl, site: host === 'simple' ? 'Simple English Wikipedia' : 'Wikipedia', text: p.extract.trim() };
  }
  return null;
}
