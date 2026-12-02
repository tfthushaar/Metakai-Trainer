import { useEffect, useMemo, useState } from 'react';

import type { MemberView } from '../../lib/app';
import { loadRows } from '../../lib/data';
import { addDays, dayName, num, todayKey } from '../../lib/format';
import type { MemberRow } from '../../lib/types';
import { Card, Empty, Loading } from '../../ui/ui';

const SLOT: Record<string, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snacks: 'Snacks' };

/** What the member ate, day by day; tap a day for its meals. */
export default function Food({ m }: { m: MemberView }) {
  const [rows, setRows] = useState<MemberRow[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    loadRows(m.profile.id, ['log_entries', 'water_entries'], addDays(todayKey(), -20)).then(setRows).catch(() => setRows([]));
  }, [m.profile.id]);

  const days = useMemo(() => {
    const map = new Map<string, { items: MemberRow['data'][]; water: number }>();
    for (const r of rows ?? []) {
      const d = String(r.data.date_key ?? '');
      if (!d || r.data.deleted_at) continue;
      const day = map.get(d) ?? { items: [], water: 0 };
      if (r.tbl === 'log_entries') day.items.push(r.data);
      else day.water += Number(r.data.ml ?? 0);
      map.set(d, day);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [rows]);

  if (!rows) return <Loading />;
  if (days.length === 0) return <Empty title="No food logged in the last three weeks" />;
  const target = m.coachTargets ?? m.summary?.targets;
  const sum = (items: MemberRow['data'][], k: string) => items.reduce((n, i) => n + Number(i[k] ?? 0), 0);

  return (
    <Card flush>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Day</th>
              <th className="num">Calories</th>
              <th className="num">Protein</th>
              <th className="num">Carbs</th>
              <th className="num">Fat</th>
              <th className="num">Water</th>
            </tr>
          </thead>
          <tbody>
            {days.map(([d, day]) => {
              const kcal = sum(day.items, 'kcal');
              return [
                <tr key={d} className="link" onClick={() => setOpen(open === d ? null : d)} aria-expanded={open === d}>
                  <td className="strong">{dayName(d)}</td>
                  <td className="num">
                    {num(kcal)}
                    {target?.kcal ? <span className="faint">{` / ${num(target.kcal)}`}</span> : null}
                  </td>
                  <td className="num">{`${num(sum(day.items, 'protein'))} g`}</td>
                  <td className="num">{`${num(sum(day.items, 'carbs'))} g`}</td>
                  <td className="num">{`${num(sum(day.items, 'fat'))} g`}</td>
                  <td className="num">{day.water ? `${num(day.water / 1000, 1)} L` : '—'}</td>
                </tr>,
                open === d && (
                  <tr key={`${d}-items`}>
                    <td colSpan={6} style={{ background: 'var(--surface-2)' }}>
                      {Object.keys(SLOT).map((slot) => {
                        const items = day.items.filter((i) => i.meal_slot === slot);
                        if (!items.length) return null;
                        return (
                          <div key={slot} style={{ marginBottom: 8 }}>
                            <div className="eyebrow">{SLOT[slot]}</div>
                            {items.map((i) => (
                              <div key={String(i.id)} className="row small spread">
                                <span>{`${i.name}${i.quantity ? ` · ${num(Number(i.quantity), 1)} ${i.unit ?? ''}` : ''}`}</span>
                                <span className="tabular muted">{`${num(Number(i.kcal))} kcal · ${num(Number(i.protein))} g protein`}</span>
                              </div>
                            ))}
                          </div>
                        );
                      })}
                    </td>
                  </tr>
                ),
              ];
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
