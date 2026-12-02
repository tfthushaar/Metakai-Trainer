import { Sparkles } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { useApp, type MemberView } from '../../lib/app';
import { ai, loadCheckins, replyCheckin } from '../../lib/data';
import { ago, num, shortDate, signed } from '../../lib/format';
import type { Checkin } from '../../lib/types';
import { Button, Card, Empty, Input, Loading, StatusBadge, TextArea, useAction } from '../../ui/ui';
import { briefInput } from '../Member';

const ANSWER_LABEL: Record<string, string> = { week: 'Week', plan: 'Stuck to plan', energy: 'Energy', hunger: 'Hunger', sleep: 'Sleep' };

function Reply({ c, m, onDone }: { c: Checkin; m: MemberView; onDone: () => void }) {
  const [text, setText] = useState(c.reply ?? '');
  const [points, setPoints] = useState('');
  const { busy, run } = useAction();
  return (
    <div className="stack tight">
      <TextArea value={text} onChange={(e) => setText(e.target.value)} placeholder={`Reply to ${m.name.split(' ')[0]}`} maxLength={4000} aria-label="Reply" />
      <div className="row wrap">
        <Input value={points} onChange={(e) => setPoints(e.target.value)} placeholder="Points to include (optional)" style={{ flex: '1 1 220px' }} aria-label="Points for the AI draft" />
        <Button
          size="sm"
          variant="secondary"
          icon={Sparkles}
          loading={busy === 'draft'}
          onClick={() =>
            run('draft', async () => {
              const r = await ai<{ reply: string }>('checkin_reply', { member: briefInput(m), checkin: { answers: c.answers, stats: c.stats }, notes: points });
              setText(r.reply ?? '');
            })
          }
        >
          Draft with AI
        </Button>
        <Button size="sm" loading={busy === 'send'} disabled={!text.trim()} onClick={async () => (await run('send', () => replyCheckin(c.id, text), 'Reply sent')) && onDone()}>
          {c.reply ? 'Update reply' : 'Send reply'}
        </Button>
      </div>
    </div>
  );
}

/** Weekly check-ins: the member's answers, the week's numbers, and the coach's reply. */
export default function Checkins({ m }: { m: MemberView }) {
  const { refresh } = useApp();
  const [rows, setRows] = useState<Checkin[] | null>(null);
  const load = useCallback(() => loadCheckins(m.profile.id).then(setRows).catch(() => setRows([])), [m.profile.id]);
  useEffect(() => {
    load();
  }, [load]);

  if (!rows) return <Loading />;
  if (rows.length === 0) return <Empty title="No check-ins yet">{`${m.name.split(' ')[0]} sends one from the app’s weekly check-in. Ask them to send one on Sunday.`}</Empty>;

  return (
    <div className="stack">
      {rows.map((c) => {
        const s = c.stats as Record<string, number | string | null>;
        return (
          <Card key={c.id} title={<div><h2>{`Week of ${shortDate(c.week_start)}`}</h2><div className="small muted">{`Sent ${ago(c.created_at).toLowerCase()}`}</div></div>} action={c.reply ? <StatusBadge severity="good">Replied</StatusBadge> : <StatusBadge severity="serious">Waiting for you</StatusBadge>}>
            <div className="grid tiles" style={{ gap: 10, marginBottom: 12 }}>
              {Object.entries(ANSWER_LABEL).map(([k, label]) =>
                c.answers[k] ? (
                  <div key={k}>
                    <div className="tiny muted">{label}</div>
                    <div className="strong">{c.answers[k]}</div>
                  </div>
                ) : null,
              )}
              {s.weeklyChangeKg != null && (
                <div>
                  <div className="tiny muted">Weight trend</div>
                  <div className="strong tabular">{`${signed(Number(s.weeklyChangeKg), 2)} kg`}</div>
                </div>
              )}
              {s.avgKcal != null && (
                <div>
                  <div className="tiny muted">Avg calories</div>
                  <div className="strong tabular">{`${num(Number(s.avgKcal))}${s.targetKcal ? ` / ${num(Number(s.targetKcal))}` : ''}`}</div>
                </div>
              )}
              {s.daysLogged != null && (
                <div>
                  <div className="tiny muted">Days logged</div>
                  <div className="strong tabular">{`${s.daysLogged}/7`}</div>
                </div>
              )}
              {s.workouts != null && (
                <div>
                  <div className="tiny muted">Workouts</div>
                  <div className="strong tabular">{`${s.workouts}${s.plannedWorkouts ? ` / ${s.plannedWorkouts}` : ''}`}</div>
                </div>
              )}
            </div>
            {c.answers.note && <blockquote style={{ margin: '0 0 12px', padding: '10px 14px', background: 'var(--surface-2)', borderRadius: 12 }}>{c.answers.note}</blockquote>}
            <Reply
              c={c}
              m={m}
              onDone={() => {
                load();
                refresh();
              }}
            />
          </Card>
        );
      })}
    </div>
  );
}
