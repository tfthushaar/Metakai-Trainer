/**
 * What a member can share with their gym's coaches, in plain words. The table-to-category map is the
 * same one the server uses (table_category in supabase/migrations), which decides what coaches can read.
 */
export type ShareCategory = 'nutrition' | 'body' | 'training' | 'recovery' | 'health' | 'habits';

export const SHARE_CATEGORIES: { id: ShareCategory; title: string; detail: string }[] = [
  { id: 'training', title: 'Workouts and cardio', detail: 'Sessions, sets, weights and runs' },
  { id: 'body', title: 'Weight and body', detail: 'Weigh-ins, measurements and body fat' },
  { id: 'nutrition', title: 'Food and water', detail: 'Meals, calories, protein and water' },
  { id: 'recovery', title: 'Sleep and recovery', detail: 'Sleep, soreness, stress and energy' },
  { id: 'habits', title: 'Habits', detail: 'Your daily checklist' },
  { id: 'health', title: 'Health records', detail: 'Blood pressure, lab results and supplements' },
];

/** Shared unless the member turns it off. Health records stay private unless they turn them on. */
export const DEFAULT_SHARED: ShareCategory[] = ['nutrition', 'body', 'training', 'recovery', 'habits'];

export type TableCategory = ShareCategory | 'profile';

const CATEGORY_OF: Record<string, TableCategory> = {
  profile: 'profile',
  phases: 'profile',
  log_entries: 'nutrition',
  water_entries: 'nutrition',
  custom_foods: 'nutrition',
  saved_meals: 'nutrition',
  weight_entries: 'body',
  measurements: 'body',
  body_comp_entries: 'body',
  progress_photos: 'body',
  workouts: 'training',
  workout_exercises: 'training',
  workout_sets: 'training',
  routines: 'training',
  routine_items: 'training',
  splits: 'training',
  custom_exercises: 'training',
  cardio_sessions: 'training',
  achievements: 'training',
  recovery_checkins: 'recovery',
  sleep_nights: 'recovery',
  health_markers: 'health',
  supplements: 'health',
  supplement_logs: 'health',
  habits: 'habits',
  habit_logs: 'habits',
};

export const categoryOf = (table: string): TableCategory | null => CATEGORY_OF[table] ?? null;

/**
 * Whether a table's rows go to the member's cloud copy: everything when they keep a full backup,
 * otherwise only their profile and what they share.
 */
export function uploads(table: string, shared: readonly string[], backupAll: boolean): boolean {
  const c = categoryOf(table);
  if (c == null) return false;
  return backupAll || c === 'profile' || shared.includes(c);
}
