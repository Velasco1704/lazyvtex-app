import type { EnvMap } from '../shared/shell.js';
import { parseEnvOutput, quoteArg } from '../shared/shell.js';
import type { ExecOptions } from './desktop.js';
import { bridge } from './desktop.js';
import type { HostEnv } from './host.js';
import { host } from './host.js';
import { P, win } from './paths.js';

export async function resolveShellEnv(): Promise<void> {
  const cp = bridge().childProcess;
  const S = host();
  if (win()) {
    const r = await cp.exec('set', { timeout: 10000 }).catch(() => null);
    S.baseEnv = r ? parseEnvOutput(r.stdout) : null;
    return;
  }
  const probe = (flags: string): string =>
    'S="${SHELL:-}"; [ -x "$S" ] || S=/bin/zsh; [ -x "$S" ] || S=/bin/bash; [ -x "$S" ] || S=/bin/sh; "$S" ' +
    flags +
    " 'echo __LV_S__; env; echo __LV_E__' 2>/dev/null";
  for (const flags of ['-ilc', '-lc', '-c']) {
    const r = await cp.exec(probe(flags), { timeout: 12000 }).catch(() => null);
    const env = r && parseEnvOutput(r.stdout, '__LV_S__', '__LV_E__');
    if (env && env.PATH) {
      S.baseEnv = env;
      return;
    }
  }
  S.baseEnv = null;
}
export function envVars(env: HostEnv | null, color?: boolean): EnvMap | undefined {
  const S = host();
  if (!S.baseEnv && !(env && env.home)) return undefined;
  const e: EnvMap = S.baseEnv ? { ...S.baseEnv } : {};
  delete e.NO_COLOR;
  e.FORCE_COLOR = color ? '3' : '0';
  if (env && env.home) {
    e.HOME = env.home;
    if (win()) e.USERPROFILE = env.home;
    if (S.gitconfig && !e.GIT_CONFIG_GLOBAL) e.GIT_CONFIG_GLOBAL = P(S.home, '.gitconfig');
    if (!win() && !e.XDG_DATA_HOME) e.XDG_DATA_HOME = P(S.home, '.local', 'share');
  }
  return e;
}
const lastPath = (stdout: string): string | undefined =>
  stdout
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .pop();
export async function findVtex(): Promise<void> {
  const S = host();
  const bin = (S.config.bin || 'vtex').trim() || 'vtex';
  S.vtexError = null;
  findGit();
  const d = bridge();
  if (/[\\/]/.test(bin)) {
    S.vtex = bin;
    if (!(await d.fs.exists(bin).catch(() => false))) S.vtexError = 'Nothing found at ' + bin;
    return;
  }
  if (win()) {
    S.vtex = bin;
    return;
  }
  const opts: ExecOptions = { timeout: 8000 };
  const e = envVars(null);
  if (e) opts.env = e;
  const r = await d.childProcess.exec('command -v ' + quoteArg(bin), opts).catch(() => null);
  const path = r && r.code === 0 ? lastPath(r.stdout) : null;
  if (path && path.startsWith('/')) S.vtex = path;
  else {
    S.vtex = bin;
    S.vtexError = 'The VTEX CLI (' + bin + ') was not found in your PATH.';
  }
}
async function findGit(): Promise<void> {
  const S = host();
  S.git = 'git';
  if (win()) return;
  const opts: ExecOptions = { timeout: 8000 };
  const e = envVars(null);
  if (e) opts.env = e;
  const r = await bridge()
    .childProcess.exec('command -v git', opts)
    .catch(() => null);
  const path = r && r.code === 0 ? lastPath(r.stdout) : null;
  if (path && path.startsWith('/')) S.git = path;
}
