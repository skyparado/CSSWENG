import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

/**
 * S16 tablet intake, end to end: the secretary opens a session, the patient
 * fills the form on the tablet surface, and the submission turns up in the
 * staff review queue.
 *
 * The tablet surface has no sign-in, so these specs use a fresh browser
 * context for it and keep the staff context separate. That is also how it
 * works in the clinic: two devices, one session token between them.
 */

/**
 * The tablet's browser context. On the iPad and Android tablet projects it is
 * that device (user agent, size, pixel ratio); on desktop Chromium it is a
 * generic portrait touch tablet.
 */
function tabletOptions() {
  const use = test.info().project.use;
  if (!use.hasTouch) return { viewport: { width: 800, height: 1280 }, hasTouch: true, isMobile: true };
  return { viewport: use.viewport, userAgent: use.userAgent, deviceScaleFactor: use.deviceScaleFactor, isMobile: use.isMobile, hasTouch: true };
}

/** Unique details per run so the dedup blind index does not match a leftover. */
function patientDetails(suffix: string) {
  return {
    firstName: 'Intake',
    lastName: `Test${suffix}`,
    // Random-ish but valid PH mobile.
    mobile: `0917${String(Date.now()).slice(-7)}`,
    dob: '1972-08-19',
  };
}

test('secretary hands over a tablet, patient submits, staff reviews it', async ({
  page,
  browser,
}) => {
  const suffix = String(Date.now()).slice(-6);
  const details = patientDetails(suffix);

  /* ------------------------- Staff starts a session ----------------------- */
  await signIn(page, 'SECRETARY');
  await page.getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Patient Intake' })
    .click();
  await expect(page.getByRole('heading', { name: 'Patient Intake' })).toBeVisible();

  await page.getByRole('button', { name: 'Start intake session' }).click();
  await expect(page.getByText('Session is open.')).toBeVisible();

  // The handover link carries the token; the tablet is the only thing that
  // needs it, so read it off the screen rather than the API.
  const linkText = await page.locator('.intake-link').innerText();
  const token = linkText.split('/#/tablet/')[1];
  expect(token).toBeTruthy();

  /* ---------------------- Patient fills it on the tablet ------------------ */
  // Separate context: no staff cookie, exactly like the real tablet.
  const tabletContext = await browser.newContext(tabletOptions());
  const tablet = await tabletContext.newPage();

  try {
    await tablet.goto(`/#/tablet/${token}`);
    await expect(tablet.getByRole('heading', { name: 'Welcome' })).toBeVisible();
    await tablet.getByRole('button', { name: 'Start' }).tap();

    // Name step
    await expect(tablet.getByRole('heading', { name: 'Your name' })).toBeVisible();
    await tablet.getByLabel('First name').fill(details.firstName);
    await tablet.getByLabel('Last name').fill(details.lastName);
    await tablet.getByLabel('Date of birth').fill(details.dob);
    await tablet.getByRole('button', { name: 'Female' }).tap();
    await tablet.getByRole('button', { name: 'Next' }).tap();

    // Contact step
    await expect(tablet.getByRole('heading', { name: 'How we reach you' })).toBeVisible();
    await tablet.getByLabel('Mobile number').fill(details.mobile);
    await tablet.getByRole('button', { name: 'Next' }).tap();

    // Health step, all optional
    await expect(tablet.getByRole('heading', { name: 'Your health' })).toBeVisible();
    await tablet.getByLabel('Allergies').fill('Penicillin');
    await tablet.getByRole('button', { name: 'Next' }).tap();

    // Consent step: both required boxes must be ticked before Finish works.
    await expect(tablet.getByRole('heading', { name: 'Your permission' })).toBeVisible();
    await tablet.getByRole('button', { name: 'Finish' }).tap();
    await expect(tablet.getByRole('alert')).toContainText('agree to be examined');

    await tablet.getByText('I agree to be examined and treated').tap();
    await tablet.getByText('I agree that the clinic may keep my health records').tap();
    await tablet.getByRole('button', { name: 'Finish' }).tap();

    // The patient only ever gets the neutral instruction, never record data.
    await expect(tablet.getByRole('heading', { name: 'Thank you' })).toBeVisible();
    await expect(tablet.getByText('Please see the secretary.')).toBeVisible();

    // One-shot: the same token must not accept a second form.
    await tablet.reload();
    await expect(
      tablet.getByRole('heading', { name: 'This form was already submitted' }),
    ).toBeVisible();
  } finally {
    await tabletContext.close();
  }

  /* -------------------------- Staff reviews it --------------------------- */
  await page.reload();
  await page.getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Patient Intake' })
    .click();

  const submission = page.locator('.intake-submission', {
    hasText: `${details.firstName} ${details.lastName}`,
  });
  await expect(submission).toBeVisible();
  await expect(submission.getByText('Needs review')).toBeVisible();

  await submission.getByRole('button', { name: 'Open' }).click();
  // What the patient typed is shown so staff can check it against an ID.
  await expect(submission.getByText('Penicillin')).toHaveCount(0);
  await expect(submission.getByText(details.mobile)).toBeVisible();

  await submission.getByRole('button', { name: 'Details match the ID' }).click();
  await expect(page.getByRole('status')).toContainText('Accepted the intake form');

  // It leaves the pending queue and shows up under Accepted.
  await page.getByRole('button', { name: 'Accepted', exact: true }).click();
  await expect(
    page.locator('.intake-submission', {
      hasText: `${details.firstName} ${details.lastName}`,
    }),
  ).toBeVisible();
});

test('a cancelled session stops working on the tablet', async ({ page, browser }) => {
  await signIn(page, 'SECRETARY');
  await page.goto('/#/intake');

  await page.getByRole('button', { name: 'Start intake session' }).click();
  await expect(page.getByText('Session is open.')).toBeVisible();

  const linkText = await page.locator('.intake-link').innerText();
  const token = linkText.split('/#/tablet/')[1];

  await page.getByRole('button', { name: 'Cancel session' }).click();
  await expect(page.getByRole('status')).toContainText('Cancelled');

  const tabletContext = await browser.newContext(tabletOptions());
  const tablet = await tabletContext.newPage();
  try {
    await tablet.goto(`/#/tablet/${token}`);
    await expect(tablet.getByRole('heading', { name: 'This form has closed' })).toBeVisible();
  } finally {
    await tabletContext.close();
  }
});

test('the tablet surface shows no staff navigation at all', async ({ browser }) => {
  // A patient holding the tablet must not be able to reach the app, even if
  // they poke at the URL.
  const context = await browser.newContext(tabletOptions());
  const tablet = await context.newPage();
  try {
    await tablet.goto('/#/tablet/not-a-real-token');
    await expect(tablet.getByRole('heading', { name: 'This form is not ready' })).toBeVisible();
    await expect(tablet.getByRole('navigation', { name: 'Main' })).toBeHidden();
  } finally {
    await context.close();
  }
});

test('a signed-in staff tablet locks on handover and clears a patient cancellation', async ({ browser }) => {
  const context = await browser.newContext(tabletOptions());
  try {
    const page = await context.newPage();
    await signIn(page, 'SECRETARY');
    await page.goto('/#/intake');
    await page.getByRole('button', { name: 'Start intake session' }).tap();
    const handover = await page.locator('.intake-link').innerText();
    await page.goto(handover);
    await page.getByRole('button', { name: 'Start', exact: true }).tap();
    expect((await page.request.get('/api/auth/me')).status()).toBe(401);
    await page.getByLabel('First name').fill('Synthetic');
    // The closed screen shows before the cancel request finishes, so wait for
    // the server to record it. Navigating straight away let WebKit drop or
    // outrun the request, and the handover link then reopened a live form.
    const cancelled = page.waitForResponse(
      (r) => r.request().method() === 'POST' && /\/api\/tablet-intake\/tablet\/[^/]+\/cancel$/.test(new URL(r.url()).pathname),
    );
    await page.getByRole('button', { name: 'Cancel intake' }).tap();
    await expect(page.getByRole('heading', { name: 'This form has closed' })).toBeVisible();
    expect((await cancelled).ok()).toBe(true);
    await page.goto('/#/patients');
    await expect(page.getByRole('heading', { name: 'Intake locked' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
    await page.goto(handover);
    await expect(page.getByRole('heading', { name: 'This form has closed' })).toBeVisible();
    await expect(page.getByLabel('First name')).toHaveCount(0);
  } finally { await context.close(); }
});

test('a patient cancellation that never reaches the server is sent again', async ({ page, browser }) => {
  await signIn(page, 'SECRETARY');
  await page.goto('/#/intake');
  await page.getByRole('button', { name: 'Start intake session' }).click();
  await expect(page.getByText('Session is open.')).toBeVisible();
  const handover = await page.locator('.intake-link').innerText();
  const token = handover.split('/#/tablet/')[1]!;

  const context = await browser.newContext(tabletOptions());
  try {
    const tablet = await context.newPage();
    await tablet.goto(handover);
    await tablet.getByRole('button', { name: 'Start', exact: true }).tap();
    await tablet.getByLabel('First name').fill('Synthetic');

    // The tablet drops off the network as the patient cancels, so the cancel
    // request never reaches the server.
    await context.setOffline(true);
    await tablet.getByRole('button', { name: 'Cancel intake' }).tap();
    await expect(tablet.getByRole('heading', { name: 'This form has closed' })).toBeVisible();
    const still = await page.request.get(`/api/tablet-intake/tablet/${encodeURIComponent(token)}`);
    expect((await still.json()).status).toBe('ACTIVE');
    await context.setOffline(false);

    // Reopening the link on the same tablet stays closed, and sends the
    // cancel again because the server still has the session open.
    const resent = tablet.waitForResponse(
      (r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/cancel'),
    );
    await tablet.goto('/#/patients');
    await tablet.goto(handover);
    await expect(tablet.getByRole('heading', { name: 'This form has closed' })).toBeVisible();
    await expect(tablet.getByLabel('First name')).toHaveCount(0);
    expect((await resent).ok()).toBe(true);

    // The server now agrees: the session is cancelled.
    const res = await page.request.get(`/api/tablet-intake/tablet/${encodeURIComponent(token)}`);
    expect((await res.json()).status).toBe('CANCELLED');
  } finally { await context.close(); }
});
