export function escPath(p: string): string {
  return String(p).replace(/([^A-Za-z0-9_\-.,:\/@+=%])/g, '\\$1');
}
export function imagePaths(text: string): string[] {
  const out: string[] = [],
    re = /(?:~\/|\.{1,2}\/|\/)?(?:[\w@.+\-]+\/)*[\w@.+\-]+\.(?:png|jpe?g|gif|webp)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) if (!out.includes(m[0])) out.push(m[0]);
  return out;
}
export function needsReply(lines: readonly string[]): boolean {
  return lines.some((l) => /Do you want|❯\s*\d+\.|\(y\/n\)|\[y\/N\]|\[Y\/n\]|Press Enter to continue/i.test(l));
}
