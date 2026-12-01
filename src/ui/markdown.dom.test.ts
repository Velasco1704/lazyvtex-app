import { describe, expect, it, vi } from 'vitest';
import type { LinkOpener, MdImageSource } from './markdown.js';
import { apiMd } from './markdown.js';

const render = (text: string, open: LinkOpener = vi.fn<LinkOpener>(), image?: MdImageSource): HTMLElement => {
  const host = document.createElement('div');
  for (const n of apiMd(text, open, image ? { image } : undefined)) if (n) host.append(n);
  return host;
};
const tags = (root: Element): string[] => [...root.querySelectorAll('*')].map((n) => n.tagName.toLowerCase());
const shape = (node: Element): unknown => ({
  tag: node.tagName.toLowerCase(),
  cls: node.getAttribute('class'),
  kids: [...node.childNodes].map((k) => (k instanceof Element ? shape(k) : k.textContent)),
});

describe('apiMd links', () => {
  it('hands an http(s) link to the opener it was given instead of navigating', () => {
    const open = vi.fn<LinkOpener>();
    const link = render('Read [the guide](https://example.test/guide).', open).querySelector('a');
    expect(link?.getAttribute('href')).toBe('https://example.test/guide');
    expect(link?.title).toBe('Opens https://example.test/guide in your browser');
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
    link?.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith('https://example.test/guide');
  });
  it('passes the opener down to links inside bold and italic text', () => {
    const open = vi.fn<LinkOpener>();
    const host = render('**see [bold](https://example.test/b)** and *[it](https://example.test/i)*', open);
    for (const a of host.querySelectorAll('a')) a.click();
    expect(open.mock.calls).toEqual([['https://example.test/b'], ['https://example.test/i']]);
  });
  it('shows an unsafe link as plain text', () => {
    const open = vi.fn<LinkOpener>();
    const host = render('[x](javascript:alert(1)) and [y](data:text/html,z)', open);
    expect(host.querySelector('a')).toBe(null);
    expect(host.textContent).toContain('x');
    expect(open).not.toHaveBeenCalled();
  });
  it('draws javascript, data, file and vtex links of every form as plain text', () => {
    const open = vi.fn<LinkOpener>();
    const host = render(
      [
        '[a](javascript:alert(1))',
        '[b](data:text/html,<script>alert(1)</script>)',
        '[c](file:///etc/passwd)',
        '<vtex:login>',
        '[d][r]',
        '[e](JaVaScRiPt:alert(1))',
        '[f](<javascript:alert(1)>)',
        '',
        '[r]: javascript:alert(1)',
      ].join(' '),
      open,
    );
    expect(host.querySelectorAll('a').length).toBe(0);
    expect(host.querySelectorAll('[href], [src], [onclick], [onerror]').length).toBe(0);
    expect(host.textContent).toContain('vtex:login');
  });
  it('never lets the page follow a link: middle click and modified clicks are stopped too', () => {
    const open = vi.fn<LinkOpener>();
    const link = render('<https://example.test/x>', open).querySelector('a');
    const middle = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
    link?.dispatchEvent(middle);
    const meta = new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true });
    link?.dispatchEvent(meta);
    expect(middle.defaultPrevented).toBe(true);
    expect(meta.defaultPrevented).toBe(true);
    expect(open.mock.calls).toEqual([['https://example.test/x']]);
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link?.getAttribute('target')).toBe(null);
  });
});

describe('apiMd raw HTML', () => {
  it('draws raw HTML as text and builds no element from it', () => {
    const host = render(
      '<script>window.hacked = 1</script>\n\n<img src=x onerror="window.hacked=1">\n\nInline <b onclick="x()">tag</b> and <iframe src="https://evil.test"></iframe>',
    );
    expect(tags(host)).toEqual(['p', 'p', 'p']);
    expect(host.textContent).toContain('<script>window.hacked = 1</script>');
    expect(host.textContent).toContain('<img src=x onerror="window.hacked=1">');
    expect(host.querySelector('script, img, iframe, b')).toBe(null);
  });
  it('keeps HTML inside code as text', () => {
    const host = render('`<b>x</b>`\n\n```html\n<script>alert(1)</script>\n```');
    expect(host.querySelector('script, b')).toBe(null);
    expect(host.querySelector('pre')?.textContent).toBe('<script>alert(1)</script>');
  });
});

describe('apiMd images', () => {
  it('draws a remote image as a link with its alt text and never loads it', () => {
    const open = vi.fn<LinkOpener>();
    const host = render('![The logo](https://remote.test/img.png) ![x](http://remote.test/a.gif)', open);
    expect(host.querySelector('img')).toBe(null);
    const links = [...host.querySelectorAll('a')];
    expect(links.map((a) => [a.textContent, a.getAttribute('href'), a.className])).toEqual([
      ['The logo', 'https://remote.test/img.png', 'mdimglink'],
      ['x', 'http://remote.test/a.gif', 'mdimglink'],
    ]);
    links[0]?.click();
    expect(open).toHaveBeenCalledWith('https://remote.test/img.png');
  });
  it('draws a local image as its alt text when no image source is given', () => {
    const host = render('![A diagram](docs/flow.png)');
    expect(host.querySelector('img')).toBe(null);
    expect(host.querySelector('.mdimgalt')?.textContent).toBe('A diagram');
  });
  it('shows a local image only through the source it was given, and only as a data URL of an image', () => {
    const image = vi.fn<MdImageSource>((src) =>
      src === 'ok.png' ? 'data:image/png;base64,AAAA' : src === 'bad.png' ? 'https://evil.test/x.png' : null,
    );
    const host = render(
      '![ok](ok.png) ![bad](bad.png) ![wait](wait.png) ![remote](https://r.test/a.png)',
      undefined,
      image,
    );
    expect([...host.querySelectorAll('img')].map((i) => [i.getAttribute('src'), i.alt])).toEqual([
      ['data:image/png;base64,AAAA', 'ok'],
    ]);
    expect([...host.querySelectorAll('.mdimgalt')].map((n) => n.textContent)).toEqual(['bad', 'wait']);
    expect(image.mock.calls).toEqual([['ok.png'], ['bad.png'], ['wait.png']]);
  });
  it('accepts a data URL of any image type from the source and nothing else', () => {
    const host = render('![s](s.svg)', undefined, () => 'data:image/svg+xml;base64,PHN2Zz4=');
    expect(host.querySelector('img')?.getAttribute('src')).toBe('data:image/svg+xml;base64,PHN2Zz4=');
    const html = render('![h](h.png)', undefined, () => 'data:text/html;base64,PHNjcmlwdD4=');
    expect(html.querySelector('img')).toBe(null);
  });
});

describe('apiMd GitHub-flavoured blocks', () => {
  it('draws headings with their level classes and strikethrough, breaks and bold italics', () => {
    const host = render('# One\n\nSub\n---\n\n~~old~~ ***both*** a  \nb');
    expect([...host.querySelectorAll('.h1, .h2')].map((h) => h.tagName + '.' + h.className)).toEqual([
      'H3.h1',
      'H4.h2',
    ]);
    expect(host.querySelector('del')?.textContent).toBe('old');
    expect(host.querySelector('b > i')?.textContent).toBe('both');
    expect(host.querySelector('p:last-child br')).not.toBe(null);
  });
  it('highlights a fenced block in its language with spans, and leaves an unknown language plain', () => {
    const host = render('```json\n{ "a": 1 }\n```\n\n```bash\necho <x>\n```');
    const [json, bash] = [...host.querySelectorAll('pre')];
    expect(json?.getAttribute('data-lang')).toBe('json');
    expect([...(json?.querySelectorAll('code span') ?? [])].map((s) => [s.className, s.textContent])).toEqual([
      ['tk', '"a"'],
      ['tp', ':'],
      ['tn', '1'],
    ]);
    expect(json?.textContent).toBe('{ "a": 1 }');
    expect(bash?.querySelectorAll('span').length).toBe(0);
    expect(bash?.textContent).toBe('echo <x>');
  });
  it('nests lists, keeps the start of a numbered list and draws tasks as disabled checkboxes', () => {
    const host = render('3. three\n   - [x] done\n   - [ ] todo\n4. four');
    const ol = host.querySelector('ol');
    expect(ol?.getAttribute('start')).toBe('3');
    const boxes = [...host.querySelectorAll<HTMLInputElement>('li.task input[type="checkbox"]')];
    expect(boxes.map((b) => [b.checked, b.disabled])).toEqual([
      [true, true],
      [false, true],
    ]);
    expect(host.querySelector('ol > li > ul.tasks')).not.toBe(null);
    expect(host.querySelector('li.task')?.textContent).toBe('done');
    expect(host.querySelector('ol > li p')).toBe(null);
  });
  it('keeps paragraphs inside the items of a loose list', () => {
    const host = render('- a\n\n- b');
    expect(host.querySelectorAll('ul.loose > li > p').length).toBe(2);
  });
  it('aligns table columns and keeps the table in its scrolling frame', () => {
    const host = render('| a | b | c |\n|:-|:-:|-:|\n| 1 | 2 | 3 |');
    expect(host.querySelector('.apimdtable > table')).not.toBe(null);
    expect([...host.querySelectorAll('th, td')].map((c) => c.className)).toEqual(['al', 'ac', 'ar', 'al', 'ac', 'ar']);
  });
  it('draws a GitHub alert with its kind and a label', () => {
    const host = render('> [!WARNING]\n> Mind the **gap**.');
    const quote = host.querySelector('blockquote');
    expect(quote?.className).toBe('warn alert');
    expect(quote?.querySelector('.mdalert')?.textContent).toBe('Warning');
    expect(quote?.querySelector('p:not(.mdalert) b')?.textContent).toBe('gap');
  });
  it('resolves reference links across the document', () => {
    const open = vi.fn<LinkOpener>();
    const host = render('See [the docs][d].\n\n[d]: https://a.test/docs', open);
    expect(host.querySelector('a')?.getAttribute('href')).toBe('https://a.test/docs');
    expect(tags(host)).toEqual(['p', 'a']);
  });
});

describe('apiMd keeps what it drew before for the API documentation', () => {
  it('draws the documentation of an endpoint with the same structure as before', () => {
    const host = render(
      'Retrieves the documents of a data entity.\r\n\r\n## Permissions\r\n\r\nAny user needs the [License Manager resources](https://help.vtex.com/resources) or gets a `403`.\r\n\r\n| **Product** | **Resource** |\r\n| --- | --- |\r\n| Dynamic Storage | **Read only documents** |\r\n\r\n> ❗ Never share *your* keys, see [this](javascript:alert(1)).\r\n\r\n- one\r\n- two',
    );
    expect([...host.children].map((n) => n.tagName.toLowerCase() + (n.className ? '.' + n.className : ''))).toEqual([
      'p',
      'h4.h2',
      'p',
      'div.apimdtable',
      'blockquote.danger',
      'ul',
    ]);
    expect(shape(host.children[3] ?? host)).toEqual({
      tag: 'div',
      cls: 'apimdtable',
      kids: [
        {
          tag: 'table',
          cls: null,
          kids: [
            {
              tag: 'thead',
              cls: null,
              kids: [
                {
                  tag: 'tr',
                  cls: null,
                  kids: [
                    { tag: 'th', cls: null, kids: [{ tag: 'b', cls: null, kids: ['Product'] }] },
                    { tag: 'th', cls: null, kids: [{ tag: 'b', cls: null, kids: ['Resource'] }] },
                  ],
                },
              ],
            },
            {
              tag: 'tbody',
              cls: null,
              kids: [
                {
                  tag: 'tr',
                  cls: null,
                  kids: [
                    { tag: 'td', cls: null, kids: ['Dynamic Storage'] },
                    { tag: 'td', cls: null, kids: [{ tag: 'b', cls: null, kids: ['Read only documents'] }] },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    expect(host.querySelector('blockquote')?.textContent).toBe('Never share your keys, see this).');
    expect(shape(host.children[5] ?? host)).toEqual({
      tag: 'ul',
      cls: null,
      kids: [
        { tag: 'li', cls: null, kids: ['one'] },
        { tag: 'li', cls: null, kids: ['two'] },
      ],
    });
    expect(host.querySelector('p code')?.textContent).toBe('403');
  });
});

describe('apiMd colours only what it can colour quickly', () => {
  const fence = (body: string): string => '```json\n' + body + '\n```';
  const plainCode = (pre: Element | undefined): boolean =>
    pre?.querySelectorAll('span').length === 0 && pre.querySelector('code')?.childNodes.length === 1;
  it('draws a huge fenced block as plain text, all of it', () => {
    const body = Array.from({ length: 6000 }, () => '{ "a": 1 }').join('\n');
    const pre = render(fence(body)).querySelector('pre') ?? undefined;
    expect(plainCode(pre)).toBe(true);
    expect(pre?.textContent).toBe(body);
  });
  it('draws a fenced block with a very long line as plain text', () => {
    const body = '{ "a": "' + 'x'.repeat(3000) + '" }';
    const pre = render(fence(body)).querySelector('pre') ?? undefined;
    expect(plainCode(pre)).toBe(true);
    expect(pre?.textContent).toBe(body);
  });
  it('stops colouring once a document has coloured enough code, and still shows every block', () => {
    const body = Array.from({ length: 4000 }, () => '{ "a": 1 }').join('\n');
    const pres = [...render(Array.from({ length: 8 }, () => fence(body)).join('\n\n')).querySelectorAll('pre')];
    expect(pres.length).toBe(8);
    expect(pres.map((p) => p.querySelectorAll('span').length > 0)).toEqual([
      true,
      true,
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(pres.every((p) => p.textContent === body)).toBe(true);
  });
});
