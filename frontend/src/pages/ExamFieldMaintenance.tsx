import { useEffect, useState } from 'react';
import { api, type ExamFieldRow } from '../api';
import { useLoad } from '../session';

/**
 * S07 examination list maintenance (SRS 4.2). Doctor only.
 *
 * The list used to be a constant in the code, so adding a row meant a release.
 * Here the Doctor edits it and publishes, which writes the next version. Nothing
 * is overwritten: a finding recorded earlier keeps the version it was taken
 * under, so its units and rules stay the ones that were in force. That is why
 * removing a row is safe and why it cannot erase past measurements.
 */

/** Spaces and dashes become underscores, matching the server's key rule. */
const toKey = (label: string) => label.trim().toUpperCase().replace(/[\s-]+/g, '_');

const blankRow = (): ExamFieldRow => ({ key: '', label: '', units: [], numeric: false, allowsOU: false });

export default function ExamFieldMaintenance() {
  const active = useLoad(() => api.examFields(), []);
  const history = useLoad(() => api.examFieldHistory(), []);

  const [rows, setRows] = useState<ExamFieldRow[] | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);

  // Seed the editor once the published list arrives, and after each publish.
  useEffect(() => {
    if (active.data) setRows(active.data.rows.map((r) => ({ ...r, units: [...r.units] })));
  }, [active.data]);

  if (active.error) return <p className="error" role="alert">{active.error}</p>;
  if (!active.data || !rows) return <p className="muted">Loading the examination list...</p>;

  const published = active.data.rows;
  const dirty = JSON.stringify(rows) !== JSON.stringify(published);

  function edit(i: number, patch: Partial<ExamFieldRow>) {
    setRows((prev) => (prev ?? []).map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }

  function move(i: number, by: number) {
    const to = i + by;
    setRows((prev) => {
      if (!prev || to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[i]!, next[to]!] = [next[to]!, next[i]!];
      return next;
    });
  }

  /**
   * Local checks, so the Doctor sees the problem beside the row instead of a
   * single error on publish. The server re-checks all of this.
   */
  function problems(rows: ExamFieldRow[]): string[] {
    const found: string[] = [];
    const seen = new Set<string>();
    if (rows.length === 0) found.push('Keep at least one examination row.');
    rows.forEach((r, i) => {
      const key = r.key || toKey(r.label);
      if (!r.label.trim()) found.push(`Row ${i + 1} needs a name.`);
      if (key && seen.has(key)) found.push(`${r.label || key} is in the list twice.`);
      if (key) seen.add(key);
      if (r.numeric && r.units.length === 0) {
        found.push(`${r.label || key} is charted, so it needs at least one unit.`);
      }
    });
    return found;
  }

  const issues = problems(rows);

  async function publish(rows: ExamFieldRow[]) {
    setBusy(true);
    setMsg(undefined);
    try {
      // A new row has no key yet; the server derives the same one from the label.
      const payload = rows.map((r) => ({ ...r, key: r.key || toKey(r.label) }));
      const res = await api.publishExamFields(payload);
      setMsg({ text: `Published as version ${res.version}. New visits use this list.` });
      active.reload();
      history.reload();
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : 'Could not publish the list.', error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Examination List</h1>
      <p className="muted">
        The rows of the examination section on a consultation note. Editing this
        does not change any measurement already recorded: findings keep the
        version of the list they were taken under, so removing a row only stops
        it being offered on new visits.
      </p>
      <p className="muted small">
        Currently on version {active.data.version}
        {active.data.published ? '' : ', the list the system ships with'}.
      </p>

      {msg && (
        <p className={msg.error ? 'error' : 'notice'} role={msg.error ? 'alert' : 'status'}>
          {msg.text}
        </p>
      )}

      <table className="table lookup-table">
        <thead>
          <tr>
            <th scope="col">Order</th>
            <th scope="col">Name</th>
            <th scope="col">Units</th>
            <th scope="col">Charted</th>
            <th scope="col">Both eyes</th>
            <th scope="col">
              <span className="sr-only">Remove</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.key || `new-${i}`}>
              <td className="nowrap">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${row.label} up`}>
                  Up
                </button>
                <button
                  type="button"
                  onClick={() => move(i, 1)}
                  disabled={i === rows.length - 1}
                  aria-label={`Move ${row.label} down`}
                >
                  Down
                </button>
              </td>
              <td>
                <input
                  value={row.label}
                  onChange={(e) => edit(i, { label: e.target.value })}
                  maxLength={60}
                  aria-label={`Name of row ${i + 1}`}
                  placeholder="Anterior chamber"
                />
                {row.key && <p className="muted small">{row.key}</p>}
              </td>
              <td>
                <input
                  value={row.units.join(', ')}
                  onChange={(e) =>
                    edit(i, {
                      units: e.target.value
                        .split(',')
                        .map((u) => u.trim())
                        .filter(Boolean),
                    })
                  }
                  aria-label={`Units for ${row.label || `row ${i + 1}`}`}
                  placeholder="mmHg"
                />
                <p className="muted small">Comma separated. Leave empty for a written finding.</p>
              </td>
              <td>
                <input
                  type="checkbox"
                  checked={row.numeric}
                  onChange={(e) => edit(i, { numeric: e.target.checked })}
                  aria-label={`Chart ${row.label || `row ${i + 1}`} over time`}
                />
              </td>
              <td>
                <input
                  type="checkbox"
                  checked={row.allowsOU}
                  onChange={(e) => edit(i, { allowsOU: e.target.checked })}
                  aria-label={`Allow a both-eyes reading for ${row.label || `row ${i + 1}`}`}
                />
              </td>
              <td>
                <button
                  type="button"
                  onClick={() => setRows(rows.filter((_, j) => j !== i))}
                  aria-label={`Remove ${row.label || `row ${i + 1}`}`}
                >
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {issues.length > 0 && (
        <ul className="error" role="alert">
          {issues.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}

      <div className="row">
        <button type="button" onClick={() => setRows([...rows, blankRow()])}>
          Add a row
        </button>
        <button
          type="button"
          onClick={() => setRows(published.map((r) => ({ ...r, units: [...r.units] })))}
          disabled={!dirty}
        >
          Discard changes
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => void publish(rows)}
          disabled={busy || !dirty || issues.length > 0}
        >
          {busy ? 'Publishing...' : 'Publish new version'}
        </button>
      </div>

      <section className="card">
        <h2>Change history</h2>
        {history.data?.items.length ? (
          <ul>
            {history.data.items.map((h) => (
              <li key={h.version}>
                Version {h.version}, {new Date(h.approvedAt).toLocaleString()}
                {h.approvedBy ? ` by ${h.approvedBy.fullName}` : ''}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">
            No changes yet. The clinic is still on the list the system ships with.
          </p>
        )}
      </section>
    </>
  );
}
