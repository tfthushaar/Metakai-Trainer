import { ArrowDown, ArrowUp, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { ai, saveProgram } from '../lib/data';
import { exerciseName, matchExercise, searchExercises } from '../lib/exercises';
import { WEEKDAYS } from '../lib/format';
import type { Program, ProgramItem } from '../lib/types';
import { Button, Field, IconButton, Input, TextArea, useAction } from './ui';

const clampInt = (v: string, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(v) || min)));

export function WeekdayPicker({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  return (
    <div className="chips" role="group" aria-label="Training days">
      {WEEKDAYS.map((d, i) => (
        <button key={d} type="button" className="chip" aria-pressed={value.includes(i)} onClick={() => onChange(value.includes(i) ? value.filter((x) => x !== i) : [...value, i].sort())}>
          {d}
        </button>
      ))}
    </div>
  );
}

/** One workout: a name, the days it falls on and its exercises with sets, reps and rest. */
export function ProgramEditor({ initial, gymId, memberId, onSaved, onCancel }: { initial?: Program; gymId: string; memberId: string | null; onSaved: () => void; onCancel: () => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [weekdays, setWeekdays] = useState<number[]>(initial?.weekdays ?? []);
  const [items, setItems] = useState<ProgramItem[]>(initial?.items ?? []);
  const [q, setQ] = useState('');
  const { busy, run } = useAction();
  const results = q.trim() ? searchExercises(q, 8) : [];

  const update = (i: number, patch: Partial<ProgramItem>) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: -1 | 1) =>
    setItems((xs) => {
      const j = i + d;
      if (j < 0 || j >= xs.length) return xs;
      const next = [...xs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const save = () =>
    run('save', async () => {
      await saveProgram({ id: initial?.id, gym_id: gymId, member_id: memberId, name, notes, weekdays, items, active: true });
      onSaved();
    }, memberId ? 'Saved. It reaches the member’s app on its next sync.' : 'Template saved');

  return (
    <div className="stack">
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))' }}>
        <Field label="Workout name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Push day" maxLength={80} autoFocus />
        </Field>
        <Field label="Days" hint={memberId ? 'It shows as today’s workout in the app on these days.' : undefined}>
          <WeekdayPicker value={weekdays} onChange={setWeekdays} />
        </Field>
      </div>
      <Field label="Notes for the member">
        <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} placeholder="Add weight when you hit the top of the rep range on every set." style={{ minHeight: 60 }} />
      </Field>

      <div>
        <div className="eyebrow">{`Exercises (${items.length})`}</div>
        {items.length === 0 && <p className="small muted">Search below to add exercises.</p>}
        <div className="stack tight">
          {items.map((it, i) => (
            <div key={`${it.exerciseId}-${i}`} className="card" style={{ padding: 12 }}>
              <div className="row">
                <span className="strong grow">{`${i + 1}. ${exerciseName(it.exerciseId)}`}</span>
                <IconButton label="Move up" icon={ArrowUp} onClick={() => move(i, -1)} disabled={i === 0} />
                <IconButton label="Move down" icon={ArrowDown} onClick={() => move(i, 1)} disabled={i === items.length - 1} />
                <IconButton label="Remove" icon={Trash2} onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))} />
              </div>
              <div className="row wrap" style={{ marginTop: 8 }}>
                <label className="row small" style={{ gap: 6 }}>
                  Sets
                  <Input type="number" min={1} max={10} value={it.sets} onChange={(e) => update(i, { sets: clampInt(e.target.value, 1, 10) })} style={{ width: 70 }} />
                </label>
                <label className="row small" style={{ gap: 6 }}>
                  Reps
                  <Input type="number" min={1} max={50} value={it.repMin} onChange={(e) => update(i, { repMin: clampInt(e.target.value, 1, 50) })} style={{ width: 70 }} aria-label="Fewest reps" />
                  –
                  <Input type="number" min={1} max={50} value={it.repMax} onChange={(e) => update(i, { repMax: Math.max(it.repMin, clampInt(e.target.value, 1, 50)) })} style={{ width: 70 }} aria-label="Most reps" />
                </label>
                <label className="row small" style={{ gap: 6 }}>
                  Rest (s)
                  <Input type="number" min={0} max={600} step={15} value={it.restS ?? ''} onChange={(e) => update(i, { restS: e.target.value === '' ? null : clampInt(e.target.value, 0, 600) })} style={{ width: 80 }} />
                </label>
              </div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 12 }}>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add an exercise: squat, bench press, lat pulldown…" aria-label="Search exercises" disabled={items.length >= 40} />
          {results.length > 0 && (
            <div className="card flush list" style={{ marginTop: 6 }}>
              {results.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  className="list-row"
                  onClick={() => {
                    setItems((xs) => [...xs, { exerciseId: e.id, sets: 3, repMin: 8, repMax: 12, restS: 90 }]);
                    setQ('');
                  }}
                >
                  <Plus size={16} />
                  <span className="grow">{e.name}</span>
                  <span className="tiny faint">{[e.muscle, e.equipment].filter(Boolean).join(' · ')}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={save} loading={busy === 'save'} disabled={!name.trim() || items.length === 0}>
          Save workout
        </Button>
      </div>
    </div>
  );
}

interface AiDay {
  name: string;
  weekdays?: number[];
  items: { exercise: string; sets?: number; repMin?: number; repMax?: number; restS?: number; note?: string }[];
}

/** A program from one sentence: AI suggests it, every exercise is matched to the app's library. */
export function AiProgramBuilder({ gymId, memberId, member, onSaved }: { gymId: string; memberId: string | null; member?: unknown; onSaved: () => void }) {
  const [request, setRequest] = useState('');
  const [draft, setDraft] = useState<{ name: string; notes: string; days: { name: string; weekdays: number[]; items: ProgramItem[]; missing: string[] }[] } | null>(null);
  const { busy, run } = useAction();

  const build = () =>
    run('build', async () => {
      const r = await ai<{ name: string; notes: string; days: AiDay[] }>('program', { request, member });
      const days = (r.days ?? []).slice(0, 7).map((d) => {
        const items: ProgramItem[] = [];
        const missing: string[] = [];
        for (const it of d.items ?? []) {
          const ex = matchExercise(it.exercise ?? '');
          if (!ex) missing.push(it.exercise);
          else items.push({ exerciseId: ex.id, sets: Math.min(10, Math.max(1, Math.round(it.sets ?? 3))), repMin: Math.max(1, Math.round(it.repMin ?? 8)), repMax: Math.max(Math.round(it.repMin ?? 8), Math.round(it.repMax ?? 12)), restS: it.restS ?? 90, note: it.note || undefined });
        }
        return { name: d.name || 'Workout', weekdays: (d.weekdays ?? []).filter((w) => w >= 0 && w <= 6), items, missing };
      });
      setDraft({ name: r.name ?? 'Program', notes: r.notes ?? '', days });
    });

  const saveAll = () =>
    run('save', async () => {
      for (const d of draft!.days.filter((x) => x.items.length)) {
        await saveProgram({ gym_id: gymId, member_id: memberId, name: draft!.days.length > 1 ? d.name : draft!.name || d.name, notes: draft!.notes, weekdays: d.weekdays, items: d.items, active: true });
      }
      setDraft(null);
      setRequest('');
      onSaved();
    }, 'Workouts added. Edit any of them to fine-tune.');

  return (
    <div className="stack">
      <Field label="Describe the program" hint="Days per week, goal, equipment, time, anything to avoid.">
        <TextArea value={request} onChange={(e) => setRequest(e.target.value)} placeholder="4 days a week, fat loss, beginner, 45 minutes, dumbbells and machines, go easy on the knees" maxLength={600} />
      </Field>
      <Button icon={Sparkles} onClick={build} loading={busy === 'build'} disabled={request.trim().length < 8}>
        {draft ? 'Try again' : 'Build program'}
      </Button>
      {draft && (
        <div className="stack">
          {draft.notes && <p className="small muted" style={{ margin: 0 }}>{draft.notes}</p>}
          {draft.days.map((d, i) => (
            <div key={i} className="card" style={{ padding: 12 }}>
              <div className="strong">{`${d.name}${d.weekdays.length ? ` · ${d.weekdays.map((w) => WEEKDAYS[w]).join(', ')}` : ''}`}</div>
              <ol className="small" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {d.items.map((it, j) => (
                  <li key={j}>{`${exerciseName(it.exerciseId)} · ${it.sets} × ${it.repMin}–${it.repMax}${it.restS ? ` · rest ${it.restS}s` : ''}`}</li>
                ))}
              </ol>
              {d.missing.length > 0 && <div className="tiny faint" style={{ marginTop: 4 }}>{`Not in the exercise library, left out: ${d.missing.join(', ')}`}</div>}
            </div>
          ))}
          <div className="tiny faint">Suggested by AI. Review it before the member trains with it.</div>
          <Button onClick={saveAll} loading={busy === 'save'} disabled={!draft.days.some((d) => d.items.length)}>
            {`Add ${draft.days.filter((d) => d.items.length).length} workout${draft.days.length === 1 ? '' : 's'}`}
          </Button>
        </div>
      )}
    </div>
  );
}
