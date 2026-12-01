export {};
declare module '../../app/state.js' {
  interface Dependency {
    readonly name: string;
    readonly range: string;
  }
  interface Manifest {
    readonly vendor: string;
    readonly name: string;
    readonly version: string;
    readonly title: string;
    readonly builders: string[];
    readonly autoPublish: boolean;
    readonly postScript: string;
    readonly deps: Dependency[];
    readonly peers: Dependency[];
  }
  interface WorktreeRef {
    readonly dir: string;
    readonly rel: string;
    readonly branch: string;
    readonly version: string;
    readonly main?: boolean;
  }
  interface WorktreeOrigin {
    readonly branch: string;
    readonly mainDir: string;
    readonly mainReal: string;
  }
  interface Project extends Manifest {
    readonly dir: string;
    readonly rel: string;
    readonly id: string;
    worktrees: WorktreeRef[];
    wt?: WorktreeOrigin;
    home?: string;
    repo?: string;
  }
  interface Env {
    copies?: Record<string, string>;
  }
  interface FolderPlace {
    readonly label: string;
    readonly path: string;
    readonly disk?: boolean;
  }
  interface FolderModal {
    readonly env: Env | null;
    readonly onPick: ((path: string) => void) | null;
    path: string;
    entries: string[] | null;
    found: Project[] | null;
    error: string | null;
    places: FolderPlace[] | null;
    typed?: string | null;
  }
  interface ModalRegistry {
    folder: FolderModal;
  }
  interface Action {
    short?: string;
    tip?: string;
    icon?: string;
  }
  interface EnvRuntime {
    projects: Project[] | null;
    scanning: boolean;
    scanGen: number;
    selProject: string | null;
    noSel?: boolean;
    copySig?: string;
  }
}
