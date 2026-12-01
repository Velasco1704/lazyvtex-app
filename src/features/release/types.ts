export type CheckState = 'ok' | 'bad' | 'hard' | 'wait';
export interface CheckItem {
  readonly state: CheckState;
  readonly label: string;
  readonly sub: string | undefined;
  readonly fixes: HTMLButtonElement[];
}
