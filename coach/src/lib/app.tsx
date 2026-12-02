import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';

import { loadMe, loadMembers, loadStaff } from './data';
import { flagsFor, urgency, type Flag } from './flags';
import { onColor } from './format';
import { usePrefs } from './prefs';
import { supabase } from './supabase';
import type { Gym, Member, Profile } from './types';

/* ---------------- routing: #/members/<id>/<tab> ---------------- */

const readHash = () => window.location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean);
export function useRoute(): string[] {
  return useSyncExternalStore(
    (l) => {
      window.addEventListener('hashchange', l);
      return () => window.removeEventListener('hashchange', l);
    },
    () => window.location.hash,
  )
    ? readHash()
    : [];
}
export const go = (path: string) => {
  window.location.hash = `#/${path.replace(/^\/+/, '')}`;
  window.scrollTo({ top: 0 });
};

/* ---------------- the signed-in coach and their gym ---------------- */

export interface MemberView extends Member {
  flags: Flag[];
  urgency: number;
  name: string;
}

interface AppState {
  session: Session;
  me: Profile;
  gym: Gym | null;
  staff: Profile[];
  members: MemberView[];
  loading: boolean;
  error: string | null;
  isOwner: boolean;
  refresh: () => Promise<void>;
  refreshGym: () => Promise<void>;
  setGym: (g: Gym) => void;
}

const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(AppContext);
  if (!v) throw new Error('useApp outside AppProvider');
  return v;
}

export function useSession(): { session: Session | null; ready: boolean } {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return { session, ready };
}

export function AppProvider({ session, children }: { session: Session; children: (state: { me: Profile | null; error: string | null }) => ReactNode }) {
  const prefs = usePrefs();
  const [me, setMe] = useState<Profile | null>(null);
  const [gym, setGym] = useState<Gym | null>(null);
  const [staff, setStaff] = useState<Profile[]>([]);
  const [raw, setRaw] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshGym = useCallback(async () => {
    const r = await loadMe(session.user.id);
    setMe(r.me);
    setGym(r.gym);
  }, [session.user.id]);

  const refresh = useCallback(async () => {
    try {
      const r = await loadMe(session.user.id);
      setMe(r.me);
      setGym(r.gym);
      if (r.me.role !== 'member' && r.gym) {
        const [s, m] = await Promise.all([loadStaff(), loadMembers()]);
        setStaff(s);
        setRaw(m);
      }
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t load your gym.');
    } finally {
      setLoading(false);
    }
  }, [session.user.id]);

  useEffect(() => {
    refresh();
    // New messages and check-ins show up without a reload.
    const t = setInterval(() => document.visibilityState === 'visible' && refresh(), 60_000);
    return () => clearInterval(t);
  }, [refresh]);

  // The gym's colour is the dashboard's accent; the coach's own theme choice sets light or dark.
  useEffect(() => {
    const root = document.documentElement;
    const accent = gym?.branding.primary ?? '#e5262a';
    root.style.setProperty('--accent', accent);
    root.style.setProperty('--on-accent', onColor(accent));
    const apply = () => {
      const dark = prefs.theme === 'dark' || (prefs.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      root.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    document.title = gym ? `${gym.name} · Metakai Coach` : 'Metakai Coach';
    return () => mq.removeEventListener('change', apply);
  }, [gym, prefs.theme]);

  const members = useMemo<MemberView[]>(
    () =>
      raw.map((m) => {
        const flags = flagsFor(m, prefs.rules);
        return { ...m, flags, urgency: urgency(flags), name: m.profile.display_name || m.summary?.profile?.name || 'Member' };
      }),
    [raw, prefs.rules],
  );

  const value = useMemo<AppState | null>(
    () =>
      me
        ? { session, me, gym, staff, members, loading, error, isOwner: me.role === 'owner', refresh, refreshGym, setGym }
        : null,
    [session, me, gym, staff, members, loading, error, refresh, refreshGym],
  );

  if (!value) return <>{children({ me: null, error })}</>;
  return <AppContext.Provider value={value}>{children({ me, error })}</AppContext.Provider>;
}
