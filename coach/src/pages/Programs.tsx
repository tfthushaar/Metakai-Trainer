import { Pencil, Plus, Sparkles, Trash2, UserPlus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { useApp } from '../lib/app';
import { deleteProgram, loadPrograms, saveProgram } from '../lib/data';
import { exerciseName } from '../lib/exercises';
import { WEEKDAYS } from '../lib/format';
import type { Program } from '../lib/types';
import { AiProgramBuilder, ProgramEditor } from '../ui/program';
import { Button, Card, Empty, IconButton, Loading, Modal, PageHead, confirmAction, useAction } from '../ui/ui';

/** The gym's library of workouts, ready to give to members in a tap. */
export default function Programs() {
  const { gym, members } = useApp();
  const [rows, setRows] = useState<Program[] | null>(null);
  const [editing, setEditing] = useState<Program | 'new' | null>(null);
  const [builder, setBuilder] = useState(false);
  const [assigning, setAssigning] = useState<Program | null>(null);
  const { busy, run } = useAction();
  const load = useCallback(() => loadPrograms(null).then(setRows).catch(() => setRows([])), []);
  useEffect(() => {
    load();
  }, [load]);

  if (!rows || !gym) return <Loading />;
  const done = () => {
    setEditing(null);
    setBuilder(false);
    load();
  };

  return (
    <>
      <PageHead
        eyebrow={gym.name}
        title="Programs"
        actions={
          <>
            <Button icon={Plus} onClick={() => setEditing('new')}>
              New template
            </Button>
            <Button variant="secondary" icon={Sparkles} onClick={() => setBuilder(true)}>
              Build with AI
            </Button>
          </>
        }
      />
      {rows.length === 0 ? (
        <Card>
          <Empty title="No templates yet">Save workouts you use often, like “Beginner full body”, and give them to any member in a tap.</Empty>
        </Card>
      ) : (
        <div className="grid wide">
          {rows.map((p) => (
            <Card
              key={p.id}
              title={
                <div>
                  <h2>{p.name}</h2>
                  <div className="small muted">{`${p.items.length} exercises${p.weekdays.length ? ` · ${p.weekdays.map((d) => WEEKDAYS[d]).join(', ')}` : ''}`}</div>
                </div>
              }
              action={
                <div className="row" style={{ gap: 0 }}>
                  <IconButton label="Give to a member" icon={UserPlus} onClick={() => setAssigning(p)} />
                  <IconButton label="Edit" icon={Pencil} onClick={() => setEditing(p)} />
                  <IconButton label="Delete" icon={Trash2} onClick={async () => (await confirmAction(`Delete ${p.name}?`, 'Members who already have a copy keep it.', 'Delete')) && run('del', () => deleteProgram(p.id), 'Template deleted').then(load)} />
                </div>
              }
            >
              <ol className="small" style={{ margin: 0, paddingLeft: 18 }}>
                {p.items.map((it, i) => (
                  <li key={i}>{`${exerciseName(it.exerciseId)} · ${it.sets} × ${it.repMin}–${it.repMax}`}</li>
                ))}
              </ol>
            </Card>
          ))}
        </div>
      )}

      <Modal open={editing != null} title={editing === 'new' ? 'New template' : 'Edit template'} onClose={() => setEditing(null)} wide>
        {editing != null && <ProgramEditor initial={editing === 'new' ? undefined : editing} gymId={gym.id} memberId={null} onSaved={done} onCancel={() => setEditing(null)} />}
      </Modal>
      <Modal open={builder} title="Build templates with AI" onClose={() => setBuilder(false)} wide>
        <AiProgramBuilder gymId={gym.id} memberId={null} onSaved={done} />
      </Modal>
      <Modal open={assigning != null} title={`Give “${assigning?.name}” to…`} onClose={() => setAssigning(null)}>
        {members.length === 0 ? (
          <Empty title="No members yet" />
        ) : (
          <div className="card flush list" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
            {members.map((mb) => (
              <button
                key={mb.profile.id}
                className="list-row"
                disabled={busy === mb.profile.id}
                onClick={() => run(mb.profile.id, () => saveProgram({ gym_id: gym.id, member_id: mb.profile.id, name: assigning!.name, notes: assigning!.notes, weekdays: assigning!.weekdays, items: assigning!.items, active: true }), `Given to ${mb.name}`)}
              >
                <span className="grow strong">{mb.name}</span>
                <Plus size={16} />
              </button>
            ))}
          </div>
        )}
      </Modal>
    </>
  );
}
