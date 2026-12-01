import { toast } from './toast.js';

export function copyText(text: string, what = 'Copied'): void {
  navigator.clipboard.writeText(text).then(
    () => toast(what),
    () => toast('Could not copy', true),
  );
}
