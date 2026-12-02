/** Merging rows from the gym server and turning coach programs into routines, on a real database. */
import { openTestDb, testDb } from '../../../testing/sqliteDb';

jest.mock('../../../core/db/database', () => {
  const base = require('../../../testing/sqliteDb').database;
  const tables = ['profile', 'phases', 'weight_entries', 'log_entries', 'workouts', 'workout_exercises', 'workout_sets', 'routines', 'routine_items', 'progress_photos'];
  return { ...base, SYNCED_TABLES: tables, clearAllData: () => {} };
});
jest.mock('../../../core/store/kv', () => {
  const m = new Map<string, string>();
  return { __esModule: true, default: { getItemSync: (k: string) => m.get(k) ?? null, setItemSync: (k: string, v: string) => m.set(k, v), removeItemSync: (k: string) => m.delete(k) } };
});
jest.mock('../api', () => ({ currentSession: () => null, whenSignedOut: () => {}, fn: jest.fn(), rest: jest.fn(), rpc: jest.fn(), write: jest.fn(), signIn: jest.fn(), signOut: jest.fn(), signInName: (s: string) => s, GymError: class extends Error {} }));
jest.mock('../summary', () => ({ buildSummary: () => ({}) }));
jest.mock('../../workouts/repo', () => ({ allExercises: () => [{ id: 'Barbell_Squat' }, { id: 'Pushups' }] }));

import { applyPrograms, applyRows } from '../sync';

beforeAll(openTestDb);

const t1 = '2026-12-01T10:00:00.000Z';
const t2 = '2026-12-02T10:00:00.000Z';

describe('applyRows', () => {
  it('keeps the newer copy of a row', () => {
    applyRows([{ tbl: 'weight_entries', data: { id: 'w1', date_key: '2026-12-01', measured_at: t1, kg: 80, created_at: t1, updated_at: t2 } }]);
    applyRows([{ tbl: 'weight_entries', data: { id: 'w1', date_key: '2026-12-01', measured_at: t1, kg: 70, created_at: t1, updated_at: t1 } }]);
    expect(testDb.getFirstSync('SELECT kg, synced_at FROM weight_entries WHERE id = ?', ['w1'])).toEqual({ kg: 80, synced_at: t2 });
  });

  it('skips a row it can’t store without losing the rest, and fills a missing created_at', () => {
    applyRows([
      // No name or start time: workouts need both.
      { tbl: 'workouts', data: { id: 'bad', date_key: '2026-12-01', updated_at: t2 } },
      { tbl: 'workouts', data: { id: 'good', name: 'Legs', date_key: '2026-12-01', started_at: t1, updated_at: t2 } },
      { tbl: 'gps_live', data: { id: 'x', updated_at: t2 } },
    ]);
    expect(testDb.getAllSync('SELECT id, created_at FROM workouts')).toEqual([{ id: 'good', created_at: t2 }]);
  });
});

describe('applyPrograms', () => {
  const program = (updated: string, active = true) => ({
    id: 'p1',
    name: 'Coach push day',
    notes: 'Go heavy',
    weekdays: [1, 4],
    items: [
      { exerciseId: 'Barbell_Squat', sets: 4, repMin: 5, repMax: 8, restS: 120 },
      { exerciseId: 'Not_A_Real_Exercise', sets: 3, repMin: 8, repMax: 12 },
      { exerciseId: 'Pushups', sets: 99, repMin: 10, repMax: 20 },
    ],
    active,
    updated_at: updated,
  });

  it('turns a coach program into a scheduled routine with known exercises only', () => {
    applyPrograms([program(t1)]);
    expect(testDb.getFirstSync("SELECT name, weekdays, source, deleted_at FROM routines WHERE id = 'p1'")).toEqual({ name: 'Coach push day', weekdays: '[1,4]', source: 'coach', deleted_at: null });
    const items = testDb.getAllSync("SELECT exercise_id, sets, rep_min, rep_max FROM routine_items WHERE routine_id = 'p1' AND deleted_at IS NULL ORDER BY position");
    expect(items).toEqual([
      { exercise_id: 'Barbell_Squat', sets: 4, rep_min: 5, rep_max: 8 },
      { exercise_id: 'Pushups', sets: 10, rep_min: 10, rep_max: 20 },
    ]);
  });

  it('replaces the routine when the coach updates it, and leaves it alone otherwise', () => {
    applyPrograms([program(t1)]);
    expect(testDb.getAllSync("SELECT id FROM routine_items WHERE routine_id = 'p1' AND deleted_at IS NULL")).toHaveLength(2);
    applyPrograms([{ ...program(t2), items: [{ exerciseId: 'Pushups', sets: 3, repMin: 10, repMax: 15 }] }]);
    expect(testDb.getAllSync("SELECT exercise_id FROM routine_items WHERE routine_id = 'p1' AND deleted_at IS NULL")).toEqual([{ exercise_id: 'Pushups' }]);
  });

  it('removes routines the coach took away, and only those', () => {
    testDb.runSync("INSERT INTO routines (id, name, position, created_at, updated_at) VALUES ('mine', 'My own', 0, ?, ?)", [t1, t1]);
    applyPrograms([program(t2, false)]);
    expect(testDb.getFirstSync("SELECT deleted_at FROM routines WHERE id = 'p1'")).not.toEqual({ deleted_at: null });
    expect(testDb.getFirstSync("SELECT deleted_at FROM routines WHERE id = 'mine'")).toEqual({ deleted_at: null });
  });
});
