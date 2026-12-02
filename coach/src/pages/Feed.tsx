import { Bell, CalendarDays, Pencil, Pin, Plus, Trash2, Trophy, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { useApp } from '../lib/app';
import { deletePost, leaderboard, loadPosts, loadRsvps, savePost } from '../lib/data';
import { dateTime, num, shortDate, todayKey } from '../lib/format';
import type { BoardRow, Metric, Post, PostKind } from '../lib/types';
import { Button, Card, Chips, Empty, Field, IconButton, Input, Loading, Modal, PageHead, Select, SwitchRow, TextArea, confirmAction, useAction } from '../ui/ui';

const KIND: Record<PostKind, { label: string; icon: LucideIcon }> = {
  news: { label: 'News', icon: Bell },
  event: { label: 'Event', icon: CalendarDays },
  competition: { label: 'Competition', icon: Trophy },
};

export const METRIC: Record<Metric, { label: string; unit: string; one: string }> = {
  sessions: { label: 'Most sessions', unit: 'sessions', one: 'session' },
  active_days: { label: 'Most active days', unit: 'days', one: 'day' },
  volume: { label: 'Most weight lifted', unit: 'kg', one: 'kg' },
  cardio_km: { label: 'Most cardio distance', unit: 'km', one: 'km' },
  steps: { label: 'Most steps', unit: 'steps', one: 'step' },
};

const local = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);

function Editor({ post, gymId, onDone }: { post?: Post; gymId: string; onDone: () => void }) {
  const [kind, setKind] = useState<PostKind>(post?.kind ?? 'news');
  const [title, setTitle] = useState(post?.title ?? '');
  const [body, setBody] = useState(post?.body ?? '');
  const [starts, setStarts] = useState(local(post?.starts_at ?? null));
  const [ends, setEnds] = useState(local(post?.ends_at ?? null));
  const [location, setLocation] = useState(post?.location ?? '');
  const [metric, setMetric] = useState<Metric>(post?.metric ?? 'sessions');
  const [pinned, setPinned] = useState(post?.pinned ?? false);
  const { busy, run } = useAction();
  const problem = !title.trim()
    ? 'Add a title.'
    : kind === 'competition' && (!starts || !ends)
      ? 'Competitions need a start and an end.'
      : starts && ends && new Date(ends) <= new Date(starts)
        ? 'The end must be after the start.'
        : null;

  return (
    <div className="stack">
      <Chips<PostKind> label="Type" value={kind} onChange={setKind} options={(Object.keys(KIND) as PostKind[]).map((k) => ({ id: k, label: KIND[k].label }))} />
      <Field label="Title">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder={kind === 'event' ? 'Saturday deadlift workshop' : kind === 'competition' ? 'December step challenge' : 'New squat racks are in'} autoFocus />
      </Field>
      <Field label="Details">
        <TextArea value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} placeholder="What, who it’s for, what to bring…" />
      </Field>
      {kind !== 'news' && (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))' }}>
          <Field label="Starts">
            <Input type="datetime-local" value={starts} onChange={(e) => setStarts(e.target.value)} />
          </Field>
          <Field label="Ends">
            <Input type="datetime-local" value={ends} onChange={(e) => setEnds(e.target.value)} />
          </Field>
          {kind === 'event' && (
            <Field label="Where">
              <Input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={120} placeholder="Main floor" />
            </Field>
          )}
          {kind === 'competition' && (
            <Field label="Ranked by" hint="From what members log. Only members who join the leaderboard are ranked.">
              <Select value={metric} onChange={(e) => setMetric(e.target.value as Metric)}>
                {(Object.keys(METRIC) as Metric[]).map((k) => (
                  <option key={k} value={k}>
                    {METRIC[k].label}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
      )}
      <SwitchRow title="Pin to the top" checked={pinned} onChange={setPinned} />
      {problem && title && <p className="error">{problem}</p>}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <Button
          loading={busy === 'save'}
          disabled={!!problem}
          onClick={() => run('save', async () => {
            await savePost({ id: post?.id, gym_id: gymId, kind, title, body, starts_at: fromLocal(starts), ends_at: fromLocal(ends), location, metric, pinned });
            onDone();
          }, post ? 'Post updated' : 'Posted. Members see it in the app.')}
        >
          {post ? 'Save' : 'Post'}
        </Button>
      </div>
    </div>
  );
}

function Standings({ post }: { post: Post }) {
  const [rows, setRows] = useState<BoardRow[] | null>(null);
  useEffect(() => {
    if (!post.metric || !post.starts_at || !post.ends_at) return;
    const end = post.ends_at.slice(0, 10) < todayKey() ? post.ends_at.slice(0, 10) : todayKey();
    leaderboard(post.metric, post.starts_at.slice(0, 10), end).then(setRows).catch(() => setRows([]));
  }, [post]);
  if (!rows) return <Loading />;
  if (rows.length === 0) return <p className="small muted">Nobody ranked yet. Members join from the leaderboard in their app.</p>;
  return (
    <table className="data">
      <tbody>
        {rows.slice(0, 10).map((r) => (
          <tr key={r.member_id}>
            <td style={{ width: 36 }} className="strong">{r.rank}</td>
            <td>{r.name}</td>
            <td className="num">{`${num(Number(r.value))} ${Number(r.value) === 1 ? METRIC[post.metric!].one : METRIC[post.metric!].unit}`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The gym's feed: news, events with RSVPs and competitions with live standings. */
export default function Feed() {
  const { gym } = useApp();
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [rsvps, setRsvps] = useState<{ post_id: string }[]>([]);
  const [editing, setEditing] = useState<Post | 'new' | null>(null);
  const { run } = useAction();
  const load = useCallback(async () => {
    const [p, r] = await Promise.all([loadPosts(), loadRsvps()]);
    setPosts(p);
    setRsvps(r);
  }, []);
  useEffect(() => {
    load().catch(() => setPosts([]));
  }, [load]);

  if (!posts || !gym) return <Loading />;
  return (
    <>
      <PageHead
        eyebrow={gym.name}
        title="Feed"
        actions={
          <Button icon={Plus} onClick={() => setEditing('new')}>
            New post
          </Button>
        }
      />
      {posts.length === 0 ? (
        <Card>
          <Empty title="Nothing posted yet">Share news, invite members to events, or start a competition with a leaderboard.</Empty>
        </Card>
      ) : (
        <div className="grid wide">
          {posts.map((p) => {
            const K = KIND[p.kind];
            const going = rsvps.filter((r) => r.post_id === p.id).length;
            return (
              <Card
                key={p.id}
                title={
                  <div className="row" style={{ alignItems: 'flex-start' }}>
                    <K.icon size={20} className="muted" style={{ marginTop: 2 }} aria-hidden />
                    <div>
                      <h2>{p.title}</h2>
                      <div className="small muted">
                        {[K.label, p.pinned ? 'Pinned' : null, p.kind === 'competition' && p.starts_at && p.ends_at ? `${shortDate(p.starts_at)} – ${shortDate(p.ends_at)}` : p.starts_at ? dateTime(p.starts_at) : null, p.location].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                  </div>
                }
                action={
                  <div className="row" style={{ gap: 0 }}>
                    <IconButton label={p.pinned ? 'Unpin' : 'Pin'} icon={Pin} onClick={() => run('pin', () => savePost({ ...p, pinned: !p.pinned })).then(load)} />
                    <IconButton label="Edit" icon={Pencil} onClick={() => setEditing(p)} />
                    <IconButton label="Delete" icon={Trash2} onClick={async () => (await confirmAction('Delete this post?', 'Members won’t see it any more.', 'Delete')) && run('del', () => deletePost(p.id), 'Post deleted').then(load)} />
                  </div>
                }
              >
                {p.body && <p style={{ marginTop: 0, whiteSpace: 'pre-wrap' }}>{p.body}</p>}
                {p.kind === 'event' && <div className="small strong">{`${going} going`}</div>}
                {p.kind === 'competition' && <Standings post={p} />}
              </Card>
            );
          })}
        </div>
      )}
      <Modal open={editing != null} title={editing === 'new' ? 'New post' : 'Edit post'} onClose={() => setEditing(null)}>
        {editing != null && (
          <Editor
            post={editing === 'new' ? undefined : editing}
            gymId={gym.id}
            onDone={() => {
              setEditing(null);
              load();
            }}
          />
        )}
      </Modal>
    </>
  );
}
