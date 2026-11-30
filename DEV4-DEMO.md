# Developer 4 demonstration and verification

## Staff setup

Run migrations and build the shared schemas before provisioning accounts. Set `FIELD_ENCRYPTION_KEY`, `BLIND_INDEX_KEY`, `PRISMA_FIELD_ENCRYPTION_KEY`, `SESSION_SECRET`, the database and Redis connections, and the protected bucket settings in the deployment secret store. Back up the encryption keys with the clinic operator.

Every staff account must enroll a time-based authenticator (MFA) at its first sign-in and type a fresh six-digit code at every later sign-in. An account given a temporary password must replace it before it can do anything else. Existing staff sessions require a new sign-in after this rollout. For pre-existing installations, run `npm run db:encrypt-existing --workspace backend`, review the counts, then run the same command with `-- --apply` using the application's keys. Verify the dry run reports zero plaintext values.

## Demo accounts

### The one provisioning method

| What | How | Where in the code |
| --- | --- | --- |
| The first demo doctor and secretary | Provisioned once from temporary secrets that you choose. On Render they are added to the service's Environment for one deploy, then removed. Locally: `npm run db:provision-demo --workspace backend`. Same code both ways. | `backend/src/demo/provisionAccounts.ts`, `provisionCli.ts` |
| Every later staff account, password resets, revoking | The doctor, in S18 **User Accounts** | `backend/src/users/` |
| Sample patients (`DEMO_SEED=true`) | Loaded once at start and attached to the provisioned doctor and secretary. Creates no account that can sign in and prints no password. | `backend/src/demo/seedDemo.ts` |
| Local development accounts (`npm run db:seed`) | Local databases only. Refuses production, Render and any non-local database. Its accounts are refused at sign-in in production even if they get there. | `backend/prisma/seed.ts`, `backend/src/auth/devSeedIdentities.ts` |

Rules the provisioning enforces: strong, different temporary passwords that pass the full password policy; no development seed username, email or domain; both accounts, the secretary's clinic assignment and two `DEMO_ACCOUNT_PROVISIONED` audit entries are written in one transaction; each account is created with **must change password** on and no authenticator yet. Once both accounts exist it changes nothing, even if it runs again with different passwords: it never overwrites a password or resets MFA. If only one of them exists, or a username or email belongs to someone else, it stops without writing anything. Nothing it prints contains a password.

The secretary gets the clinics in `DEMO_CLINIC_IDS` (comma-separated ids) if set. If not set, she gets the three demo clinics (`seed-clinic-uerm`, `seed-clinic-tamesis`, `seed-clinic-happy-eyes`) if they already exist, or the demo data assigns them when it loads.

Before this change, `DEMO_SEED=true` itself created `demo.doctor`, `demo.frontdesk` and `demo.applicant` with random passwords **printed in the Render logs**, without a forced password change. If those accounts exist on the live site, treat their passwords as exposed (anyone who can read the logs has them). Their patient data is kept either way.

### Walkthrough on Render (after the pull request is merged and deployed)

You need: access to the Render service `clinic-emr` (whoever owns the team's Render account can invite you under **Workspace settings > Members**), a password manager, and the two people who will hold the demo accounts, each with an authenticator app on their phone (Google Authenticator, Microsoft Authenticator, 1Password and so on). Never paste a password into chat, email, GitHub or a document.

**Step 1. Check the deploy is live.** Render dashboard > `clinic-emr` > **Events**. The newest deploy shows **Deploy live** with this PR's merge commit. Open `https://clinic-emr-z1nw.onrender.com/health/ready`: it shows `{"status":"ready",...}`. If the deploy failed, open it and read the build log; do not continue until it is live.

**Step 2. Find out which accounts exist.** `clinic-emr` > **Logs**. Set the time range as far back as it goes and search for each phrase:

| Search for | What it means |
| --- | --- |
| `These passwords are shown ONLY NOW` | The old demo seed created `demo.doctor`, `demo.frontdesk`, `demo.applicant`. Their passwords are in the logs: **exposed**. Do not copy them anywhere. |
| `Created demo accounts` | Accounts were provisioned the new way. The line names both usernames. |
| `Demo data is already loaded` | The sample patients exist. |
| `Demo data NOT loaded: No active demo doctor` | No demo accounts yet. |

Render's free plan keeps only a few days of logs, so also ask Dev 1 (who ran the deployment) whether anyone can sign in as `demo.doctor`, and on whose phone its authenticator is enrolled. Then pick one path:

- **Path A, keep the existing accounts:** someone can sign in as `demo.doctor` (password and authenticator). Go to step 3A.
- **Path B, replace them:** the old accounts exist but nobody can sign in as `demo.doctor`, or its authenticator is on a phone you cannot use. Go to step 3B.
- **Path C, empty database** (new or expired database; the logs say there is no demo doctor). Go to step 3B.

**Step 3A. Rotate the existing accounts (path A).**

1. On your computer, generate one temporary password per account. Run this twice and store each result in the password manager:
   ```
   node -e "console.log(require('crypto').randomBytes(18).toString('base64url') + '-7a')"
   ```
2. The `demo.doctor` holder signs in at the live site. If a setup key is shown, they add it to their authenticator (MFA enrollment) and type the code.
3. **User Accounts** (S18) > their own row (marked "you") > **Reset password** > the doctor temporary password. The site then asks for a new password: they enter the temporary one and choose their own. Expected: the dashboard opens.
4. S18 > `demo.frontdesk` > **Reset password** > the secretary temporary password. Then **Clinics**: tick UERM, Clinica Tamesis and Happy Eyes and save.
5. Hand the secretary temporary password to the secretary holder in person or through the password manager's sharing. They do step 4.
6. The old passwords in the logs no longer work. If **Reset password** shows an error, it names the rule broken (length, letter, number, symbol, contains the name). Generate another password.

**Step 3B. Provision new accounts (paths B and C).**

1. Generate two temporary passwords as in step 3A.1.
2. Render > `clinic-emr` > **Environment** > **Add Environment Variable**, once per row. Use new usernames (3 to 32 characters: letters, digits, `.`, `_`, `-`) and real addresses you control, not `@pacio.clinic.local`:

   | Key | Value |
   | --- | --- |
   | `DEMO_DOCTOR_USERNAME` | for example `dr.pacio.demo` |
   | `DEMO_DOCTOR_EMAIL` | the doctor holder's address |
   | `DEMO_DOCTOR_PASSWORD` | the doctor temporary password |
   | `DEMO_DOCTOR_FULL_NAME` | optional, for example `Dr. Angeline Pacio` (default `Demo Doctor`) |
   | `DEMO_SECRETARY_USERNAME` | for example `frontdesk.demo` |
   | `DEMO_SECRETARY_EMAIL` | the secretary holder's address |
   | `DEMO_SECRETARY_PASSWORD` | the secretary temporary password |
   | `DEMO_CLINIC_IDS` | optional; leave it out to use the three demo clinics |

3. Click **Save, rebuild, and deploy** (or **Save and deploy**). Wait for **Deploy live** in **Events**, a few minutes.
4. **Logs**, search `demo accounts`. Expected: `Created demo accounts <doctor> (doctor) and <secretary> (secretary)...` followed by a reminder to remove the passwords. Path C also shows `Loaded 13 demo patients.` If you see `Demo account provisioning failed.`, the rest of the line says why (a rule, a taken username, a missing variable) and nothing was created: fix that variable and save again. The site keeps running either way.
5. **Environment**: delete `DEMO_DOCTOR_PASSWORD`, `DEMO_SECRETARY_PASSWORD`, `DEMO_DOCTOR_EMAIL` and `DEMO_SECRETARY_EMAIL` (trash icon on each row), then **Save and deploy**. Keep the two `..._USERNAME` variables: they are not secret and tell the demo data which accounts it belongs to. Expected after this deploy: no `demo accounts` line in the logs.
6. Path B only: once the new doctor has signed in (step 4), they open S18 and **Revoke** `demo.doctor` and `demo.frontdesk`, whose passwords were in the logs. Their patient records stay. Check that the new secretary's **Clinics** show the three demo clinics.

**Step 4. First sign-in, for each account.** On the live site, enter the username and temporary password. The page shows a setup key: in the authenticator app choose "enter a setup key", time-based, and type it in. Enter the six-digit code. Expected: the **Set a new password** screen and nothing else. Enter the temporary password and a new one only that person knows. Expected: the dashboard. Optional backup: during enrollment, add the same setup key to a second authenticator the same person controls (see `docs/MFA-RECOVERY.md`).

**Step 5. Later sign-ins.** Sign out, then sign in with the new password. Expected: no setup key; a fresh code is required. Reusing the code you just used, or a wrong code, shows `Invalid or already used verification code`. Five wrong passwords or codes lock the account; the doctor unlocks it in S18.

**Step 6. Development accounts cannot sign in.** On the live site try username `apacio` with the development password from `backend/prisma/seed.ts`. Expected: `Invalid credentials`. Repeat for `frontdesk`. The answer is the same whether or not such a row exists, by design; the automated tests cover both cases.

**Step 7. Roles.** The secretary has no **User Accounts** menu and can choose only her assigned clinics. The doctor sees **User Accounts** and every clinic.

**If something goes wrong:** the doctor unlocks a locked account in S18 (**Unlock**) and resets a forgotten secretary password (**Reset password**). For a lost authenticator, see `docs/MFA-RECOVERY.md`. Provisioning and the demo data only report problems and never stop the site from starting, so a failed start has another cause: read that deploy's log.

### Sign-off record

Record date, deployment commit and who checked. Never record a password or setup key.

| Check | Result | Date | Commit | By |
| --- | --- | --- | --- | --- |
| Path chosen (A, B or C) and agreed with Dev 1 | | | | |
| Doctor: MFA enrolled, forced password change, later sign-in with a fresh code | | | | |
| Secretary: same, plus three demo clinics | | | | |
| Reused and wrong codes refused | | | | |
| `apacio` and `frontdesk` refused | | | | |
| Temporary password variables deleted from Render | | | | |
| Path B: old `demo.doctor` and `demo.frontdesk` revoked | | | | |

## S07 and S09 handoff for Ven

S07 uses `Encounter.id` as the visit ID. From the consultation, select the eye and view, then choose **Open Drawing**. S09 opens the protected diagram. Its selection audit event is independent of the patient image and its first annotation, which are created together on explicit Save. **Visit images** opens the same visit's gallery. Previous annotation versions can be reopened. A signed visit can be reviewed.

From the dashboard, follow a booked patient's name to carry the appointment into the chart. Upload before starting the consultation or use **New Note** to open the appointment's visit. For an unscheduled intake, upload files together from the patient gallery and use **Start walk-in for this upload group**. An exact appointment or walk-in group, patient and clinic must match before a visit claims those images. Historic files with only a patient ID remain in the patient gallery.

Verified tablet submissions add named patient-reported allergies to the doctor’s health summary and medication safety checks. Reported medicines enter the doctor’s existing reconciliation queue. Older free-text allergy submissions remain available in the doctor’s intake review. A pending identity match holds clinical updates and consents until staff resolve it.

## HONOR Pad X9a setup

1. Set a staff-controlled device PIN. Use a dedicated intake browser profile or managed kiosk browser. Disable password saving and autofill in that profile. Keep the staff review page on a separate device.
2. In MagicOS settings, search for **App pinning** or **Screen pinning**. Enable it and require the device PIN to unpin. Open the intake browser, open Recents, tap the browser icon and select **Pin**. Menu names vary by MagicOS build. If the device lacks a PIN-protected pinning option, use the clinic's managed Android single-app kiosk with navigation restricted to the clinic intake origin. [Android app pinning instructions](https://support.google.com/android/answer/9455138)
3. Staff start a session in S16 and open its one-time address on the tablet. The form ends any staff login in that browser. Back or a staff hash route in the intake tab must show the locked screen. Verify Home, Recents, address-bar navigation and unpin behavior before handing over the device. Browser pinning alone can still allow browsing other websites. For a demonstration requiring a URL allowlist, use a managed kiosk browser with address entry disabled.
4. If the tablet says **Please see the secretary**, check the patient's ID away from the tablet. Refresh **Recent sessions**, inspect the candidate chart, and choose **Use verified chart** or **Register separately**. Continue on the tablet.
5. After submission or cancellation, check that the previous patient's answers disappear. Use a fresh session link for every patient. Staff end the kiosk with the device PIN. Close the intake tab before returning the device to staff use.

## QA 2 sign-off

Use synthetic patients in the demo clinic. Record the device model, MagicOS and browser versions, deployment commit, date, and pass or fail for each item.

| Check | Expected observation |
| --- | --- |
| Drawing on the physical tablet | Choose each OD/OS anterior and fundus diagram, close one untouched, draw at identifiable landmarks in portrait and landscape, save, rotate, reload and edit. The saved marks stay at the landmarks. The patient gallery gains one record and repeated saves add layers. |
| Large image | Upload a representative synthetic fundus photograph near the 20 MB limit. Pan the page, draw near all four corners, reload and compare positioning and the preserved base. |
| Visit isolation | Use two synthetic patients, two visits, and separate pre-visit batches. Open or save each consultation. Each gallery shows only its images. After signing, review history and verify writes are refused. |
| Intake | Complete the required fields using touch and large text. Test cancellation, duplicate handling, expiry after 30 idle minutes, Back, reload, another patient's link and return to a staff route. Only the appropriate clinic's staff review queue receives the submission. |
| Kiosk | With the tablet handed over, try the Home and Recents gestures, changing the address, exiting the browser and unpinning. Verify return to another app or private staff data requires staff intervention. |
| Live deployment | On the confirmed clinic origin check HTTPS, readiness, security headers, cookie flags, idle logout, both demo roles, MFA and storage using synthetic data. Use the isolated test environment for account lockout and database tamper checks. |

Physical device and deployed sign-off require access to those environments. The Render hostname shown in the Blueprint returned HTTP 404 with `x-render-routing: no-server` on November 24, 2026. The six Phase 1/2 QA PRs (25–30) are merged and had no outstanding inline review threads at review time. S16 insurance and referral fields are optional pending client confirmation of the final registration field list.

The design and QA references used for this handoff are the [Software Design Document](https://docs.google.com/document/d/1ZF7e2DL4Hs2Ez8JTUeBZaZh6GtyRsezQRhvD8Y0JB7U/edit?usp=sharing) and the merged QA reviews [25](https://github.com/skyparado/CSSWENG/pull/25), [26](https://github.com/skyparado/CSSWENG/pull/26), [27](https://github.com/skyparado/CSSWENG/pull/27), [28](https://github.com/skyparado/CSSWENG/pull/28), [29](https://github.com/skyparado/CSSWENG/pull/29) and [30](https://github.com/skyparado/CSSWENG/pull/30).
