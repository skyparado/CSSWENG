/**
 * The printable patient medication card (SDD 5.6 FR 13, script D-10): clinic
 * letterhead, the patient, recorded allergies first, then current and on-hold
 * medicines. Stopped medicines are left out. It carries a blank line for the
 * Doctor to sign by hand, so it never shows the draft stamp.
 */
import { baseStyle, esc, fmtDate, letterhead } from '../documents/templateShared.js';

export interface MedicationCardInput {
  clinic: { name: string; address?: string | null; phone?: string | null };
  patient: { name: string; number: string };
  printedAt: Date;
  allergies: Array<{ allergenName: string; reaction?: string | null; severity?: string | null }>;
  medications: Array<{
    medicationName: string;
    strength?: string | null;
    dose: string;
    frequency: string;
    route: string;
    status: string;
  }>;
}

const cap = (s?: string | null) => (s ? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ') : '');

export function renderMedicationCardHtml(input: MedicationCardInput): string {
  const allergies = input.allergies.length
    ? `<table><thead><tr><th>Allergen</th><th>Reaction</th><th>Severity</th></tr></thead><tbody>${input.allergies
        .map((a) => `<tr><td>${esc(a.allergenName)}</td><td>${esc(a.reaction)}</td><td>${esc(cap(a.severity))}</td></tr>`)
        .join('')}</tbody></table>`
    : '<p class="meta">No known allergies recorded.</p>';
  const meds = input.medications.length
    ? `<table><thead><tr><th>Medicine</th><th>Strength</th><th>Dose</th><th>Frequency</th><th>Route</th><th>Status</th></tr></thead><tbody>${input.medications
        .map(
          (m) =>
            `<tr><td>${esc(m.medicationName)}</td><td>${esc(m.strength)}</td><td>${esc(m.dose)}</td><td>${esc(m.frequency)}</td><td>${esc(m.route)}</td><td>${esc(m.status === 'ON_HOLD' ? 'On hold' : 'Active')}</td></tr>`,
        )
        .join('')}</tbody></table>`
    : '<p class="meta">No current medicines.</p>';

  return `<!doctype html><html><head><meta charset="utf-8"><style>${baseStyle}
  h2 { font-size: 15px; margin: 20px 0 0; }
  </style></head><body>
  ${letterhead(input.clinic.name, input.clinic.address ?? undefined, input.clinic.phone ?? undefined)}
  <h1>Medication Card</h1>
  <div class="meta">Patient: <strong>${esc(input.patient.name)}</strong> &middot; ${esc(input.patient.number)}<br>Printed: ${esc(fmtDate(input.printedAt))}</div>
  <h2>Allergies</h2>${allergies}
  <h2>Current medicines</h2>${meds}
  <div class="sig"><div class="sig-space"></div><div class="line">Signature over printed name</div></div>
  </body></html>`;
}
