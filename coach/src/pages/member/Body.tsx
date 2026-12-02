import { useEffect, useMemo, useState } from 'react';

import type { MemberView } from '../../lib/app';
import { loadRows } from '../../lib/data';
import { dayName, num, shortDate, signed } from '../../lib/format';
import type { MemberRow } from '../../lib/types';
import { Card, Empty, Loading } from '../../ui/ui';

const SITE: Record<string, string> = { waist: 'Waist', chest: 'Chest', hips: 'Hips', neck: 'Neck', arm: 'Arm', arm_l: 'Left arm', arm_r: 'Right arm', thigh: 'Thigh', thigh_l: 'Left thigh', thigh_r: 'Right thigh', calf: 'Calf', shoulders: 'Shoulders' };

/** Weigh-ins, measurements against the first reading, and body fat. */
export default function Body({ m }: { m: MemberView }) {
  const [rows, setRows] = useState<MemberRow[] | null>(null);
  useEffect(() => {
    loadRows(m.profile.id, ['weight_entries', 'measurements', 'body_comp_entries']).then(setRows).catch(() => setRows([]));
  }, [m.profile.id]);

  const { weights, sites, bodyFat } = useMemo(() => {
    const live = (t: string) => (rows ?? []).filter((r) => r.tbl === t && !r.data.deleted_at).map((r) => r.data);
    const weights = live('weight_entries').sort((a, b) => String(b.date_key).localeCompare(String(a.date_key)));
    const bySite = new Map<string, { first: { d: string; cm: number }; last: { d: string; cm: number } }>();
    for (const r of live('measurements').sort((a, b) => String(a.date_key).localeCompare(String(b.date_key)))) {
      const v = { d: String(r.date_key), cm: Number(r.cm) };
      const cur = bySite.get(String(r.site));
      bySite.set(String(r.site), { first: cur?.first ?? v, last: v });
    }
    const bodyFat = live('body_comp_entries').sort((a, b) => String(b.date_key).localeCompare(String(a.date_key)));
    return { weights, sites: [...bySite.entries()], bodyFat };
  }, [rows]);

  if (!rows) return <Loading />;
  if (!weights.length && !sites.length && !bodyFat.length) return <Empty title="No body data yet" />;

  return (
    <div className="grid wide">
      {sites.length > 0 && (
        <Card title="Measurements" flush>
          <table className="data">
            <thead>
              <tr>
                <th>Site</th>
                <th className="num">Latest</th>
                <th className="num">Change</th>
              </tr>
            </thead>
            <tbody>
              {sites.map(([site, v]) => (
                <tr key={site}>
                  <td>{SITE[site] ?? site}</td>
                  <td className="num">{`${num(v.last.cm, 1)} cm`}<div className="tiny faint">{shortDate(v.last.d)}</div></td>
                  <td className="num">{v.first.d === v.last.d ? '—' : `${signed(v.last.cm - v.first.cm, 1)} cm`}<div className="tiny faint">{v.first.d === v.last.d ? '' : `since ${shortDate(v.first.d)}`}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {weights.length > 0 && (
        <Card title="Weigh-ins" flush>
          <div className="table-wrap" style={{ maxHeight: 420 }}>
            <table className="data">
              <tbody>
                {weights.slice(0, 60).map((w) => (
                  <tr key={String(w.id)}>
                    <td>{dayName(String(w.date_key))}</td>
                    <td className="num">{`${num(Number(w.kg), 1)} kg`}</td>
                    <td className="muted small">{w.source && w.source !== 'manual' ? 'from a scale' : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {bodyFat.length > 0 && (
        <Card title="Body fat" flush>
          <table className="data">
            <tbody>
              {bodyFat.slice(0, 20).map((b) => (
                <tr key={String(b.id)}>
                  <td>{dayName(String(b.date_key))}</td>
                  <td className="num">{`${num(Number(b.bf_pct), 1)}%`}</td>
                  <td className="muted small">{String(b.method ?? '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
