import { categoryOf, uploads } from '../gymShare';
import { memberSummary, type SummaryInput } from '../memberSummary';

const base: SummaryInput = {
  today: '2026-12-10',
  shared: ['nutrition', 'body', 'training', 'recovery', 'habits'],
  modules: ['food', 'workouts'],
  app: { version: '2.0.0', platform: 'web' },
  lastActiveAt: '2026-12-10T08:00:00.000Z',
  profile: { name: 'Asha', sex: 'female', age: 29, heightCm: 162, experience: 'beginner' },
  goal: { type: 'cut', title: 'Cut', startDate: '2026-11-01', startKg: 70, targetKg: 62, ratePctWeek: 0.5 },
  body: { currentKg: 66.4, latestKg: 66.2, weeklyChange: -0.4, plannedWeeklyKg: -0.35, etaDate: '2027-03-01', progress: 0.45, bodyFatPct: 28 },
  targets: { kcal: 1800, protein: 120, carbs: 180, fat: 60, fiber: 25, tdee: 2250, source: 'app' },
  days: [
    { d: '2026-12-03', kcal: 1790, protein: 125, sessions: 1, volume: 5000, kg: 66.8, readiness: 70, habits: 80 },
    { d: '2026-12-05', kcal: 2300, protein: 90, sessions: 1, volume: 5400, readiness: 60 },
    { d: '2026-12-08', kcal: 1750, protein: 110, cardioMin: 30, sleepH: 7.2, steps: 8000 },
    { d: '2026-12-09', kcal: 1820, protein: 121, sessions: 1, volume: 6000 },
    { d: '2026-12-10', kcal: 400, readiness: 80 },
    { d: '2026-01-01', kcal: 2000 },
  ],
  plannedPerWeek: 4,
  lifts: [{ name: 'Barbell Squat', best: 72.53, previous: 70 }],
};

describe('member summary', () => {
  it('works out the week from the days before today', () => {
    const s = memberSummary(base);
    expect(s.nutrition).toEqual({ loggedDays7: 4, avgKcal7: 1915, avgProtein7: 112, kcalOnTarget7: 3, proteinHit7: 3, avgWater7: null });
    expect(s.training).toMatchObject({ sessions7: 2, plannedPerWeek: 4, volume7: 11400, cardioMin7: 30, lastSession: '2026-12-09' });
    expect(s.training?.lifts[0]).toEqual({ name: 'Barbell Squat', best: 72.5, previous: 70 });
    expect(s.recovery).toEqual({ readiness: 80, readinessAvg7: 70, sleepAvg7: 7.2, steps7: 8000 });
    expect(s.goal?.etaDate).toBe('2027-03-01');
  });

  it('drops days older than six weeks', () => {
    expect(memberSummary(base).days.map((d) => d.d)).not.toContain('2026-01-01');
  });

  it('leaves out everything the member does not share', () => {
    const s = memberSummary({ ...base, shared: ['training'] });
    expect(s.nutrition).toBeUndefined();
    expect(s.body).toBeUndefined();
    expect(s.recovery).toBeUndefined();
    expect(s.targets).toBeNull();
    expect(s.goal?.etaDate).toBeNull();
    expect(s.days.every((d) => d.kcal === undefined && d.kg === undefined && d.readiness === undefined)).toBe(true);
    expect(s.days.some((d) => d.sessions === 1)).toBe(true);
  });
});

describe('sharing categories', () => {
  it('cover every synced table', () => {
    const tables = ['profile', 'phases', 'weight_entries', 'log_entries', 'custom_foods', 'water_entries', 'custom_exercises', 'routines', 'routine_items', 'workouts', 'workout_exercises', 'workout_sets', 'measurements', 'body_comp_entries', 'progress_photos', 'habits', 'habit_logs', 'saved_meals', 'splits', 'cardio_sessions', 'recovery_checkins', 'health_markers', 'supplements', 'supplement_logs', 'achievements', 'sleep_nights'];
    expect(tables.filter((t) => categoryOf(t) == null)).toEqual([]);
  });

  it('upload everything for a full backup, otherwise only the profile and what is shared', () => {
    expect(uploads('health_markers', ['training'], true)).toBe(true);
    expect(uploads('health_markers', ['training'], false)).toBe(false);
    expect(uploads('workouts', ['training'], false)).toBe(true);
    expect(uploads('profile', [], false)).toBe(true);
    expect(uploads('gps_live', ['training'], true)).toBe(false);
  });
});
