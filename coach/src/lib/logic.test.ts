import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { matchExercise, searchExercises } from './exercises';
import { DEFAULT_RULES, flagsFor, urgency } from './flags';
import { MODULES, REQUIRES } from './modules';
import type { Member, Summary } from './types';
import { niceTicks } from '../ui/charts';

const now = new Date('2026-12-10T12:00:00Z').getTime();

function member(summary: Partial<Summary> | null, extra: Partial<Member> = {}): Member {
  return {
    profile: { id: 'm1', gym_id: 'g', role: 'member', display_name: 'Asha', username: null, invite_code: null, platform_admin: false, created_at: '' },
    link: null,
    summary: summary ? ({ v: 1, today: '2026-12-10', app: { version: '', platform: 'web' }, lastActiveAt: '2026-12-10T08:00:00Z', shared: [], modules: ['food', 'workouts'], profile: null, goal: null, targets: null, days: [], ...summary } as Summary) : null,
    summaryAt: null,
    openCheckins: 0,
    unread: 0,
    coachTargets: null,
    ...extra,
  };
}

describe('attention flags', () => {
  it('flags nothing for a member doing well', () => {
    const m = member({
      targets: { kcal: 2000, protein: 140, carbs: 200, fat: 60, fiber: 30, tdee: 2400, source: 'app' },
      nutrition: { loggedDays7: 7, avgKcal7: 2050, avgProtein7: 145, kcalOnTarget7: 6, proteinHit7: 6, avgWater7: 2500 },
      training: { sessions7: 4, sessions28: 15, plannedPerWeek: 4, volume7: 1, volumePrev7: 1, cardioMin7: 0, lastSession: '2026-12-09', lifts: [] },
      body: { currentKg: 80, latestKg: 80, weeklyChange: -0.4, plannedWeeklyKg: -0.4, bodyFatPct: null },
      recovery: { readiness: 70, readinessAvg7: 68, sleepAvg7: 7.4, steps7: 9000 },
    });
    expect(flagsFor(m, DEFAULT_RULES, now)).toEqual([]);
  });

  it('flags slipping, quiet and waiting members, most urgent first', () => {
    const slipping = member({
      lastActiveAt: '2026-12-02T08:00:00Z',
      targets: { kcal: 2000, protein: 140, carbs: 200, fat: 60, fiber: 30, tdee: 2400, source: 'app' },
      nutrition: { loggedDays7: 2, avgKcal7: 2600, avgProtein7: 60, kcalOnTarget7: 0, proteinHit7: 0, avgWater7: null },
      training: { sessions7: 1, sessions28: 8, plannedPerWeek: 4, volume7: 1, volumePrev7: 1, cardioMin7: 0, lastSession: '2026-12-02', lifts: [] },
      body: { currentKg: 80, latestKg: 81, weeklyChange: 0.5, plannedWeeklyKg: -0.4, bodyFatPct: null },
      recovery: { readiness: 30, readinessAvg7: 35, sleepAvg7: 5.2, steps7: null },
    }, { openCheckins: 1 });
    const ids = flagsFor(slipping, DEFAULT_RULES, now).map((f) => f.id);
    expect(ids).toEqual(expect.arrayContaining(['checkin', 'inactive', 'logging', 'sessions', 'weight', 'readiness', 'sleep']));
    expect(urgency(flagsFor(slipping, DEFAULT_RULES, now))).toBeGreaterThan(urgency(flagsFor(member({}), DEFAULT_RULES, now)));
  });

  it('says when a member has sent nothing yet', () => {
    expect(flagsFor(member(null), DEFAULT_RULES, now).map((f) => f.id)).toEqual(['nodata']);
  });

  it('respects each coach’s thresholds', () => {
    const quiet = member({ lastActiveAt: '2026-12-08T08:00:00Z' });
    expect(flagsFor(quiet, DEFAULT_RULES, now).some((f) => f.id === 'inactive')).toBe(false);
    expect(flagsFor(quiet, { ...DEFAULT_RULES, inactiveDays: 1 }, now).some((f) => f.id === 'inactive')).toBe(true);
  });
});

describe('exercise library', () => {
  it('finds exercises by what a coach types', () => {
    expect(searchExercises('bench press')[0].name.toLowerCase()).toContain('bench press');
  });

  it('matches the names AI suggests to real exercises', () => {
    expect(matchExercise('Barbell Squat')?.name.toLowerCase()).toContain('squat');
    expect(matchExercise('Lat Pulldown')?.name.toLowerCase()).toContain('pulldown');
    expect(matchExercise('zzz qqq')).toBeNull();
  });
});

describe('features a gym can choose', () => {
  it('match the member app’s registry', () => {
    const registry = readFileSync(new URL('../../../app/src/core/features/registry.ts', import.meta.url), 'utf8');
    // The registry may have Windows line endings.
    const ids = [...registry.matchAll(/^ {2}([a-z_]+): \{\r?\n {4}id: '([a-z_]+)'/gm)].map((m) => m[2]);
    expect(ids.length).toBeGreaterThan(15);
    expect(MODULES.map((m) => m.id).sort()).toEqual([...ids].sort());
    for (const [id, needs] of Object.entries(REQUIRES)) expect(ids).toEqual(expect.arrayContaining([id, ...needs]));
  });
});

describe('chart ticks', () => {
  it('are round numbers covering the range', () => {
    expect(niceTicks(0, 2300)).toEqual([0, 1000, 2000, 3000]);
    expect(niceTicks(78.2, 81.6)[0]).toBeLessThanOrEqual(78.2);
    const t = niceTicks(78.2, 81.6);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(81.6);
    expect(niceTicks(0, 1000)).toEqual([0, 500, 1000]);
  });
});

describe('effects', () => {
  it('use a block body, so a returned Promise is never taken for a cleanup', () => {
    // scrollIntoView() returning a Promise once crashed the member page this way.
    const root = fileURLToPath(new URL('..', import.meta.url));
    const files: string[] = [];
    (function walk(dir: string) {
      for (const n of readdirSync(dir)) {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(n) && !n.endsWith('.test.ts')) files.push(p);
      }
    })(root);
    const offenders = files.filter((f) => /useEffect\(\(\) => [^{(]/.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
