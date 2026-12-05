import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '.');
const index = JSON.parse(readFileSync(join(root, 'ocp', 'frentes.json'), 'utf8'));
const fronts = new Set();

const unitFiles = [
  'AGENTS.md',
  'OCP.md',
  'CORPUS-DIRECTRICES.md',
  'PROMPT-ASISTENTE-AI-STUDIO-v0.1.0.md',
  'PROMPT-CONSTRUCTOR-v0.1.0.txt',
];

function readUnitFile(dir, name) {
  const path = join(dir, name);
  if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) {
    throw new Error('Falta un archivo regular de la unidad: ' + path);
  }
  const content = readFileSync(path, 'utf8');
  if (!content.trim()) throw new Error('Archivo de unidad vacío: ' + path);
  return content;
}

function verifyUnit(dir) {
  const docs = Object.fromEntries(unitFiles.map(name => [name, readUnitFile(dir, name)]));
  const sections = [...docs['OCP.md'].matchAll(/^## (\d+)\. /gm)];
  if (sections.length !== 13 || sections.some((item, position) => Number(item[1]) !== position + 1)) {
    throw new Error('El OCP debe contener sus trece secciones en orden: ' + dir);
  }
  for (const section of ['Entrada y alcance', 'Directorio de trabajo', 'CI-Lab', 'Traspaso y retorno']) {
    if (!docs['AGENTS.md'].split(/\r?\n/).includes('## ' + section)) {
      throw new Error('Falta la sección ' + section + ' en el AGENTS.md de ' + dir);
    }
  }
  if (!lstatSync(join(dir, 'fuentes'), { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error('Falta la carpeta de fuentes de ' + dir);
  }
  const citations = [...docs['CORPUS-DIRECTRICES.md'].matchAll(/\]\((fuentes\/[\w.-]+\.txt)\) «([^»]+)»/g)];
  if (!citations.length) throw new Error('Falta fuente literal en el CDD de ' + dir);
  for (const [, file, literal] of citations) {
    if (!readUnitFile(dir, file).includes(literal)) {
      throw new Error('El literal no coincide con su fuente: ' + join(dir, file));
    }
  }
}

verifyUnit(root);
readUnitFile(join(root, 'ocp'), 'TRASPASO-DE-TAREAS.md');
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
  verifyUnit(dir);
  fronts.add(front.slug);
}
const dirs = readdirSync(join(root, 'frentes'), { withFileTypes: true });
const actual = dirs.filter(entry => entry.isDirectory() || entry.isSymbolicLink()).map(entry => entry.name).sort();
const expected = [...fronts].sort();
if (!fronts.size || JSON.stringify(expected) !== JSON.stringify(actual)) {
  throw new Error('La carpeta de frentes no coincide con el registro aprobado: ' + actual.join(', '));
}
console.log(JSON.stringify({ resultado: 'PASS', repositorio: index.repositorio, frentes: expected, unidadesVerificadas: expected.length + 1 }));
