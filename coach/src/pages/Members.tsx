import { ChevronRight, Search } from 'lucide-react';
import { useMemo, useState } from 'react';

import { go, useApp, type MemberView } from '../lib/app';
import { daysSince } from '../lib/flags';
import { ago, num, signed } from '../lib/format';
import { COLUMNS, usePrefs, type Column } from '../lib/prefs';
import { joinLink } from '../lib/supabase';
import { ShareLink } from '../ui/share';
import { Avatar, Card, Chips, Empty, Input, Loading, PageHead, StatusBadge } from '../ui/ui';

type Filter = 'all' | 'attention' | 'mine' | 'unassigned' | 'quiet';
type Sort = 'urgency' | 'name' | 'active';

function cell(m: MemberView, c: Column, coachName: (id: string | null | undefined) => string) {
  const s = m.summary;
  switch (c) {
    case 'goal':
      return s?.goal ? `${s.goal.title}${s.goal.targetKg ? ` → ${num(s.goal.targetKg, 1)} kg` : ''}` : '—';
    case 'active':
      return ago(s?.lastActiveAt ?? m.link?.last_sync_at ?? null);
    case 'weight':
      return s?.body?.currentKg != null ? `${num(s.body.currentKg, 1)} kg · ${signed(s.body.weeklyChange, 2)}/wk` : '—';
    case 'calories':
      return s?.nutrition?.avgKcal7 != null ? `${num(s.nutrition.avgKcal7)}${s.targets ? ` / ${num(s.targets.kcal)}` : ''}` : '—';
    case 'protein':
      return s?.nutrition ? `${s.nutrition.proteinHit7} of 7 days` : '—';
    case 'sessions': {
      const planned = m.coachTargets?.sessions_per_week ?? s?.training?.plannedPerWeek;
      return s?.training ? `${s.training.sessions7}${planned ? ` / ${planned}` : ''}` : '—';
    }
    case 'readiness':
      return s?.recovery?.readinessAvg7 != null ? num(s.recovery.readinessAvg7) : '—';
    case 'coach':
      return coachName(m.link?.trainer_id);
    case 'flags':
      return m.flags.length === 0 ? (
        <StatusBadge severity="good">On track</StatusBadge>
      ) : (
        <div className="row wrap" style={{ gap: 4 }}>
          {m.flags.slice(0, 2).map((f) => (
            <StatusBadge key={f.id} severity={f.severity}>
              {f.label}
            </StatusBadge>
          ))}
          {m.flags.length > 2 && <span className="tiny faint">{`+${m.flags.length - 2}`}</span>}
        </div>
      );
  }
}

export default function Members() {
  const { me, gym, members, staff, loading, isOwner } = useApp();
  const prefs = usePrefs();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('urgency');
  const coachName = (id: string | null | undefined) => (id ? staff.find((s) => s.id === id)?.display_name ?? 'Coach' : 'Unassigned');

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return members
      .filter((m) => !term || m.name.toLowerCase().includes(term))
      .filter((m) => {
        if (filter === 'attention') return m.urgency > 0;
        if (filter === 'mine') return m.link?.trainer_id === me.id;
        if (filter === 'unassigned') return !m.link?.trainer_id;
        if (filter === 'quiet') return (daysSince(m.summary?.lastActiveAt ?? null) ?? 99) >= prefs.rules.inactiveDays;
        return true;
      })
      .sort((a, b) => {
        if (sort === 'name') return a.name.localeCompare(b.name);
        if (sort === 'active') return (b.summary?.lastActiveAt ?? '').localeCompare(a.summary?.lastActiveAt ?? '');
        return b.urgency - a.urgency || a.name.localeCompare(b.name);
      });
  }, [members, q, filter, sort, me.id, prefs.rules.inactiveDays]);

  if (loading) return <Loading />;
  const cols = COLUMNS.filter((c) => prefs.columns.includes(c.id) && (c.id !== 'coach' || staff.length > 1));

  return (
    <>
      <PageHead eyebrow={gym?.name} title="Members" />
      {members.length === 0 ? (
        <Card>
          <Empty title="No members yet">Send your gym link. Members who join appear here with their progress.</Empty>
          {gym && <ShareLink url={joinLink(gym.join_code)} title={`Join ${gym.name}`} message={`Join ${gym.name} on Metakai:`} />}
        </Card>
      ) : (
        <div className="stack">
          <div className="row wrap">
            <label className="row grow" style={{ position: 'relative', minWidth: 'min(100%, 260px)' }}>
              <Search size={18} style={{ position: 'absolute', left: 12 }} className="faint" aria-hidden />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search members" aria-label="Search members" style={{ paddingLeft: 38 }} />
            </label>
            <select className="input" style={{ width: 'auto' }} value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
              <option value="urgency">Needs attention first</option>
              <option value="active">Recently active</option>
              <option value="name">Name</option>
            </select>
          </div>
          <Chips<Filter>
            label="Show"
            value={filter}
            onChange={setFilter}
            options={[
              { id: 'all', label: `All ${members.length}` },
              { id: 'attention', label: 'Needs attention' },
              ...(isOwner ? [] : [{ id: 'mine' as Filter, label: 'Mine' }]),
              { id: 'unassigned', label: 'Unassigned' },
              { id: 'quiet', label: 'Quiet' },
            ]}
          />

          <div className="card flush members-table">
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Member</th>
                    {cols.map((c) => (
                      <th key={c.id}>{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.map((m) => (
                    <tr key={m.profile.id} className="link" onClick={() => go(`members/${m.profile.id}`)}>
                      <td>
                        <a href={`#/members/${m.profile.id}`} className="row" style={{ color: 'inherit', textDecoration: 'none', gap: 10 }} onClick={(e) => e.stopPropagation()}>
                          <Avatar name={m.name} size={32} />
                          <span className="strong">{m.name}</span>
                          {(m.unread > 0 || m.openCheckins > 0) && <span className="badge" style={{ background: 'var(--critical)', color: '#fff' }}>{m.unread + m.openCheckins}</span>}
                        </a>
                      </td>
                      {cols.map((c) => (
                        <td key={c.id} className={['calories', 'sessions', 'readiness'].includes(c.id) ? 'tabular' : undefined}>
                          {cell(m, c.id, coachName)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {list.length === 0 && <Empty title="No one matches" />}
          </div>

          <div className="member-cards">
            {list.map((m) => (
              <a key={m.profile.id} href={`#/members/${m.profile.id}`} className="card" style={{ color: 'inherit', textDecoration: 'none', padding: 14 }}>
                <div className="row">
                  <Avatar name={m.name} />
                  <div className="grow">
                    <div className="strong">{m.name}</div>
                    <div className="small muted truncate">
                      {[m.summary?.goal?.title, ago(m.summary?.lastActiveAt ?? null)].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <ChevronRight size={18} className="faint" />
                </div>
                {m.flags.length > 0 && (
                  <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>
                    {m.flags.slice(0, 3).map((f) => (
                      <StatusBadge key={f.id} severity={f.severity}>
                        {f.label}
                      </StatusBadge>
                    ))}
                  </div>
                )}
              </a>
            ))}
            {list.length === 0 && <Empty title="No one matches" />}
          </div>
        </div>
      )}
    </>
  );
}
