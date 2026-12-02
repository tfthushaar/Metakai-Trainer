import { useCallback, useEffect, useState } from 'react';

import { go, useApp } from '../lib/app';
import { platformGyms, setSuspended, viewGym, type GymRow } from '../lib/data';
import { num, shortDate } from '../lib/format';
import { joinLink } from '../lib/supabase';
import { Button, Card, Empty, Loading, PageHead, Stat, StatusBadge, confirmAction, useAction } from '../ui/ui';

/** For the platform admin: every gym on Metakai, its size and activity, and pausing a gym. */
export default function Platform() {
  const { me, gym: open, refresh } = useApp();
  const [rows, setRows] = useState<GymRow[] | null>(null);
  const { busy, run } = useAction();
  const load = useCallback(() => platformGyms().then(setRows).catch(() => setRows([])), []);
  useEffect(() => {
    load();
  }, [load]);

  if (!me.platform_admin) return <Empty title="Not available" />;
  if (!rows) return <Loading />;
  const members = rows.reduce((n, g) => n + g.members, 0);
  const active = rows.reduce((n, g) => n + g.active_members, 0);

  return (
    <>
      <PageHead eyebrow="Metakai" title="All gyms" />
      <p className="muted small" style={{ marginTop: -8 }}>Open any gym to see and do everything its owner can.</p>
      <div className="grid tiles" style={{ marginBottom: 'var(--gap)' }}>
        <Stat label="Gyms" value={num(rows.length)} />
        <Stat label="Members" value={num(members)} />
        <Stat label="Active this week" value={num(active)} />
        <Stat label="Trainers" value={num(rows.reduce((n, g) => n + g.trainers, 0))} />
      </div>
      <Card flush>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Gym</th>
                <th>Owner</th>
                <th className="num">Trainers</th>
                <th className="num">Members</th>
                <th className="num">Active</th>
                <th>Since</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((g) => (
                <tr key={g.id}>
                  <td>
                    <div className="strong">{g.name}</div>
                    <a className="tiny" href={joinLink(g.join_code)} target="_blank" rel="noreferrer">{`/join/${g.join_code}`}</a>
                  </td>
                  <td>{g.owner ?? '—'}</td>
                  <td className="num">{g.trainers}</td>
                  <td className="num">{g.members}</td>
                  <td className="num">{g.active_members}</td>
                  <td>{shortDate(g.created_at)}</td>
                  <td>{g.suspended ? <StatusBadge severity="critical">Paused</StatusBadge> : <StatusBadge severity="good">Active</StatusBadge>}</td>
                  <td className="row" style={{ gap: 6 }}>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={g.suspended || open?.id === g.id}
                      loading={busy === `open-${g.id}`}
                      onClick={() =>
                        run(`open-${g.id}`, async () => {
                          await viewGym(g.id);
                          await refresh();
                          go('');
                        })
                      }
                    >
                      {open?.id === g.id ? 'Open now' : 'Open'}
                    </Button>
                    <Button
                      size="sm"
                      variant={g.suspended ? 'secondary' : 'danger'}
                      loading={busy === g.id}
                      onClick={async () => {
                        if (!g.suspended && !(await confirmAction(`Pause ${g.name}?`, 'Its staff and members lose access to the gym until you resume it. Members keep their own logs.', 'Pause'))) return;
                        run(g.id, () => setSuspended(g.id, !g.suspended), g.suspended ? 'Gym resumed' : 'Gym paused').then(load);
                      }}
                    >
                      {g.suspended ? 'Resume' : 'Pause'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <Empty title="No gyms yet" />}
      </Card>
    </>
  );
}
