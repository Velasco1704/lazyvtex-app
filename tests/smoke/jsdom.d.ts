declare module 'jsdom' {
  export type DOMWindow = Window & typeof globalThis;

  export interface JsdomError extends Error {
    readonly detail?: unknown;
  }

  export class VirtualConsole {
    on(event: 'jsdomError', listener: (error: JsdomError) => void): this;
    on(event: 'error', listener: (...args: unknown[]) => void): this;
  }

  export interface ConstructorOptions {
    readonly runScripts?: 'dangerously' | 'outside-only';
    readonly pretendToBeVisual?: boolean;
    readonly virtualConsole?: VirtualConsole;
    readonly url?: string;
    beforeParse?(window: DOMWindow): void;
  }

  export class JSDOM {
    constructor(html?: string, options?: ConstructorOptions);
    readonly window: DOMWindow;
  }
}
