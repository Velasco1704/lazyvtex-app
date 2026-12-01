export type FileKind = 'image' | 'svg' | 'markdown' | 'text';

export const TEXT_LIMIT = 5 * 1024 * 1024,
  IMAGE_LIMIT = 20 * 1024 * 1024,
  BINARY_PROBE = 8192;

const IMAGE_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  avif: 'image/avif',
  svg: 'image/svg+xml',
};
const DESCRIPTIONS: readonly (readonly [what: string, extensions: readonly string[]])[] = [
  ['PDF document', ['pdf']],
  ['Archive', ['zip', 'tar', 'gz', 'tgz', 'bz2', 'xz', '7z', 'rar', 'jar']],
  ['Font', ['woff', 'woff2', 'ttf', 'otf', 'eot']],
  ['Video', ['mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v']],
  ['Audio', ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac']],
  ['Image', ['psd', 'tiff', 'tif', 'heic', 'icns']],
  ['Document', ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'key', 'pages', 'numbers']],
  ['Database', ['sqlite', 'sqlite3', 'db']],
];

export function extOf(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1),
    dot = name.lastIndexOf('.');
  return dot <= 0 ? '' : name.slice(dot + 1).toLowerCase();
}
export function kindOf(path: string): FileKind {
  const ext = extOf(path);
  if (ext === 'svg') return 'svg';
  if (ext in IMAGE_TYPES) return 'image';
  if (ext === 'md' || ext === 'mdx' || ext === 'markdown') return 'markdown';
  return 'text';
}
export const looksBinary = (head: string): boolean => head.slice(0, BINARY_PROBE).includes('\0');
export const imageMime = (ext: string): string => IMAGE_TYPES[ext.toLowerCase()] ?? 'image/png';
export function describeFile(path: string, fallback = 'Binary file'): string {
  const ext = extOf(path);
  return DESCRIPTIONS.find(([, extensions]) => extensions.includes(ext))?.[0] ?? fallback;
}
export function bytesLabel(bytes: number): string {
  if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' MB';
  if (bytes >= 1024) return Math.round(bytes / 1024) + ' KB';
  return bytes + (bytes === 1 ? ' byte' : ' bytes');
}
