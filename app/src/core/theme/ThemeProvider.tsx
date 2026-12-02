import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { useGym } from '../../modules/gym/store';
import { useSettings } from '../store/settings';
import { buildTheme, DEFAULT_CUSTOM_COLORS, themeIsDark, type CustomColors, type Theme } from './palette';

const ThemeContext = createContext<Theme | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const appearance = useSettings((s) => s.appearance);
  const accent = useSettings((s) => s.accent);
  const darkStyle = useSettings((s) => s.darkStyle);
  const own = useSettings((s) => s.customColors);
  // The gym's colours, from the moment its link is opened, unless the member turned them off.
  const primary = useGym((s) => (s.gymTheme ? (s.gym ?? s.pending)?.branding.primary : undefined));
  const secondary = useGym((s) => (s.gymTheme ? (s.gym ?? s.pending)?.branding.secondary : undefined));
  const background = useGym((s) => (s.gymTheme ? (s.gym ?? s.pending)?.branding.background : undefined));
  const brand = useMemo<CustomColors | null>(
    () => (primary ? { primary, secondary: secondary ?? DEFAULT_CUSTOM_COLORS.secondary, background: background ?? null } : null),
    [primary, secondary, background],
  );
  const accentId = brand ? 'custom' : accent;
  const custom = brand ?? own;
  const dark = themeIsDark(appearance === 'system' ? system !== 'light' : appearance === 'dark', accentId, custom);
  const theme = useMemo(() => buildTheme(dark, accentId, darkStyle, custom), [dark, accentId, darkStyle, custom]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme must be used inside ThemeProvider');
  return theme;
}
