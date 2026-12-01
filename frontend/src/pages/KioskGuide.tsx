import { useState } from 'react';
import {
  DEVICE_LABEL,
  REMINDERS,
  STAGES,
  TROUBLESHOOTING,
  guideSteps,
  type Device,
  type Stage,
} from '../kioskGuide';

/**
 * Step-by-step guide for locking a tablet to the patient intake form, shown
 * on S16 (staff side only; the patient tablet never sees it).
 *
 * Pick the tablet, pick the stage, and tick each step off as you go. Ticks
 * live only in this page's memory: they clear when the stage or tablet
 * changes, so the next patient starts from step 1.
 */
export default function KioskGuide({ onClose }: { onClose: () => void }) {
  const [device, setDevice] = useState<Device | null>(null);
  const [stage, setStage] = useState<Stage>('patient');
  const [ticked, setTicked] = useState<Set<number>>(new Set());

  function chooseStage(next: Stage) {
    setStage(next);
    setTicked(new Set());
  }

  function chooseDevice(next: Device) {
    setDevice(next);
    setTicked(new Set());
  }

  function toggle(i: number) {
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  }

  const steps = device ? guideSteps(device, stage) : [];
  const allDone = steps.length > 0 && ticked.size === steps.length;
  const stageInfo = STAGES.find((s) => s.value === stage)!;
  const nextStage = STAGES[STAGES.findIndex((s) => s.value === stage) + 1];

  return (
    <section className="card stack-gap kiosk-guide" aria-labelledby="kiosk-guide-title">
      <div className="row between">
        <h2 id="kiosk-guide-title">How to lock the tablet</h2>
        <button type="button" onClick={onClose}>
          Close guide
        </button>
      </div>
      <p className="muted">
        Locking keeps the patient on the intake form. They cannot open other
        apps or see staff pages, and only staff can unlock it.
      </p>

      <fieldset className="kiosk-choice">
        <legend>Which tablet are you using?</legend>
        <div className="pills" role="group" aria-label="Tablet type">
          {(Object.keys(DEVICE_LABEL) as Device[]).map((d) => (
            <button key={d} type="button" aria-pressed={device === d} onClick={() => chooseDevice(d)}>
              {DEVICE_LABEL[d]}
            </button>
          ))}
        </div>
      </fieldset>

      {device && (
        <>
          <div className="pills" role="group" aria-label="Stage">
            {STAGES.map((s) => (
              <button key={s.value} type="button" aria-pressed={stage === s.value} onClick={() => chooseStage(s.value)}>
                {s.label}
              </button>
            ))}
          </div>

          <p className="muted">
            {stageInfo.hint} Tick each step when it is done.{' '}
            <strong>
              {ticked.size} of {steps.length} done
            </strong>
          </p>

          <ol className="kiosk-steps">
            {steps.map((step, i) => {
              const id = `kiosk-step-${stage}-${i}`;
              return (
                <li key={id} className={ticked.has(i) ? 'is-done' : undefined}>
                  <input id={id} type="checkbox" checked={ticked.has(i)} onChange={() => toggle(i)} />
                  <label htmlFor={id}>
                    <span className="kiosk-step-number" aria-hidden>
                      {i + 1}
                    </span>
                    <span className="kiosk-step-body">
                      <strong>{step.title}</strong>
                      {step.path && (
                        <span className="kiosk-path">
                          {step.path.map((p, j) => (
                            <span key={j}>
                              {j > 0 && <span aria-hidden> › </span>}
                              {p}
                            </span>
                          ))}
                        </span>
                      )}
                      {step.detail && <span className="kiosk-detail">{step.detail}</span>}
                      {step.warning && <span className="kiosk-warning">⚠ {step.warning}</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ol>

          {allDone && (
            <p className="notice" role="status">
              All steps done.
              {nextStage && (
                <>
                  {' '}
                  <button type="button" onClick={() => chooseStage(nextStage.value)}>
                    Next: {nextStage.label.replace(/^\d+\.\s*/, '')}
                  </button>
                </>
              )}
            </p>
          )}
        </>
      )}

      <details className="kiosk-help">
        <summary>Something went wrong?</summary>
        <dl>
          {TROUBLESHOOTING.map((t) => (
            <div key={t.problem}>
              <dt>{t.problem}</dt>
              <dd>{t.fix}</dd>
            </div>
          ))}
        </dl>
      </details>

      <div className="kiosk-reminders">
        <strong>Always remember</strong>
        <ul>
          {REMINDERS.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
