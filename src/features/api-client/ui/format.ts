import { el } from '../../../ui/dom.js';

export type ApiToneName = 'red' | 'amber' | 'green';
export const apiSize = (n: number): string =>
  n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
export const apiTerms = (q: string): string[] => q.trim().toLowerCase().split(/\s+/).filter(Boolean);
export const apiHit = (text: string, terms: readonly string[]): boolean => terms.every((t) => text.includes(t));
export const apiBadge = (method: string): HTMLSpanElement =>
  el(
    'span',
    { class: 'apim m-' + method.toLowerCase() },
    method === 'DELETE' ? 'DEL' : method === 'OPTIONS' ? 'OPT' : method,
  );
export const apiTone = (status: number | null | undefined): ApiToneName =>
  !status || status >= 500 ? 'red' : status >= 300 || status < 200 ? 'amber' : 'green';
