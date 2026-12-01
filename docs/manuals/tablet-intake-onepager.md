# Tablet Patient Intake

One page for the front desk. Print it and keep it with the tablet.

This covers the daily workflow. Locking the tablet down in the first place is a one-time setup and is covered in `docs/TABLET-KIOSK-SETUP.txt`, with a printable short version in `docs/TABLET-QUICK-CARD.txt`.

## Once, before the first patient

The tablet must be locked to the intake form: screen pinning on Android, Guided Access on an iPad. Both need a staff-only PIN to leave. Saved passwords and form autofill must be off in the browser, and the intake must run in a private tab. The staff review screen stays on your own computer; the tablet only ever shows the patient form.

## For each patient

1. **Start the session.** On your computer, open **Patient Intake** and start a session for this patient. A one-time address appears.
2. **Open it on the tablet**, in the private tab. This signs out any staff account in that browser, which is intended.
3. **Hand the tablet over.** The patient fills in their details and taps Submit. Required fields must be filled before it will submit.
4. **Take the tablet back.** Check the previous answers are gone before handing it to anyone else.

A session expires after thirty minutes idle, and each address is single-use. If a patient leaves it half-finished, start a fresh one.

## If the tablet says "Please see the secretary"

The details closely match an existing chart and the system will not guess. Nothing has been written to any chart yet.

1. Check the patient's ID, away from the tablet.
2. On your computer, refresh **Recent sessions** and open the waiting one.
3. Choose **Use verified chart** if it is the same person, or **Register separately** if it is not.
4. The patient carries on with the tablet.

## After they submit

What they entered goes to your review queue, not into the chart. Named allergies reach the Doctor's health summary and her medication safety checks. Medicines they reported go to her reconciliation queue. Consent answers are recorded against the patient. Only the clinic whose session it was sees the submission.

## Ending kiosk mode

**Android:** hold Back and Recents together, or swipe up and hold, then enter the PIN. **iPad:** triple-click the top or Home button, enter the Guided Access passcode, tap End. Close the private tab before using the tablet for anything else.

## Quick troubleshooting

| What you see | What to do |
| --- | --- |
| "Intake locked" | A staff address was opened, or Back was used. Start a fresh session. |
| The form expired | Thirty minutes idle. Start a fresh session; a link is single-use. |
| "Please see the secretary" | Check ID, then resolve the match in Recent sessions. |
| Cannot submit | A required field is empty. Scroll up; it is marked. |
| Old answers still showing | The tablet is on the old session. Open the new address. |
| The tablet leaves the form | Kiosk mode is off. Re-pin, or restart Guided Access. |
