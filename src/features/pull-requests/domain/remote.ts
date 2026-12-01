import type { HostKind, RemoteInfo, SupportedRemote } from '../types.js';

const GITHUB_HOSTS: readonly string[] = ['github.com'],
  BITBUCKET_HOSTS: readonly string[] = ['bitbucket.org', 'ssh.bitbucket.org', 'altssh.bitbucket.org'],
  AZURE_HOSTS: readonly string[] = ['dev.azure.com', 'ssh.dev.azure.com'];
const NAME = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;
interface Address {
  readonly host: string;
  readonly path: string;
}
const other = (host: string): RemoteInfo => ({ kind: 'other', host, owner: '', repo: '' });
const HOST = /^[A-Za-z0-9.-]+$/;
function authorityHost(authority: string): string {
  const named = authority.slice(authority.lastIndexOf('@') + 1).replace(/:\d*$/, '');
  return HOST.test(named) ? named : '';
}
function addressOf(url: string): Address {
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)(.*)$/i.exec(url);
  if (withScheme) {
    const rest = withScheme[2] ?? '';
    return { host: authorityHost(withScheme[1] ?? ''), path: rest.startsWith('/') ? rest : '?' };
  }
  const scp = /^(?:[^/@:]+@)?([^/:@]+):(?!\/\/)(.*)$/.exec(url);
  if (scp && !/^[A-Za-z]$/.test(scp[1] ?? '')) return { host: scp[1] ?? '', path: scp[2] ?? '' };
  return { host: '', path: url };
}
function kindOf(host: string): HostKind {
  if (GITHUB_HOSTS.includes(host)) return 'github';
  if (BITBUCKET_HOSTS.includes(host)) return 'bitbucket';
  if (AZURE_HOSTS.includes(host)) return 'azure';
  return 'other';
}
export function parseRemote(text: string | null | undefined): RemoteInfo | null {
  const url = String(text || '').trim();
  if (!url) return null;
  const address = addressOf(url),
    host = address.host.toLowerCase(),
    kind = kindOf(host);
  if (kind === 'azure') return { kind, host, owner: '', repo: '' };
  if (kind === 'other') return other(host);
  const parts = address.path
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
    .replace(/\.git$/, '')
    .split('/');
  const [owner, repo] = parts;
  if (parts.length !== 2 || !owner || !repo || !NAME.test(owner) || !NAME.test(repo)) return other(host);
  return { kind, host: kind === 'github' ? 'github.com' : 'bitbucket.org', owner, repo };
}
export const isSupported = (remote: RemoteInfo): remote is SupportedRemote =>
  remote.kind === 'github' || remote.kind === 'bitbucket';
export const repoName = (remote: RemoteInfo): string => remote.owner + '/' + remote.repo;
export function hostLabel(remote: RemoteInfo): string {
  if (remote.kind === 'github') return 'GitHub';
  if (remote.kind === 'bitbucket') return 'Bitbucket';
  if (remote.kind === 'azure') return 'Azure DevOps';
  return remote.host || 'A local folder';
}
export const unsupportedText = (remote: RemoteInfo): string =>
  remote.kind === 'azure' ? 'Azure DevOps is not supported yet' : 'This host is not supported yet';
