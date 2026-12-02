import { baseStyle, esc, fmtDate, letterhead } from './templateShared.js';

/** One current medicine as it prints on the card. */
export interface CardMedicine {
  medicationName: string;
  strength?: string | null;
  dose: string;
  frequency: string;
  route: string;
  instructions?: string | null;
  startDate: Date;
  status: 'ACTIVE' | 'ON_HOLD';
}

/** One recorded allergy as it prints on the card. */
export interface CardAllergy {
  allergenName: string;
  reaction?: string | null;
  severity?: 'MILD' | 'MODERATE' | 'SEVERE' | null;
}

export interface MedicationCardInput {
  patientName: string;
  patientNumber: string;
  dateOfBirth?: string;
  clinicName: string;
  clinicAddress?: string;
  clinicPhone?: string;
  printedOn: Date;
  medicines: CardMedicine[];
  allergies: CardAllergy[];
}

const SEVERITY = { MILD: 'Mild', MODERATE: 'Moderate', SEVERE: 'Severe' } as const;

/**
 * Patient medication card (FR-5.6.13). It is a printout of what is on record,
 * not a signed document: it carries a blank line for whoever hands it to the
 * patient to sign by hand, and no draft stamp.
 */
export function renderMedicationCardHtml(c: MedicationCardInput): string {
  const allergyRows = c.allergies
    .map(
      (a) => `<tr>
        <td>${esc(a.allergenName)}</td>
        <td>${esc(a.reaction ?? '')}</td>
        <td>${a.severity ? SEVERITY[a.severity] : 'Not recorded'}</td>
      </tr>`,
    )
    .join('');
  const allergies = c.allergies.length
    ? `<table class="allergies">
        <thead><tr><th>Allergy</th><th>Reaction</th><th>Severity</th></tr></thead>
        <tbody>${allergyRows}</tbody>
      </table>`
    : '<p class="none">No known allergies recorded.</p>';

  const medicineRows = c.medicines
    .map(
      (m) => `<tr>
        <td><strong>${esc(m.medicationName)}</strong>${m.strength ? ` ${esc(m.strength)}` : ''}${
          m.status === 'ON_HOLD' ? ' <span class="hold">(on hold)</span>' : ''
        }${m.instructions ? `<div class="note">${esc(m.instructions)}</div>` : ''}</td>
        <td>${esc(m.dose)}</td>
        <td>${esc(m.frequency)}</td>
        <td>${esc(m.route)}</td>
        <td>${esc(fmtDate(m.startDate))}</td>
      </tr>`,
    )
    .join('');
  const medicines = c.medicines.length
    ? `<table>
        <thead><tr><th>Medicine</th><th>Dose</th><th>How often</th><th>Route</th><th>Started</th></tr></thead>
        <tbody>${medicineRows}</tbody>
      </table>`
    : '<p class="none">No current medicines recorded.</p>';

  const style = `${baseStyle}
    h2 { font-size: 15px; margin: 20px 0 4px; }
    .allergies th { background: #fee2e2; }
    .none { font-size: 13px; color: #374151; }
    .hold { color: #92400e; font-weight: normal; }
    .note { color: #374151; font-size: 12px; margin-top: 2px; }
    .advice { font-size: 12px; color: #374151; margin-top: 16px; }
    .sig .sig-space { height: 48px; }
    .sig .date { margin-top: 14px; }`;

  return `<!doctype html><html><head><meta charset="utf-8"><style>${style}</style></head><body>
    ${letterhead(c.clinicName, c.clinicAddress, c.clinicPhone)}
    <h1>Patient Medication Card</h1>
    <div class="meta">
      <div><span class="label">Patient:</span> ${esc(c.patientName)} (${esc(c.patientNumber)})</div>
      ${c.dateOfBirth ? `<div><span class="label">Date of birth:</span> ${esc(c.dateOfBirth)}</div>` : ''}
      <div><span class="label">Printed on:</span> ${esc(fmtDate(c.printedOn))}</div>
    </div>
    <h2>Allergies</h2>
    ${allergies}
    <h2>Current medicines</h2>
    ${medicines}
    <p class="advice">This card lists the medicines and allergies on record on the date above. Bring it to every
      visit and show it to any doctor or pharmacist who treats you.</p>
    <div class="sig">
      <div class="sig-space"></div>
      <div class="line">Signature over printed name</div>
      <div class="label date">Date: ______________________</div>
    </div>
  </body></html>`;
}
