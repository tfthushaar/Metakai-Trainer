import { Copy, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { useApp, type MemberView } from '../../lib/app';
import { deleteProgram, loadPrograms, saveProgram } from '../../lib/data';
import { exerciseName } from '../../lib/exercises';
import { ago, WEEKDAYS } from '../../lib/format';
import type { Program } from '../../lib/types';
import { AiProgramBuilder, ProgramEditor } from '../../ui/program';
import { Button, Card, Empty, IconButton, Loading, Modal, confirmAction, useAction } from '../../ui/ui';
import { briefInput } from '../Member';

/** The member's workouts. Each becomes a routine in their app's Train tab, on its days. */
export default function Plan({ m }: { m: MemberView }) {
  const { gym } = useApp();
  const [programs, setPrograms] = useState<Program[] | null>(null);
  const [templates, setTemplates] = useState<Program[]>([]);
  const [editing, setEditing] = useState<Program | 'new' | null>(null);
  const [builder, setBuilder] = useState(false);
  const [picker, setPicker] = useState(false);
  const { busy, run } = useAction();
  const load = useCallback(async () => {
    const [mine, lib] = await Promise.all([loadPrograms(m.profile.id), loadPrograms(null)]);
    setPrograms(mine);
    setTemplates(lib);
  }, [m.profile.id]);
  useEffect(() => {
    load().catch(() => setPrograms([]));
  }, [load]);

  if (!programs || !gym) return <Loading />;
  const first = m.name.split(' ')[0];
  const done = () => {
    setEditing(null);
    setBuilder(false);
    setPicker(false);
    load();
  };

  return (
    <div className="stack">
      <div className="row wrap">
        <Button icon={Plus} onClick={() => setEditing('new')}>
          New workout
        </Button>
        <Button variant="secondary" icon={Sparkles} onClick={() => setBuilder(true)}>
          Build with AI
        </Button>
        {templates.length > 0 && (
          <Button variant="secondary" icon={Copy} onClick={() => setPicker(true)}>
            From a template
          </Button>
        )}
      </div>

      {programs.length === 0 ? (
        <Card>
          <Empty title={`No workouts for ${first} yet`}>Workouts you add here appear in their app, scheduled on the days you pick.</Empty>
        </Card>
      ) : (
        <div className="grid wide">
          {programs.map((p) => (
            <Card
              key={p.id}
              title={
                <div>
                  <h2>{p.name}</h2>
                  <div className="small muted">{`${p.weekdays.length ? p.weekdays.map((d) => WEEKDAYS[d]).join(', ') : 'Any day'} · updated ${ago(p.updated_at).toLowerCase()}`}</div>
                </div>
              }
              action={
                <div className="row" style={{ gap: 0 }}>
                  <IconButton label="Edit" icon={Pencil} onClick={() => setEditing(p)} />
                  <IconButton
                    label="Delete"
                    icon={Trash2}
                    onClick={async () => {
                      if (await confirmAction(`Delete ${p.name}?`, `It also leaves ${first}’s app. Their logged workouts stay.`, 'Delete')) run('del', () => deleteProgram(p.id), 'Workout deleted').then(load);
                    }}
                  />
                </div>
              }
            >
              <ol className="small" style={{ margin: 0, paddingLeft: 18 }}>
                {p.items.map((it, i) => (
                  <li key={i}>{`${exerciseName(it.exerciseId)} · ${it.sets} × ${it.repMin}–${it.repMax}`}</li>
                ))}
              </ol>
              {p.notes && <p className="small muted" style={{ marginBottom: 0 }}>{p.notes}</p>}
            </Card>
          ))}
        </div>
      )}

      <Modal open={editing != null} title={editing === 'new' ? `New workout for ${first}` : 'Edit workout'} onClose={() => setEditing(null)} wide>
        {editing != null && <ProgramEditor initial={editing === 'new' ? undefined : editing} gymId={gym.id} memberId={m.profile.id} onSaved={done} onCancel={() => setEditing(null)} />}
      </Modal>
      <Modal open={builder} title={`Build a program for ${first}`} onClose={() => setBuilder(false)} wide>
        <AiProgramBuilder gymId={gym.id} memberId={m.profile.id} member={briefInput(m)} onSaved={done} />
      </Modal>
      <Modal open={picker} title="Copy a template" onClose={() => setPicker(false)}>
        <div className="card flush list">
          {templates.map((t) => (
            <button
              key={t.id}
              className="list-row"
              disabled={busy === t.id}
              onClick={() => run(t.id, () => saveProgram({ gym_id: gym.id, member_id: m.profile.id, name: t.name, notes: t.notes, weekdays: t.weekdays, items: t.items, active: true }), `${t.name} added`).then(done)}
            >
              <span className="grow">
                <span className="strong">{t.name}</span>
                <span className="small muted">{` · ${t.items.length} exercises`}</span>
              </span>
              <Plus size={16} />
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
