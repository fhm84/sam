// Checks the translations in public/i18n: de and en have the same keys, value types and
// placeholders (written `{name}`, filled by `t(key, params)`), no text is empty, and every key the
// app names literally exists. Runs as part of `npm run lint`. Keys the code builds at runtime ('sheets.genres.' + genre) are not checked.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const languages = ['de', 'en'];

const flatten = (node, prefix = '', out = new Map()) => {
  for (const [key, value] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) flatten(value, path, out);
    else out.set(path, value);
  }
  return out;
};

const texts = Object.fromEntries(
  languages.map((lang) => [lang, flatten(JSON.parse(readFileSync(join(root, 'public/i18n', `${lang}.json`), 'utf8')))]),
);
const placeholders = (value) => (typeof value === 'string' ? (value.match(/\{\{?\s*\w+\s*\}?\}/g) ?? []).sort().join(' ') : '');
const kind = (value) => (Array.isArray(value) ? 'list' : typeof value);

const problems = [];
const [first, ...others] = languages;
for (const lang of others) {
  for (const key of texts[first].keys()) if (!texts[lang].has(key)) problems.push(`${key}: missing in ${lang}.json`);
  for (const key of texts[lang].keys()) if (!texts[first].has(key)) problems.push(`${key}: missing in ${first}.json`);
}
for (const [key, value] of texts[first]) {
  for (const lang of languages) {
    const text = texts[lang].get(key);
    if (text === '') problems.push(`${key}: empty in ${lang}.json`);
    if (typeof text === 'string' && text.includes('{{')) problems.push(`${key}: "{{…}}" in ${lang}.json, write placeholders as "{…}"`);
  }
  for (const lang of others) {
    if (!texts[lang].has(key)) continue;
    const other = texts[lang].get(key);
    if (kind(value) !== kind(other)) problems.push(`${key}: ${kind(value)} in ${first}.json, ${kind(other)} in ${lang}.json`);
    else if (placeholders(value) !== placeholders(other))
      problems.push(`${key}: placeholders "${placeholders(value)}" in ${first}.json, "${placeholders(other)}" in ${lang}.json`);
  }
}

// Literal keys in the app's code and templates, e.g. t('sheets.title') or 'sheets.title' | translate
const keys = texts[first];
const sections = new Set([...keys.keys()].map((key) => key.split('.')[0]));
const isKey = (name) => keys.has(name) || [...keys.keys()].some((key) => key.startsWith(`${name}.`));
const sources = readdirSync(join(root, 'src/app'), { recursive: true })
  .map(String)
  .filter((file) => /\.(ts|html)$/.test(file) && !file.endsWith('.spec.ts'));
for (const file of sources) {
  const content = readFileSync(join(root, 'src/app', file), 'utf8');
  for (const [, name] of content.matchAll(/\.replace(?:All)?\(\s*['"`]\{+(\w+)\}/g)) {
    problems.push(`{${name}}: filled in by hand in src/app/${file.replaceAll('\\', '/')}, use t(key, { ${name}: … })`);
  }
  for (const [, name] of content.matchAll(/['"`]([a-zA-Z]\w*(?:\.[\w-]+)+)['"`]/g)) {
    if (sections.has(name.split('.')[0]) && !isKey(name)) problems.push(`${name}: used in src/app/${file.replaceAll('\\', '/')}, missing in the translations`);
  }
}

if (problems.length) {
  console.error(`i18n: ${problems.length} problem(s)\n  ${[...new Set(problems)].join('\n  ')}`);
  process.exit(1);
}
console.log(`i18n: ${keys.size} keys, ${languages.join(' and ')} complete`);
