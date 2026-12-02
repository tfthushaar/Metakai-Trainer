import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';

import { num, shortDate } from '../lib/format';

/**
 * Small charts for the dashboard. One series each (no second axis), a 2px line or columns no wider
 * than 24px with 4px rounded ends, dots ringed in the surface colour, recessive hairline grid, a
 * tooltip on hover or tap, and a table view for anyone who'd rather read numbers.
 */

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Three or four round numbers spanning the range. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const raw = (max - min) / Math.max(1, count - 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const start = Math.floor(min / step) * step;
  const out: number[] = [];
  // Up to and including the first tick at or above the top value, so nothing is drawn above the axis.
  for (let v = start; out.length < 12; v += step) {
    out.push(Number(v.toFixed(6)));
    if (v >= max - step * 1e-9) break;
  }
  return out;
}

const PAD = { left: 46, right: 14, top: 14, bottom: 26 };

/** Every nth date, and always the last, but never a regular one so close to the last that they collide. */
const showLabel = (i: number, count: number, every: number) => i === count - 1 || (i % every === 0 && count - 1 - i >= Math.max(1, every * 0.6));

interface Frame {
  title: string;
  unit: string;
  digits?: number;
  height?: number;
  reference?: { y: number; label: string };
  /** Shown under the chart, left of the table toggle. */
  legend?: ReactNode;
}

function TableView({ rows, unit, digits }: { rows: { x: string; y: number | null; extra?: string }[]; unit: string; digits: number }) {
  return (
    <div className="table-wrap" style={{ maxHeight: 260 }}>
      <table className="data">
        <thead>
          <tr>
            <th>Date</th>
            <th className="num">{unit}</th>
          </tr>
        </thead>
        <tbody>
          {[...rows].reverse().map((r) => (
            <tr key={r.x}>
              <td>{shortDate(r.x)}</td>
              <td className="num">{r.y == null ? '—' : num(r.y, digits)}{r.extra ? ` · ${r.extra}` : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Foot({ legend, table, setTable }: { legend?: ReactNode; table: boolean; setTable: (v: boolean) => void }) {
  return (
    <div className="chart-foot">
      <div className="legend">{legend}</div>
      <button className="linkish" onClick={() => setTable(!table)}>
        {table ? 'Show chart' : 'Show table'}
      </button>
    </div>
  );
}

/** A line over days, with optional dots (raw readings) and a reference line (a goal or target). */
export function LineChart({ title, unit, digits = 1, height = 200, reference, legend, data, dots = [] }: Frame & { data: { x: string; y: number | null }[]; dots?: { x: string; y: number }[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const xs = useMemo(() => [...new Set([...data.map((d) => d.x), ...dots.map((d) => d.x)])].sort(), [data, dots]);
  const values = [...data.map((d) => d.y), ...dots.map((d) => d.y), ...(reference ? [reference.y] : [])].filter((v): v is number => v != null);
  if (values.length === 0) return <p className="muted small">{`No ${title.toLowerCase()} yet.`}</p>;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const padY = (hi - lo || Math.abs(hi) * 0.05 || 1) * 0.12;
  const ticks = niceTicks(lo - padY, hi + padY);
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const w = Math.max(0, width - PAD.left - PAD.right);
  const h = height - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (xs.length <= 1 ? w / 2 : (i / (xs.length - 1)) * w);
  const y = (v: number) => PAD.top + h - ((v - yMin) / (yMax - yMin || 1)) * h;
  const idx = new Map(xs.map((v, i) => [v, i]));
  // Break the line where a day is missing.
  let path = '';
  let pen = false;
  for (const d of data) {
    if (d.y == null) {
      pen = false;
      continue;
    }
    path += `${pen ? 'L' : 'M'}${x(idx.get(d.x)!).toFixed(1)},${y(d.y).toFixed(1)}`;
    pen = true;
  }
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left - PAD.left;
    const i = Math.round((px / (w || 1)) * (xs.length - 1));
    setHover(Math.max(0, Math.min(xs.length - 1, i)));
  };
  const hx = hover != null ? xs[hover] : null;
  const hLine = hx != null ? data.find((d) => d.x === hx)?.y ?? null : null;
  const hDot = hx != null ? dots.find((d) => d.x === hx)?.y ?? null : null;
  const labelEvery = Math.max(1, Math.ceil(xs.length / Math.max(2, Math.floor(w / 90))));

  return (
    <div ref={ref} className="chart">
      {table ? (
        <TableView rows={xs.map((d) => ({ x: d, y: data.find((p) => p.x === d)?.y ?? null, extra: dots.find((p) => p.x === d) ? `weighed ${num(dots.find((p) => p.x === d)!.y, digits)}` : undefined }))} unit={unit} digits={digits} />
      ) : (
        width > 0 && (
          <svg width={width} height={height} role="img" aria-label={`${title} chart`} onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} style={{ touchAction: 'pan-y' }}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={PAD.left + w} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeWidth={1} />
                <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--text-2)" className="tabular">
                  {num(t, Math.abs(yMax - yMin) < 10 ? 1 : 0)}
                </text>
              </g>
            ))}
            {xs.map((d, i) =>
              showLabel(i, xs.length, labelEvery) ? (
                <text key={d} x={x(i)} y={height - 6} textAnchor="middle" fontSize={11} fill="var(--text-2)">
                  {shortDate(d)}
                </text>
              ) : null,
            )}
            {reference && (
              <g>
                <line x1={PAD.left} x2={PAD.left + w} y1={y(reference.y)} y2={y(reference.y)} stroke="var(--text-3)" strokeWidth={1} />
                <text x={PAD.left + w} y={y(reference.y) - 5} textAnchor="end" fontSize={11} fill="var(--text-2)">
                  {`${reference.label} ${num(reference.y, digits)}`}
                </text>
              </g>
            )}
            <path d={path} fill="none" stroke="var(--series)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {dots.map((d) => (
              <circle key={d.x} cx={x(idx.get(d.x)!)} cy={y(d.y)} r={4} fill="var(--text-3)" stroke="var(--surface)" strokeWidth={2} />
            ))}
            {hover != null && (
              <g>
                <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + h} stroke="var(--axis)" strokeWidth={1} />
                {hLine != null && <circle cx={x(hover)} cy={y(hLine)} r={5} fill="var(--series)" stroke="var(--surface)" strokeWidth={2} />}
              </g>
            )}
          </svg>
        )
      )}
      {!table && hover != null && hx && (hLine != null || hDot != null) && (
        <div className="chart-tip" style={{ left: x(hover), top: y(hLine ?? hDot!) }}>
          <div className="strong">{shortDate(hx)}</div>
          {hLine != null && <div className="tabular">{`${num(hLine, digits)} ${unit}`}</div>}
          {hDot != null && <div className="muted tabular">{`Weighed ${num(hDot, digits)} ${unit}`}</div>}
        </div>
      )}
      <Foot legend={legend} table={table} setTable={setTable} />
    </div>
  );
}

/** Columns per day or week from one baseline, with an optional target line. */
export function ColumnChart({ title, unit, digits = 0, height = 180, reference, legend, data, label = shortDate }: Frame & { data: { x: string; y: number | null }[]; label?: (x: string) => string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const values = [...data.map((d) => d.y ?? 0), ...(reference ? [reference.y] : [])];
  if (data.every((d) => !d.y)) return <p className="muted small">{`No ${title.toLowerCase()} yet.`}</p>;
  const ticks = niceTicks(0, Math.max(...values) * 1.08, 4);
  const yMax = ticks[ticks.length - 1] || 1;
  const w = Math.max(0, width - PAD.left - PAD.right);
  const h = height - PAD.top - PAD.bottom;
  const band = w / Math.max(1, data.length);
  const barW = Math.max(3, Math.min(24, band - 2));
  const y = (v: number) => PAD.top + h - (v / yMax) * h;
  const r = Math.min(4, barW / 2);
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(w / 70))));

  return (
    <div ref={ref} className="chart">
      {table ? (
        <TableView rows={data} unit={unit} digits={digits} />
      ) : (
        width > 0 && (
          <svg width={width} height={height} role="img" aria-label={`${title} chart`} onPointerLeave={() => setHover(null)} style={{ touchAction: 'pan-y' }}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={PAD.left + w} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--axis)' : 'var(--grid)'} strokeWidth={1} />
                <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--text-2)" className="tabular">
                  {t >= 10_000 ? `${num(t / 1000)}K` : num(t)}
                </text>
              </g>
            ))}
            {data.map((d, i) => {
              const cx = PAD.left + band * i + band / 2;
              const v = d.y ?? 0;
              const top = y(v);
              const base = y(0);
              const x0 = cx - barW / 2;
              const rr = Math.min(r, base - top);
              return (
                <g key={d.x} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
                  {/* Hit area wider and taller than the bar. */}
                  <rect x={PAD.left + band * i} y={PAD.top} width={band} height={h} fill="transparent" />
                  {v > 0 && (
                    <path
                      d={`M${x0},${base} V${top + rr} Q${x0},${top} ${x0 + rr},${top} H${x0 + barW - rr} Q${x0 + barW},${top} ${x0 + barW},${top + rr} V${base} Z`}
                      fill="var(--series)"
                      opacity={hover == null || hover === i ? 1 : 0.55}
                    />
                  )}
                  {showLabel(i, data.length, labelEvery) && (
                    <text x={cx} y={height - 6} textAnchor="middle" fontSize={11} fill="var(--text-2)">
                      {label(d.x)}
                    </text>
                  )}
                </g>
              );
            })}
            {reference && (
              <g pointerEvents="none">
                <line x1={PAD.left} x2={PAD.left + w} y1={y(reference.y)} y2={y(reference.y)} stroke="var(--text-2)" strokeWidth={1} />
                <text x={PAD.left + w} y={y(reference.y) - 5} textAnchor="end" fontSize={11} fill="var(--text-2)">
                  {`${reference.label} ${num(reference.y, digits)}`}
                </text>
              </g>
            )}
          </svg>
        )
      )}
      {!table && hover != null && data[hover] && (
        <div className="chart-tip" style={{ left: PAD.left + band * hover + band / 2, top: y(data[hover].y ?? 0) }}>
          <div className="strong">{label(data[hover].x)}</div>
          <div className="tabular">{data[hover].y == null ? 'Nothing logged' : `${num(data[hover].y, digits)} ${unit}`}</div>
        </div>
      )}
      <Foot legend={legend} table={table} setTable={setTable} />
    </div>
  );
}
