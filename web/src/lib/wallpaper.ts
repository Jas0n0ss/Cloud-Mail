/**
 * 邮件背景壁纸：10 个内置壁纸（纯 CSS / SVG 绘制，无外部图片）+ 本地上传
 * 选择保存在服务端（跨设备同步），同时缓存到 localStorage 以便首屏立即显示
 */
import { useEffect, useState } from 'react';
import { api } from './api';

export interface WallpaperPreset {
  id: string;
  name: string;
  /** CSS background 值 */
  css: string;
  /** 壁纸整体偏暗，暗色壁纸在浅色模式下需要更强的遮罩 */
  dark: boolean;
}

const svg = (body: string, bg: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 900' preserveAspectRatio='xMidYMid slice'><rect width='1600' height='900' fill='${bg}'/>${body}</svg>`,
  )}") center / cover no-repeat`;

const dunes = svg(
  `<defs><linearGradient id='s' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#1b2140'/><stop offset='.55' stop-color='#4a3f6b'/><stop offset='1' stop-color='#c98a6b'/></linearGradient></defs>
   <rect width='1600' height='900' fill='url(#s)'/>
   <path d='M0 610 C 300 520 520 560 800 600 S 1300 520 1600 560 V900 H0Z' fill='#8a5a5f'/>
   <path d='M0 690 C 260 620 600 700 900 660 S 1400 640 1600 700 V900 H0Z' fill='#5d3d52'/>
   <path d='M0 780 C 400 720 700 800 1000 760 S 1450 760 1600 800 V900 H0Z' fill='#3a2a40'/>`,
  '#1b2140',
);

const mountains = svg(
  `<defs><linearGradient id='m' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#cfe3f7'/><stop offset='1' stop-color='#f4f7fb'/></linearGradient></defs>
   <rect width='1600' height='900' fill='url(#m)'/>
   <path d='M0 560 L220 380 L380 500 L620 300 L860 520 L1080 360 L1300 500 L1600 330 V900 H0Z' fill='#a9c4e2'/>
   <path d='M0 660 L260 500 L520 640 L760 470 L1040 650 L1300 520 L1600 620 V900 H0Z' fill='#7da2cc'/>
   <path d='M0 760 L300 640 L640 760 L960 620 L1280 760 L1600 680 V900 H0Z' fill='#557cab'/>`,
  '#cfe3f7',
);

const waves = svg(
  `<defs><linearGradient id='w' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#0f2a44'/><stop offset='1' stop-color='#0a4d68'/></linearGradient></defs>
   <rect width='1600' height='900' fill='url(#w)'/>
   <path d='M0 520 C 250 460 450 600 800 540 S 1350 470 1600 540 V900 H0Z' fill='#088395' opacity='.55'/>
   <path d='M0 620 C 300 560 520 690 860 630 S 1380 580 1600 640 V900 H0Z' fill='#05bfdb' opacity='.35'/>
   <path d='M0 730 C 350 680 600 790 950 740 S 1400 700 1600 750 V900 H0Z' fill='#00ffca' opacity='.18'/>`,
  '#0f2a44',
);

const stars = [
  'radial-gradient(1.5px 1.5px at 20px 30px, #fff 50%, transparent 51%)',
  'radial-gradient(1px 1px at 90px 120px, #ffffffcc 50%, transparent 51%)',
  'radial-gradient(1.2px 1.2px at 160px 60px, #ffffffaa 50%, transparent 51%)',
  'radial-gradient(1px 1px at 230px 180px, #fff 50%, transparent 51%)',
].join(',');

export const WALLPAPERS: WallpaperPreset[] = [
  {
    id: 'aurora',
    name: '极光',
    dark: true,
    css: 'radial-gradient(ellipse at 20% 20%, #3ddbd955 0%, transparent 45%), radial-gradient(ellipse at 80% 30%, #a259ff66 0%, transparent 50%), radial-gradient(ellipse at 50% 90%, #1fa2ff44 0%, transparent 55%), linear-gradient(160deg, #0b1026, #101a3a 60%, #0b0f1f)',
  },
  { id: 'dunes', name: '沙丘', dark: true, css: dunes },
  {
    id: 'starry',
    name: '星空',
    dark: true,
    css: `${stars} 0 0 / 260px 220px repeat, radial-gradient(ellipse at 70% 10%, #2b3a7a 0%, transparent 60%), linear-gradient(180deg, #05070f, #0d1330 70%, #1a1440)`,
  },
  { id: 'ocean', name: '深海', dark: true, css: waves },
  {
    id: 'forest',
    name: '森林',
    dark: true,
    css: 'radial-gradient(ellipse at 30% 10%, #6ee7a833 0%, transparent 50%), radial-gradient(ellipse at 80% 80%, #14532d 0%, transparent 60%), linear-gradient(170deg, #0b1f17, #12372a 55%, #0a1a13)',
  },
  {
    id: 'sunset',
    name: '落日',
    dark: true,
    css: 'radial-gradient(circle at 50% 75%, #ffb34788 0%, transparent 35%), linear-gradient(180deg, #2b1055 0%, #7d2a7a 40%, #d9455f 70%, #f7a35c 100%)',
  },
  {
    id: 'graphite',
    name: '石墨',
    dark: true,
    css: 'radial-gradient(ellipse at 15% 15%, #ffffff10 0%, transparent 45%), radial-gradient(ellipse at 85% 85%, #ffffff0c 0%, transparent 50%), linear-gradient(135deg, #1c1c1e, #2c2c30 50%, #18181a)',
  },
  { id: 'mountains', name: '山峦', dark: false, css: mountains },
  {
    id: 'dawn',
    name: '晨曦',
    dark: false,
    css: 'radial-gradient(ellipse at 20% 10%, #ffffffaa 0%, transparent 45%), linear-gradient(135deg, #ffd6c9 0%, #fbc2eb 45%, #c9c6ff 100%)',
  },
  {
    id: 'mint',
    name: '薄荷',
    dark: false,
    css: 'radial-gradient(ellipse at 80% 20%, #ffffffb0 0%, transparent 45%), radial-gradient(ellipse at 10% 90%, #a7f3d0 0%, transparent 55%), linear-gradient(160deg, #e0f7f1, #cdeffd 60%, #e8f0ff)',
  },
];

export interface WallpaperState {
  /** 'none' | 预设 id | 'custom' */
  id: string;
  /** 遮罩强度 0–80（%），保证文字可读 */
  dim: number;
  /** 自定义壁纸的 blob URL */
  customUrl?: string | null;
}

const LS = 'cm.wallpaper';
let state: WallpaperState = (() => {
  try {
    const s = JSON.parse(localStorage.getItem(LS) || '');
    return { id: s.id || 'none', dim: typeof s.dim === 'number' ? s.dim : 30 };
  } catch {
    return { id: 'none', dim: 30 };
  }
})();
const subs = new Set<(s: WallpaperState) => void>();

function emit(next: WallpaperState) {
  state = next;
  localStorage.setItem(LS, JSON.stringify({ id: next.id, dim: next.dim }));
  subs.forEach((f) => f(state));
}

export function useWallpaper(): WallpaperState {
  const [s, set] = useState(state);
  useEffect(() => {
    subs.add(set);
    return () => {
      subs.delete(set);
    };
  }, []);
  return s;
}

async function loadCustom(): Promise<string | null> {
  try {
    const blob = await api.blob('/settings/wallpaper/image');
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

/** 登录后从服务端同步一次 */
export async function syncWallpaper(): Promise<void> {
  try {
    const r = await api.get<{ id: string; dim: number; hasCustom: boolean }>('/settings/wallpaper');
    const customUrl = r.id === 'custom' && r.hasCustom ? await loadCustom() : null;
    emit({ id: r.id === 'custom' && !customUrl ? 'none' : r.id, dim: r.dim, customUrl });
  } catch {
    /* 保持本地缓存 */
  }
}

export async function setWallpaper(patch: { id?: string; dim?: number }): Promise<void> {
  const next = { ...state, ...patch };
  if (next.id === 'custom' && !next.customUrl) next.customUrl = await loadCustom();
  emit(next);
  await api.patch('/settings/wallpaper', { id: next.id, dim: next.dim });
}

export async function uploadWallpaper(file: File): Promise<void> {
  const fd = new FormData();
  fd.append('file', file);
  await api.post('/settings/wallpaper/upload', fd);
  if (state.customUrl) URL.revokeObjectURL(state.customUrl);
  emit({ ...state, id: 'custom', customUrl: URL.createObjectURL(file) });
}

/** 当前壁纸的 CSS background；none 时返回 null */
export function wallpaperCss(s: WallpaperState): string | null {
  if (s.id === 'none') return null;
  if (s.id === 'custom') return s.customUrl ? `url("${s.customUrl}") center / cover no-repeat` : null;
  return WALLPAPERS.find((w) => w.id === s.id)?.css || null;
}
