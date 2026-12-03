import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '.');
const index = JSON.parse(readFileSync(join(root, 'ocp', 'frentes.json'), 'utf8'));
const fronts = new Set();
for (const front of index.frentes) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(front.slug) || fronts.has(front.slug)) {
    throw new Error('Identidad de frente inválida o duplicada.');
  }
  if (typeof front.nombre !== 'string' || !front.nombre.trim()) throw new Error('Frente sin nombre.');
  if (!['README.md', 'OBJETO-CANONICO.md'].includes(front.entrada)) throw new Error('Entrada de frente inválida.');
  const dir = join(root, 'frentes', front.slug);
  if (!lstatSync(dir).isDirectory()) throw new Error('Carpeta de frente inválida: ' + front.slug);
  const entry = join(dir, front.entrada);
  if (!lstatSync(entry).isFile() || !readFileSync(entry, 'utf8').trim()) {
    throw new Error('Entrada de frente sin contenido: ' + front.slug);
  }
  fronts.add(front.slug);
}
const dirs = readdirSync(join(root, 'frentes'), { withFileTypes: true });
const actual = dirs.filter(entry => entry.isDirectory() || entry.isSymbolicLink()).map(entry => entry.name).sort();
const expected = [...fronts].sort();
if (!fronts.size || JSON.stringify(expected) !== JSON.stringify(actual)) {
  throw new Error('La carpeta de frentes no coincide con el registro aprobado: ' + actual.join(', '));
}
console.log(JSON.stringify({ resultado: 'PASS', repositorio: index.repositorio, frentes: expected }));
