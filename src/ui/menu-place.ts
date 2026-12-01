export type MenuSide = 'top' | 'bottom' | 'left' | 'right';
export type MenuAlign = 'start' | 'end';
export interface MenuBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}
export interface MenuSize {
  readonly width: number;
  readonly height: number;
}
export interface MenuSeat {
  readonly left: number;
  readonly top: number;
  readonly side: MenuSide;
  readonly align: MenuAlign;
  readonly maxHeight: number | null;
}
const EDGE = 8;
const SHORTEST = 120;
const OPPOSITE: Readonly<Record<MenuSide, MenuSide>> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
const within = (value: number, low: number, high: number): number => Math.min(Math.max(low, value), high);

function roomAround(anchor: MenuBox, view: MenuSize, gap: number): Readonly<Record<MenuSide, number>> {
  return {
    bottom: view.height - anchor.bottom - gap - EDGE,
    top: anchor.top - gap - EDGE,
    right: view.width - anchor.right - gap - EDGE,
    left: anchor.left - gap - EDGE,
  };
}
function stacked(
  anchor: MenuBox,
  menu: MenuSize,
  view: MenuSize,
  side: 'top' | 'bottom',
  wanted: MenuAlign,
  gap: number,
  room: number,
): MenuSeat {
  const height = Math.min(menu.height, Math.max(SHORTEST, room)),
    fromStart = anchor.left,
    fromEnd = anchor.right - menu.width,
    last = view.width - EDGE - menu.width;
  const align: MenuAlign =
    wanted === 'start' && fromStart > last && fromEnd >= EDGE
      ? 'end'
      : wanted === 'end' && fromEnd < EDGE && fromStart <= last
        ? 'start'
        : wanted;
  return {
    left: within(align === 'start' ? fromStart : fromEnd, EDGE, Math.max(EDGE, last)),
    top: side === 'bottom' ? anchor.bottom + gap : anchor.top - gap - height,
    side,
    align,
    maxHeight: menu.height > height ? height : null,
  };
}
function beside(
  anchor: MenuBox,
  menu: MenuSize,
  view: MenuSize,
  side: 'left' | 'right',
  align: MenuAlign,
  gap: number,
): MenuSeat {
  const tallest = view.height - 2 * EDGE,
    height = Math.min(menu.height, tallest),
    left = side === 'right' ? anchor.right + gap : anchor.left - gap - menu.width;
  return {
    left: within(left, EDGE, Math.max(EDGE, view.width - EDGE - menu.width)),
    top: within(
      align === 'start' ? anchor.top : anchor.bottom - height,
      EDGE,
      Math.max(EDGE, view.height - EDGE - height),
    ),
    side,
    align,
    maxHeight: menu.height > tallest ? tallest : null,
  };
}
export function placeMenu(
  anchor: MenuBox,
  menu: MenuSize,
  view: MenuSize,
  wanted: MenuSide,
  align: MenuAlign,
  gap: number,
): MenuSeat {
  const room = roomAround(anchor, view, gap),
    upright = wanted === 'top' || wanted === 'bottom',
    needed = upright ? menu.height : menu.width,
    other = OPPOSITE[wanted],
    side = room[wanted] < needed && room[other] > room[wanted] ? other : wanted;
  if (side === 'top' || side === 'bottom') return stacked(anchor, menu, view, side, align, gap, room[side]);
  return beside(anchor, menu, view, side, align, gap);
}
export function seatMenu(panel: HTMLElement, anchor: MenuBox, side: MenuSide, align: MenuAlign, gap: number): MenuSeat {
  panel.style.maxHeight = '';
  const seat = placeMenu(
    anchor,
    { width: panel.offsetWidth, height: panel.offsetHeight },
    { width: document.documentElement.clientWidth || window.innerWidth, height: window.innerHeight },
    side,
    align,
    gap,
  );
  panel.style.left = Math.round(seat.left) + 'px';
  panel.style.top = Math.round(seat.top) + 'px';
  if (seat.maxHeight !== null) panel.style.maxHeight = Math.floor(seat.maxHeight) + 'px';
  panel.dataset.side = seat.side;
  panel.dataset.align = seat.align;
  return seat;
}
