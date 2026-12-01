import type { AgentFile, AgentLine, ExecResult } from './types';

const iso = (at: number): string => new Date(at).toISOString();

const rowsOf = (label: string, file: AgentFile, from: number): string[] => {
  const lines = file.lines.slice(from);
  if (!lines.length) return [];
  const first = file.lines[0],
    last = lines[lines.length - 1],
    tools: Record<string, number> = {},
    tokens = [0, 0, 0, 0],
    rows: string[] = [];
  const add = (line: AgentLine) => {
    (line.tokens || []).forEach((n, i) => (tokens[i] += n));
    if (line.call) {
      tools[line.call.tool] = (tools[line.call.tool] || 0) + 1;
      rows.push(
        ['U', iso(line.at), line.call.id, line.call.tool, JSON.stringify(line.call.input || {}).slice(0, 240)].join(
          '\t',
        ),
      );
    }
    if (line.result) rows.push(['R', iso(line.at), line.result.id, line.result.failed ? 'err' : 'ok'].join('\t'));
    if (line.agent)
      rows.push(['A', iso(line.at), line.agent.id, line.agent.status, line.agent.failed ? 'err' : 'ok'].join('\t'));
    if (line.prompt) rows.push(['P', iso(line.at), JSON.stringify(line.prompt).slice(1, 91)].join('\t'));
  };
  lines.forEach(add);
  return [
    ['@file', label, file.lines.length, iso(first.at), iso(last.at), file.model || 'claude-fable-5-2'].join('\t'),
    ['G', 'F', 'msg_' + label + '_' + file.lines.length, ...tokens].join('\t'),
    ...Object.entries(tools).map(([name, n]) => ['N', name, n].join('\t')),
    ...rows,
  ];
};

export function agentsExec(cmd: string): ExecResult | null {
  if (!cmd.includes("printf '@scan")) return null;
  const session = (cmd.match(/\nS=(\S+)\n/) || [])[1] || '',
    offsets: Record<string, number> = {};
  for (const hit of cmd.matchAll(/^\s+([A-Za-z0-9_-]+)\) echo (\d+) ;;$/gm)) offsets[hit[1]] = Number(hit[2]);
  (window.__agentReads ||= []).push({ session, offsets });
  const store = window.__agentFiles || {},
    files = store[session] || store.any,
    out = ['@scan\t' + session];
  if (files) {
    out.push(...rowsOf('main', files.main, offsets.main || 0));
    const subs = Object.entries(files.subs || {});
    if (subs.length) out.push('@subs\t' + (subs.length + (files.older || 0)));
    for (const [id, file] of subs) {
      out.push('@meta\t' + id + '\t' + JSON.stringify(file.meta || {}));
      out.push(...rowsOf(id, file, offsets[id] || 0));
    }
  }
  return { stdout: out.join('\n') + '\n', stderr: '', code: 0 };
}
