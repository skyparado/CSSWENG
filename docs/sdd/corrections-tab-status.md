# For the CORRECTIONS tab

One line per review item, to paste as a Status column beside the reviewer's tables.
Checked against the live SDD and the code on main, Dec 2, 2026.

## Review A: Chapters 1 to 5, high severity

| # | Status |
| --- | --- |
| H1 | Design added to 5.1.1, Table 5-1 and Table 3-1. Not implemented: Clinic has no appointment-only field and there is no override. Needs a build decision or a Chapter 9 deferral. |
| H2 | Done. Clinics are assigned at account approval (7.2) and the active clinic is chosen from them (5.1.1). Enforced by UserClinic and clinicScope.ts. |
| H3 | Done. 5.7.1 and Table 5-7 now offer blank anterior and posterior OD and OS templates as a drawing base. |
| H4 | Done. Table 3-1 carries US-01 to US-08, and the note after it records the four duplicate pairs. |
| H5 | Rewrite ready. Replace 5.5 and 5.6 with the version in docs/sdd/5.5-5.6-rewrite.md. FR IDs are kept so Chapter 9 still traces. |
| H6 | Table 4-1 added and the template instruction removed. Outstanding: 1.4 still omits the SRS, the Database and UI/UX Design Document and the clinic schedule card. |
| H7 | Done. Table 3-3 states all five SRS 4.2 targets with the design measure for each. The measured figures still come from Sky. |

## Review A: medium severity

| # | Status |
| --- | --- |
| M1 | Document requests are built, including the DocumentRequest record. The named document.requested audit event is not: audit/actions.ts has no DOCUMENT_* action. Needs a decision. |
| M2 | Not built. Allergy conflicts and duplicate medications only. Reword 5.2.1 and Table 5-2, since an interaction check needs a licensed source that is out of scope. |
| M3 | Done. 5.2.1 and Table 5-2 carry the licence, S2, PTR, contact number, consultation schedule and expiry, versioned per signing. The certificate template is still provisional until the client verifies it. |
| M4 | Fixed in code. The server strips the reason, closure note and recall rule for a Secretary and refuses a reason search. Recorded as FR-5.5.10 in the rewrite. |
| M5 | Clinic scoping is enforced server-side. The rewrite states it in 5.5.1 and in the reworded FR-5.5.4, and lists the audit events. |
| M6 | Covered. The rewrite states that a laboratory or procedure task stays open until the Doctor records the result. |
| M7 | Cut. The rewrite removes vital signs from 5.6 and from FR-5.6.1 and FR-5.6.9. Nothing records vitals and the nurse role was dropped. |
| M8 | Deferred. FR-5.6.13 is retained as a deferred requirement and marked as such in Chapter 9. |
| M9 | Done. 6.2 treats cameras as file upload only, and 5.7 matches. |
| M10 | Done. 5.7.1 states that attaching a scanned paper chart is handled by 5.3 and may be done by the Secretary, while annotation is Doctor only. |
| M11 | Partly. The examination field list now has a Doctor-only maintenance screen published as a numbered version. Diagnoses are free text with no list. Table 4-1 needs the two corrections in docs/sdd/review-remaining-edits.md. |
| M12 | Done in both. 5.1.1 records clinic.changed with the previous and new clinic, and the code writes CLINIC_SELECTED with previousClinicId and newClinicId. |
| M13 | Done. |
| M14 | Done. Table 5-8 lets the Doctor or the Secretary start a session and carries the HMO, PhilHealth and referral fields with their destinations. |
| M15 | Done. |

## Review A: low severity

| Item | Status |
| --- | --- |
| 4.1 "reult" | Fixed. |
| 5.3 "The patient charts maintains" | Fixed. |
| 5.4 heading mislabelled 5.3.3 | Fixed, now 5.4.3. |
| Table 3-2 Recharts described as reports only | Fixed, now covers 5.2, 5.4 and 5.6. |
| 3.3 "one term" | Fixed, now the three-month implementation period. |
| 1.3 "Republic Act of No.10173" | Outstanding. |
| 1.3 "Software Requirement Specification" | Outstanding. |
| 4.1 lowercase "section" twice | Outstanding. |
| 4.2 final sentence has no period | Outstanding. |
| 5.4 title not in Title Case | Outstanding. |
| 5.5 and 5.6 carry "Module" in their headings | Fixed by the rewrite. |
| Tables 5-5 and 5-6 do not exist | Fixed by the rewrite. |
| 5.5 and 5.6 use 5.x.2 to 5.x.4 differently | Fixed by the rewrite. |
| Glossary missing terms | Outstanding. Six rows supplied: Patient Summary, logMAR, SHA-256, PhilHealth, UDMC, Walk-in. |
| Table 5-7 rows misaligned | Needs checking against the live table. |
| 5.8 bright and high-contrast | Fixed, Table 5-8 row 1. |
| 5.3 voiding counts as deletion for the audit trail | Outstanding, one line in 5.3. |
| 5.1 how a queued walk-in becomes an open visit | Fixed, last paragraph of 5.1.1. |
| 5.4 default fields omit topography, wavefront, white-to-white | Outstanding, one line in 5.4.1. |

## Review B: modules 5.5 to 5.8 and Chapters 6 to 9

| # | Status |
| --- | --- |
| H3 | Done. The US cells are filled and no WAITING remark remains anywhere in the document. |
| H4 | Resolved by the rewrite. Active Problems is built and is in the Patient Summary. Vital signs are cut; the printable card is deferred. |
| H5 | Done by the rewrite. FR-5.5.4 now reads that tasks default to the active clinic and only the Doctor sees across clinics. |
| H6 | Fixed in code, same as Review A M4, and recorded as FR-5.5.10. |
| H7 | Done. Table 5-8 adds the name, birth date and contact number check, and the tablet shows only "Please see the secretary" on a match. |
| H8 | Done. Table 5-8 row 1 lets the Doctor or the Secretary start a session, matching requireRole('SECRETARY','DOCTOR') on the start route. |
| M1 | Partly built. followups/recall.ts regenerates the next check-up from a completed one. Recurring procedure tasks are refused in code and are deferred in the rewrite. |
| M2 | Partly built. Four named events are written. Eight more action names exist but are never written, so those requests leave only the generic request-level entry with no before and after values. Listed in the rewrite and in the Chapter 9 rows. |
| M3 | Tables 5-5 and 5-6 are supplied by the rewrite. The two sequence diagrams are still missing. |
| M4 | Row supplied for Table 3-2: the internal versioned drug reference, 50 medicines in 11 classes, Doctor-approved, with no external interaction database. |
| M5 | Done by the rewrite. FR-5.6.10 now links to 5.4 instead of duplicating the comparison. |
| M6 | Done, same as Review A H3. |
| M7 | Done, same as Review A M9. |
| M8 | Done. Both HMO and referral source are in Table 5-8. |
| L1 | Done. |
| L2 | Done. Table 5-8 row 8 states the 30-minute idle timeout, the relock and the cancelled outcome. |

## Outside Chapters 1 to 5

| Item | Status |
| --- | --- |
| Idle timeout cited as SRS 4.2 in Ch 7, but it is in US-01 | Outstanding. |
| Audit retention: 7.3 says five years, the SRS says seven, the transcript says nothing | Outstanding, needs a client answer. |
| Password hashing: 7.2 says bcrypt or Argon2, Table 3-2 says Argon2id | Outstanding. The code uses Argon2id, so fix 7.2. |
| 6.2 and Chapter 8 empty | Needs checking. 6.2 now has the external interfaces table. |
| SRS duplicate user stories and the US-05 pre-condition | Outstanding, an SRS fix rather than an SDD one. |
