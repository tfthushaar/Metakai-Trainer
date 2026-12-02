import { ChevronRight, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';

import { go, useApp, type MemberView } from '../lib/app';
import { ai } from '../lib/data';
import { daysSince } from '../lib/flags';
import { addDays, num, todayKey } from '../lib/format';
import { joinLink } from '../lib/supabase';
import { ColumnChart } from '../ui/charts';
import { ShareLink } from '../ui/share';
import { Avatar, Button, Card, Empty, Loading, PageHead, Stat, StatusBadge } from '../ui/ui';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** The figures AI needs to rank members, without names it doesn't need beyond a first name. */
function compact(m: MemberView) {
  const s = m.summary;
  return {
    id: m.profile.id,
    name: m.name.split(' ')[0],
    flags: m.flags.map((f) => f.label),
    goal: s?.goal?.title,
    daysQuiet: daysSince(s?.lastActiveAt ?? null),
    weeklyChangeKg: s?.body?.weeklyChange,
    plannedWeeklyKg: s?.body?.plannedWeeklyKg,
    foodDays7: s?.nutrition?.loggedDays7,
    sessions7: s?.training?.sessions7,
    plannedSessions: m.coachTargets?.sessions_per_week ?? s?.training?.plannedPerWeek,
    readiness7: s?.recovery?.readinessAvg7,
  };
}

interface Priority {
  id: string;
  name: string;
  reason: string;
  action: string;
}

export default function Home() {
  const { me, gym, members, loading, isOwner } = useApp();
  const [plan, setPlan] = useState<{ summary: string; people: Priority[] } | null>(null);
  const [thinking, setThinking] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const mine = isOwner ? members : members.filter((m) => !m.link?.trainer_id || m.link.trainer_id === me.id);
  const needs = useMemo(() => [...mine].filter((m) => m.urgency > 0).sort((a, b) => b.urgency - a.urgency), [mine]);
  const active = mine.filter((m) => {
    const d = daysSince(m.summary?.lastActiveAt ?? null);
    return d != null && d < 7;
  }).length;
  const checkins = mine.reduce((n, m) => n + m.openCheckins, 0);
  const unread = mine.reduce((n, m) => n + m.unread, 0);

  // Sessions logged across the gym each day for two weeks.
  const sessions = useMemo(() => {
    const today = todayKey();
    return Array.from({ length: 14 }, (_, i) => {
      const d = addDays(today, i - 13);
      return { x: d, y: members.reduce((n, m) => n + (m.summary?.days.find((x) => x.d === d)?.sessions ?? 0), 0) || null };
    });
  }, [members]);

  if (loading) return <Loading />;
  if (!gym) return null;

  const suggest = async () => {
    setThinking(true);
    setAiError(null);
    try {
      const r = await ai<{ summary: string; people: Priority[] }>('priorities', { members: mine.slice(0, 80).map(compact) });
      setPlan({ summary: r.summary ?? '', people: (r.people ?? []).filter((p) => mine.some((m) => m.profile.id === p.id)) });
    } catch (e) {
      setAiError(e instanceof Error ? e.message : 'AI couldn’t answer.');
    } finally {
      setThinking(false);
    }
  };

  return (
    <>
      <PageHead eyebrow={`${greeting()}, ${me.display_name.split(' ')[0]}`} title={gym.name} />
      <div className="grid tiles" style={{ marginBottom: 'var(--gap)' }}>
        <Stat label={isOwner ? 'Members' : 'Your members'} value={num(mine.length)} />
        <Stat label="Active this week" value={num(active)} delta={mine.length ? `${Math.round((active / mine.length) * 100)}% of members` : undefined} />
        <Stat label="Need attention" value={num(needs.length)} />
        <Stat label="Check-ins to answer" value={num(checkins)} />
        <Stat label="Unread messages" value={num(unread)} />
      </div>

      <div className="split">
        <div className="stack">
          <Card
            title="Needs you"
            action={
              <Button size="sm" variant="secondary" icon={Sparkles} loading={thinking} onClick={suggest} disabled={mine.length === 0}>
                Who to contact today
              </Button>
            }
            flush
          >
            {plan && (
              <div className="notice" style={{ margin: '0 var(--pad) 12px' }}>
                <div className="small strong" style={{ marginBottom: 4 }}>
                  {plan.summary}
                </div>
                <ol style={{ margin: 0, paddingLeft: 18 }} className="small">
                  {plan.people.map((p) => (
                    <li key={p.id} style={{ margin: '6px 0' }}>
                      <a href={`#/members/${p.id}`} className="strong">
                        {p.name}
                      </a>
                      {` · ${p.reason}. `}
                      <span className="muted">{p.action}</span>
                    </li>
                  ))}
                </ol>
                <div className="tiny faint" style={{ marginTop: 6 }}>
                  Suggested by AI from the numbers below. Check before acting.
                </div>
              </div>
            )}
            {aiError && <p className="error small" style={{ margin: '0 var(--pad) 12px' }}>{aiError}</p>}
            {needs.length === 0 ? (
              <Empty title={mine.length ? 'Everyone’s on track' : 'No members yet'}>{mine.length ? 'Nobody needs attention right now.' : 'Share your gym link to get your first members.'}</Empty>
            ) : (
              <div className="list">
                {needs.slice(0, 12).map((m) => (
                  <button key={m.profile.id} className="list-row" onClick={() => go(`members/${m.profile.id}`)}>
                    <Avatar name={m.name} />
                    <div className="grow">
                      <div className="strong truncate">{m.name}</div>
                      <div className="row wrap" style={{ gap: 6, marginTop: 4 }}>
                        {m.flags.slice(0, 3).map((f) => (
                          <StatusBadge key={f.id} severity={f.severity}>
                            {f.label}
                          </StatusBadge>
                        ))}
                      </div>
                    </div>
                    <ChevronRight size={18} className="faint" />
                  </button>
                ))}
              </div>
            )}
          </Card>
          <Card title="Sessions at the gym">
            <ColumnChart title="Sessions" unit="sessions" data={sessions} height={170} legend={<span>Workouts and cardio members logged, last 14 days</span>} />
          </Card>
        </div>
        <div className="stack">
          <Card title="Invite members">
            <p className="small muted" style={{ marginTop: 0 }}>
              Send this link. Members open it, join in a minute, and see {gym.name}’s colours and name.
            </p>
            <ShareLink url={joinLink(gym.join_code)} title={`Join ${gym.name}`} message={`Join ${gym.name} on Metakai:`} />
          </Card>
          {me.invite_code && (
            <Card title="Your own link">
              <p className="small muted" style={{ marginTop: 0 }}>
                Members who join with this link are assigned to you.
              </p>
              <ShareLink url={joinLink(me.invite_code)} title={`Train with ${me.display_name}`} message={`Train with me at ${gym.name}:`} />
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
