import type { AnsiSegment, AnsiState } from '../../shared/ansi.js';
import type { ChildProcess } from '../../platform/desktop.js';

declare module '../../app/state.js' {
  type JobState = 'running' | 'done' | 'failed' | 'stopped';
  type JobProgram = 'vtex' | 'git';
  type JobLineKind = 'out' | 'err' | 'meta' | 'where';
  interface JobLine {
    readonly k: JobLineKind;
    readonly t: string;
    readonly s?: AnsiSegment[] | null;
  }
  interface JobRefresh {
    readonly ws?: boolean;
    readonly apps?: boolean;
    readonly projects?: boolean;
    readonly git?: boolean;
  }
  interface InputEnd {
    readonly line: RegExp;
    readonly question?: RegExp | null;
  }
  interface Job {
    readonly id: number;
    readonly envId: string;
    readonly args: readonly string[];
    readonly title: string;
    readonly program: JobProgram;
    readonly kind: string;
    readonly key: string | null;
    readonly tagName: string;
    readonly cwd: string | null;
    state: JobState;
    code: number | null;
    lines: JobLine[];
    total: number;
    partial: [string, string];
    readonly startedAt: number;
    endedAt: number | null;
    stopRequested: boolean;
    ask: boolean;
    proc: ChildProcess | null;
    readonly refresh: JobRefresh;
    readonly onDone: ((job: Job) => void) | null;
    readonly quiet: boolean;
    readonly autoYes: RegExp | null;
    answered: boolean;
    readonly inputEnd: InputEnd | null;
    inputClosed: boolean;
    readonly sgr: [AnsiState, AnsiState];
  }
  interface LogView {
    jobId: number | 'none' | null;
    upto: number;
    fresh?: number;
  }
  interface AppState {
    log: LogView;
    composerText: string;
  }
  interface EnvRuntime {
    jobs: Job[];
    activeJob: number | null;
  }
}
