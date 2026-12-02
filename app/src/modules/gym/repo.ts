import { nowIso } from '../../core/db/database';
import { currentSession, rest, rpc, write } from './api';
import { useGym } from './store';

/** Calls the gym screens make directly, online. Logs themselves sync through sync.ts. */

const me = () => {
  const s = currentSession();
  if (!s) throw new Error('Please sign in again.');
  return s.userId;
};

export interface Message {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
}

export async function listMessages(limit = 100): Promise<Message[]> {
  const rows = await rest<Message[]>(`messages?select=id,sender_id,body,created_at,read_at&member_id=eq.${me()}&order=created_at.desc&limit=${limit}`);
  return rows.reverse();
}

export async function sendMessage(body: string) {
  const text = body.trim();
  if (!text) return;
  await write('POST', 'messages', { member_id: me(), sender_id: me(), body: text.slice(0, 4000) });
}

/** Marks the coach's messages read, so the badge clears and the coach sees they were read. */
export async function markMessagesRead() {
  const id = me();
  await write('PATCH', `messages?member_id=eq.${id}&sender_id=neq.${id}&read_at=is.null`, { read_at: nowIso() });
  const s = useGym.getState();
  s.set({ unread: { ...s.unread, messages: 0 } });
}

export type PostKind = 'news' | 'event' | 'competition';
export type Metric = 'sessions' | 'volume' | 'cardio_km' | 'active_days' | 'steps';

export interface Post {
  id: string;
  kind: PostKind;
  title: string;
  body: string;
  starts_at: string | null;
  ends_at: string | null;
  location: string | null;
  metric: Metric | null;
  pinned: boolean;
  created_at: string;
  author: string | null;
  going: number;
  i_am_going: boolean;
}

export const listFeed = () => rpc<Post[]>('gym_feed', { max_posts: 60 });

export async function markFeedSeen() {
  await write('PATCH', `members?member_id=eq.${me()}`, { feed_seen_at: nowIso() });
  const s = useGym.getState();
  s.set({ unread: { ...s.unread, posts: 0 } });
}

export async function rsvp(postId: string, going: boolean) {
  if (going) await write('POST', 'post_rsvps', { post_id: postId, member_id: me() }, 'post_id,member_id', true);
  else await write('DELETE', `post_rsvps?post_id=eq.${postId}&member_id=eq.${me()}`);
}

export interface BoardRow {
  rank: number;
  member_id: string;
  name: string;
  value: number;
  is_me: boolean;
}

export const METRICS: Record<Metric, { title: string; unit: string; one: string }> = {
  sessions: { title: 'Sessions', unit: 'sessions', one: 'session' },
  active_days: { title: 'Active days', unit: 'days', one: 'day' },
  volume: { title: 'Weight lifted', unit: 'kg', one: 'kg' },
  cardio_km: { title: 'Cardio distance', unit: 'km', one: 'km' },
  steps: { title: 'Steps', unit: 'steps', one: 'step' },
};

/** A metric's value with its unit, singular for exactly one. */
export const metricValue = (metric: Metric, value: number) => `${Number(value).toLocaleString('en-IN')} ${Number(value) === 1 ? METRICS[metric].one : METRICS[metric].unit}`;

export const leaderboard = (metric: Metric, from: string, to: string) => rpc<BoardRow[]>('gym_leaderboard', { metric, from_date: from, to_date: to });

export interface CheckinRow {
  id: string;
  week_start: string;
  answers: Record<string, string | number | null>;
  stats: Record<string, unknown>;
  created_at: string;
  reply: string | null;
  replied_by: string | null;
  replied_at: string | null;
  seen_at: string | null;
}

export const listCheckins = () => rest<CheckinRow[]>(`checkins?select=*&member_id=eq.${me()}&order=week_start.desc&limit=12`);

/** One check-in per week; sending again that week updates it. */
export async function sendCheckin(weekStart: string, answers: CheckinRow['answers'], stats: Record<string, unknown>) {
  await write('POST', 'checkins', { member_id: me(), week_start: weekStart, answers, stats }, 'member_id,week_start');
}

export async function markRepliesSeen(ids: string[]) {
  if (!ids.length) return;
  await write('PATCH', `checkins?id=in.(${ids.join(',')})`, { seen_at: nowIso() });
  const s = useGym.getState();
  s.set({ unread: { ...s.unread, replies: 0 } });
}
