export function looksLikePrompt(line: string): boolean {
  return /\?\s*(\([^)]*\))?\s*(›.*)?$/.test(line) || /\(y\/n\)|\[y\/N\]|\(Y\/n\)/i.test(line);
}
