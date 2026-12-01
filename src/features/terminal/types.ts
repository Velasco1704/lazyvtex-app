export interface ClaudeCommandOptions {
  readonly resume?: boolean;
  readonly resumeId?: string | null;
  readonly sessionId?: string | null;
}
export interface TermScriptOptions {
  readonly cwd?: string | null;
  readonly shell?: string | null;
  readonly path?: string | null;
  readonly preload?: string | null;
  readonly vtexHome?: string | null;
  readonly command?: string | null;
}
export interface LengthOf {
  readonly length: number;
}
