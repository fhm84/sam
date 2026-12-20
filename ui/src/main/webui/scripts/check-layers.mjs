// Checks the layer rules of src/app (see ARCHITECTURE.md): a feature uses no other feature,
// shared/ uses no feature, and core/ uses neither a feature nor shared/components. Resolves
// every relative import, static and lazy (import('…')), specs included. Runs as part of
// `npm run lint`.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const app = join(import.meta.dirname, '..', 'src', 'app');

/** The layer a path under src/app belongs to: 'features/<name>', 'shared/components', 'shared', 'core', … */
const layerOf = (file) => {
  const [top, sub] = relative(app, file).split(/[\\/]/);
  if (top === 'features') return `features/${sub}`;
  if (top === 'shared' && sub === 'components') return 'shared/components';
  return top;
};

const forbidden = (from, to) => {
  if (from === to) return false;
  if (from.startsWith('features/')) return to.startsWith('features/');
  if (from.startsWith('shared')) return to.startsWith('features/');
  if (from === 'core') return to.startsWith('features/') || to === 'shared/components';
  return false;
};

const imports = /(?:from\s+|import\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g;
const problems = [];
const files = readdirSync(app, { recursive: true })
  .map(String)
  .filter((file) => file.endsWith('.ts'));
for (const file of files) {
  const path = join(app, file);
  const from = layerOf(path);
  for (const [, target] of readFileSync(path, 'utf8').matchAll(imports)) {
    const to = layerOf(resolve(dirname(path), target));
    if (forbidden(from, to)) problems.push(`src/app/${file.replaceAll('\\', '/')}: ${from} imports ${to} (${target})`);
  }
}

if (problems.length) {
  console.error(`layers: ${problems.length} forbidden import(s)\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`layers: ${files.length} files, no forbidden imports`);
