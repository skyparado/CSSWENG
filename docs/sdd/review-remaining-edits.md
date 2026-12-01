# SDD: the remaining edits outside 5.5 and 5.6

Checked against the live SDD and against the code on main. Sections 5.1, 5.2, 5.3, 5.4,
5.7 and 5.8 already carry the reviewer's fixes; only the items below are left. Each one
gives the text to find and the text to put in its place.

## Part 1: the doc promises three things the code does not do

These are not wording slips. The design text was updated to the reviewer's suggested fix,
but the feature was never built, so the SDD now overstates the system. Pick one of the two
options on each. Option A keeps the design and records the gap in Chapter 9. Option B
brings the text back to what the system does.

### 1a. Appointment-only clinics and the Doctor walk-in override (Review A H1)

Where: 5.1.1, third and fourth paragraphs; Table 5-1 rows 2 and 5; Table 3-1 row for
Section 5.1.

The `Clinic` model has no appointment-only field. Nothing refuses a walk-in, and there is
no override and no `appointment.walkin_override` audit action.

- Option A, recommended: keep the text and add a Chapter 9 row stating that the
  appointment-only setting and the audited override are designed but not implemented in
  the initial release, with Happy Eyes enforced by staff practice in the meantime.
- Option B: delete the appointment-only setting from 5.1.1, Table 5-1 and Table 3-1, and
  state that Happy Eyes is appointment-only by staff practice rather than by the system.

### 1b. Drug-to-drug interaction alerts (Review A M2)

Where: 5.2.1 "Medication safety checks" paragraph; Table 5-2 row 9.

`medicationSafety.ts` raises allergy conflicts and duplicate medications only. There is no
interaction check and Table 3-2 names no interaction source.

Find, in the 5.2.1 "Medication safety checks" paragraph:

> for conflicts with the patient's recorded allergies, duplicates of the patient's active medications, and potential drug interactions using the approved reference

Replace with:

> for conflicts with the patient's recorded allergies and duplicates of the patient's active medications, using the system's Doctor-approved drug reference. Drug-to-drug interaction checking needs a licensed interaction source and is deferred to a later release

Find, in Table 5-2 row 9 (Document draft), the Processing cell:

> for prescriptions, check each medicine through Section 5.6 for allergy conflicts, duplicate active medications and drug interactions

Replace with:

> for prescriptions, check each medicine through Section 5.6 for allergy conflicts and duplicate active medications

### 1c. The document.requested audit event (Review A M1)

Where: 5.2.1 "Document requests" paragraph; Table 5-2 row 7.

The `DocumentRequest` record is created and read, so document requests themselves are
built. What is missing is the named audit event: `audit/actions.ts` has no `DOCUMENT_*`
action, so a request is captured only by the generic request-level entry.

- Option A, recommended: keep the text and add a Chapter 9 row stating that the named
  `document.requested` event is not yet written and that the request is currently covered
  by the request-level audit entry.
- Option B: in both places, replace "document.requested audit entry" with "request-level
  audit entry (Section 7.3)".

## Part 2: Chapter 1

### 2a. Table 1-1, the DPA row

Find: `Data Privacy Act of 2012 (Republic Act of No.10173)`
Replace: `Data Privacy Act of 2012 (Republic Act No. 10173)`

### 2b. Table 1-1, the SRS row

Find: `Software Requirement Specification`
Replace: `Software Requirements Specification`

### 2c. Table 1-1, six missing terms

Add these rows, keeping the alphabetical order of the table.

| Term / Acronym | Definition |
| --- | --- |
| logMAR | Logarithm of the Minimum Angle of Resolution; a numeric scale for visual acuity that allows readings taken in different notations to be compared |
| Patient Summary | The one-page view of a patient's chart: demographics, allergies, active medications, active problems, open follow-ups, recent visits and recent documents |
| PhilHealth | The Philippine Health Insurance Corporation, the national health insurance program |
| SHA-256 | Secure Hash Algorithm 256-bit; used for the content hash of signed notes and documents and for the audit trail's hash chain |
| UDMC | United Doctors Medical Center, Sampaloc, Quezon City, the location of Clinica Tamesis |
| Walk-in | A patient who arrives without a booked appointment and is added to the day's queue with an arrival time |

### 2d. Section 1.4, three missing references

Add, in the existing style:

> Iris. (2026). Software Requirements Specification: Web-Based Electronic Medical Records (EMR) System for Clinic Patient Charts. De La Salle University.

> Iris. (2026). Database and UI/UX Design Document: Web-Based Electronic Medical Records (EMR) System for Clinic Patient Charts. De La Salle University.

> Pacio, A. (2026). Clinic schedule card [Unpublished practice document].

Section 4.1 refers to "the database design document". Once the reference above is in
place, change that phrase to "the Database and UI/UX Design Document" so the two match.

## Part 3: Chapter 3

### 3a. Table 3-2, the drug reference row (Review B M4)

Add, after the Zod row:

| Layer | Technology | Purpose |
| --- | --- | --- |
| Application | Internal drug reference list (50 medicines in 11 classes), versioned and Doctor-approved | Name resolution, duplicate detection and allergy matching for medication safety checks (Section 5.6). No external interaction database is used in the initial release |

## Part 4: Chapter 4

### 4a. Section 4.1, two lowercase cross-references

Find: `stored in the relational database (section 3.1)`
Replace: `stored in the relational database (Section 3.1)`

Find: `own append-only table (section 7.3)`
Replace: `own append-only table (Section 7.3)`

### 4b. Table 4-1, the Diagnosis row (Review A M11)

Diagnoses are free text in the assessment. There is no diagnosis lookup list and no
maintenance screen for one.

Find, in the Diagnosis row Description cell:

> A diagnosis recorded in a Clinical Note, selected from the Doctor's diagnosis list, with the affected eye (OD, OS or OU).

Replace:

> A diagnosis recorded as free text in the assessment of a Clinical Note, with the affected eye (OD, OS or OU). Signing the note adds each diagnosis to the patient's Active Problems.

Find, in the same row's Key Relationships cell:

> Belongs to one Clinical Note; refers to a Lookup List entry.

Replace:

> Belongs to one Clinical Note.

### 4c. Table 4-1, the Lookup Lists row (Review A M11)

The examination field list now has a maintenance screen (Examination List, Doctor only,
published as a new version). The medication reference is replaceable. Diagnoses and
allergens have no list and no maintenance screen.

Find:

> Doctor-editable lists: medications, allergens, diagnoses, examination templates, comparison fields and laboratory tests with their units, unit conversions and reference ranges, and recall rules.

Replace:

> Doctor-editable lists: the examination field list, maintained from the Examination List screen and published as a numbered version; the drug reference used for medication safety checks; laboratory tests with their units, unit conversions and reference ranges; and recall intervals. Diagnoses are free text and have no list.

### 4d. Section 4.2, the last sentence has no period

Find: `as specified in Section 7.3`
Replace: `as specified in Section 7.3.`

## Part 5: Chapter 5 headings

### 5a. Section 5.4 is not in Title Case

Find: `5.4 Laboratory and examination comparison`
Replace: `5.4 Laboratory and Examination Comparison`

Also check the sub-heading `5.4.2 Inputs, Processing, and Outputs`, which has an extra
comma that the other modules do not have. Replace with `5.4.2 Inputs, Processing and
Outputs`.

### 5b. Sections 5.5 and 5.6 carry "Module" in their headings

Table 3-1 does not. Change to `5.5 Follow-Up and Procedure Reminders` and
`5.6 Medications and Health Summary`. Covered in the 5.5 and 5.6 rewrite.

## Part 6: Chapter 9

### 6a. Table 9-3, the FR-5.6.12 row

Tests: `e2e/booking.spec.ts`
Status: `Built, tested`

### 6b. Table 9-4

Delete the FR-5.6.12 row and the role-redaction row. Both are closed: the Calendar entry
point was added and the Secretary redaction is enforced server-side, each with tests.

### 6c. Rows to add

| Item | Status | Note |
| --- | --- | --- |
| Appointment-only clinics and the audited Doctor walk-in override (5.1) | Designed, not built | Depends on which option is taken in Part 1a |
| Drug-to-drug interaction alerts (FR-5.6.6) | Deferred | Needs a licensed interaction source, which is out of scope |
| Printable patient medication card (FR-5.6.13) | Deferred | Not in SRS Objective 5 or SDD 1.2 |
| Vital-sign recording and trends | Cut from scope | No role records vitals; the nurse role was dropped |
| Named audit events with before and after values for follow-up creation, contact attempts, reminder requests, medication and allergy changes, reported-medicine decisions and drug reference approval | Partly built | The action names exist and every request is captured by the request-level entry, but these named events are never written |
| Recurring procedure recalls, such as monthly injections (FR-5.5.2) | Deferred | Check-up recalls regenerate; procedure recalls are created by hand |
| Sequence diagrams for 5.5 and 5.6 | Missing | Review B M3 |

## Part 7: still unresolved by anyone

- The medical certificate template is provisional until Dr. Pacio verifies it. 5.2.1 says
  this must be done before user acceptance testing.
- Audit retention: 7.3 says five years as confirmed with the Doctor, the SRS says seven
  years for records, and the interview transcript has no answer. One of the three has to
  change.
- Password hashing: 7.2 says "bcrypt or Argon2" while Table 3-2 says Argon2id. The code
  uses Argon2id. Fix 7.2.
- Sections 6.2 and Chapter 8 were reported empty. Confirm whether they have since been
  written.
- Table 5-7 was reported to have misaligned rows. Confirm against the live table.
