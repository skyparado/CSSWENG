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

/** SDD component that owns each table, for the 1.2 Module column. */
const MODULE = {
  User: 'Access & Audit', AuditLog: 'Access & Audit', UserClinic: 'Access & Audit',
  Clinic: 'Clinic & Appts', ClinicSchedule: 'Clinic & Appts', Appointment: 'Clinic & Appts',
  AppointmentEvent: 'Clinic & Appts',
  Patient: 'Patient Charts', Encounter: 'Patient Charts', ClinicalNote: 'Patient Charts', Problem: 'Patient Charts',
  ExamFinding: 'Lab/Exam Compare', LabResult: 'Lab/Exam Compare', ClinicalLookup: 'Lab/Exam Compare',
  ClinicalImage: 'Images & Drawing', ImageAnnotation: 'Images & Drawing',
  Medication: 'Meds & Health', Allergy: 'Meds & Health', MedicationReview: 'Meds & Health',
  ReportedMedicineDecision: 'Meds & Health', MedicationReference: 'Meds & Health',
  FollowUp: 'Follow-up', OutreachLog: 'Follow-up', ReminderDelivery: 'Follow-up',
  PatientConsent: 'Intake/Follow-up',
  TabletIntakeSession: 'Tablet Intake', TabletIntakeSubmission: 'Tablet Intake',
  Document: 'Reports/PDF', DocumentRequest: 'Reports/PDF', DocumentDelivery: 'Reports/PDF',
  ReportExport: 'Reports/PDF',
  PatientRightsRequest: 'Data Privacy',
};

/** Readable fallbacks for foreign keys the schema does not document. */
const FK_ROLE = {
  createdById: 'Staff member who created the row.', recordedById: 'Staff member who recorded it.',
  approvedById: 'Doctor who approved it.', signedById: 'Doctor who applied the electronic signature.',
  sentById: 'Staff member who sent it.', uploadedById: 'Staff member who uploaded the file.',
  completedById: 'Staff member who completed the task.', resolvedById: 'Doctor who resolved it.',
  withdrawnById: 'Staff member who recorded the withdrawal.', requestedById: 'Staff member who made the request.',
  reviewedById: 'Staff member who reviewed it.', attemptedById: 'Staff member who made the contact attempt.',
  startedBySecretaryId: 'Secretary who started the supervised intake.',
  supervisedById: 'Staff member supervising the intake.', authorId: 'Doctor who wrote the note.',
  attendingDoctorId: 'Doctor attending the visit.', walkInApprovedById: 'Doctor who approved the walk-in.',
  actorId: 'User who performed the action.', userId: 'Staff account the row belongs to.',
  clinicId: 'Clinic the row belongs to.', patientId: 'Patient the row belongs to.',
  encounterId: 'Visit the row belongs to.', appointmentId: 'Appointment the row belongs to.',
  followUpId: 'Follow-up task the row belongs to.', consentId: 'Consent the message was sent under.',
  documentId: 'Document the row belongs to.', clinicalImageId: 'Image the annotation was drawn on.',
  medicationId: 'Medication the row refers to.', intakeSessionId: 'Tablet intake session the row came from.',
  registeredClinicId: 'Clinic of first registration.', parentNoteId: 'Primary note this addendum belongs to.',
  amendsFindingId: 'Finding this row corrects.', supersedesMedicationId: 'Earlier version of this medication record.',
};

/** The first sentence of a model's doc comment, for the 1.2 Description column. */
function firstSentence(text, limit = 190) {
  const s = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!s) return '—';
  const cut = s.split('. ')[0].replace(/\.$/, '');
  return (cut.length <= limit ? cut : cut.slice(0, limit).replace(/\s\S*$/, '')) + '.';
}

/** `///` lines immediately above line `i` of an array of lines. */
function docsAboveLine(lines, i) {
  const out = [];
  for (let j = i - 1; j >= 0; j--) {
    const t = lines[j].trim();
    if (t.startsWith('///')) out.unshift(t.replace(/^\/\/\/\s?/, ''));
    else break;
  }
  return out.join(' ');
}

/** Every foreign key in the schema, parent first. */
function relationships(models) {
  const rows = [];
  for (const model of models) {
    const lines = model.body.split('\n');
    lines.forEach((raw, i) => {
      const line = raw.trim();
      if (!line.includes('@relation(') || !line.includes('fields:')) return;
      const m = line.match(/fields:\s*\[([^\]]+)\]/);
      if (!m) return;
      const fks = m[1].split(',').map((f) => f.trim());
      const target = line.split(/\s+/)[1].replace(/[?\[\]]/g, '');
      const onDelete = line.match(/onDelete:\s*(\w+)/);

      let doc = docsAboveLine(lines, i);
      if (!doc) {
        const k = lines.findIndex((l) => l.trim().split(/\s+/)[0] === fks[0]);
        if (k > -1) doc = docsAboveLine(lines, k);
      }
      if (!doc) doc = FK_ROLE[fks[0]] ?? `The ${target} this row belongs to.`;

      const joined = fks.join(', ');
      const unique =
        fks.some((f) => new RegExp(`^\\s*${f}\\s+\\S+[^\\n]*@unique`, 'm').test(model.body)) ||
        model.body.includes(`@@unique([${joined}])`) ||
        model.body.includes(`@@id([${joined}])`);

      let desc = doc.replace(/\s+/g, ' ').trim().replace(/\.$/, '') + '.';
      if (onDelete) desc += ` On delete: ${onDelete[1]}.`;
      rows.push({ parent: target, child: model.name, card: unique ? '1 : 0..1' : '1 : 0..*', fk: joined, desc });
    });
  }
  return rows;
}

let commit = 'working tree';
try {
  commit = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim();
} catch { /* not a git checkout */ }

const allModels = blocks('model');
const NOTE =
  'Generated from backend/prisma/schema.prisma at commit ' + commit + ' by `node scripts/data-dictionary.mjs`. ' +
  'Do not hand-edit: run the script again. Table and column names are the names the database actually uses: ' +
  'the Prisma schema declares no @@map, so every table is created with its model name, quoted and ' +
  'case-sensitive, for example "ExamFinding".';

const out = [];

out.push('## 1.2 Table Summary', '');
out.push(NOTE + ' The Module column names the SDD component that owns the table.', '');
out.push('| Table Name | Description | Module |');
out.push('|---|---|---|');
for (const m of allModels) {
  out.push(`| ${cell(m.name)} | ${cell(firstSentence(m.docs))} | ${cell(MODULE[m.name] ?? '—')} |`);
}
out.push('');

out.push('## 1.3 Relationships', '');
out.push(
  'Every foreign key in the schema. Cardinality is 1 : 0..1 where the foreign key is unique and 1 : 0..* ' +
    'otherwise. On delete records what the database does to the child row when the parent is removed.',
  '',
);
out.push('| Parent Table | Child Table | Cardinality | Foreign Key | Description |');
out.push('|---|---|---|---|---|');
for (const r of relationships(allModels)) {
  out.push(`| ${cell(r.parent)} | ${cell(r.child)} | ${cell(r.card)} | ${cell(r.fk)} | ${cell(r.desc)} |`);
}
out.push('');

out.push('## 1.4 Data Dictionary', '');
out.push(
  NOTE +
    ' A Yes under Encrypted means the column holds ciphertext, written either by prisma-field-encryption ' +
    'or by src/lib/fieldCrypto.ts before the value reaches the database. Encrypted columns cannot be ' +
    'searched, so each searchable field also has a keyed HMAC blind index, the *Idx columns.',
  '',
);

for (const model of allModels) {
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
