import { describe, expect, it } from 'vitest';
import { IMAGE_LIMIT, TEXT_LIMIT, bytesLabel, describeFile, extOf, imageMime, kindOf, looksBinary } from './kind.js';

describe('extOf', () => {
  it('reads the extension in lower case', () => {
    expect(extOf('react/Minicart.TSX')).toBe('tsx');
    expect(extOf('a/b.c/readme')).toBe('');
    expect(extOf('.gitignore')).toBe('');
    expect(extOf('store/.env.local')).toBe('local');
  });
});

describe('kindOf', () => {
  it('sends every image format to the viewer', () => {
    for (const ext of ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'avif'])
      expect(kindOf('assets/logo.' + ext)).toBe('image');
    expect(kindOf('assets/LOGO.PNG')).toBe('image');
  });
  it('knows an SVG and Markdown apart from other text', () => {
    expect(kindOf('icons/cart.svg')).toBe('svg');
    expect(kindOf('docs/README.md')).toBe('markdown');
    expect(kindOf('docs/page.mdx')).toBe('markdown');
    expect(kindOf('react/index.tsx')).toBe('text');
    expect(kindOf('Makefile')).toBe('text');
  });
});

describe('looksBinary', () => {
  it('follows the rule of git: a NUL byte in the first 8,192 bytes', () => {
    expect(looksBinary('plain text\n')).toBe(false);
    expect(looksBinary('PK\u0000\u0003')).toBe(true);
    expect(looksBinary('a'.repeat(8191) + '\u0000')).toBe(true);
    expect(looksBinary('a'.repeat(8192) + '\u0000')).toBe(false);
  });
});

describe('limits', () => {
  it('stops text at 5 MB and images at 20 MB', () => {
    expect(TEXT_LIMIT).toBe(5 * 1024 * 1024);
    expect(IMAGE_LIMIT).toBe(20 * 1024 * 1024);
  });
});

describe('imageMime', () => {
  it('names the type of each image format', () => {
    expect(imageMime('jpg')).toBe('image/jpeg');
    expect(imageMime('svg')).toBe('image/svg+xml');
    expect(imageMime('ico')).toBe('image/x-icon');
    expect(imageMime('zip')).toBe('image/png');
  });
});

describe('describeFile', () => {
  it('says what a file that is not shown is', () => {
    expect(describeFile('docs/guide.pdf')).toBe('PDF document');
    expect(describeFile('dist/app.zip')).toBe('Archive');
    expect(describeFile('fonts/jakarta.woff2')).toBe('Font');
    expect(describeFile('media/intro.mp4')).toBe('Video');
    expect(describeFile('media/click.mp3')).toBe('Audio');
    expect(describeFile('bin/tool')).toBe('Binary file');
    expect(describeFile('logs/app.log', 'Large file')).toBe('Large file');
    expect(describeFile('docs/guide.pdf', 'Large file')).toBe('PDF document');
  });
});

describe('bytesLabel', () => {
  it('writes a size the way a person reads it', () => {
    expect(bytesLabel(0)).toBe('0 bytes');
    expect(bytesLabel(1)).toBe('1 byte');
    expect(bytesLabel(900)).toBe('900 bytes');
    expect(bytesLabel(2048)).toBe('2 KB');
    expect(bytesLabel(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(bytesLabel(1536 * 1024)).toBe('1.5 MB');
  });
});
