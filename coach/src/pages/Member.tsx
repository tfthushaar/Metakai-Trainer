import { ArrowLeft, KeyRound, Sparkles, UserMinus } from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';

import { go, useApp, type MemberView } from '../lib/app';
import { ai, assignTrainer, removeMember, resetPassword } from '../lib/data';
import { addDays, ago, num, shortDate, signed, todayKey } from '../lib/format';
import { ColumnChart, LineChart } from '../ui/charts';
import { Avatar, Button, Card, Empty, Field, Input, Loading, Modal, Select, Stat, StatusBadge, Tabs, confirmAction, useAction } from '../ui/ui';

const FoodTab = lazy(() => import('./member/Food'));
const TrainingTab = lazy(() => import('./member/Training'));
const BodyTab = lazy(() => import('./member/Body'));
const CheckinsTab = lazy(() => import('./member/Checkins'));
const PlanTab = lazy(() => import('./member/Plan'));
const TargetsTab = lazy(() => import('./member/Targets'));
const MessagesTab = lazy(() => import('./member/Messages'));
const NotesTab = lazy(() => import('./member/Notes'));

type Tab = 'overview' | 'food' | 'training' | 'body' | 'checkins' | 'plan' | 'targets' | 'messages' | 'notes';

const SHARE_LABEL: Record<string, string> = { nutrition: 'Food', body: 'Body', training: 'Training', recovery: 'Recovery', habits: 'Habits', health: 'Health' };

/** What AI needs for a brief: the member's summary without identifying details. */
export function briefInput(m: MemberView) {
  const s = m.summary;
  if (!s) return null;
  return {
    firstName: m.name.split(' ')[0],
    profile: s.profile ? { sex: s.profile.sex, age: s.profile.age, heightCm: s.profile.heightCm, experience: s.profile.experience } : null,
    goal: s.goal,
    targets: m.coachTargets ?? s.targets,
    body: s.body,
    nutrition: s.nutrition,
    training: s.training,
    recovery: s.recovery,
    habits: s.habits,
    flags: m.flags.map((f) => f.label),
    lastDays: s.days.slice(-21),
  };
}

function Overview({ m }: { m: MemberView }) {
  const s = m.summary;
  const [brief, setBrief] = useState<{ status: string; headline: string; wins: string[]; concerns: string[]; actions: string[] } | null>(null);
  const { busy, run } = useAction();
  const days = s?.days ?? [];
  const today = todayKey();
  const window42 = useMemo(() => Array.from({ length: 42 }, (_, i) => addDays(today, i - 41)), [today]);
  const byDay = useMemo(() => new Map(days.map((d) => [d.d, d])), [days]);

  if (!s) return <Empty title="Nothing yet">Data appears here once the member opens the app and logs something.</Empty>;
  const weeks = Array.from({ length: 6 }, (_, w) => {
    const end = addDays(today, -7 * (5 - w));
    const start = addDays(end, -6);
    const total = days.filter((d) => d.d >= start && d.d <= end).reduce((n, d) => n + (d.sessions ?? 0), 0);
    return { x: start, y: total || null };
  });
  const planned = m.coachTargets?.sessions_per_week ?? s.training?.plannedPerWeek ?? 0;
  const kcalTarget = m.coachTargets?.kcal ?? s.targets?.kcal;

  return (
    <div className="stack">
      <div className="grid tiles">
        {s.body && <Stat label="Trend weight" value={s.body.currentKg != null ? `${num(s.body.currentKg, 1)} kg` : '—'} delta={`${signed(s.body.weeklyChange, 2)} kg/week${s.body.plannedWeeklyKg != null ? ` · plan ${signed(s.body.plannedWeeklyKg, 2)}` : ''}`} />}
        {s.goal && <Stat label="Goal" value={s.goal.title} delta={[s.goal.targetKg ? `${num(s.goal.targetKg, 1)} kg` : null, s.goal.etaDate ? `by ${shortDate(s.goal.etaDate)}` : null].filter(Boolean).join(' · ') || undefined} />}
        {s.nutrition && <Stat label="Calories, 7 days" value={num(s.nutrition.avgKcal7)} delta={`${kcalTarget ? `target ${num(kcalTarget)} · ` : ''}logged ${s.nutrition.loggedDays7}/7 days`} />}
        {s.nutrition && <Stat label="Protein goal hit" value={`${s.nutrition.proteinHit7}/7`} delta={s.nutrition.avgProtein7 != null ? `avg ${num(s.nutrition.avgProtein7)} g` : undefined} />}
        {s.training && <Stat label="Sessions, 7 days" value={`${s.training.sessions7}${planned ? ` / ${planned}` : ''}`} delta={s.training.lastSession ? `last ${shortDate(s.training.lastSession)}` : undefined} />}
        {s.recovery && <Stat label="Readiness" value={s.recovery.readinessAvg7 != null ? num(s.recovery.readinessAvg7) : '—'} delta={s.recovery.sleepAvg7 != null ? `sleep ${num(s.recovery.sleepAvg7, 1)} h` : undefined} />}
      </div>

      <Card
        title="AI brief"
        action={
          <Button size="sm" variant="secondary" icon={Sparkles} loading={busy === 'brief'} onClick={() => run('brief', async () => setBrief(await ai('brief', { member: briefInput(m) })))}>
            {brief ? 'Refresh' : 'Write a brief'}
          </Button>
        }
      >
        {brief ? (
          <div className="stack tight">
            <div className="row">
              <StatusBadge severity={brief.status === 'on_track' ? 'good' : brief.status === 'off_track' ? 'critical' : 'warning'}>{brief.status === 'on_track' ? 'On track' : brief.status === 'off_track' ? 'Off track' : 'Watch'}</StatusBadge>
              <span className="strong">{brief.headline}</span>
            </div>
            {[
              ['Going well', brief.wins],
              ['Needs attention', brief.concerns],
              ['Next steps', brief.actions],
            ].map(([label, items]) =>
              (items as string[])?.length ? (
                <div key={label as string}>
                  <div className="eyebrow">{label as string}</div>
                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                    {(items as string[]).map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              ) : null,
            )}
            <div className="tiny faint">Written by AI from the shared numbers. Check before acting.</div>
          </div>
        ) : (
          <p className="muted small" style={{ margin: 0 }}>
            A short read of the last few weeks: what’s going well, what needs attention and what to do next.
          </p>
        )}
      </Card>

      <div className="grid wide">
        {s.body && (
          <Card title="Weight">
            <LineChart
              title="Weight"
              unit="kg"
              digits={1}
              data={window42.map((d) => ({ x: d, y: byDay.get(d)?.trend ?? null }))}
              dots={window42.filter((d) => byDay.get(d)?.kg != null).map((d) => ({ x: d, y: byDay.get(d)!.kg! }))}
              reference={s.goal?.targetKg ? { y: s.goal.targetKg, label: 'Goal' } : undefined}
              legend={
                <>
                  <span>
                    <i style={{ background: 'var(--series)' }} />
                    Trend
                  </span>
                  <span>
                    <i className="dot" style={{ background: 'var(--text-3)' }} />
                    Weigh-ins
                  </span>
                </>
              }
            />
          </Card>
        )}
        {s.nutrition && (
          <Card title="Calories">
            <ColumnChart title="Calories" unit="kcal" data={window42.slice(-14).map((d) => ({ x: d, y: byDay.get(d)?.kcal ?? null }))} reference={kcalTarget ? { y: kcalTarget, label: 'Target' } : undefined} />
          </Card>
        )}
        {s.training && (
          <Card title="Sessions per week">
            <ColumnChart title="Sessions" unit="sessions" data={weeks} reference={planned ? { y: planned, label: 'Plan' } : undefined} label={(x) => `Wk ${shortDate(x)}`} />
          </Card>
        )}
        {s.recovery && days.some((d) => d.readiness != null) && (
          <Card title="Readiness">
            <LineChart title="Readiness" unit="" digits={0} data={window42.slice(-21).map((d) => ({ x: d, y: byDay.get(d)?.readiness ?? null }))} />
          </Card>
        )}
        {s.recovery && days.some((d) => d.sleepH != null) && (
          <Card title="Sleep">
            <ColumnChart title="Sleep" unit="h" digits={1} data={window42.slice(-14).map((d) => ({ x: d, y: byDay.get(d)?.sleepH ?? null }))} reference={{ y: 7, label: 'Aim' }} />
          </Card>
        )}
        {s.training && s.training.lifts.length > 0 && (
          <Card title="Top lifts" flush>
            <table className="data">
              <thead>
                <tr>
                  <th>Exercise</th>
                  <th className="num">Best e1RM, 4 wks</th>
                  <th className="num">Before</th>
                </tr>
              </thead>
              <tbody>
                {s.training.lifts.map((l) => (
                  <tr key={l.name}>
                    <td>{l.name}</td>
                    <td className="num">{`${num(l.best, 1)} kg`}</td>
                    <td className="num muted">{l.previous ? `${num(l.previous, 1)} kg` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>
    </div>
  );
}

export default function Member({ id, tab }: { id: string; tab?: string }) {
  const { members, staff, isOwner, loading, refresh } = useApp();
  const m = members.find((x) => x.profile.id === id);
  const current = (tab ?? 'overview') as Tab;
  const [reset, setReset] = useState(false);
  const [password, setPassword] = useState('');
  const { busy, run } = useAction();

  if (loading) return <Loading />;
  if (!m) return <Empty title="Member not found" action={<Button onClick={() => go('members')}>Back to members</Button>}>They may have left the gym, or aren’t assigned to you.</Empty>;

  const s = m.summary;
  const setTab = (t: Tab) => go(`members/${id}/${t}`);
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'messages', label: 'Messages', count: m.unread },
    { id: 'checkins', label: 'Check-ins', count: m.openCheckins },
    { id: 'plan', label: 'Plan' },
    { id: 'targets', label: 'Targets' },
    ...(s?.shared.includes('nutrition') ? [{ id: 'food' as Tab, label: 'Food' }] : []),
    ...(s?.shared.includes('training') ? [{ id: 'training' as Tab, label: 'Training' }] : []),
    ...(s?.shared.includes('body') ? [{ id: 'body' as Tab, label: 'Body' }] : []),
    { id: 'notes', label: 'Notes' },
  ];

  const remove = async () => {
    if (!(await confirmAction(`Remove ${m.name}?`, 'They leave your gym and keep their own account and logs. Your messages, plans and check-ins with them are deleted.', 'Remove'))) return;
    if (await run('remove', () => removeMember(id), `${m.name} removed`)) {
      await refresh();
      go('members');
    }
  };

  return (
    <>
      <header className="page-head">
        <div className="row grow" style={{ minWidth: 0 }}>
          <a href="#/members" className="icon-btn" aria-label="Back to members">
            <ArrowLeft size={20} />
          </a>
          <Avatar name={m.name} size={48} />
          <div className="grow" style={{ minWidth: 0 }}>
            <h1 className="truncate" style={{ fontSize: 'clamp(1.4rem, 1.1rem + 1vw, 2rem)' }}>
              {m.name}
            </h1>
            <div className="small muted">
              {[
                s?.profile ? `${s.profile.age} yrs` : null,
                s?.profile ? `${num(s.profile.heightCm)} cm` : null,
                s?.goal?.title,
                `active ${ago(s?.lastActiveAt ?? m.link?.last_sync_at ?? null).toLowerCase()}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </div>
        </div>
        <div className="row wrap">
          {isOwner && staff.length > 1 && (
            <Select aria-label="Coach" value={m.link?.trainer_id ?? ''} style={{ width: 'auto' }} onChange={(e) => run('assign', async () => {
              await assignTrainer(id, e.target.value || null);
              await refresh();
            }, 'Coach updated')}>
              <option value="">No coach assigned</option>
              {staff.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.display_name}
                </option>
              ))}
            </Select>
          )}
          <Button size="sm" variant="secondary" icon={KeyRound} onClick={() => setReset(true)}>
            New password
          </Button>
          {isOwner && (
            <Button size="sm" variant="danger" icon={UserMinus} onClick={remove} loading={busy === 'remove'}>
              Remove
            </Button>
          )}
        </div>
      </header>

      {s && (
        <div className="row wrap small muted" style={{ marginTop: -8, marginBottom: 12, gap: 6 }}>
          <span>Shares:</span>
          {s.shared.length ? s.shared.map((c) => <span key={c} className="badge">{SHARE_LABEL[c] ?? c}</span>) : <span>only their profile</span>}
        </div>
      )}

      <Tabs value={current} tabs={tabs} onChange={setTab} />
      <Suspense fallback={<Loading />}>
        {current === 'overview' && <Overview m={m} />}
        {current === 'food' && <FoodTab m={m} />}
        {current === 'training' && <TrainingTab m={m} />}
        {current === 'body' && <BodyTab m={m} />}
        {current === 'checkins' && <CheckinsTab m={m} />}
        {current === 'plan' && <PlanTab m={m} />}
        {current === 'targets' && <TargetsTab m={m} />}
        {current === 'messages' && <MessagesTab m={m} />}
        {current === 'notes' && <NotesTab m={m} />}
      </Suspense>

      <Modal open={reset} title={`New password for ${m.name}`} onClose={() => setReset(false)}>
        <div className="stack">
          <p className="muted small" style={{ margin: 0 }}>
            For a member who forgot theirs. Tell them the new password in person or by phone.
          </p>
          <Field label="New password" hint="At least 8 characters.">
            <Input value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </Field>
          <Button
            loading={busy === 'reset'}
            disabled={password.length < 8}
            onClick={async () => {
              if (await run('reset', () => resetPassword(id, password), 'Password changed')) {
                setReset(false);
                setPassword('');
              }
            }}
          >
            Set password
          </Button>
        </div>
      </Modal>
    </>
  );
}
