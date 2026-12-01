export interface MenuKeys {
  readonly pick: (row: HTMLElement) => void;
  readonly close: () => void;
  readonly leave: () => void;
  readonly into?: (row: HTMLElement) => boolean;
  readonly back?: () => void;
  readonly moved?: () => void;
  readonly nameOf?: (row: HTMLElement) => string;
}
const ROWS = ':scope > [role^="menuitem"]:not([aria-disabled="true"])';
const TYPING_MS = 700;

export const menuRows = (list: Element): HTMLElement[] => [...list.querySelectorAll<HTMLElement>(ROWS)];
export function focusRow(row: HTMLElement | null | undefined): void {
  if (!row) return;
  row.focus({ preventScroll: true });
  if (typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' });
}
const plainKey = (ev: KeyboardEvent): boolean => ev.key.length === 1 && !ev.metaKey && !ev.ctrlKey && !ev.altKey;

export function bindMenuKeys(list: HTMLElement, keys: MenuKeys): void {
  let typed = '',
    typedAt = 0;
  const nameOf = keys.nameOf ?? ((row: HTMLElement): string => row.textContent ?? '');
  const typing = (): boolean => Date.now() - typedAt < TYPING_MS;
  const seek = (rows: readonly HTMLElement[], at: number, key: string): void => {
    typed = typing() ? typed + key : key;
    typedAt = Date.now();
    const wanted = typed.toLowerCase(),
      from = wanted.length === 1 ? at + 1 : Math.max(at, 0);
    for (let step = 0; step < rows.length; step++) {
      const row = rows[(from + step) % rows.length];
      if (row && nameOf(row).trim().toLowerCase().startsWith(wanted)) return focusRow(row);
    }
  };
  list.addEventListener('keydown', (ev) => {
    if (ev.target instanceof Element && ev.target.closest('[role="menu"]') !== list) return;
    const rows = menuRows(list),
      at = document.activeElement instanceof HTMLElement ? rows.indexOf(document.activeElement) : -1,
      row = rows[at];
    const handled = (): void => {
      ev.preventDefault();
      ev.stopPropagation();
    };
    const go = (index: number): void => {
      handled();
      if (keys.moved) keys.moved();
      if (rows.length) focusRow(rows[(index + rows.length) % rows.length]);
    };
    if (ev.key === 'ArrowDown') go(at + 1);
    else if (ev.key === 'ArrowUp') go(at < 0 ? -1 : at - 1);
    else if (ev.key === 'Home' || ev.key === 'PageUp') go(0);
    else if (ev.key === 'End' || ev.key === 'PageDown') go(-1);
    else if (ev.key === 'ArrowRight') {
      if (row && keys.into && keys.into(row)) handled();
    } else if (ev.key === 'ArrowLeft') {
      if (!keys.back) return;
      handled();
      keys.back();
    } else if (ev.key === 'Escape') {
      handled();
      if (keys.back) keys.back();
      else keys.close();
    } else if (ev.key === 'Tab') keys.leave();
    else if (ev.key === 'Enter' || (ev.key === ' ' && !typing())) {
      handled();
      if (row) keys.pick(row);
    } else if (plainKey(ev)) {
      handled();
      seek(rows, at, ev.key);
    }
  });
}
