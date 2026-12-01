interface Selectable {
  readonly selectionStart: number | null;
  readonly selectionEnd: number | null;
  setSelectionRange(start: number | null, end: number | null): void;
}
const hasDataset = (n: Element): n is Element & HTMLOrSVGElement => 'dataset' in n;
const isSelectable = (n: Element): n is Element & Selectable => 'setSelectionRange' in n;
export function keepFocus(fn: () => void): void {
  const a = document.activeElement,
    fid = a && hasDataset(a) ? a.dataset.fid : null;
  let s: number | null = null,
    e: number | null = null;
  if (fid && a && 'selectionStart' in a && isSelectable(a)) {
    try {
      s = a.selectionStart;
      e = a.selectionEnd;
    } catch {}
  }
  fn();
  if (!fid) return;
  const n = document.querySelector<HTMLElement>('[data-fid="' + fid + '"]');
  if (n && n !== document.activeElement) {
    n.focus();
    if (s != null && isSelectable(n)) {
      try {
        n.setSelectionRange(s, e);
      } catch {}
    }
  }
}
