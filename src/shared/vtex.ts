export type WsKind = 'live' | 'prod' | 'dev';
export interface WorkspaceLike {
  readonly name: string;
  readonly production?: boolean;
}
export function storeUrl(workspace: string, account: string): string {
  return 'https://' + workspace + '--' + account + '.myvtex.com';
}
export function wsKind(ws: WorkspaceLike | null | undefined): WsKind | null {
  return !ws ? null : ws.name === 'master' ? 'live' : ws.production ? 'prod' : 'dev';
}
export function vtexBase(account: string | null | undefined): string {
  const name = account || '';
  if (!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(name)) throw new Error('This environment is not logged in to an account');
  return 'https://' + name.toLowerCase() + '.vtexcommercestable.com.br';
}
