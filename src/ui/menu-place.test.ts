import { describe, expect, it } from 'vitest';
import type { MenuBox } from './menu-place.js';
import { placeMenu } from './menu-place.js';

const view = { width: 1000, height: 700 };
const menu = { width: 240, height: 300 };
const box = (left: number, top: number, width = 0, height = 0): MenuBox => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

describe('placeMenu', () => {
  it('opens under its trigger with the left edges lined up', () => {
    expect(placeMenu(box(100, 50, 80, 30), menu, view, 'bottom', 'start', 6)).toEqual({
      left: 100,
      top: 86,
      side: 'bottom',
      align: 'start',
      maxHeight: null,
    });
  });
  it('flips up when there is no room below and more above', () => {
    expect(placeMenu(box(100, 600, 80, 30), menu, view, 'bottom', 'start', 6)).toEqual({
      left: 100,
      top: 294,
      side: 'top',
      align: 'start',
      maxHeight: null,
    });
  });
  it('flips down when it was asked to open above and there is no room there', () => {
    const placed = placeMenu(box(100, 40, 80, 30), menu, view, 'top', 'start', 6);
    expect([placed.side, placed.top]).toEqual(['bottom', 76]);
  });
  it('lines up the right edges when it would stick out of the window', () => {
    const placed = placeMenu(box(900, 50, 80, 30), menu, view, 'bottom', 'start', 6);
    expect([placed.align, placed.left]).toEqual(['end', 740]);
  });
  it('lines up the left edges when the right ones would push it out', () => {
    const placed = placeMenu(box(20, 50, 80, 30), menu, view, 'bottom', 'end', 6);
    expect([placed.align, placed.left]).toEqual(['start', 20]);
  });
  it('puts its corner on the pointer, and turns up and to the left near the bottom right corner', () => {
    expect(placeMenu(box(300, 200), menu, view, 'bottom', 'start', 0)).toMatchObject({ left: 300, top: 200 });
    expect(placeMenu(box(980, 690), menu, view, 'bottom', 'start', 0)).toEqual({
      left: 740,
      top: 390,
      side: 'top',
      align: 'end',
      maxHeight: null,
    });
  });
  it('scrolls inside the room it has when neither side fits it', () => {
    const short = { width: 1000, height: 300 };
    expect(placeMenu(box(10, 140, 50, 20), { width: 240, height: 400 }, short, 'bottom', 'start', 6)).toEqual({
      left: 10,
      top: 166,
      side: 'bottom',
      align: 'start',
      maxHeight: 126,
    });
  });
  it('stays inside the window when no alignment fits', () => {
    const narrow = { width: 300, height: 700 };
    const placed = placeMenu(box(150, 10, 100, 20), { width: 280, height: 100 }, narrow, 'bottom', 'start', 6);
    expect([placed.align, placed.left]).toEqual(['start', 12]);
  });
  it('opens a submenu beside its row, and on the other side when there is no room', () => {
    const sub = { width: 240, height: 200 };
    expect(placeMenu(box(100, 100, 240, 32), sub, view, 'right', 'start', 4)).toEqual({
      left: 344,
      top: 100,
      side: 'right',
      align: 'start',
      maxHeight: null,
    });
    expect(placeMenu(box(700, 100, 240, 32), sub, view, 'right', 'start', 4)).toMatchObject({
      left: 456,
      top: 100,
      side: 'left',
    });
  });
  it('lifts a submenu that would leave the window by its bottom edge', () => {
    const placed = placeMenu(box(100, 600, 240, 32), { width: 240, height: 200 }, view, 'right', 'start', 4);
    expect(placed.top).toBe(492);
  });
});
