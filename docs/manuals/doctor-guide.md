# Doctor User Guide

Web-Based Electronic Medical Record System

This guide covers everything the Doctor account can do. The Secretary account sees a smaller menu and is covered in its own guide.

## 1. Signing in

### 1.1 Your first sign-in

You will be given a username and a temporary password. You need a phone with an authenticator app: Google Authenticator, Microsoft Authenticator and 1Password all work.

1. Open the clinic site and enter your username and temporary password.
2. The screen shows a setup key. In your authenticator app choose "enter a setup key", select time-based, and type the key in.
3. Enter the six-digit code the app shows.
4. The system asks you to set a new password. Enter the temporary password, then a password only you know.

You are now on the dashboard. The temporary password no longer works.

Add the same setup key to a second authenticator you control, on a tablet or a second phone. If you lose your only phone, you will otherwise need someone else to reset your access.

### 1.2 Every sign-in after that

Enter your username and password, then a fresh six-digit code. Codes change every thirty seconds and each one works once. Re-using the code you just used gives "Invalid or already used verification code"; wait for the next one.

Five wrong passwords or codes lock the account. A locked account stays locked until it is unlocked in User Accounts; it does not unlock itself after a wait.

### 1.3 Password rules

A password must be at least twelve characters and contain a letter, a number and a symbol. The system refuses passwords that contain your name, username or email, passwords that appear in known breach lists, and any of your last five passwords. When a password is refused, the message names the rule it broke.

### 1.4 Being signed out

After thirty minutes without activity you are signed out and must sign in again. This protects the chart if you walk away from the desk.

### 1.5 My Account and changing your password

Click your name at the top right, or **My Account** in the menu. The page shows your name, username, email, role and clinics.

To change your password at any time, fill in **Change password**: your current password, then the new one twice, and click **Change password**. The rules in 1.3 apply. You stay signed in on that screen, and any other computer or tablet signed in to your account is signed out. Change it straight away if you think someone else has seen it.

## 2. Finding a patient

**Patients** in the menu lists the patients of your active clinic. Search by name, patient number or mobile number.

Patient names, birth dates and contact numbers are encrypted in the database, so search matches whole values rather than parts. Searching "Juan" finds Juan; searching "Jua" does not.

Open a patient to reach the chart summary: active problems, allergies, current medications, the latest examination, the intraocular pressure trend, upcoming follow-ups and recent documents.

You can also reach a patient's chart from the dashboard by following a booked patient's name, from the appointment calendar by selecting the appointment and following the patient name, and from the follow-up list with **Open Patient**.

## 3. Consultations

### 3.1 Starting a visit

Open the patient and choose **New Note**, or follow a booked appointment from the dashboard so the note is attached to that appointment.

### 3.2 Writing the note

The note has the usual sections: subjective, assessment and plan, with an examination table underneath for each eye.

The note saves as you type. There is no Save button for the draft.

Diagnoses are entered as free text in the assessment. When you sign the note, each diagnosis is added to the patient's Active Problems list.

### 3.3 The examination table

Each row is a measurement and each column an eye. Visual acuity accepts Snellen, decimal or logMAR; choose the notation with the unit selector beside the row. Intraocular pressure is recorded in mmHg. Rows without a unit are written findings.

Values that can be charted are compared across visits in Laboratory and Examination Comparison.

### 3.4 Signing

**Sign** locks the note. After signing, the note cannot be edited. Corrections are added as dated addenda, which appear under the original and never replace it.

A measurement can also be corrected after signing. The correction is recorded as an amendment, the original value is kept, and the comparison shows the corrected value marked as amended. A measurement can be corrected once; a further correction amends the latest version.

## 4. Laboratory and examination comparison

**Comparison** on a patient chart shows measurements side by side across visits, with a trend chart underneath.

Choose which rows to compare with the chips at the top. Values outside the reference range are highlighted. Laboratory results you enter by hand appear here alongside examination findings.

## 5. The examination list

**Examination List** in the menu controls the rows of the examination table on every consultation note. You can change it yourself; it does not need a developer.

For each row you set the name, the units it accepts, whether it is charted over time, and whether a single both-eyes reading is allowed.

**Publish new version** applies your changes to new visits. Nothing already recorded changes. Every measurement keeps the version of the list it was taken under, so a reading taken in mmHg stays correct and stays correctable in mmHg even after you change the unit. Removing a row only stops it being offered on new visits; measurements already taken stay in the chart and stay readable.

The change history at the bottom shows every version with who published it and when.

## 6. Clinical images and drawings

**Clinical Images** on a patient holds photographs and outside reports. JPEG, PNG and PDF are accepted, up to 20 MB each.

**Draw** opens a photograph for annotation. You can use a pen, arrows, circles and text labels, choose colors and sizes, and zoom in. On an iPad an Apple Pencil works, and a hand resting on the screen is ignored.

**Save as new layer** stores the drawing. The photograph is never changed. Each save is a new version, so an earlier drawing can be reopened and compared, and correcting a mark loses nothing.

A PDF cannot be drawn on. It opens for reading instead.

**Remove** takes an image off the active list. The file itself is kept, because an image a diagnosis was written against has to remain recoverable.

## 7. Medications and allergies

**Medications** holds the patient's medicines and allergies. Only the Doctor can see or change this.

Record each medicine with its name, strength, dose, frequency, route, dates, prescriber and indication. A medicine can be active, on hold, or discontinued; discontinuing requires a reason.

Changing a medicine keeps the previous version, so the chart shows a dated history rather than overwriting.

Allergies are recorded with the reaction and its severity, and are shown prominently on every screen of that patient's chart.

### 7.1 Safety alerts

When you save a medicine, the system checks it against the patient's allergies and their current medicines, using the clinic's own medicine list, and warns about allergy conflicts and duplicates. It does not check for drug interactions between medicines; that needs a licensed interaction service the practice does not subscribe to, so keep doing that check yourself.

You must acknowledge an alert before the medicine is saved. What you acknowledged is stored with that version of the record.

### 7.2 Medicines the patient reports

Medicines a patient reports at intake, including those from other doctors and over-the-counter products, arrive in a review queue rather than going straight into the chart. For each one you decide whether to add it, ignore it, or record it as already known.

### 7.3 The medication card

**Print medication card** gives the patient a one-page card listing their current medicines and their allergies, under the clinic letterhead. Medicines on hold are marked; stopped medicines and removed allergies are left off.

The card opens as a PDF in a new tab, ready to print. It is not signed by the system, so there is a blank line at the bottom for you or the Secretary to sign by hand when you hand it over. Each print is recorded in the audit log.

The card shows what is on record the moment you print it. It is not stored and not updated afterwards, so print a fresh one when the medicines change.

## 8. Documents

**Documents** holds prescriptions and medical certificates.

Choose a template, fill it in, and preview the PDF. **Sign** applies your signature and locks the document; you confirm with your password. A signed document cannot be edited.

Patients can ask for a copy. Requests appear in Documents, and the document can be emailed or printed. Every send is recorded.

## 9. Follow-ups

**Follow-Ups** lists check-ups, laboratory tests, injections and procedures that patients are due for, across the clinic.

Only you can create a follow-up task or change its plan. The Secretary works the list: she contacts patients, logs the outcome, books the appointment and marks the task done.

A task shows as due, overdue, booked or completed. Filter by clinic, reason, priority or task type. Only you can search by clinical reason.

Booking an appointment for a task moves it to booked, and completing that appointment closes it. Laboratory and procedure tasks stay open until someone records that they were done. Either you or the Secretary can record that, for instance when the patient brings the result in, but only you enter the result itself.

### 9.1 Tasks that repeat

A check-up, laboratory test, injection or procedure can carry a repeat interval in days. Set it when you create the task, in **Repeat every**.

When a task with an interval is marked done, the system creates the next one of the same kind by itself, counted from the day it was completed. A patient on monthly injections therefore stays on the list without you setting each one. Leave the field empty for a one-off task, and note that a follow-up consultation cannot repeat.

### 9.2 Reminders

A patient only receives an SMS or email reminder if consent for that channel is recorded. Without consent the reminder button is disabled and the reason is shown.

Every contact attempt is logged with its outcome. After the configured number of failed attempts the patient is marked unreachable.

## 10. Appointments

**Appointments** shows the calendar for the active clinic, by week or by day. Book by choosing the patient, the date and an available time. Times are offered only within the clinic's operating hours and when you are at that clinic.

A walk-in can be booked outside the schedule. A walk-in booked by the Secretary waits for your approval; you approve it from the Selected Appointment panel.

### 10.1 Clinics that are by appointment only

**Appointment only** at the top of the calendar marks the active clinic as not taking walk-ins. Happy Eyes is set this way; UERM and Clinica Tamesis are not. You can change it per clinic at any time.

At such a clinic a walk-in is refused and the nearest free times are offered instead. The Secretary cannot get past this. You can: choose **+ Walk-in**, give a reason, and the patient is booked straight away. The reason is kept in the appointment history, and the audit log records that you accepted the walk-in.

## 11. Reports

**Reports** covers visit counts, follow-up compliance, document activity and similar. Choose a date range and clinic, then export. Large exports are prepared in the background and you are told when the file is ready.

Some report views are available only to you and cannot be exported by the Secretary.

## 12. Staff accounts

**User Accounts** is where you manage the clinic's staff.

- **Create** an account with a username, email, full name, role and a temporary password. The account must change that password at first sign-in and must enroll an authenticator.
- **Approve** or reject accounts that are waiting.
- **Clinics** assigns which clinics a Secretary may work in. You can work in all of them.
- **Reset password** sets a new temporary password.
- **Unlock** clears a lockout after five failed attempts.
- **Reset authenticator** clears the enrolled authenticator so that person, or a new person taking over the account, can enroll a fresh one. You confirm with your own password and set a temporary password at the same time. Every session that account had ends immediately.
- **Revoke** closes an account. Records that person created stay in the system.

You cannot reset your own authenticator here. That would let anyone at an unlocked desk replace your second factor. If you lose your phone and have no backup authenticator, follow the recovery steps in the deployment guide.

## 13. Audit log

**Audit Log** records every meaningful action: sign-ins, chart views, changes, signings, prints and exports, with who did it and when.

Entries cannot be edited or deleted, by anyone, including you. The database itself refuses.

**Verify chain** checks that the log has not been tampered with. Each entry is cryptographically linked to the one before it, so a removed or altered entry breaks the chain and is reported.

## 14. Patient rights requests

**Rights Requests** records requests from patients to access, copy or correct their records, as required by the Data Privacy Act. Log the request, track it, and record how it was resolved.

## 15. If something goes wrong

| What you see | What to do |
| --- | --- |
| "Invalid or already used verification code" | Wait for the next code. Each code works once. |
| Account locked after five attempts | Unlock it in User Accounts. It does not clear on its own. |
| Signed out unexpectedly | Thirty minutes of inactivity, or your authenticator was reset. Sign in again. |
| A password is refused | The message names the rule. Length, letter, number, symbol, your own name, a breached password, or one of your last five. |
| A patient search finds nothing | Search matches whole values, not parts. Try the full name or the patient number. |
| "Only the Doctor can..." | You are signed in as the Secretary. |
| A walk-in is refused as "by appointment only" | That clinic does not take walk-ins. Book an offered time, or give a reason to accept the walk-in anyway. |
