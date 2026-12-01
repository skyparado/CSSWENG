/**
 * Words for the "Lock the tablet" guide on S16 (pages/KioskGuide.tsx).
 *
 * Kept as plain data so the wording can be fixed without touching the
 * component. Same steps as docs/TABLET-KIOSK-SETUP.txt, written for the
 * person standing at the front desk: one action per step, the button names
 * exactly as they appear on screen, and the reason only where it helps.
 */

export type Device = 'android' | 'ipad';
export type Stage = 'setup' | 'patient' | 'done';

export interface GuideStep {
  /** What to do, in one short sentence. */
  title: string;
  /** Where to tap, in order. Shown as a small "path" under the title. */
  path?: string[];
  /** One extra line of explanation, only when needed. */
  detail?: string;
  /** Shown highlighted: easy to get wrong. */
  warning?: string;
}

export const DEVICE_LABEL: Record<Device, string> = {
  android: 'Android tablet (Chrome)',
  ipad: 'iPad (Safari)',
};

export const STAGES: Array<{ value: Stage; label: string; hint: string }> = [
  { value: 'setup', label: '1. Set up the tablet', hint: 'Do this once per tablet.' },
  { value: 'patient', label: '2. Each patient', hint: 'Do this every time you hand the tablet over.' },
  { value: 'done', label: '3. When the patient is done', hint: 'Do this before the next patient.' },
];

const SHARED_SETUP: GuideStep[] = [
  {
    title: 'Give the tablet a PIN or passcode that only staff know.',
    detail: 'You will need it to unlock the tablet after each patient.',
    warning: 'Do not add a patient\'s face or fingerprint.',
  },
];

const STEPS: Record<Device, Record<Stage, GuideStep[]>> = {
  android: {
    setup: [
      ...SHARED_SETUP,
      {
        title: 'Turn off saved passwords and autofill in Chrome.',
        path: ['Chrome', '⋮ menu', 'Settings'],
        detail: 'Turn OFF "Password Manager", "Addresses and more" and "Payment methods", so one patient\'s details never pop up for the next.',
      },
      {
        title: 'Turn on screen pinning.',
        path: ['Settings', 'Security', 'Screen pinning (or "App pinning")'],
        detail: 'The name and place differ by brand. If you cannot find it, search Settings for "pin".',
      },
      {
        title: 'Make unpinning ask for the PIN.',
        detail: 'On the same screen, turn ON "Ask for PIN before unpinning" (or "Lock device when unpinning").',
        warning: 'Without this, a patient can unpin the screen and leave the form.',
      },
    ],
    patient: [
      {
        title: 'On this computer, click "Start intake session", then "Copy link".',
        detail: 'Every patient needs a new link. A link stops working after 30 minutes.',
      },
      {
        title: 'On the tablet, open Chrome and start a New Incognito tab.',
        path: ['Chrome', '⋮ menu', 'New Incognito tab'],
      },
      {
        title: 'Open the intake link in that tab.',
        detail: 'The patient form appears.',
      },
      {
        title: 'Pin the screen.',
        path: ['Recents (square button, or swipe up and hold)', 'tap the Chrome icon on top of its card', 'Pin'],
      },
      {
        title: 'Hand the tablet to the patient.',
      },
    ],
    done: [
      {
        title: 'Unpin the screen.',
        detail: 'Hold Back and Recents together (with gestures: swipe up and hold), then enter the staff PIN.',
      },
      {
        title: 'Close the Incognito tab.',
        detail: 'Check that the patient\'s answers are gone from the screen.',
      },
      {
        title: 'On this computer, review what the patient entered.',
        path: ['Review queue', 'Needs review'],
        detail: 'Check the details against the patient\'s ID.',
      },
    ],
  },
  ipad: {
    setup: [
      ...SHARED_SETUP,
      {
        title: 'Turn off AutoFill in Safari.',
        path: ['Settings', 'Apps', 'Safari', 'AutoFill'],
        detail: 'Turn everything OFF. Also: Settings > Passwords > Password Options > AutoFill Passwords and Passkeys: OFF.',
      },
      {
        title: 'Turn on Guided Access.',
        path: ['Settings', 'Accessibility', 'Guided Access'],
      },
      {
        title: 'Set a Guided Access passcode only staff know.',
        path: ['Guided Access', 'Passcode Settings', 'Set Guided Access Passcode'],
        warning: 'Leave Face ID and Touch ID OFF here.',
      },
      {
        title: 'Make triple-click start Guided Access.',
        path: ['Guided Access', 'Accessibility Shortcut'],
        detail: 'Make sure Guided Access is ticked.',
      },
      {
        title: 'Stop the screen from locking during intake.',
        path: ['Settings', 'Display & Brightness', 'Auto-Lock', 'Never'],
        detail: 'The form closes itself after 30 minutes without activity.',
      },
    ],
    patient: [
      {
        title: 'On this computer, click "Start intake session", then "Copy link".',
        detail: 'Every patient needs a new link. A link stops working after 30 minutes.',
      },
      {
        title: 'On the iPad, open Safari and start a Private tab.',
        path: ['Safari', 'Tabs button', 'Private'],
      },
      {
        title: 'Open the intake link in that tab.',
        detail: 'The patient form appears.',
      },
      {
        title: 'Triple-click the top button (or the Home button) and choose "Guided Access".',
      },
      {
        title: 'With your finger, draw a circle around the address bar.',
        detail: 'It turns grey, so the patient cannot type a new address.',
      },
      {
        title: 'Tap "Options" (bottom left) and set them.',
        detail: 'Top/Side Button OFF, Volume Buttons OFF, Motion OFF, Software Keyboards ON, Touch ON, Time Limit OFF.',
      },
      {
        title: 'Tap "Start", then hand the iPad to the patient.',
      },
    ],
    done: [
      {
        title: 'Triple-click the top (or Home) button, enter the passcode, tap "End".',
      },
      {
        title: 'Close the Private tab.',
        detail: 'Check that the patient\'s answers are gone from the screen.',
      },
      {
        title: 'On this computer, review what the patient entered.',
        path: ['Review queue', 'Needs review'],
        detail: 'Check the details against the patient\'s ID.',
      },
    ],
  },
};

export function guideSteps(device: Device, stage: Stage): GuideStep[] {
  return STEPS[device][stage];
}

/** Problems staff actually run into, with the fix. */
export const TROUBLESHOOTING: Array<{ problem: string; fix: string }> = [
  {
    problem: 'The tablet says "Please see the secretary".',
    fix: 'The patient may already have a chart. Check their ID, click "Refresh sessions" below, open the chart, then choose "Use verified chart" or "Register separately". The patient then carries on.',
  },
  {
    problem: 'The patient left without finishing.',
    fix: 'Click "Cancel session" so the link stops working. Then unlock the tablet.',
  },
  {
    problem: 'The tablet shows "Intake locked".',
    fix: 'Someone pressed Back or reloaded. Nothing was shown. Start a new session and open the new link.',
  },
  {
    problem: 'The link says it has expired.',
    fix: 'Links last 30 minutes. Start a new session and open the new link.',
  },
];

/** Rules worth repeating every time. */
export const REMINDERS: string[] = [
  'Use a new link for every patient.',
  'The link works like a password. Never send it outside the clinic.',
  'Never tell a patient the tablet PIN or passcode.',
];
