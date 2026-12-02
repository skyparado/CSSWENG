# SDD Review List: Response

Checked against the code on main, re-verified Dec 2, 2026 after the SDD was updated.
Four rows in the first version of this file were wrong and are corrected here; the
corrections are listed at the end. Every "Built" row
below names the file that proves it, so the claim can be re-checked rather than taken
on trust.

The SDD carries two review lists whose numbering collides (both have H3 to H7). They
are separated here as Review A (Chapters 1 to 5) and Review B (modules 5.5 to 5.8 and
Chapters 6 to 9). Renumbering one of them before the final submission would avoid the
confusion.

Four outcomes are used:

- **Built** the system already does this. Update the SDD text to match, no code work.
- **Document** a wording, numbering or table fix. Nothing to build.
- **Open** the system does not do this. Needs a build decision or a written deferral.
- **Done** already marked resolved in the document.

---

## Review A: Chapters 1 to 5

| # | Outcome | Response |
|---|---|---|
| H1 Walk-ins at appointment-only clinics | Open | No appointment-only setting exists on Clinic. Either add it or record in 5.1 that Happy Eyes is enforced by staff practice, not by the system. |
| H2 User-to-clinic authorization | Built | `UserClinic` model, `auth/clinicScope.ts`, and clinics assigned at approval. Rewrite 5.1 and the approval flow to describe it. |
| H3 Blank eye diagram templates in 5.7 | Built | `frontend/src/EyeTemplatePicker.tsx` offers anterior and posterior OD and OS templates as a drawing base. Update 5.7. |
| H4 Table 3-1 US-__ placeholders | Document | Fill using the reviewer's own suggested mapping and note the duplicate pairs. |
| H5 Rewrite 5.5 and 5.6 in IPO format | Built into the draft | Mau's as-built draft is already in that format. Applying it closes this, but see the two false claims below. |
| H6 Table 4-1 missing, template text, references | Document | Add Table 4-1, delete the italic template instruction, add the DB document to 1.4. |
| H7 Performance targets unaddressed | Document, needs QA numbers | State the 3 s chart and 5 s PDF targets in 5.2 and 5.3 and add the availability note to Ch 3. The measured figures come from Sky. |
| M1 No document.requested audit event | Open | No `DOCUMENT_*` actions exist in `audit/actions.ts`. Either add the event or record the gap. |
| M2 Prescription alerts: duplicates and interactions | Partly built | Allergy conflict and duplicate checks exist. There is no drug-to-drug interaction check. |
| M3 Prescription template missing pad fields | Document, client | License number, S2, PTR and the rest. Needs Dr. Pacio to confirm. |
| M4 Secretary can see the task reason | Built | Fixed. `present()` in `followups.routes.ts` strips the reason, closure note and recall rule for a non-Doctor, and a reason search is refused for the Secretary. Covered by five tests. |
| M5 Follow-up list clinic default and audit events | Built | Clinic scoping is enforced server-side and the named audit events exist. Update 5.5. |
| M6 Who closes lab and procedure tasks | Document | State that the Doctor records completion. |
| M7 Vital-sign trends with no module recording vitals | Open | No vitals anywhere. Cut from 5.6 or add to scope. |
| M8 Printable medication card (FR-5.6.13) | Open | Not built. Mau's draft marks it Not built in one table and Partial in another; pick one. |
| M9 "Connected clinical camera" | Document | Change to file upload from the Doctor's device. |
| M10 5.3 scan-and-attach role vs 5.7 Doctor-only | Document | Clinical images are Doctor-only in code. Align 5.3. |
| M11 Doctor-editable lookup lists | Partly built | `MedicationReference` exists and is replaceable without a code change. Diagnosis and examination templates have no maintenance function. |
| M12 Clinic-change audit lacks previous and new | Open | No previous or new clinic is recorded on the change. |
| M13 Consent in D2 vs D3 | Done | Already marked done. |
| M14 Intake: who starts it, HMO fields, destinations | Built | Doctor or Secretary may start a session, and HMO and referral fields are in the intake schema. Update 5.8. |
| M15 Billing out of scope, 1.4 references | Done | Already marked done. |

### Review A, low severity

All of the typo, numbering, naming and glossary items are document edits with nothing to
verify in code. Two are worth doing carefully rather than quickly: the 5.4 heading
mislabelled 5.3.3, and Tables 5-5 and 5-6 which do not exist and which Mau's draft now
supplies.

---

## Review B: modules 5.5 to 5.8 and Chapters 6 to 9

| # | Outcome | Response |
|---|---|---|
| H3 US-__ cells and Table 9-1 WAITING rows | Document | Fill with the problem and objective mapping the reviewer suggests, and replace the WAITING remarks. |
| H4 Vitals, active conditions, medication card out of scope | Mixed | Active Problems is built (`PatientChart.tsx`, `Problem` model), so add it to 1.2 and Table 7-1. Vitals and the printable card are not built; cut them. |
| H5 Follow-up list defaults to the active clinic | Built | Enforced server-side, not just offered as a filter. Reword FR-5.5.4. |
| H6 Secretary must not see the clinical reason | Built | Fixed server-side, same as Review A M4. Add FR-5.5.10 to record it. |
| H7 Intake duplicate check and "Please see the secretary" | Built | The tablet receives only that message and no record data. Matches the suggested fix exactly. |
| H8 Doctor or Secretary may start an intake session | Built | `requireRole('SECRETARY', 'DOCTOR')` on the start route. Update 5.8.1, Table 7-1 and UC-20. |
| M1 Recurring recall tasks | Partly built | `followups/recall.ts` regenerates the next check-up from a completed one that carries a recall interval. Recurring procedure tasks are explicitly refused, so that part still needs a written deferral. |
| M2 Audit events for follow-ups and medications | Partly built | Only `FOLLOW_UP_STATUS_CHANGED`, `MEDICATION_SAFETY_ALERTS_ACKNOWLEDGED`, `MEDICATION_LIST_REVIEWED` and `CONSENT_WITHDRAWN` are actually written. `FOLLOW_UP_CREATED`, `OUTREACH_RECORDED`, `REMINDER_REQUESTED`, `MEDICATION_CREATED`, `MEDICATION_UPDATED`, `ALLERGY_UPDATED`, `REPORTED_MEDICINE_DECIDED` and `MEDICATION_REFERENCE_APPROVED` are defined but never written; those requests are captured only by the generic `HTTP_REQUEST` entry, which has no before and after values. |
| M3 Tables 5-5 and 5-6 and a sequence diagram each | Partly | Mau's draft supplies the IPO tables. The two diagrams are still missing. |
| M4 Name the drug reference in Table 3-2 | Partly | `MedicationReference` is real and versioned, 50 drugs in 11 classes. It still needs a name in Table 3-2 and Dr. Pacio's approval. |
| M5 Comparison duplicated between 5.4 and 5.6 | Document | Keep comparison in 5.4 and link from 5.6. |
| M6 Blank eye diagram as annotation base | Built | Same as Review A H3. |
| M7 "Connected clinical camera" conflicts with 6.2 | Document | Same as Review A M9. |
| M8 Intake missing HMO and referral source | Built | Both are in the intake schema. |
| L1 "bright and high-contrast" wording | Document | Reword 5.8.2. |
| L2 Abandoned intake session timeout | Built | Sessions carry a TTL and expire on read. State the figure in 5.8. |

---

## Corrections to the first version of this file

Four rows above were wrong. The code was checked again on Dec 2.

1. **FR-5.6.14 medication review per visit.** The first version said it was not built.
   It is. `MEDICATION_LIST_REVIEWED` is written, the `MedicationReview` model exists with
   the reviewer, the time and the active-medicine count, and there are routes, tests and
   an audit-screen entry. Mau's draft was right.
2. **Section 7.4 patient rights requests.** The first version said none of it exists. It
   all does: the `PatientRightsRequest` model with its three enums, the three audit
   actions `RIGHTS_REQUEST_RECORDED`, `_COMPLETED` and `_DENIED`, `rights.routes.ts` with
   route and integration tests, and `RightsRequests.tsx`. Mau's draft was right.
3. **Review B M2 audit events.** Marked Built; it is partly built. See the row above.
4. **Review B M1 recurring recalls.** Marked Open; check-up recalls are built. See the
   row above.

## Three places where the SDD now claims more than the code does

The reviewer's suggested fixes were written into Chapters 4 and 5, but three of them were
never implemented. The document now overstates the system.

1. **Appointment-only clinics.** 5.1.1 and Table 5-1 describe an appointment-only setting
   per clinic, a refused walk-in and an audited Doctor override. `Clinic` has no such
   field and there is no override anywhere in the code.
2. **Drug-to-drug interaction alerts.** 5.2.1 and Table 5-2 say prescriptions are checked
   for interactions using an approved reference. `medicationSafety.ts` checks allergy
   conflicts and duplicates only, and Table 3-2 names no interaction source.
3. **The `document.requested` audit event.** 5.2.1 and Table 5-2 name it. The
   `DocumentRequest` record is real, but `audit/actions.ts` has no `DOCUMENT_*` action, so
   the request leaves only the generic request-level entry.

Each needs either a build decision or a written deferral in Chapter 9. The options are set
out in `docs/sdd/review-remaining-edits.md`.

## Summary

Of the roughly 40 review items, about a third are already satisfied by the build and only
need the document brought up to date, about half are pure document edits, and the
remainder are open decisions.

One is a defect rather than a documentation problem: the Secretary can see the clinical
reason on a follow-up task, which the SRS forbids in two places.
