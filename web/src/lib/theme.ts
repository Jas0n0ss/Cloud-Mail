import { useEffect, useState } from 'react';

export type ThemePref = 'light' | 'dark' | 'system';
const KEY = 'cm.theme';
const mq = () => window.matchMedia('(prefers-color-scheme: dark)');

function resolve(p: ThemePref): 'light' | 'dark' {
  return p === 'system' ? (mq().matches ? 'dark' : 'light') : p;
}

function apply(p: ThemePref) {
  document.documentElement.classList.toggle('dark', resolve(p) === 'dark');
}

const listeners = new Set<() => void>();

export function setThemePref(p: ThemePref) {
  localStorage.setItem(KEY, p);
  apply(p);
  listeners.forEach((l) => l());
}

export function useTheme() {
  const [pref, setPref] = useState<ThemePref>(() => (localStorage.getItem(KEY) as ThemePref) || 'system');
  const [resolved, setResolved] = useState<'light' | 'dark'>(() => resolve(pref));
  useEffect(() => {
    const sync = () => {
      const p = (localStorage.getItem(KEY) as ThemePref) || 'system';
      setPref(p);
      apply(p);
      setResolved(resolve(p));
    };
    listeners.add(sync);
    const m = mq();
    m.addEventListener('change', sync);
    return () => {
      listeners.delete(sync);
      m.removeEventListener('change', sync);
    };
  }, []);
  return { pref, resolved, setPref: setThemePref };
}
