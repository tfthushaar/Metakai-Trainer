import { KeyRound, Trash2, UserPlus } from 'lucide-react';
import { useState } from 'react';

import { useApp } from '../lib/app';
import { assignTrainer, createTrainer, removeTrainer, resetPassword, updateGym } from '../lib/data';
import { joinLink } from '../lib/supabase';
import type { Profile } from '../lib/types';
import { ShareLink } from '../ui/share';
import { Avatar, Button, Card, Empty, Field, IconButton, Input, Loading, Modal, PageHead, Select, SwitchRow, confirmAction, useAction } from '../ui/ui';

/** The owner's view of their staff: add trainers, share each trainer's link, assign members. */
export default function Team() {
  const { gym, staff, members, isOwner, refresh, refreshGym, me } = useApp();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [resetFor, setResetFor] = useState<Profile | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const { busy, run } = useAction();

  if (!gym) return <Loading />;
  if (!isOwner) return <Empty title="Only the gym owner manages the team" />;
  const unassigned = members.filter((m) => !m.link?.trainer_id);
  const trainers = staff.filter((s) => s.role === 'trainer');

  const add = async () => {
    const ok = await run('add', () => createTrainer(name.trim(), username.trim().toLowerCase(), password), `${name.trim()} can sign in now`);
    if (ok) {
      setAdding(false);
      setName('');
      setUsername('');
      setPassword('');
      refresh();
    }
  };

  return (
    <>
      <PageHead
        eyebrow={gym.name}
        title="Team"
        actions={
          <Button icon={UserPlus} onClick={() => setAdding(true)}>
            Add trainer
          </Button>
        }
      />
      <div className="split">
        <div className="stack">
          {trainers.length === 0 ? (
            <Card>
              <Empty title="No trainers yet">Add your trainers so they can coach members. Each gets a username, a password and their own join link.</Empty>
            </Card>
          ) : (
            trainers.map((t) => {
              const count = members.filter((m) => m.link?.trainer_id === t.id).length;
              return (
                <Card
                  key={t.id}
                  title={
                    <div className="row">
                      <Avatar name={t.display_name} />
                      <div>
                        <h2>{t.display_name}</h2>
                        <div className="small muted">{`@${t.username} · ${count} member${count === 1 ? '' : 's'}`}</div>
                      </div>
                    </div>
                  }
                  action={
                    <div className="row" style={{ gap: 0 }}>
                      <IconButton label="New password" icon={KeyRound} onClick={() => setResetFor(t)} />
                      <IconButton
                        label="Remove trainer"
                        icon={Trash2}
                        onClick={async () => {
                          if (await confirmAction(`Remove ${t.display_name}?`, 'Their account is deleted. Their members stay in the gym, without a coach until you assign one.', 'Remove')) run('rm', () => removeTrainer(t.id), 'Trainer removed').then(refresh);
                        }}
                      />
                    </div>
                  }
                >
                  {t.invite_code ? <ShareLink url={joinLink(t.invite_code)} title={`Train with ${t.display_name}`} message={`Train with ${t.display_name} at ${gym.name}:`} /> : <p className="small muted">No join link yet.</p>}
                </Card>
              );
            })
          )}
        </div>
        <div className="stack">
          <Card title="Who sees which members">
            <SwitchRow
              title="Trainers see every member"
              detail={gym.trainers_see_all ? 'Any trainer can coach any member. Good for small gyms where trainers share members.' : 'Trainers see only the members assigned to them. You see everyone.'}
              checked={gym.trainers_see_all}
              onChange={(v) => run('see', () => updateGym(gym.id, { trainers_see_all: v }), 'Saved').then(refreshGym)}
            />
          </Card>
          <Card title={`Without a coach (${unassigned.length})`} flush>
            {unassigned.length === 0 ? (
              <Empty title="Everyone has a coach" />
            ) : (
              <div className="list">
                {unassigned.map((m) => (
                  <div key={m.profile.id} className="list-row">
                    <span className="grow strong truncate">{m.name}</span>
                    <Select aria-label={`Coach for ${m.name}`} value="" style={{ width: 'auto' }} onChange={(e) => run('assign', async () => {
                      await assignTrainer(m.profile.id, e.target.value);
                      await refresh();
                    }, `${m.name} assigned`)}>
                      <option value="" disabled>
                        Assign…
                      </option>
                      {staff.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.id === me.id ? `${s.display_name} (you)` : s.display_name}
                        </option>
                      ))}
                    </Select>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      <Modal open={adding} title="Add a trainer" onClose={() => setAdding(false)}>
        <div className="stack">
          <Field label="Name">
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus />
          </Field>
          <Field label="Username" hint="They sign in with this.">
            <Input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} autoCapitalize="none" spellCheck={false} maxLength={32} />
          </Field>
          <Field label="Password" hint="At least 8 characters. Give it to them in person; they can change it in Settings.">
            <Input value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </Field>
          <Button onClick={add} loading={busy === 'add'} disabled={!name.trim() || username.length < 3 || password.length < 8}>
            Add trainer
          </Button>
        </div>
      </Modal>
      <Modal open={resetFor != null} title={`New password for ${resetFor?.display_name}`} onClose={() => setResetFor(null)}>
        <div className="stack">
          <Field label="New password" hint="At least 8 characters.">
            <Input value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" />
          </Field>
          <Button loading={busy === 'reset'} disabled={newPassword.length < 8} onClick={async () => (await run('reset', () => resetPassword(resetFor!.id, newPassword), 'Password changed')) && (setResetFor(null), setNewPassword(''))}>
            Set password
          </Button>
        </div>
      </Modal>
    </>
  );
}
