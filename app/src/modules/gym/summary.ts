import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { getDb } from '../../core/db/database';
import { dailyTotals } from '../../core/db/repo';
import { readBody } from '../../core/goals/useBody';
import { useSettings } from '../../core/store/settings';
import { addDays, dateKey } from '../../lib/dates';
import { ageFromBirthDate } from '../../lib/energy';
import { GOALS } from '../../lib/goals';
import { memberSummary, type MemberSummary, type SummaryDay } from '../../lib/memberSummary';
import { estimate1RM } from '../../lib/strength';
import { readinessHistory } from '../recovery/repo';
import { getExercise } from '../workouts/repo';
import { useGym } from './store';

const DAYS = 42;

type Row = { d: string; v: number | null };

/** Adds a per-day figure to the day map, creating days as needed. */
function put(days: Map<string, SummaryDay>, rows: Row[], key: keyof SummaryDay) {
  for (const r of rows) {
    if (r.v == null || !Number.isFinite(r.v)) continue;
    const day = days.get(r.d) ?? { d: r.d };
    (day as unknown as Record<string, number>)[key] = r.v;
    days.set(r.d, day);
  }
}

/** Each part is optional: a broken or missing table never stops the rest of the summary. */
function safely<T>(read: () => T, fallback: T): T {
  try {
    return read();
  } catch {
    return fallback;
  }
}

/** The best estimated one-rep max of the member's most trained lifts, this month against last. */
function lifts(today: string) {
  const rows = safely(
    () =>
      getDb().getAllSync<{ exercise_id: string; weight_kg: number; reps: number; date_key: string }>(
        `SELECT we.exercise_id, s.weight_kg, s.reps, w.date_key
         FROM workout_sets s
         JOIN workout_exercises we ON we.id = s.workout_exercise_id
         JOIN workouts w ON w.id = s.workout_id
         WHERE s.deleted_at IS NULL AND w.deleted_at IS NULL AND s.completed_at IS NOT NULL
           AND s.kind != 'warmup' AND s.weight_kg > 0 AND s.reps BETWEEN 1 AND 15 AND w.date_key >= ?`,
        [addDays(today, -55)],
      ),
    [],
  );
  const recentFrom = addDays(today, -27);
  const by = new Map<string, { count: number; best: number; previous: number }>();
  for (const r of rows) {
    const e = by.get(r.exercise_id) ?? { count: 0, best: 0, previous: 0 };
    const est = estimate1RM(r.weight_kg, r.reps);
    if (r.date_key >= recentFrom) {
      e.best = Math.max(e.best, est);
      e.count++;
    } else e.previous = Math.max(e.previous, est);
    by.set(r.exercise_id, e);
  }
  return [...by.entries()]
    .filter(([, e]) => e.best > 0)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 6)
    .map(([id, e]) => ({ name: safely(() => getExercise(id).name, id), best: e.best, previous: e.previous || null }));
}

export function buildSummary(): MemberSummary {
  const db = getDb();
  const today = dateKey();
  const from = addDays(today, -(DAYS - 1));
  const settings = useSettings.getState();
  const { prefs } = useGym.getState();
  const body = readBody();
  const days = new Map<string, SummaryDay>();

  const totals = safely(() => dailyTotals(from), []);
  put(days, totals.map((t) => ({ d: t.dateKey, v: t.kcal })), 'kcal');
  put(days, totals.map((t) => ({ d: t.dateKey, v: t.protein })), 'protein');
  put(days, totals.map((t) => ({ d: t.dateKey, v: t.carbs })), 'carbs');
  put(days, totals.map((t) => ({ d: t.dateKey, v: t.fat })), 'fat');
  const q = (sql: string) => safely(() => db.getAllSync<Row>(sql, [from]), []);
  put(days, q('SELECT date_key AS d, SUM(ml) AS v FROM water_entries WHERE deleted_at IS NULL AND date_key >= ? GROUP BY date_key'), 'water');
  put(days, body.trend.filter((t) => t.date >= from && t.kg != null).map((t) => ({ d: t.date, v: t.kg })), 'kg');
  put(days, body.trend.filter((t) => t.date >= from).map((t) => ({ d: t.date, v: t.trend })), 'trend');
  put(days, q('SELECT date_key AS d, COUNT(*) AS v FROM workouts WHERE deleted_at IS NULL AND ended_at IS NOT NULL AND date_key >= ? GROUP BY date_key'), 'sessions');
  const setRows = q(
    `SELECT w.date_key AS d, COUNT(s.id) AS v FROM workout_sets s JOIN workouts w ON w.id = s.workout_id
     WHERE s.deleted_at IS NULL AND w.deleted_at IS NULL AND s.completed_at IS NOT NULL AND s.kind != 'warmup' AND w.date_key >= ? GROUP BY w.date_key`,
  );
  put(days, setRows, 'sets');
  put(
    days,
    q(
      `SELECT w.date_key AS d, SUM(COALESCE(s.weight_kg, 0) * COALESCE(s.reps, 0)) AS v FROM workout_sets s JOIN workouts w ON w.id = s.workout_id
       WHERE s.deleted_at IS NULL AND w.deleted_at IS NULL AND s.completed_at IS NOT NULL AND s.kind != 'warmup' AND w.date_key >= ? GROUP BY w.date_key`,
    ),
    'volume',
  );
  put(days, q('SELECT date_key AS d, SUM(duration_min) AS v FROM cardio_sessions WHERE deleted_at IS NULL AND date_key >= ? GROUP BY date_key'), 'cardioMin');
  put(days, q('SELECT date_key AS d, SUM(distance_km) AS v FROM cardio_sessions WHERE deleted_at IS NULL AND distance_km IS NOT NULL AND date_key >= ? GROUP BY date_key'), 'cardioKm');
  put(days, safely(() => readinessHistory(DAYS, today), []).map((r) => ({ d: r.dateKey, v: r.score })), 'readiness');
  // Watch sleep where there is some, else the hours from the morning check-in.
  put(days, q('SELECT date_key AS d, MAX(sleep_hours) AS v FROM recovery_checkins WHERE deleted_at IS NULL AND date_key >= ? GROUP BY date_key'), 'sleepH');
  put(days, q('SELECT date_key AS d, MAX(asleep_min) / 60.0 AS v FROM sleep_nights WHERE deleted_at IS NULL AND date_key >= ? GROUP BY date_key'), 'sleepH');
  put(days, q("SELECT date_key AS d, MAX(value) AS v FROM health_markers WHERE deleted_at IS NULL AND kind = 'steps' AND date_key >= ? GROUP BY date_key"), 'steps');
  const habitCount = safely(() => db.getFirstSync<{ n: number }>("SELECT COUNT(*) AS n FROM habits WHERE deleted_at IS NULL AND archived_at IS NULL AND kind = 'manual'")?.n ?? 0, 0);
  if (habitCount > 0) {
    put(
      days,
      q('SELECT date_key AS d, COUNT(DISTINCT habit_id) AS v FROM habit_logs WHERE deleted_at IS NULL AND date_key >= ? GROUP BY date_key').map((r) => ({ d: r.d, v: Math.min(100, ((r.v ?? 0) / habitCount) * 100) })),
      'habits',
    );
  }

  const plannedPerWeek = safely(() => {
    const set = new Set<number>();
    db.getAllSync<{ weekdays: string }>("SELECT weekdays FROM routines WHERE deleted_at IS NULL AND weekdays != '[]'").forEach((r) => (JSON.parse(r.weekdays) as number[]).forEach((d) => set.add(d)));
    return set.size;
  }, 0);

  const lastActiveAt = safely(() => {
    const tables = ['log_entries', 'workouts', 'weight_entries', 'cardio_sessions', 'water_entries', 'recovery_checkins', 'habit_logs', 'measurements'];
    const rows = tables.map((t) => db.getFirstSync<{ m: string | null }>(`SELECT MAX(updated_at) AS m FROM ${t}`)?.m ?? null).filter((m): m is string => m != null);
    return rows.sort().pop() ?? null;
  }, null);

  const { profile, phase, targets } = body;
  const bodyFat = safely(() => db.getFirstSync<{ bf_pct: number }>('SELECT bf_pct FROM body_comp_entries WHERE deleted_at IS NULL ORDER BY date_key DESC LIMIT 1')?.bf_pct ?? profile?.bodyFatPct ?? null, null);
  const coach = useGym.getState().targets;
  const source = coach && useGym.getState().followCoachTargets && useGym.getState().appliedTargetsAt === coach.updatedAt ? 'coach' : body.customKcal ? 'custom' : 'app';

  return memberSummary({
    today,
    shared: prefs?.shared ?? [],
    modules: settings.enabledModules,
    app: { version: Constants.expoConfig?.version ?? '', platform: Platform.OS },
    lastActiveAt,
    profile: profile ? { name: profile.name, sex: profile.sex, age: ageFromBirthDate(profile.birthDate), heightCm: profile.heightCm, experience: profile.experience } : null,
    goal: phase ? { type: phase.goalType, title: GOALS[phase.goalType].title, startDate: phase.startDate, startKg: phase.startKg, targetKg: phase.targetKg, ratePctWeek: phase.ratePctWeek } : null,
    body: { currentKg: body.currentKg, latestKg: body.latestRawKg, weeklyChange: body.weeklyChange, plannedWeeklyKg: body.plannedWeeklyKg, etaDate: body.etaDate, progress: body.progress, bodyFatPct: bodyFat },
    targets: targets ? { kcal: targets.kcal, protein: targets.protein, carbs: targets.carbs, fat: targets.fat, fiber: targets.fiber, tdee: body.recommended?.tdee ?? null, source } : null,
    days: [...days.values()],
    plannedPerWeek,
    lifts: lifts(today),
  });
}
