import { useSyncExternalStore } from 'react';

import { DEFAULT_RULES, type Rules } from './flags';

/** Each trainer's own choices for the dashboard, kept on this device. */
export type Theme = 'system' | 'light' | 'dark';
export type Column = 'goal' | 'active' | 'weight' | 'calories' | 'protein' | 'sessions' | 'readiness' | 'coach' | 'flags';

export const COLUMNS: { id: Column; label: string }[] = [
  { id: 'goal', label: 'Goal' },
  { id: 'active', label: 'Last active' },
  { id: 'weight', label: 'Weight' },
  { id: 'calories', label: 'Calories' },
  { id: 'protein', label: 'Protein' },
  { id: 'sessions', label: 'Sessions' },
  { id: 'readiness', label: 'Readiness' },
  { id: 'coach', label: 'Coach' },
  { id: 'flags', label: 'Needs' },
];

export interface Prefs {
  theme: Theme;
  columns: Column[];
  rules: Rules;
}

const KEY = 'metakai.coach.prefs';
const DEFAULTS: Prefs = { theme: 'system', columns: ['goal', 'active', 'weight', 'calories', 'sessions', 'flags'], rules: DEFAULT_RULES };

function read(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>;
    return { ...DEFAULTS, ...saved, rules: { ...DEFAULT_RULES, ...saved.rules } };
  } catch {
    return DEFAULTS;
  }
}

let current = read();
const listeners = new Set<() => void>();

export function setPrefs(patch: Partial<Prefs>) {
  current = { ...current, ...patch };
  localStorage.setItem(KEY, JSON.stringify(current));
  listeners.forEach((l) => l());
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
