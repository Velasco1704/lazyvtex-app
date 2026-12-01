import { toast } from './toast.js';

export function copyText(text: string, what = 'Copied'): void {
  navigator.clipboard.writeText(text).then(
    () => toast(what),
    () => toast('Could not copy', true),
  );
}
export const readClipboard = (): Promise<string> =>
  navigator.clipboard.readText().catch(() => {
    toast('Could not read the clipboard', true);
    return '';
  });
