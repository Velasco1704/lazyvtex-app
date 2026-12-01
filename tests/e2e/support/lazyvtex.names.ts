import type { LazyVtexTestHooks } from '../../../src/app/test-hooks';
import type { LazyVtex } from './lazyvtex';

type None<T extends never> = T;

export type HooksOnlyInThePage = None<Exclude<keyof LazyVtexTestHooks, keyof LazyVtex>>;
export type HooksOnlyInTheSpecs = None<Exclude<keyof LazyVtex, keyof LazyVtexTestHooks>>;
