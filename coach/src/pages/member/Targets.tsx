import { useState } from 'react';

import { useApp, type MemberView } from '../../lib/app';
import { clearTargets, saveTargets } from '../../lib/data';
import { ago, num } from '../../lib/format';
import { Button, Card, Field, Input, TextArea, confirmAction, useAction } from '../../ui/ui';

type Key = 'kcal' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'water_ml' | 'steps' | 'sessions_per_week';
const FIELDS: { key: Key; label: string; unit: string; max: number }[] = [
  { key: 'kcal', label: 'Calories', unit: 'kcal', max: 8000 },
  { key: 'protein', label: 'Protein', unit: 'g', max: 500 },
  { key: 'carbs', label: 'Carbs', unit: 'g', max: 1000 },
  { key: 'fat', label: 'Fat', unit: 'g', max: 400 },
  { key: 'fiber', label: 'Fibre', unit: 'g', max: 150 },
  { key: 'water_ml', label: 'Water', unit: 'ml', max: 10000 },
  { key: 'steps', label: 'Steps', unit: 'a day', max: 100000 },
  { key: 'sessions_per_week', label: 'Sessions', unit: 'a week', max: 14 },
];

/** Daily targets the member's app follows (unless they turn that off), next to what the app works out. */
export default function Targets({ m }: { m: MemberView }) {
  const { refresh } = useApp();
  const t = m.coachTargets;
  const app = m.summary?.targets;
  const [values, setValues] = useState<Record<Key, string>>(() => Object.fromEntries(FIELDS.map((f) => [f.key, t?.[f.key] != null ? String(t[f.key]) : ''])) as Record<Key, string>);
  const [note, setNote] = useState(t?.note ?? '');
  const { busy, run } = useAction();

  const invalid = FIELDS.find((f) => values[f.key] !== '' && (!/^\d+$/.test(values[f.key]) || Number(values[f.key]) > f.max || (f.key === 'kcal' && Number(values[f.key]) < 800)));
  const save = () =>
    run('save', async () => {
      await saveTargets(m.profile.id, { ...Object.fromEntries(FIELDS.map((f) => [f.key, values[f.key] === '' ? null : Number(values[f.key])])), note: note.trim() || null });
      await refresh();
    }, 'Targets sent. They reach the app on its next sync.');

  const fillFromApp = () => {
    if (!app) return;
    setValues((v) => ({ ...v, kcal: String(app.kcal), protein: String(app.protein), carbs: String(app.carbs), fat: String(app.fat), fiber: String(app.fiber) }));
  };

  return (
    <div className="split">
      <Card title="Daily targets">
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))', gap: 12 }}>
          {FIELDS.map((f) => (
            <Field key={f.key} label={`${f.label} (${f.unit})`}>
              <Input inputMode="numeric" value={values[f.key]} onChange={(e) => setValues({ ...values, [f.key]: e.target.value.replace(/[^\d]/g, '') })} placeholder="—" />
            </Field>
          ))}
        </div>
        <div style={{ marginTop: 12 }}>
          <Field label="Note for the member" hint="Shown with the targets in their app.">
            <TextArea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="e.g. Higher carbs on training days; protein first at every meal." style={{ minHeight: 70 }} />
          </Field>
        </div>
        {invalid && <p className="error">{`Check ${invalid.label.toLowerCase()}: whole numbers${invalid.key === 'kcal' ? ' from 800' : ''} up to ${num(invalid.max)}.`}</p>}
        <div className="row wrap" style={{ marginTop: 12 }}>
          <Button onClick={save} loading={busy === 'save'} disabled={!!invalid}>
            {t ? 'Update targets' : 'Send targets'}
          </Button>
          {t && (
            <Button variant="danger" onClick={async () => (await confirmAction('Clear targets?', 'The member’s app goes back to its own targets.', 'Clear')) && run('clear', async () => {
              await clearTargets(m.profile.id);
              await refresh();
            }, 'Targets cleared')}>
              Clear
            </Button>
          )}
          {t && <span className="small muted">{`Last set ${ago(t.updated_at).toLowerCase()}`}</span>}
        </div>
      </Card>
      <Card title="What the app works out">
        {app ? (
          <div className="stack tight">
            <p className="small muted" style={{ margin: 0 }}>
              {`From ${m.name.split(' ')[0]}’s body, goal and logged intake${app.source === 'coach' ? ' (currently following your targets)' : app.source === 'custom' ? ' (they set their own calories)' : ''}.`}
            </p>
            <table className="data">
              <tbody>
                <tr><td>Calories</td><td className="num">{`${num(app.kcal)} kcal`}</td></tr>
                <tr><td>Protein</td><td className="num">{`${num(app.protein)} g`}</td></tr>
                <tr><td>Carbs</td><td className="num">{`${num(app.carbs)} g`}</td></tr>
                <tr><td>Fat</td><td className="num">{`${num(app.fat)} g`}</td></tr>
                {app.tdee != null && <tr><td>Maintenance</td><td className="num">{`${num(app.tdee)} kcal`}</td></tr>}
              </tbody>
            </table>
            <Button variant="secondary" size="sm" onClick={fillFromApp}>
              Start from these
            </Button>
          </div>
        ) : (
          <p className="muted small">The member hasn’t shared food data or set a goal yet.</p>
        )}
      </Card>
    </div>
  );
}
