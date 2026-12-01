import type { Action } from '../../app/state.js';

export type ToolGroup = readonly [name: string, desc: string, acts: Action[]];
