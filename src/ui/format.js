const U = ['', 'k', 'M', 'B', 'T', 'aa', 'ab', 'ac', 'ad', 'ae'];
const f0 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' });
const nf = [0, 1, 2].map((d) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: d }));
export function num(n) {
  if (n < 1e4) return f0.format(Math.floor(n + 1e-9));
  let i = Math.min(U.length - 1, Math.floor(Math.log10(n) / 3)), v = n / 1000 ** i;
  if (v >= 999.5 && i < U.length - 1) { v /= 1000; i++; }
  const d = v >= 100 ? 0 : v >= 10 ? 1 : 2, k = 10 ** d;
  return nf[d].format(Math.floor(v * k + 1e-6) / k) + '\u202f' + U[i];
}
export const rate = (n) => (n < 100 ? nf[1].format(n) : num(n));
export const pct = (n) => Math.round(n * 100) + '\u202f%';
export function time(s) {
  if (!Number.isFinite(s) || s > 864e3) return 'mucho';
  s = Math.max(1, Math.ceil(s)); if (s < 60) return `${s} s`; const m = Math.floor(s / 60); if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60); return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}
