import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, PropsWithChildren, useContext, useEffect, useMemo, useState } from 'react';

export type ThemeMode = 'dark' | 'light';
export type ThemeColors = {
  background: string;
  panel: string;
  panelAlt: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentStrong: string;
  accentText: string;
  trackVideo: string;
  trackAudio: string;
  trackOverlay: string;
};

const palettes: Record<ThemeMode, ThemeColors> = {
  dark: {
    background: '#050608',
    panel: '#0F1216',
    panelAlt: '#151A20',
    border: '#1E242B',
    text: '#F8FAFC',
    muted: '#8D98A5',
    accent: '#00E676',
    accentStrong: '#10B981',
    accentText: '#04110A',
    trackVideo: '#135B39',
    trackAudio: '#174E53',
    trackOverlay: '#594B1E',
  },
  light: {
    background: '#F4F6F8',
    panel: '#FFFFFF',
    panelAlt: '#EDF1F4',
    border: '#E2E8F0',
    text: '#0B0F14',
    muted: '#66717D',
    accent: '#00C853',
    accentStrong: '#059669',
    accentText: '#FFFFFF',
    trackVideo: '#B7E8CA',
    trackAudio: '#BDE4E7',
    trackOverlay: '#F4E7B8',
  },
};

type ThemeContextValue = {
  mode: ThemeMode;
  colors: ThemeColors;
  toggle: () => void;
};

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'dark',
  colors: palettes.dark,
  toggle: () => undefined,
});
const THEME_KEY = 'blurrr.theme.v1';

export function ThemeProvider({ children }: PropsWithChildren) {
  const [mode, setMode] = useState<ThemeMode>('dark');

  useEffect(() => {
    AsyncStorage.getItem(THEME_KEY)
      .then(value => {
        if (value === 'dark' || value === 'light') setMode(value);
      })
      .catch(error => console.warn('Impossible de charger le thème enregistré.', error));
  }, []);

  const value = useMemo<ThemeContextValue>(() => ({
    mode,
    colors: palettes[mode],
    toggle: () => {
      const next = mode === 'dark' ? 'light' : 'dark';
      setMode(next);
      AsyncStorage.setItem(THEME_KEY, next).catch(error => console.warn('Impossible d’enregistrer le thème.', error));
    },
  }), [mode]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
