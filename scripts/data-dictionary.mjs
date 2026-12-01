#!/usr/bin/env node
/**
 * Regenerates docs/data-dictionary.md (DB document section 1.4) from
 * backend/prisma/schema.prisma.
 *
 *   node scripts/data-dictionary.mjs           # write the file
 *   node scripts/data-dictionary.mjs --check   # fail if it is out of date
 *
 * This exists because the dictionary has drifted from the schema twice: models
 * were added and nobody remembered to hand-edit the table. Generating it means
 * the only way to be wrong is to not run it, which --check catches in CI.
 *
 * Encryption is marked two ways in the schema and both are reported:
 *   - `/// @encrypted`      prisma-field-encryption, done by the client
 *   - `// app-encrypted`    AES-256-GCM written by src/lib/fieldCrypto.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCHEMA = join(root, 'backend/prisma/schema.prisma');
const OUT = join(root, 'docs/data-dictionary.md');

const schema = readFileSync(SCHEMA, 'utf8');

/** Blocks of `model X { ... }` and `enum X { ... }`, in file order. */
function blocks(kind) {
  const out = [];
  const re = new RegExp(`^${kind} (\\w+) \\{([\\s\\S]*?)^\\}`, 'gm');
  let m;
  while ((m = re.exec(schema))) out.push({ name: m[1], body: m[2], docs: docsAbove(m.index) });
  return out;
}

/** `///` lines immediately above a declaration are its documentation. */
function docsAbove(index) {
  const before = schema.slice(0, index).split('\n');
  const lines = [];
  for (let i = before.length - 2; i >= 0; i--) {
    const t = before[i].trim();
    if (t.startsWith('///')) lines.unshift(t.replace(/^\/\/\/\s?/, ''));
    else break;
  }
  return lines.join(' ');
}

const enums = blocks('enum');
const enumValues = new Map(
  enums.map((e) => [e.name, e.body.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//'))]),
);

/** Text inside `open(...)`, counting nested parentheses. Null when absent. */
function balanced(text, open) {
  const start = text.indexOf(open);
  if (start === -1) return null;
  let depth = 0;
  for (let i = start + open.length - 1; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') {
      depth--;
      if (depth === 0) return text.slice(start + open.length, i);
    }
  }
  return null;
}

const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').trim();

function fields(body) {
  const rows = [];
  let pending = [];
  for (const raw of body.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('///')) { pending.push(line.replace(/^\/\/\/\s?/, '')); continue; }
    if (line.startsWith('//') || line.startsWith('@@')) continue;

    // name  Type  attrs...   // trailing comment
    const split = line.split(/\s+\/\/\s?/);
    const trailing = split.length > 1 ? split.slice(1).join(' // ') : '';
    const parts = split[0].trim().split(/\s+/);
    const [name, type, ...attrs] = parts;
    if (!name || !type) { pending = []; continue; }

    const base = type.replace(/[?\[\]]/g, '');
    const attrText = attrs.join(' ');
    const docText = pending.join(' ');
    pending = [];

    // Relation fields are navigation, not columns.
    if (attrText.includes('@relation') && !attrText.includes('fields:')) continue;
    const isRelationObject = !['String','Int','Boolean','DateTime','Decimal','Json','Float','BigInt','Bytes'].includes(base)
      && !enumValues.has(base);
    if (isRelationObject) continue;

    const encrypted = /app-encrypted/.test(trailing) || /@encrypted/.test(docText) ? 'Yes' : '';

    const keys = [];
    if (attrText.includes('@id')) keys.push('PK');
    if (attrText.includes('@unique')) keys.push('unique');
    const def = balanced(attrText, '@default(');
    if (def !== null) keys.push(`default ${def}`);
    // The relation is declared on a sibling field, e.g.
    //   clinic  Clinic @relation(fields: [clinicId], references: [id], onDelete: Restrict)
    const relLine = body
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l.includes('@relation(') && new RegExp(`fields:\\s*\\[${name}\\]`).test(l));
    if (relLine) {
      const target = relLine.split(/\s+/)[1]?.replace(/[?\[\]]/g, '');
      const onDelete = relLine.match(/onDelete:\s*(\w+)/);
      keys.push(`FK${target ? ` to ${target}` : ''}${onDelete ? ` (onDelete ${onDelete[1]})` : ''}`);
    }

    const notes = [];
    if (docText) notes.push(docText.replace(/@encrypted/g, '').trim());
    const extra = trailing.replace(/app-encrypted/, '').trim();
    if (extra) notes.push(extra);
    if (enumValues.has(base)) notes.push(`Values: ${enumValues.get(base).join(', ')}.`);

    rows.push({
      name,
      type: type.replace(/\?$/, ''),
      required: type.endsWith('?') ? 'No' : 'Yes',
      encrypted,
      keys: keys.join(', '),
      notes: notes.filter(Boolean).join(' '),
    });
  }
  return rows;
}

let commit = 'working tree';
try {
  commit = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim();
} catch { /* not a git checkout */ }

const out = [];
out.push('## 1.4 Data Dictionary', '');
out.push(
  `Generated from backend/prisma/schema.prisma at commit ${commit} by ` +
    '`node scripts/data-dictionary.mjs`. Do not hand-edit: run the script again. ' +
    'A Yes under Encrypted means the column holds ciphertext, written either by ' +
    'prisma-field-encryption or by the application before it reaches the database.',
  '',
);

for (const model of blocks('model')) {
  out.push(`### ${model.name}`, '');
  if (model.docs) out.push(model.docs.replace(/@encrypted/g, '').trim(), '');
  out.push('| Field | Type | Required | Encrypted | Key / Default | Notes |');
  out.push('|---|---|---|---|---|---|');
  for (const f of fields(model.body)) {
    out.push(`| ${cell(f.name)} | ${cell(f.type)} | ${f.required} | ${f.encrypted} | ${cell(f.keys)} | ${cell(f.notes)} |`);
  }
  out.push('');
}

out.push('### Enumerated types', '');
out.push('| Enum | Values |');
out.push('|---|---|');
for (const e of enums) out.push(`| ${e.name} | ${cell(enumValues.get(e.name).join(', '))} |`);
out.push('');

const text = out.join('\n');

if (process.argv.includes('--check')) {
  const current = readFileSync(OUT, 'utf8');
  const strip = (s) => s.replace(/at commit \w+/, 'at commit X');
  if (strip(current) !== strip(text)) {
    console.error('docs/data-dictionary.md is out of date. Run: node scripts/data-dictionary.mjs');
    process.exit(1);
  }
  console.log('data dictionary is up to date');
} else {
  writeFileSync(OUT, text);
  console.log(`wrote ${OUT}`);
}
