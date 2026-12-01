import { el } from './dom.js';

export function drawIcon(size = 256): string | null {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (!g) return null;
  const k = size / 256;
  g.scale(k, k);
  const rr = (x: number, y: number, w: number, h: number, r: number): void => {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  };
  rr(16, 16, 224, 224, 52);
  g.fillStyle = '#1d242b';
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = '#374151';
  g.stroke();
  g.beginPath();
  g.moveTo(76, 82);
  g.lineTo(128, 158);
  g.lineTo(180, 82);
  g.lineWidth = 28;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = '#c7eeff';
  g.stroke();
  rr(100, 184, 56, 16, 5);
  g.fillStyle = '#fafafa';
  g.fill();
  return c.toDataURL('image/png');
}
export function drawTrayIcon(): string | null {
  const c = document.createElement('canvas');
  c.width = c.height = 36;
  const g = c.getContext('2d');
  if (!g) return null;
  g.strokeStyle = '#000';
  g.fillStyle = '#000';
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(8, 8);
  g.lineTo(18, 22);
  g.lineTo(28, 8);
  g.stroke();
  g.fillRect(13, 28, 10, 4);
  return c.toDataURL('image/png');
}
export function logo(size: number): HTMLSpanElement {
  const span = el('span', { 'aria-hidden': 'true', style: 'display:inline-flex' });
  span.innerHTML =
    '<svg width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 256 256"><rect x="16" y="16" width="224" height="224" rx="52" fill="#1d242b" stroke="#374151" stroke-width="3"/><path d="M76 82 L128 158 L180 82" fill="none" stroke="#c7eeff" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/><rect x="100" y="184" width="56" height="16" rx="5" fill="#fafafa"/></svg>';
  return span;
}
export function dvMark(height: number): HTMLSpanElement {
  const span = el('span', { role: 'img', 'aria-label': 'Daniel Velasco', style: 'display:inline-flex;flex-shrink:0' });
  span.innerHTML =
    '<svg viewBox="0 0 236 150" width="' +
    Math.round((height * 236) / 150) +
    '" height="' +
    height +
    '" aria-hidden="true"><path transform="translate(-18,-14) translate(0,181) scale(0.1,-0.1)" d="M180 920 l0 -750 353 0 c370 0 416 4 541 49 87 30 161 77 239 151 l69 65 -73 177 c-64 157 -89 200 -89 152 0 -32 -65 -140 -113 -189 -102 -101 -185 -125 -434 -125 l-183 0 0 470 0 470 193 0 c169 0 202 -3 257 -21 82 -27 126 -55 184 -120 59 -65 72 -92 176 -349 45 -113 90 -223 99 -245 10 -22 30 -71 46 -110 15 -38 33 -83 41 -100 7 -16 31 -77 54 -135 22 -58 44 -112 49 -120 7 -12 38 -15 181 -15 l173 0 58 150 c33 83 63 159 69 170 5 11 45 112 90 225 44 113 85 214 90 225 5 11 66 164 136 340 70 176 133 335 141 353 l13 32 -162 0 -163 0 -69 -178 c-128 -330 -327 -837 -335 -857 -5 -11 -14 -35 -21 -52 -7 -18 -16 -33 -20 -33 -4 0 -19 33 -35 73 -102 265 -222 563 -251 622 -72 150 -189 271 -329 342 -153 78 -184 82 -607 83 l-368 0 0 -750z" fill="#fafafa"/></svg>';
  return span;
}
