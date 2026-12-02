import { useEffect, useMemo, useState } from 'react';

import type { MemberView } from '../../lib/app';
import { loadRows } from '../../lib/data';
import { exerciseName } from '../../lib/exercises';
import { addDays, dayName, num, todayKey } from '../../lib/format';
import type { MemberRow } from '../../lib/types';
import { Card, Empty, Loading } from '../../ui/ui';

type D = MemberRow['data'];

/** Workouts with every exercise and set, and cardio, for the last six weeks. */
export default function Training({ m }: { m: MemberView }) {
  const [rows, setRows] = useState<MemberRow[] | null>(null);
  useEffect(() => {
    loadRows(m.profile.id, ['workouts', 'workout_exercises', 'workout_sets', 'cardio_sessions'], addDays(todayKey(), -42)).then(setRows).catch(() => setRows([]));
  }, [m.profile.id]);

  const { workouts, cardio } = useMemo(() => {
    const by = (t: string) => (rows ?? []).filter((r) => r.tbl === t && !r.data.deleted_at).map((r) => r.data);
    const exercises = by('workout_exercises');
    const sets = by('workout_sets');
    const workouts = by('workouts')
      .filter((w) => w.ended_at)
      .sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)))
      .map((w) => ({
        w,
        exercises: exercises
          .filter((e) => e.workout_id === w.id)
          .sort((a, b) => Number(a.position) - Number(b.position))
          .map((e) => ({ e, sets: sets.filter((s) => s.workout_exercise_id === e.id && s.completed_at).sort((a, b) => Number(a.position) - Number(b.position)) })),
      }));
    const cardio = by('cardio_sessions').sort((a, b) => String(b.date_key).localeCompare(String(a.date_key)));
    return { workouts, cardio };
  }, [rows]);

  if (!rows) return <Loading />;
  if (workouts.length === 0 && cardio.length === 0) return <Empty title="No training logged in the last six weeks" />;
  const setText = (s: D) => (s.weight_kg != null ? `${num(Number(s.weight_kg), 1)} × ${s.reps ?? '—'}` : `${s.reps ?? '—'} reps`) + (s.kind === 'warmup' ? ' (warm-up)' : s.rpe ? ` @${s.rpe}` : '');

  return (
    <div className="grid wide">
      {workouts.map(({ w, exercises }) => {
        const mins = w.ended_at && w.started_at ? Math.round((new Date(String(w.ended_at)).getTime() - new Date(String(w.started_at)).getTime()) / 60000) : null;
        const volume = exercises.reduce((n, x) => n + x.sets.filter((s) => s.kind !== 'warmup').reduce((v, s) => v + Number(s.weight_kg ?? 0) * Number(s.reps ?? 0), 0), 0);
        return (
          <Card key={String(w.id)} title={<div><h2>{String(w.name)}</h2><div className="small muted">{[dayName(String(w.date_key)), mins ? `${mins} min` : null, volume ? `${num(volume)} kg lifted` : null, w.rating ? `felt ${w.rating}/5` : null].filter(Boolean).join(' · ')}</div></div>}>
            {exercises.length === 0 ? (
              <p className="muted small">No exercises recorded.</p>
            ) : (
              <div className="stack tight">
                {exercises.map(({ e, sets }) => (
                  <div key={String(e.id)}>
                    <div className="strong small">{exerciseName(String(e.exercise_id))}</div>
                    <div className="small muted tabular">{sets.length ? sets.map(setText).join(' · ') : 'No sets done'}</div>
                  </div>
                ))}
              </div>
            )}
            {w.notes && <p className="small" style={{ marginBottom: 0 }}>{`“${w.notes}”`}</p>}
          </Card>
        );
      })}
      {cardio.length > 0 && (
        <Card title="Cardio" flush>
          <table className="data">
            <thead>
              <tr>
                <th>Day</th>
                <th>Activity</th>
                <th className="num">Time</th>
                <th className="num">Distance</th>
              </tr>
            </thead>
            <tbody>
              {cardio.map((c) => (
                <tr key={String(c.id)}>
                  <td>{dayName(String(c.date_key))}</td>
                  <td>{String(c.title ?? c.kind)}</td>
                  <td className="num">{`${num(Number(c.duration_min))} min`}</td>
                  <td className="num">{c.distance_km ? `${num(Number(c.distance_km), 2)} km` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
