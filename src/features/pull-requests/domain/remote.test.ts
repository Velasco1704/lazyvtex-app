import { describe, expect, it } from 'vitest';
import { hostLabel, isSupported, parseRemote, repoName, unsupportedText } from './remote.js';

const github = { kind: 'github', host: 'github.com', owner: 'acme', repo: 'store-theme' };
const bitbucket = { kind: 'bitbucket', host: 'bitbucket.org', owner: 'acme', repo: 'store-theme' };

describe('parseRemote', () => {
  it('reads owner and repository of github.com in every form, with or without .git', () => {
    for (const url of [
      'git@github.com:acme/store-theme.git',
      'git@github.com:acme/store-theme',
      'github.com:acme/store-theme.git',
      'ssh://git@github.com/acme/store-theme.git',
      'ssh://git@github.com:22/acme/store-theme',
      'https://github.com/acme/store-theme.git',
      'https://github.com/acme/store-theme',
      'https://github.com/acme/store-theme/',
      'http://github.com/acme/store-theme.git',
      '  https://GitHub.com/acme/store-theme.git\n',
    ])
      expect(parseRemote(url), url).toEqual(github);
  });
  it('reads workspace and repository of bitbucket.org and of its two ssh hosts', () => {
    for (const url of [
      'git@bitbucket.org:acme/store-theme.git',
      'ssh://git@bitbucket.org/acme/store-theme.git',
      'https://bitbucket.org/acme/store-theme.git',
      'https://bitbucket.org/acme/store-theme',
      'git@ssh.bitbucket.org:acme/store-theme.git',
      'ssh://git@altssh.bitbucket.org:443/acme/store-theme.git',
    ])
      expect(parseRemote(url), url).toEqual(bitbucket);
  });
  it('never keeps a user or a password written in the address', () => {
    const read = parseRemote('https://dev:s3cret@bitbucket.org/acme/store-theme.git');
    expect(read).toEqual(bitbucket);
    expect(JSON.stringify(read)).not.toContain('s3cret');
    expect(JSON.stringify(parseRemote('https://dev:s3cret@git.acme.test/acme/store-theme.git'))).not.toContain(
      's3cret',
    );
  });
  it('names Azure DevOps and says it is not supported yet', () => {
    for (const url of [
      'https://dev.azure.com/acme/Store/_git/store-theme',
      'https://acme@dev.azure.com/acme/Store/_git/store-theme',
      'git@ssh.dev.azure.com:v3/acme/Store/store-theme',
    ]) {
      const read = parseRemote(url);
      expect(read?.kind, url).toBe('azure');
      expect(read && unsupportedText(read)).toBe('Azure DevOps is not supported yet');
      expect(read && hostLabel(read)).toBe('Azure DevOps');
    }
  });
  it('names any other host and says it is not supported yet', () => {
    const read = parseRemote('git@gitlab.com:acme/store-theme.git');
    expect(read).toEqual({ kind: 'other', host: 'gitlab.com', owner: '', repo: '' });
    expect(read && unsupportedText(read)).toBe('This host is not supported yet');
    expect(read && hostLabel(read)).toBe('gitlab.com');
    expect(parseRemote('https://github.acme.test/acme/store-theme.git')?.kind).toBe('other');
    expect(parseRemote('https://api.github.com/acme/store-theme.git')?.kind).toBe('other');
    expect(parseRemote('https://github.com.evil.test/acme/store-theme.git')?.kind).toBe('other');
  });
  it('does not take a known host with a path that is not owner and repository', () => {
    expect(parseRemote('https://github.com/acme')).toEqual({ kind: 'other', host: 'github.com', owner: '', repo: '' });
    expect(parseRemote('https://github.com/acme/store/extra')?.kind).toBe('other');
    expect(parseRemote('git@github.com:acme/sto re.git')?.kind).toBe('other');
    expect(parseRemote("git@github.com:acme/store';rm.git")?.kind).toBe('other');
    expect(parseRemote('git@github.com:-acme/store.git')?.kind).toBe('other');
  });
  it('reads a folder or a file address as a host that is not supported', () => {
    expect(parseRemote('/srv/git/store-theme.git')).toEqual({ kind: 'other', host: '', owner: '', repo: '' });
    expect(parseRemote('../store-theme')?.kind).toBe('other');
    expect(parseRemote('file:///srv/git/store-theme.git')?.kind).toBe('other');
    expect(hostLabel({ kind: 'other', host: '', owner: '', repo: '' })).toBe('A local folder');
  });
  it('answers nothing when there is no address', () => {
    expect(parseRemote('')).toBe(null);
    expect(parseRemote('  \n')).toBe(null);
    expect(parseRemote(null)).toBe(null);
  });
});
describe('the helpers of a remote', () => {
  it('tell the two supported hosts from the rest and name them', () => {
    const gh = parseRemote('git@github.com:acme/store-theme.git'),
      bb = parseRemote('git@bitbucket.org:acme/store-theme.git'),
      gl = parseRemote('git@gitlab.com:acme/store-theme.git');
    expect([gh && isSupported(gh), bb && isSupported(bb), gl && isSupported(gl)]).toEqual([true, true, false]);
    expect([gh && hostLabel(gh), bb && hostLabel(bb)]).toEqual(['GitHub', 'Bitbucket']);
    expect(gh && repoName(gh)).toBe('acme/store-theme');
  });
  it('ends the host where a URL does: a host hidden behind # or ? is not the host', () => {
    for (const url of [
      'https://evil.com#@github.com/acme/store-theme',
      'https://evil.com?@github.com/acme/store-theme',
      'https://evil.com#@bitbucket.org/acme/store-theme.git',
      'https://evil.com/x?y=@github.com/acme/store-theme',
    ]) {
      const remote = parseRemote(url);
      expect([url, remote?.kind, remote?.host]).toEqual([url, 'other', 'evil.com']);
    }
    for (const url of ['https://github.com?x/acme/store-theme', 'https://github.com#/acme/store-theme'])
      expect([url, parseRemote(url)?.kind]).toEqual([url, 'other']);
  });
  it('never takes a password with an @ in it for the host', () => {
    expect(parseRemote('https://user:p@ss@github.com/acme/store-theme.git')).toEqual({
      kind: 'github',
      host: 'github.com',
      owner: 'acme',
      repo: 'store-theme',
    });
    expect(parseRemote('https://user:p@ss@evil.com/acme/store-theme.git')).toEqual({
      kind: 'other',
      host: 'evil.com',
      owner: '',
      repo: '',
    });
  });
});
