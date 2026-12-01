export {};

declare module '../../app/state.js' {
  type ReleaseType = 'patch' | 'minor' | 'major' | 'prerelease';
  type ReleaseChannel = 'stable' | 'beta' | 'hkignore';
  interface ReleaseRecord {
    readonly version?: string | null;
    readonly releasedAt?: number;
    readonly publishedAt?: number | null;
    readonly deployedVersion?: string | null;
    readonly deployedAt?: number | null;
    readonly undone?: boolean;
  }
  type ChangelogState = 'nofile' | 'nosection' | 'empty' | 'ok';
  interface ChangelogStatus {
    readonly state: ChangelogState;
    readonly entries: number;
  }
  interface ReleaseCheckPending {
    readonly at: number;
    readonly loading: boolean;
    readonly done?: undefined;
  }
  interface ReleaseCheckDone {
    readonly at: number;
    readonly loading: boolean;
    readonly done: true;
    readonly fetched: boolean;
    readonly base: string | null;
    readonly changelog: ChangelogStatus;
  }
  type ReleaseCheck = ReleaseCheckPending | ReleaseCheckDone;
  interface DeployModal {
    readonly env: Env;
    readonly p: Project;
    force: boolean;
    readonly left: number;
  }
  interface UndoModal {
    readonly env: Env;
    readonly p: Project;
    readonly version: string;
  }
  interface ModalRegistry {
    deploy: DeployModal;
    undo: UndoModal;
  }
  interface AppConfig {
    releases: Record<string, ReleaseRecord>;
  }
  interface EnvRuntime {
    relType: ReleaseType;
    relTag: ReleaseChannel;
    relc?: Record<string, ReleaseCheck>;
    relSkip?: string | null;
  }
}
