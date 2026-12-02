/**
 * The figures a member's coaches see on the gym dashboard, worked out by the app with the same maths
 * the member sees (targets, trend weight, readiness), so the two never disagree. Only categories the
 * member shares are included; the rest are left out entirely, not just hidden.
 */
import { addDays } from './dates';

export interface SummaryDay {
  d: string;
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  water?: number;
  kg?: number;
  trend?: number;
  sessions?: number;
  sets?: number;
  volume?: number;
  cardioMin?: number;
  cardioKm?: number;
  readiness?: number;
  sleepH?: number;
  steps?: number;
  habits?: number;
}

export interface SummaryInput {
  today: string;
  shared: readonly string[];
  modules: readonly string[];
  app: { version: string; platform: string };
  lastActiveAt: string | null;
  profile: { name: string | null; sex: string; age: number; heightCm: number; experience: string } | null;
  goal: { type: string; title: string; startDate: string; startKg: number; targetKg: number | null; ratePctWeek: number } | null;
  body: { currentKg: number | null; latestKg: number | null; weeklyChange: number | null; plannedWeeklyKg: number | null; etaDate: string | null; progress: number | null; bodyFatPct: number | null };
  targets: { kcal: number; protein: number; carbs: number; fat: number; fiber: number; tdee: number | null; source: 'app' | 'custom' | 'coach' } | null;
  /** One entry per day with anything logged, any order. */
  days: SummaryDay[];
  plannedPerWeek: number;
  lifts: { name: string; best: number; previous: number | null }[];
}

export interface MemberSummary {
  v: 1;
  today: string;
  app: SummaryInput['app'];
  lastActiveAt: string | null;
  shared: string[];
  modules: string[];
  profile: SummaryInput['profile'];
  goal: (NonNullable<SummaryInput['goal']> & { etaDate: string | null; progress: number | null }) | null;
  targets: SummaryInput['targets'];
  body?: Omit<SummaryInput['body'], 'etaDate' | 'progress'>;
  nutrition?: { loggedDays7: number; avgKcal7: number | null; avgProtein7: number | null; kcalOnTarget7: number; proteinHit7: number; avgWater7: number | null };
  training?: { sessions7: number; sessions28: number; plannedPerWeek: number; volume7: number; volumePrev7: number; cardioMin7: number; lastSession: string | null; lifts: SummaryInput['lifts'] };
  recovery?: { readiness: number | null; readinessAvg7: number | null; sleepAvg7: number | null; steps7: number | null };
  habits?: { completion7: number | null };
  days: SummaryDay[];
}

const DAYS_KEPT = 42;

const FIELDS: Record<string, (keyof SummaryDay)[]> = {
  nutrition: ['kcal', 'protein', 'carbs', 'fat', 'water'],
  body: ['kg', 'trend'],
  training: ['sessions', 'sets', 'volume', 'cardioMin', 'cardioKm'],
  recovery: ['readiness', 'sleepH', 'steps'],
  habits: ['habits'],
};

const round = (n: number, places = 0) => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function memberSummary(input: SummaryInput): MemberSummary {
  const { today, shared } = input;
  const has = (c: string) => shared.includes(c);
  const from = addDays(today, -(DAYS_KEPT - 1));
  const allowed = new Set<keyof SummaryDay>(['d', ...Object.entries(FIELDS).flatMap(([c, f]) => (has(c) ? f : []))]);

  // Keep only shared fields, drop empty days, oldest first.
  const days = input.days
    .filter((day) => day.d >= from && day.d <= today)
    .map((day) => {
      const out: SummaryDay = { d: day.d };
      for (const [k, v] of Object.entries(day) as [keyof SummaryDay, number | string | undefined][]) {
        if (k !== 'd' && allowed.has(k) && typeof v === 'number' && Number.isFinite(v)) (out as unknown as Record<string, number>)[k] = round(v, k === 'kg' || k === 'trend' || k === 'sleepH' || k === 'cardioKm' ? 2 : 0);
      }
      return out;
    })
    .filter((day) => Object.keys(day).length > 1)
    .sort((a, b) => a.d.localeCompare(b.d));

  const lastN = (n: number, offset = 0) => {
    const end = addDays(today, -offset);
    const start = addDays(end, -(n - 1));
    return days.filter((day) => day.d >= start && day.d <= end);
  };
  const week = lastN(7);

  const summary: MemberSummary = {
    v: 1,
    today,
    app: input.app,
    lastActiveAt: input.lastActiveAt,
    shared: [...shared],
    modules: [...input.modules],
    profile: input.profile,
    goal: input.goal ? { ...input.goal, etaDate: has('body') ? input.body.etaDate : null, progress: has('body') ? input.body.progress : null } : null,
    targets: has('nutrition') ? input.targets : null,
    days,
  };

  if (has('body')) {
    const { etaDate: _e, progress: _p, ...body } = input.body;
    summary.body = body;
  }

  if (has('nutrition')) {
    // Today is usually only partly logged, so adherence looks at the seven days before it.
    const past = lastN(7, 1).filter((d) => d.kcal != null && d.kcal > 0);
    const t = input.targets;
    const kcal = past.map((d) => d.kcal!);
    const protein = past.map((d) => d.protein ?? 0);
    summary.nutrition = {
      loggedDays7: past.length,
      avgKcal7: kcal.length ? round(avg(kcal)!) : null,
      avgProtein7: protein.length ? round(avg(protein)!) : null,
      kcalOnTarget7: t ? past.filter((d) => Math.abs(d.kcal! - t.kcal) <= t.kcal * 0.1).length : 0,
      proteinHit7: t ? past.filter((d) => (d.protein ?? 0) >= t.protein * 0.9).length : 0,
      avgWater7: (() => {
        const w = lastN(7, 1).filter((d) => d.water != null && d.water > 0).map((d) => d.water!);
        return w.length ? round(avg(w)!) : null;
      })(),
    };
  }

  if (has('training')) {
    const sessions = (ds: SummaryDay[]) => sum(ds.map((d) => d.sessions ?? 0));
    const trained = days.filter((d) => (d.sessions ?? 0) > 0 || (d.cardioMin ?? 0) > 0);
    summary.training = {
      sessions7: sessions(week),
      sessions28: sessions(lastN(28)),
      plannedPerWeek: input.plannedPerWeek,
      volume7: round(sum(week.map((d) => d.volume ?? 0))),
      volumePrev7: round(sum(lastN(7, 7).map((d) => d.volume ?? 0))),
      cardioMin7: round(sum(week.map((d) => d.cardioMin ?? 0))),
      lastSession: trained.length ? trained[trained.length - 1].d : null,
      lifts: input.lifts.slice(0, 6).map((l) => ({ name: l.name, best: round(l.best, 1), previous: l.previous == null ? null : round(l.previous, 1) })),
    };
  }

  if (has('recovery')) {
    const scores = week.filter((d) => d.readiness != null).map((d) => d.readiness!);
    const sleep = week.filter((d) => d.sleepH != null && d.sleepH > 0).map((d) => d.sleepH!);
    const steps = week.filter((d) => d.steps != null && d.steps > 0).map((d) => d.steps!);
    summary.recovery = {
      readiness: days.find((d) => d.d === today)?.readiness ?? null,
      readinessAvg7: scores.length ? round(avg(scores)!) : null,
      sleepAvg7: sleep.length ? round(avg(sleep)!, 1) : null,
      steps7: steps.length ? round(avg(steps)!) : null,
    };
  }

  if (has('habits')) {
    const h = lastN(7, 1).filter((d) => d.habits != null).map((d) => d.habits!);
    summary.habits = { completion7: h.length ? round(avg(h)!) : null };
  }

  return summary;
}
