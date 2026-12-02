import { ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useApp } from '../lib/app';
import { loadCheckins, loadUnread } from '../lib/data';
import { ago, shortDate } from '../lib/format';
import type { Checkin, Message } from '../lib/types';
import { Avatar, Card, Empty, Loading, PageHead } from '../ui/ui';

/** Everything waiting for a coach: check-ins to answer and unread messages. */
export default function Inbox() {
  const { gym, members, me } = useApp();
  const [checkins, setCheckins] = useState<Checkin[] | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  useEffect(() => {
    Promise.all([loadCheckins(), loadUnread()])
      .then(([c, m]) => {
        setCheckins(c);
        setMessages(m);
      })
      .catch(() => setCheckins([]));
  }, [members]);

  if (!checkins) return <Loading />;
  const name = (id: string) => members.find((m) => m.profile.id === id)?.name ?? 'Member';
  // One row per member: their newest unread message.
  const threads = [...new Map(messages.filter((m) => m.sender_id === m.member_id && m.sender_id !== me.id).map((m) => [m.member_id, m])).values()];

  return (
    <>
      <PageHead eyebrow={gym?.name} title="Inbox" />
      <div className="grid wide">
        <Card title={`Check-ins to answer (${checkins.length})`} flush>
          {checkins.length === 0 ? (
            <Empty title="All answered" />
          ) : (
            <div className="list">
              {checkins.map((c) => (
                <a key={c.id} className="list-row" href={`#/members/${c.member_id}/checkins`}>
                  <Avatar name={name(c.member_id)} />
                  <div className="grow">
                    <div className="strong">{name(c.member_id)}</div>
                    <div className="small muted truncate">{[`Week of ${shortDate(c.week_start)}`, c.answers.week ? `“${c.answers.week}” week` : null, c.answers.note].filter(Boolean).join(' · ')}</div>
                  </div>
                  <span className="tiny faint">{ago(c.created_at)}</span>
                  <ChevronRight size={18} className="faint" />
                </a>
              ))}
            </div>
          )}
        </Card>
        <Card title={`Unread messages (${threads.length})`} flush>
          {threads.length === 0 ? (
            <Empty title="No unread messages" />
          ) : (
            <div className="list">
              {threads.map((m) => (
                <a key={m.member_id} className="list-row" href={`#/members/${m.member_id}/messages`}>
                  <Avatar name={name(m.member_id)} />
                  <div className="grow">
                    <div className="strong">{name(m.member_id)}</div>
                    <div className="small muted truncate">{m.body}</div>
                  </div>
                  <span className="tiny faint">{ago(m.created_at)}</span>
                  <ChevronRight size={18} className="faint" />
                </a>
              ))}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
