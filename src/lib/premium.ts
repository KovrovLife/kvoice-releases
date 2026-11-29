import type { Profile } from './types';

export const DONATIONALERTS_URL =
  (import.meta.env.VITE_DONATIONALERTS_URL as string | undefined) || 'https://donationalerts.com';

export function hasPremium(profile?: Partial<Profile> | null): boolean {
  if (!profile) return false;
  if (profile.badge === 'owner') return true;
  if (!profile.premium_until) return false;
  return new Date(profile.premium_until).getTime() > Date.now();
}

export const NICK_FONTS = Array.of(
  { id: 'default', label: 'Стандартный (Inter)', className: '' },
  { id: 'cyber', label: 'Киберпанк (Mono)', className: 'font-mono tracking-wider uppercase text-indigo-300' },
  { id: 'royal', label: 'Королевский (Serif)', className: 'font-serif italic tracking-wide text-amber-200' },
  { id: 'neon', label: 'Неоновый градиент', className: 'font-extrabold bg-gradient-to-r from-fuchsia-400 via-indigo-300 to-cyan-300 bg-clip-text text-transparent' },
  { id: 'gold', label: 'Золотой слиток', className: 'font-extrabold bg-gradient-to-r from-amber-200 via-yellow-400 to-amber-500 bg-clip-text text-transparent' },
  { id: 'emerald', label: 'Изумрудный неон', className: 'font-bold bg-gradient-to-r from-emerald-300 to-teal-200 bg-clip-text text-transparent' },
);

export function nickFontClass(fontId?: string | null, isPrem = false): string {
  if (!isPrem || !fontId || fontId === 'default') return '';
  return NICK_FONTS.find((f) => f.id === fontId)?.className ?? '';
}

export const ANIMATED_BANNERS = Array.of(
  { id: 'aurora', label: 'Северное сияние', className: 'kv-anim-aurora' },
  { id: 'cyberpunk', label: 'Неоновый пульс', className: 'kv-anim-cyber' },
  { id: 'gold_rush', label: 'Золотое сияние', className: 'kv-anim-gold' },
  { id: 'sunset', label: 'Космический закат', className: 'kv-anim-sunset' },
  { id: 'matrix', label: 'Изумрудная волна', className: 'kv-anim-emerald' },
);
