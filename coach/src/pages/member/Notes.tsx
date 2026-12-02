import { Pin, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { useApp, type MemberView } from '../../lib/app';
import { addNote, deleteNote, loadNotes, pinNote } from '../../lib/data';
import { ago } from '../../lib/format';
import type { Note } from '../../lib/types';
import { Button, Card, IconButton, Loading, TextArea, confirmAction, useAction } from '../../ui/ui';

/** Private notes about a member, seen only by the gym's coaches. */
export default function Notes({ m }: { m: MemberView }) {
  const { staff } = useApp();
  const [rows, setRows] = useState<Note[] | null>(null);
  const [text, setText] = useState('');
  const { busy, run } = useAction();
  const load = useCallback(() => loadNotes(m.profile.id).then(setRows).catch(() => setRows([])), [m.profile.id]);
  useEffect(() => {
    load();
  }, [load]);

  if (!rows) return <Loading />;
  return (
    <div className="stack">
      <Card title="New note">
        <TextArea value={text} onChange={(e) => setText(e.target.value)} placeholder="Injuries, preferences, what you agreed… Only coaches see notes." maxLength={4000} aria-label="Note" />
        <div className="row" style={{ marginTop: 10, justifyContent: 'flex-end' }}>
          <Button size="sm" loading={busy === 'add'} disabled={!text.trim()} onClick={async () => (await run('add', () => addNote(m.profile.id, text), 'Note saved')) && (setText(''), load())}>
            Save note
          </Button>
        </div>
      </Card>
      {rows.map((n) => (
        <Card key={n.id}>
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <div className="grow">
              <div style={{ whiteSpace: 'pre-wrap' }}>{n.body}</div>
              <div className="tiny faint" style={{ marginTop: 6 }}>{`${staff.find((s) => s.id === n.author_id)?.display_name ?? 'Coach'} · ${ago(n.created_at)}${n.pinned ? ' · Pinned' : ''}`}</div>
            </div>
            <IconButton label={n.pinned ? 'Unpin' : 'Pin'} icon={Pin} onClick={() => run('pin', () => pinNote(n.id, !n.pinned)).then(load)} />
            <IconButton
              label="Delete note"
              icon={Trash2}
              onClick={async () => {
                if (await confirmAction('Delete this note?', 'It can’t be brought back.', 'Delete')) run('del', () => deleteNote(n.id)).then(load);
              }}
            />
          </div>
        </Card>
      ))}
    </div>
  );
}
