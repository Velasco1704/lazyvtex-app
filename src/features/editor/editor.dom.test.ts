import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setMenuRenderer } from '../../app/menu.js';
import { dismissModal, setModalRenderer } from '../../app/modal.js';
import { setRender } from '../../app/scheduler.js';
import { fakeEnv, fakeProject, resetState } from '../../app/shell/fake-state.js';
import type { Env, MenuItem } from '../../app/state.js';
import { S, rt } from '../../app/state.js';
import { setDesktop } from '../../platform/desktop.js';
import { fakeDesktop } from '../../platform/fake-desktop.js';
import { fill } from '../../ui/dom.js';
import { onToast } from '../../ui/toast.js';
import { forgetSurface } from './engine/index.js';
import {
  closeActive,
  closeTabsModal,
  editorProbe,
  openFile,
  paneEditor,
  saveActive,
  setEditorPrefs,
  stepTab,
  syncActive,
  togglePreview,
} from './index.js';

const m = vi.hoisted(() => ({
  gitStale: vi.fn(),
  openFinder: vi.fn(),
  reveal: vi.fn(),
  copyText: vi.fn(),
  openPath: vi.fn(() => Promise.resolve()),
  openExternal: vi.fn(() => Promise.resolve()),
  saveConfig: vi.fn(),
}));
vi.mock('../git/index.js', () => ({
  gitStale: m.gitStale,
  openFinder: m.openFinder,
  fileIcon: (name: string) => document.createTextNode(name.slice(0, 0)),
}));
vi.mock('../../app/reveal.js', () => ({ reveal: m.reveal }));
vi.mock('../../app/config.js', () => ({ saveConfig: m.saveConfig }));
vi.mock('../../ui/clipboard.js', () => ({ copyText: m.copyText }));

const ROOT = '/Users/me/apps/theme';
const HEADER = ROOT + '/store/blocks/header.jsonc',
  MANIFEST = ROOT + '/manifest.json',
  TOTAL = ROOT + '/react/Total.tsx';
const env: Env = fakeEnv('main', { folder: '/Users/me/apps' });
let disk: Record<string, string> = {};
let sizes: Record<string, number> = {};
let links: Record<string, string> = {};
let gates: Record<string, Promise<void>> = {};
let reads: [path: string, encoding: string][] = [];
let writes: [path: string, text: string | Uint8Array, encoding: string | undefined][] = [];
let pane: HTMLElement, over: HTMLElement;

const draw = (): void => fill(pane, paneEditor(env));
const find = <E extends Element = HTMLElement>(selector: string, root: ParentNode = pane): E => {
  const node = root.querySelector<E>(selector);
  if (!node) throw new Error('Nothing matches ' + selector);
  return node;
};
const all = (selector: string, root: ParentNode = pane): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>(selector),
];
const button = (label: string, root: ParentNode = pane): HTMLButtonElement => {
  const found = [...root.querySelectorAll('button')].find((b) => b.textContent === label);
  if (!found) throw new Error('No button ' + label);
  return found;
};
const area = (): HTMLTextAreaElement => find<HTMLTextAreaElement>('.edhost textarea');
const type = (text: string): void => {
  area().value = text;
  area().dispatchEvent(new Event('input'));
  draw();
};
const tabNames = (): (string | null)[] => all('.edtab .ednm').map((n) => n.textContent);
const tab = (name: string): HTMLElement => {
  const found = all('.edtab').find((t) => t.querySelector('.ednm')?.textContent === name);
  if (!found) throw new Error('No tab ' + name);
  return found;
};
const open = async (path: string, preview = false): Promise<void> => {
  await openFile(env, ROOT, path, { preview });
  draw();
};
const menuLabels = (): (string | undefined)[] =>
  (S.menu?.items ?? []).filter((it): it is MenuItem => !!it && !it.sep).map((it) => String(it.label));
const pick = (label: string): void => {
  const item = (S.menu?.items ?? []).find((it): it is MenuItem => !!it && it.label === label);
  if (!item || !item.onclick) throw new Error('No menu entry ' + label);
  item.onclick();
  draw();
};
const click = (node: Element, detail = 1): void => {
  node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }));
  draw();
};

beforeEach(() => {
  resetState([env]);
  forgetSurface();
  disk = {
    [HEADER]: '{\n  "header": {}\n}\n',
    [MANIFEST]: '{ "name": "theme" }\n',
    [TOTAL]: 'export const Total = () => null\n',
    [ROOT + '/store/blocks/pdp/header.jsonc']: '{}\n',
  };
  writes = [];
  sizes = {};
  links = {};
  gates = {};
  reads = [];
  for (const fn of Object.values(m)) fn.mockClear();
  document.body.innerHTML = '<div id="pane"></div><div id="over"></div>';
  pane = find('#pane', document);
  over = find('#over', document);
  setRender(draw);
  S.toast = null;
  onToast((shown) => (S.toast = shown));
  setMenuRenderer(() => {});
  setModalRenderer(() => over.replaceChildren(S.modal && S.modal.type === 'closeTabs' ? closeTabsModal(S.modal) : ''));
  setDesktop(
    fakeDesktop({
      fs: {
        ...fakeDesktop().fs,
        stat: (path) => {
          const text = disk[path];
          return text === undefined
            ? Promise.reject(new Error('ENOENT'))
            : Promise.resolve({ isFile: true, isDirectory: false, size: sizes[path] ?? text.length });
        },
        readFile: (path, encoding) => {
          reads.push([path, encoding]);
          const text = disk[path],
            gate = gates[path];
          if (gate && text !== undefined) return gate.then(() => text);
          return text === undefined ? Promise.reject(new Error('ENOENT')) : Promise.resolve(text);
        },
        exists: (path) => Promise.resolve(path in disk),
        realpath: (path) => Promise.resolve(links[path] ?? path),
        writeFile: (path, data, encoding) => {
          writes.push([path, data, encoding]);
          if (typeof data === 'string') disk[path] = data;
          return Promise.resolve();
        },
      },
      shell: { ...fakeDesktop().shell, openPath: m.openPath, openExternal: m.openExternal },
    }),
  );
});
afterEach(() => {
  onToast(null);
  setDesktop(null);
});

describe('with no file open', () => {
  it('says so and offers the finder and the files of the selected app', () => {
    rt(env).projects = [fakeProject(ROOT, 'theme')];
    rt(env).selProject = ROOT;
    draw();
    expect(find('.edempty h2').textContent).toBe('No file is open');
    click(button('Go to a file…⌘P'));
    expect(m.openFinder).toHaveBeenCalledTimes(1);
    click(button('Browse the files of theme'));
    expect(S.tab).toBe('git');
    expect(rt(env).gitView).toBe('files');
  });
});

describe('the preferences of the editor', () => {
  it('apply to the open editor at once and are saved', async () => {
    await open('manifest.json');
    const host = find('.edhost');
    expect([host.classList.contains('wrap'), host.style.getPropertyValue('--edfont')]).toEqual([false, '12.5px']);
    setEditorPrefs({ wordWrap: true, fontSize: 15 });
    expect(find('.edhost')).toBe(host);
    expect(host.classList.contains('wrap')).toBe(true);
    expect([host.style.getPropertyValue('--edfont'), host.style.getPropertyValue('--edline')]).toEqual([
      '15px',
      '23px',
    ]);
    expect(S.config.editor).toEqual({ fontSize: 15, wordWrap: true, minimap: true, lineNumbers: true });
    expect(m.saveConfig).toHaveBeenCalledTimes(1);
  });
  it('apply to an editor that starts later, and what is not valid falls back to the default', async () => {
    S.config.editor = { fontSize: 400, wordWrap: true };
    await open('manifest.json');
    const host = find('.edhost');
    expect([host.classList.contains('wrap'), host.style.getPropertyValue('--edfont')]).toEqual([true, '21.5px']);
  });
});

describe('opening a file', () => {
  it('opens it as a tab of the Editor section and remembers it as recent', async () => {
    await open('store/blocks/header.jsonc');
    expect(S.tab).toBe('editor');
    expect(S.modal).toBe(null);
    expect(tabNames()).toEqual(['header.jsonc']);
    expect(tab('header.jsonc').getAttribute('aria-selected')).toBe('true');
    expect(area().value).toBe('{\n  "header": {}\n}\n');
    expect(area().getAttribute('aria-label')).toBe('Contents of header.jsonc');
    expect(find('.edhead code').textContent).toBe('store/blocks/header.jsonc');
    expect(button('Save⌘S').disabled).toBe(true);
    expect(rt(env).recentFiles).toStrictEqual([HEADER]);
    expect(editorProbe.surface()).toBe('plain');
  });
  it('selects the tab of a file that is already open instead of opening it twice', async () => {
    await open('store/blocks/header.jsonc');
    await open('manifest.json');
    await open('store/blocks/header.jsonc');
    expect(tabNames()).toEqual(['header.jsonc', 'manifest.json']);
    expect(tab('header.jsonc').getAttribute('aria-selected')).toBe('true');
    expect(rt(env).recentFiles).toStrictEqual([HEADER, MANIFEST]);
  });
  it('says why when the file cannot be read', async () => {
    await open('missing.ts');
    expect(S.toast).toStrictEqual({ text: 'Could not open missing.ts', err: true });
    expect(tabNames()).toEqual([]);
  });
  it('adds the folder to tabs that share a name', async () => {
    await open('store/blocks/header.jsonc');
    await open('store/blocks/pdp/header.jsonc');
    expect(all('.edtab').map((t) => t.querySelector('.edhint')?.textContent)).toEqual([
      'store/blocks',
      'store/blocks/pdp',
    ]);
  });
});

describe('a preview tab', () => {
  it('shows its name in italics and gives its place to the next file opened', async () => {
    await open('manifest.json', true);
    expect(tab('manifest.json').classList.contains('edpreview')).toBe(true);
    await open('react/Total.tsx', true);
    expect(tabNames()).toEqual(['Total.tsx']);
    expect(tab('Total.tsx').classList.contains('edpreview')).toBe(true);
  });
  it('stays once it is edited', async () => {
    await open('manifest.json', true);
    type('{ "name": "store" }\n');
    expect(tab('manifest.json').classList.contains('edpreview')).toBe(false);
    await open('react/Total.tsx', true);
    expect(tabNames()).toEqual(['manifest.json', 'Total.tsx']);
  });
  it('stays after a double click on its tab', async () => {
    await open('manifest.json', true);
    click(tab('manifest.json'), 2);
    expect(tab('manifest.json').classList.contains('edpreview')).toBe(false);
  });
  it('stays when the same file is opened to edit', async () => {
    await open('manifest.json', true);
    await open('manifest.json');
    expect(tab('manifest.json').classList.contains('edpreview')).toBe(false);
  });
});

describe('the tabs', () => {
  beforeEach(async () => {
    await open('store/blocks/header.jsonc');
    await open('manifest.json');
    await open('react/Total.tsx');
  });
  it('keep the text, the selection and the scroll of each file', () => {
    type('edited\n');
    area().setSelectionRange(2, 4);
    click(tab('manifest.json'));
    expect(area().value).toBe('{ "name": "theme" }\n');
    click(tab('Total.tsx'));
    expect(area().value).toBe('edited\n');
    expect([area().selectionStart, area().selectionEnd]).toEqual([2, 4]);
  });
  it('have a plus after the last one that goes to the files of the selected app', () => {
    const add = find<HTMLButtonElement>('.edstrip > .edadd');
    expect(find('.edstrip').lastElementChild).toBe(add);
    expect(add.previousElementSibling).toBe(find('.edtabs'));
    expect([add.getAttribute('aria-label'), add.title]).toEqual(['Browse the files', 'Browse the files']);
    expect(all('.edtabs > *').every((node) => node.classList.contains('edtab'))).toBe(true);
    rt(env).projects = [fakeProject(ROOT, 'theme')];
    rt(env).selProject = ROOT;
    draw();
    expect(find('.edstrip > .edadd')).toBe(add);
    expect([add.getAttribute('aria-label'), add.title]).toEqual([
      'Browse the files of theme',
      'Browse the files of theme',
    ]);
    click(add);
    expect([S.tab, rt(env).gitView]).toEqual(['git', 'files']);
    expect(m.openFinder).not.toHaveBeenCalled();
    expect(tabNames()).toEqual(['header.jsonc', 'manifest.json', 'Total.tsx']);
  });
  it('show a dot instead of the close button while a file has changes', () => {
    expect(tab('Total.tsx').classList.contains('dirty')).toBe(false);
    type('edited\n');
    expect(tab('Total.tsx').classList.contains('dirty')).toBe(true);
    expect(find('.edx', tab('Total.tsx')).getAttribute('aria-label')).toBe(
      'Close Total.tsx, which has unsaved changes',
    );
    expect(find('.edx', tab('manifest.json')).getAttribute('aria-label')).toBe('Close manifest.json');
  });
  it('go to the next and the previous one and wrap around', () => {
    stepTab(env, 1);
    draw();
    expect(tab('header.jsonc').getAttribute('aria-selected')).toBe('true');
    stepTab(env, -1);
    draw();
    expect(tab('Total.tsx').getAttribute('aria-selected')).toBe('true');
  });
  it('close from their button and from a middle click, and select the neighbour', () => {
    click(find('.edx', tab('Total.tsx')));
    expect(tabNames()).toEqual(['header.jsonc', 'manifest.json']);
    expect(tab('manifest.json').getAttribute('aria-selected')).toBe('true');
    tab('header.jsonc').dispatchEvent(new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    draw();
    expect(tabNames()).toEqual(['manifest.json']);
  });
  it('have a context menu to close them, copy their path and show them in Finder', () => {
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 60 });
    tab('manifest.json').dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(S.menu?.x).toBe(40);
    expect(menuLabels()).toEqual([
      'Close',
      'Close others',
      'Close to the right',
      'Close all',
      'Copy path',
      'Copy relative path',
      'Show in Finder',
    ]);
    pick('Copy path');
    expect(m.copyText).toHaveBeenLastCalledWith(MANIFEST, 'Path copied');
    pick('Copy relative path');
    expect(m.copyText).toHaveBeenLastCalledWith('manifest.json', 'Path copied');
    pick('Show in Finder');
    expect(m.reveal).toHaveBeenCalledWith(MANIFEST);
    pick('Close to the right');
    expect(tabNames()).toEqual(['header.jsonc', 'manifest.json']);
    pick('Close others');
    expect(tabNames()).toEqual(['manifest.json']);
    pick('Close all');
    expect(tabNames()).toEqual([]);
    expect(find('.edempty h2').textContent).toBe('No file is open');
  });
  it('belong to their environment', async () => {
    const other = fakeEnv('other');
    S.config.envs.push(other);
    await openFile(other, ROOT, 'manifest.json');
    fill(pane, paneEditor(other));
    expect(tabNames()).toEqual(['manifest.json']);
    draw();
    expect(tabNames()).toEqual(['header.jsonc', 'manifest.json', 'Total.tsx']);
  });
});

describe('saving', () => {
  beforeEach(() => open('react/Total.tsx'));
  it('writes the text, forgets the git glance and clears the dot', async () => {
    type('export const Total = () => 1\n');
    rt(env).git = { [ROOT]: { ok: true, at: 1, loading: false } };
    click(button('Save⌘S'));
    await vi.waitFor(() => expect(writes).toStrictEqual([[TOTAL, 'export const Total = () => 1\n', 'utf8']]));
    draw();
    expect(tab('Total.tsx').classList.contains('dirty')).toBe(false);
    expect(button('Save⌘S').disabled).toBe(true);
    expect(rt(env).git).toStrictEqual({});
    expect(m.gitStale).toHaveBeenCalledWith(env);
    expect(S.toast).toStrictEqual({ text: 'Saved Total.tsx', err: false });
  });
  it('saves the selected tab from the shortcut', async () => {
    type('one\n');
    saveActive(env);
    await vi.waitFor(() => expect(writes.length).toBe(1));
  });
  it('writes nothing when nothing changed', async () => {
    saveActive(env);
    await Promise.resolve();
    expect(writes).toStrictEqual([]);
  });
  it('keeps the line endings of the file', async () => {
    disk[ROOT + '/win.txt'] = 'one\r\ntwo\r\n';
    await open('win.txt');
    expect(find('.edstat').textContent).toContain('CRLF');
    type('one\ntwo\nthree\n');
    saveActive(env);
    await vi.waitFor(() => expect(writes).toStrictEqual([[ROOT + '/win.txt', 'one\r\ntwo\r\nthree\r\n', 'utf8']]));
  });
  it('says so when the write fails', async () => {
    type('one\n');
    setDesktop(fakeDesktop({ fs: { ...fakeDesktop().fs, readFile: () => Promise.resolve(disk[TOTAL] ?? '') } }));
    saveActive(env);
    await vi.waitFor(() => expect(S.toast?.text).toBe('Could not save: The fake desktop has no fs.writeFile'));
    draw();
    expect(tab('Total.tsx').classList.contains('dirty')).toBe(true);
  });
});

describe('a file that changed on disk', () => {
  beforeEach(() => open('react/Total.tsx'));
  it('loads the new text by itself when the tab has no changes', async () => {
    disk[TOTAL] = 'theirs\n';
    await syncActive(env);
    draw();
    expect(area().value).toBe('theirs\n');
    expect(pane.querySelector('.edbar')).toBe(null);
    expect(tab('Total.tsx').classList.contains('dirty')).toBe(false);
  });
  it('shows a bar with three ways out when the tab has changes', async () => {
    type('mine\n');
    disk[TOTAL] = 'theirs\n';
    await syncActive(env);
    draw();
    expect(find('.edbar').textContent).toContain('This file changed on disk.');
    expect(all('.edbar button').map((b) => b.textContent)).toEqual(['Load the new one', 'Overwrite it', 'Keep mine']);
    expect(area().value).toBe('mine\n');
  });
  it('does not overwrite it on save until the user says so', async () => {
    type('mine\n');
    disk[TOTAL] = 'theirs\n';
    click(button('Save⌘S'));
    await vi.waitFor(() => {
      draw();
      expect(pane.querySelector('.edbar')).not.toBe(null);
    });
    expect(writes).toStrictEqual([]);
    click(button('Overwrite it'));
    await vi.waitFor(() => expect(writes).toStrictEqual([[TOTAL, 'mine\n', 'utf8']]));
    draw();
    expect(pane.querySelector('.edbar')).toBe(null);
  });
  it('can load the version on disk instead', async () => {
    type('mine\n');
    disk[TOTAL] = 'theirs\n';
    await syncActive(env);
    draw();
    click(button('Load the new one'));
    expect(area().value).toBe('theirs\n');
    expect(tab('Total.tsx').classList.contains('dirty')).toBe(false);
    expect(pane.querySelector('.edbar')).toBe(null);
    expect(writes).toStrictEqual([]);
  });
  it('can keep the text of the tab and stop asking', async () => {
    type('mine\n');
    disk[TOTAL] = 'theirs\n';
    await syncActive(env);
    draw();
    click(button('Keep mine'));
    expect(pane.querySelector('.edbar')).toBe(null);
    expect(area().value).toBe('mine\n');
    await syncActive(env);
    draw();
    expect(pane.querySelector('.edbar')).toBe(null);
    saveActive(env);
    await vi.waitFor(() => expect(writes).toStrictEqual([[TOTAL, 'mine\n', 'utf8']]));
  });
  it('keeps the tab of a deleted file, with its name struck through', async () => {
    delete disk[TOTAL];
    await syncActive(env);
    draw();
    expect(tab('Total.tsx').classList.contains('deleted')).toBe(true);
    expect(area().value).toBe('export const Total = () => null\n');
    expect(find('.edhead .ednote').textContent).toBe('Deleted from disk');
    click(button('Save⌘S'));
    await vi.waitFor(() => expect(writes.length).toBe(1));
    draw();
    expect(tab('Total.tsx').classList.contains('deleted')).toBe(false);
  });
});

describe('closing a tab with changes', () => {
  beforeEach(async () => {
    await open('manifest.json');
    await open('react/Total.tsx');
    type('draft\n');
  });
  const dialog = (): HTMLElement => find('[role="dialog"]', over);
  it('asks first, and Cancel keeps it', async () => {
    closeActive(env);
    expect(dialog().getAttribute('aria-label')).toBe('Unsaved changes');
    expect(find('h2', dialog()).textContent).toBe('Save the changes to Total.tsx?');
    expect(all('button', dialog()).map((b) => b.textContent)).toEqual(['Cancel', "Don't save", 'Save']);
    button('Cancel', dialog()).click();
    draw();
    expect(S.modal).toBe(null);
    expect(tabNames()).toEqual(['manifest.json', 'Total.tsx']);
    expect(area().value).toBe('draft\n');
    await Promise.resolve();
    expect(document.activeElement).toBe(area());
  });
  it('gives the focus back to the file when the dialog is dismissed', async () => {
    closeActive(env);
    area().blur();
    dismissModal();
    draw();
    await Promise.resolve();
    expect(S.modal).toBe(null);
    expect(document.activeElement).toBe(area());
  });
  it("closes without writing on Don't save", () => {
    closeActive(env);
    button("Don't save", dialog()).click();
    draw();
    expect(S.modal).toBe(null);
    expect(tabNames()).toEqual(['manifest.json']);
    expect(writes).toStrictEqual([]);
  });
  it('writes and then closes on Save', async () => {
    closeActive(env);
    button('Save', dialog()).click();
    await vi.waitFor(() => {
      draw();
      expect(tabNames()).toEqual(['manifest.json']);
    });
    expect(writes).toStrictEqual([[TOTAL, 'draft\n', 'utf8']]);
    expect(S.modal).toBe(null);
  });
  it('keeps the tab when the save could not be done', async () => {
    disk[TOTAL] = 'theirs\n';
    closeActive(env);
    button('Save', dialog()).click();
    await vi.waitFor(() => {
      draw();
      expect(pane.querySelector('.edbar')).not.toBe(null);
    });
    expect(S.modal).toBe(null);
    expect(tabNames()).toEqual(['manifest.json', 'Total.tsx']);
    expect(writes).toStrictEqual([]);
  });
  it('names every file with changes when several tabs close', () => {
    click(tab('manifest.json'));
    type('{}\n');
    tab('manifest.json').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    pick('Close all');
    expect(find('h2', dialog()).textContent).toBe('Save the changes to 2 files?');
    expect(all('li', dialog()).map((li) => li.textContent)).toEqual(['manifest.json', 'react/Total.tsx']);
  });
  it('closes a tab with no changes straight away', () => {
    click(find('.edx', tab('manifest.json')));
    expect(S.modal).toBe(null);
    expect(tabNames()).toEqual(['Total.tsx']);
  });
});

describe('the status bar', () => {
  it('shows the position, the indentation, the line endings, the encoding and the language', async () => {
    await open('store/blocks/header.jsonc');
    expect(all('.edstat > *').map((n) => n.textContent)).toEqual([
      'Ln 1, Col 1',
      'Spaces: 2',
      'LF',
      'UTF-8',
      'JSON with Comments',
    ]);
    area().setSelectionRange(5, 5);
    area().dispatchEvent(new Event('keyup'));
    expect(find('.edstat').textContent).toContain('Ln 2, Col 4');
  });
  it('changes the language of the tab from a menu', async () => {
    await open('react/Total.tsx');
    click(button('TypeScript'));
    expect(menuLabels()).toContain('Plain Text');
    pick('Plain Text');
    expect(find('.edstat button').textContent).toBe('Plain Text');
    await open('manifest.json');
    expect(find('.edstat button').textContent).toBe('JSON');
  });
});

describe('an image', () => {
  const LOGO = ROOT + '/assets/logo.png';
  const image = (): HTMLImageElement => find<HTMLImageElement>('.edviewer img');
  const loaded = (width: number, height: number): void => {
    Object.defineProperty(image(), 'naturalWidth', { value: width, configurable: true });
    Object.defineProperty(image(), 'naturalHeight', { value: height, configurable: true });
    image().dispatchEvent(new Event('load'));
    draw();
  };
  const status = (): (string | null)[] => all('.edstat > *').map((n) => n.textContent);
  beforeEach(async () => {
    disk[LOGO] = 'iVBORw0KGgo=';
    sizes[LOGO] = 2048;
    await open('assets/logo.png');
  });
  it('opens in a viewer, fitted, read as bytes and never as text', () => {
    expect(tabNames()).toEqual(['logo.png']);
    expect(image().getAttribute('src')).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(image().getAttribute('alt')).toBe('logo.png');
    expect(find('.edviewer').classList.contains('fit')).toBe(true);
    expect(reads).toEqual([[LOGO, 'base64']]);
    expect(editorProbe.surface()).toBe(null);
    expect(pane.querySelector('.edhost')).toBe(null);
    expect([...pane.querySelectorAll('.edhead button')].some((b) => b.textContent?.startsWith('Save'))).toBe(false);
  });
  it('shows its size in pixels and in bytes in the status bar', () => {
    expect(status()).toEqual(['2 KB', 'Fit', 'PNG']);
    loaded(640, 480);
    expect(status()).toEqual(['640 × 480', '2 KB', 'Fit', 'PNG']);
  });
  it('goes to its real size and back with a click on it or with the buttons', () => {
    loaded(640, 480);
    click(image());
    expect(find('.edviewer').classList.contains('fit')).toBe(false);
    expect(image().style.width).toBe('640px');
    expect(status()).toContain('100%');
    click(image());
    expect(find('.edviewer').classList.contains('fit')).toBe(true);
    expect(image().style.width).toBe('');
    click(find('.edhead button[aria-label="Real size"]'));
    expect(image().style.width).toBe('640px');
    click(find('.edhead button[aria-label="Fit to the window"]'));
    expect(status()).toContain('Fit');
  });
  it('zooms in and out in steps', () => {
    loaded(640, 480);
    click(find('.edhead button[aria-label="Real size"]'));
    click(find('.edhead button[aria-label="Zoom in"]'));
    expect(image().style.width).toBe('960px');
    expect(status()).toContain('150%');
    click(find('.edhead button[aria-label="Zoom out"]'));
    click(find('.edhead button[aria-label="Zoom out"]'));
    expect(image().style.width).toBe('480px');
    expect(status()).toContain('75%');
  });
  it('keeps the same image element across renders', () => {
    const before = image();
    draw();
    draw();
    expect(image()).toBe(before);
  });
  it('is not loaded over 20 MB', async () => {
    disk[ROOT + '/assets/huge.png'] = 'AAAA';
    sizes[ROOT + '/assets/huge.png'] = 21 * 1024 * 1024;
    reads = [];
    await open('assets/huge.png');
    expect(reads).toEqual([]);
    expect(find('.edcard h2').textContent).toBe('Image');
    expect(find('.edcard .edwhy').textContent).toBe('It is 21.0 MB, and images over 20 MB are not loaded.');
  });
});

describe('an SVG', () => {
  const ICON = ROOT + '/icons/cart.svg';
  const SOURCE = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"/></svg>\n';
  beforeEach(async () => {
    disk[ICON] = SOURCE;
    await open('icons/cart.svg');
  });
  it('opens in the viewer and has a switch to its source', () => {
    expect(find<HTMLImageElement>('.edviewer img').getAttribute('src')).toBe(
      'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(SOURCE),
    );
    expect(all('.edhead .seg button').map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['Image', 'true'],
      ['Source', 'false'],
    ]);
    click(button('Source'));
    expect(area().value).toBe(SOURCE);
    expect(pane.querySelector('.edviewer')).toBe(null);
    expect(find('.edstat').textContent).toContain('XML');
  });
  it('draws what the source says after an edit, and saves it', async () => {
    click(button('Source'));
    type('<svg xmlns="http://www.w3.org/2000/svg"/>\n');
    click(button('Image'));
    expect(find<HTMLImageElement>('.edviewer img').getAttribute('src')).toBe(
      'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"/>\n'),
    );
    click(button('Save⌘S'));
    await vi.waitFor(() =>
      expect(writes).toStrictEqual([[ICON, '<svg xmlns="http://www.w3.org/2000/svg"/>\n', 'utf8']]),
    );
  });
});

describe('a Markdown file', () => {
  beforeEach(async () => {
    disk[ROOT + '/README.md'] = '# Theme\n\nThe **store** theme. See [the docs](https://developers.vtex.com).\n';
    await open('README.md');
  });
  it('opens as source and has a switch to a preview', () => {
    expect(area().value).toContain('# Theme');
    expect(all('.edhead .seg button').map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['Source', 'true'],
      ['Preview', 'false'],
    ]);
    click(button('Preview'));
    expect(pane.querySelector('.edhost')).toBe(null);
    expect(find('.edmd .h1').textContent).toBe('Theme');
    expect(find('.edmd b').textContent).toBe('store');
    click(button('Source'));
    expect(area().value).toContain('# Theme');
  });
  it('previews the text of the tab, saved or not, and opens links outside', () => {
    type('## Changed\n\n[site](https://vtex.com)\n');
    click(button('Preview'));
    expect(find('.edmd .h2').textContent).toBe('Changed');
    find<HTMLAnchorElement>('.edmd a').click();
    expect(m.openExternal).toHaveBeenCalledWith('https://vtex.com');
  });
  it('keeps the preview element while the text does not change, so its scroll stays', () => {
    click(button('Preview'));
    const before = find('.edmd');
    draw();
    expect(find('.edmd')).toBe(before);
  });
  it('labels both views of the switch with an icon and names the shortcut', () => {
    expect(
      all('.edhead .seg.edview button').map((b) => [
        b.textContent,
        !!b.querySelector('svg'),
        b.getAttribute('data-tip'),
      ]),
    ).toEqual([
      ['Source', true, 'Edit the Markdown source · ⇧⌘V'],
      ['Preview', true, 'See it rendered · ⇧⌘V'],
    ]);
  });
  it('toggles the preview of the active Markdown tab, and of no other kind of tab', async () => {
    expect(togglePreview(env)).toBe(true);
    draw();
    expect(find('.edmd .h1').textContent).toBe('Theme');
    expect(all('.edhead .seg button').map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    expect(togglePreview(env)).toBe(true);
    draw();
    expect(area().value).toContain('# Theme');
    await open('manifest.json');
    expect(togglePreview(env)).toBe(false);
    draw();
    expect(pane.querySelector('.edmd')).toBe(null);
    expect(area().value).toContain('"name"');
  });
  it('gives the preview a scroll key and brings its scroll back after a visit to the source', async () => {
    click(button('Preview'));
    const wrap = find('.edmdwrap');
    expect(wrap.getAttribute('data-scroll')).toMatch(/^edmd:ed\d+$/);
    wrap.scrollTop = 120;
    wrap.dispatchEvent(new Event('scroll'));
    click(button('Source'));
    click(button('Preview'));
    await Promise.resolve();
    expect(find('.edmdwrap').scrollTop).toBe(120);
  });
});

describe('images in a Markdown preview', () => {
  const base64Reads = (): string[] => reads.filter(([, enc]) => enc === 'base64').map(([path]) => path);
  beforeEach(async () => {
    disk[ROOT + '/docs/README.md'] =
      '![shot](img/shot.png) ![up](../../secret.png) ![abs](/etc/x.png) ![link](link.png) ![remote](https://r.test/a.png)\n';
    disk[ROOT + '/docs/img/shot.png'] = 'AAAA';
    disk[ROOT + '/docs/link.png'] = 'BBBB';
    disk['/Users/me/secret.png'] = 'CCCC';
    links[ROOT + '/docs/link.png'] = '/Users/me/.ssh/key.png';
    await open('docs/README.md');
    click(button('Preview'));
  });
  it('shows an image of the project read through the bridge as a data URL', async () => {
    await vi.waitFor(() => {
      draw();
      expect(all('.edmd img').map((i) => [i.getAttribute('src'), i.getAttribute('alt')])).toEqual([
        ['data:image/png;base64,AAAA', 'shot'],
      ]);
    });
  });
  it('never reads an image outside the project, by a climbing path, an absolute path or a link', async () => {
    await vi.waitFor(() => {
      draw();
      expect(all('.edmd img').length).toBe(1);
    });
    await new Promise((r) => setTimeout(r, 0));
    draw();
    expect(base64Reads()).toEqual([ROOT + '/docs/img/shot.png']);
    expect(all('.edmd .mdimgalt').map((n) => n.textContent)).toEqual(['up', 'abs', 'link']);
  });
  it('reads at most 64 images of one file and draws the rest as their alt text', async () => {
    const names = Array.from({ length: 70 }, (_, n) => 'many/p' + n + '.png');
    for (const name of names) disk[ROOT + '/' + name] = 'AAAA';
    disk[ROOT + '/many.md'] = names.map((name, n) => '![i' + n + '](' + name + ')').join('\n\n') + '\n';
    reads = [];
    await open('many.md');
    click(button('Preview'));
    await vi.waitFor(() => {
      draw();
      expect(all('.edmd img').length).toBe(64);
    });
    await new Promise((r) => setTimeout(r, 0));
    draw();
    expect(base64Reads().length).toBe(64);
    expect(all('.edmd .mdimgalt').length).toBe(6);
  });
  const gated = (path: string): (() => void) => {
    let release = (): void => {};
    gates[path] = new Promise<void>((done) => (release = done));
    return release;
  };
  const settle = async (): Promise<void> => {
    for (let n = 0; n < 5; n++) await new Promise((r) => setTimeout(r, 0));
    draw();
  };
  it('draws the preview again once when all its images have loaded, not once per image', async () => {
    const names = Array.from({ length: 5 }, (_, n) => 'shots/s' + n + '.png');
    const releases = names.map((name) => {
      disk[ROOT + '/' + name] = 'AAAA';
      return gated(ROOT + '/' + name);
    });
    disk[ROOT + '/shots.md'] = names.map((name, n) => '![s' + n + '](' + name + ')').join('\n\n') + '\n';
    await open('shots.md');
    click(button('Preview'));
    await settle();
    const first = find('.edmd');
    for (const release of releases.slice(0, -1)) {
      release();
      await settle();
      expect(find('.edmd')).toBe(first);
    }
    releases.at(-1)?.();
    await settle();
    expect(find('.edmd')).not.toBe(first);
    expect(all('.edmd img').length).toBe(5);
  });
  it('draws again only the preview whose image loaded', async () => {
    const release = gated(ROOT + '/docs/slow/a.png');
    disk[ROOT + '/docs/slow/a.png'] = 'AAAA';
    disk[ROOT + '/docs/slow.md'] = '![a](slow/a.png)\n';
    disk[ROOT + '/notes.md'] = '# Notes\n';
    await open('docs/slow.md');
    click(button('Preview'));
    await settle();
    await open('notes.md');
    click(button('Preview'));
    const notes = find('.edmd');
    expect(notes.textContent).toBe('Notes');
    release();
    await settle();
    expect(find('.edmd')).toBe(notes);
  });
  it('keeps the 64 MB of images of one file while they are still being read', async () => {
    const names = Array.from({ length: 10 }, (_, n) => 'big/b' + n + '.png');
    for (const name of names) {
      disk[ROOT + '/' + name] = 'AAAA';
      sizes[ROOT + '/' + name] = 10 * 1024 * 1024;
    }
    disk[ROOT + '/big.md'] = names.map((name, n) => '![b' + n + '](' + name + ')').join('\n\n') + '\n';
    reads = [];
    await open('big.md');
    click(button('Preview'));
    await settle();
    await settle();
    expect(base64Reads().length).toBe(6);
    expect(all('.edmd img').length).toBe(6);
    expect(all('.edmd .mdimgalt').length).toBe(4);
  });
  it('draws a remote image as a link and loads nothing from the network', async () => {
    const a = find<HTMLAnchorElement>('.edmd a.mdimglink');
    expect([a.textContent, a.getAttribute('href')]).toEqual(['remote', 'https://r.test/a.png']);
    a.click();
    expect(m.openExternal).toHaveBeenCalledWith('https://r.test/a.png');
    expect(all('.edmd img').some((i) => /^https?:/.test(i.getAttribute('src') ?? ''))).toBe(false);
  });
});

describe('a file that is not shown', () => {
  it('says a binary file is one and offers to open it elsewhere', async () => {
    disk[ROOT + '/docs/guide.pdf'] = '%PDF-1.7\u0000\u0001';
    disk[ROOT + '/bin/tool'] = 'ELF\u0000';
    await open('docs/guide.pdf');
    expect(S.toast).toBe(null);
    expect(tabNames()).toEqual(['guide.pdf']);
    expect(find('.edcard h2').textContent).toBe('PDF document');
    expect(find('.edcard .edwhy').textContent).toBe('It is not text, so it is not shown here.');
    expect(all('.edcard button').map((b) => b.textContent)).toEqual(['Open with the default app', 'Show in Finder']);
    click(button('Open with the default app'));
    expect(m.openPath).toHaveBeenCalledWith(ROOT + '/docs/guide.pdf');
    click(button('Show in Finder'));
    expect(m.reveal).toHaveBeenCalledWith(ROOT + '/docs/guide.pdf');
    expect(all('.edstat > *').map((n) => n.textContent)).toEqual(['PDF document', '10 bytes']);
    await open('bin/tool');
    expect(find('.edcard h2').textContent).toBe('Binary file');
    expect(editorProbe.surface()).toBe(null);
  });
  it('does not read a text file over 5 MB', async () => {
    disk[ROOT + '/logs/app.log'] = 'line\n';
    sizes[ROOT + '/logs/app.log'] = 6 * 1024 * 1024;
    await open('logs/app.log');
    expect(reads).toEqual([]);
    expect(find('.edcard h2').textContent).toBe('Large file');
    expect(find('.edcard .edwhy').textContent).toBe('It is 6.0 MB, and files over 5 MB are not loaded.');
    expect(all('.edcard button').map((b) => b.textContent)).toEqual(['Open with the default app', 'Show in Finder']);
  });
  it('says so when the default app cannot open it', async () => {
    disk[ROOT + '/bin/tool'] = 'ELF\u0000';
    m.openPath.mockRejectedValueOnce(new Error('no app'));
    await open('bin/tool');
    click(button('Open with the default app'));
    await vi.waitFor(() => expect(S.toast).toStrictEqual({ text: 'Could not open tool: no app', err: true }));
  });
  it('closes like any tab and saves nothing', async () => {
    disk[ROOT + '/bin/tool'] = 'ELF\u0000';
    await open('bin/tool');
    expect(saveActive(env)).toBe(true);
    await Promise.resolve();
    expect(writes).toStrictEqual([]);
    expect(closeActive(env)).toBe(true);
    draw();
    expect(tabNames()).toEqual([]);
  });
});

describe('the probe of the tests', () => {
  it('reads the tabs and the text of the selected one', async () => {
    await open('manifest.json', true);
    await open('react/Total.tsx');
    type('x\n');
    expect(editorProbe.tabs(env)).toEqual([
      { path: 'react/Total.tsx', active: true, dirty: true, preview: false, deleted: false, language: 'typescript' },
    ]);
    expect(editorProbe.text(env)).toBe('x\n');
    expect(editorProbe.run('editor.action.commentLine')).toBe(false);
  });
});
