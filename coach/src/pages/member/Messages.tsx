import { Send } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

import { useApp, type MemberView } from '../../lib/app';
import { loadMessages, markRead, sendMessage } from '../../lib/data';
import { dateTime } from '../../lib/format';
import type { Message } from '../../lib/types';
import { Button, Card, Loading, TextArea, toast } from '../../ui/ui';

/** The conversation with a member. Every coach of the member shares it. */
export default function Messages({ m }: { m: MemberView }) {
  const { me, staff, refresh } = useApp();
  const [rows, setRows] = useState<Message[] | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const r = await loadMessages(m.profile.id).catch(() => null);
    if (!r) return;
    setRows(r);
    if (r.some((x) => x.sender_id === m.profile.id && !x.read_at)) {
      await markRead(m.profile.id).catch(() => {});
      refresh();
    }
  }, [m.profile.id, refresh]);

  useEffect(() => {
    load();
    const t = setInterval(load, 20_000);
    return () => clearInterval(t);
  }, [load]);
  // A block body: scrollIntoView returns a Promise in current browsers, and an effect must return only a cleanup.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [rows?.length]);

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    try {
      await sendMessage(m.profile.id, me.id, text);
      setText('');
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Not sent. Try again.');
    } finally {
      setSending(false);
    }
  };

  if (!rows) return <Loading />;
  const who = (id: string) => (id === m.profile.id ? m.name.split(' ')[0] : id === me.id ? 'You' : (staff.find((s) => s.id === id)?.display_name ?? 'Coach'));

  return (
    <Card>
      <div className="thread" aria-live="polite">
        {rows.length === 0 && <p className="muted small">{`No messages yet. Say hello to ${m.name.split(' ')[0]}.`}</p>}
        {rows.map((x) => {
          const mine = x.sender_id !== m.profile.id;
          return (
            <div key={x.id} className={`bubble ${mine ? 'mine' : ''}`}>
              {x.body}
              <div className="meta">{`${mine ? who(x.sender_id) : who(x.sender_id)} · ${dateTime(x.created_at)}${mine && x.read_at ? ' · Seen' : ''}`}</div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <form onSubmit={send} className="row" style={{ marginTop: 12, alignItems: 'flex-end' }}>
        <TextArea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          placeholder="Write a message (Enter to send)"
          aria-label="Message"
          style={{ minHeight: 48 }}
          maxLength={4000}
        />
        <Button type="submit" icon={Send} loading={sending} disabled={!text.trim()} aria-label="Send">
          Send
        </Button>
      </form>
    </Card>
  );
}
