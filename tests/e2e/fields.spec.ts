import path from 'node:path';
import type { Page } from '@playwright/test';
import { build } from 'esbuild';
import type { textArea, textField } from '../../src/ui/field';
import { expect, test } from './support/fixtures';
import { shot, until } from './support/helpers';

interface FieldKit {
  textField: typeof textField;
  textArea: typeof textArea;
}
interface LabState {
  name: string;
  slug: string;
  secret: string;
  notes: string;
  body: string;
}
interface Lab {
  state: LabState;
  draw: () => void;
}
declare global {
  interface Window {
    __fieldKit?: FieldKit;
    __lab?: Lab;
  }
}

test.use({
  viewport: { width: 1440, height: 900 },
  consoleErrors: 'filtered',
  appOptions: { ready: '#pane .arow .branchbtn' },
});

const DEEP = 'rgb(16, 18, 20)';
const RED = 'rgb(255, 138, 148)';
const edge = (alpha: string) => 'rgba(255, 255, 255, ' + alpha + ') 0px 0px 0px 1px inset';

const kitSource = async () => {
  const result = await build({
    entryPoints: [path.join(import.meta.dirname, '..', '..', 'src', 'ui', 'field.ts')],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: '__fieldKit',
    platform: 'browser',
    target: 'es2022',
    charset: 'utf8',
    logLevel: 'silent',
  });
  return result.outputFiles[0].text;
};

const openLab = async (page: Page) => {
  await page.addScriptTag({ content: await kitSource() });
  await page.evaluate(() => {
    const kit = window.__fieldKit!;
    const state = { name: 'Checkout', slug: 'checkout', secret: 'hunter22', notes: '', body: '{\n  "a": 1\n}' };
    const host = document.createElement('div'),
      dialog = document.createElement('div');
    host.id = 'lab';
    host.className = 'overlay';
    dialog.className = 'dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-label', 'Fields');
    host.append(dialog);
    document.body.append(host);
    const set = (key: keyof typeof state) => (value: string) => {
      state[key] = value;
      draw();
    };
    const draw = () => {
      const active = document.activeElement as HTMLInputElement | null,
        fid = active && dialog.contains(active) ? active.dataset.fid : undefined,
        caret = fid && active ? [active.selectionStart, active.selectionEnd] : null;
      const title = document.createElement('h2');
      title.textContent = 'Fields';
      dialog.replaceChildren(
        title,
        kit.textField({
          fid: 'lab:name',
          label: 'Name',
          value: state.name,
          placeholder: 'for example: checkout',
          hint: 'Shown in the sidebar.',
          counter: true,
          maxLength: 12,
          clearable: true,
          oninput: set('name'),
        }),
        kit.textField({
          fid: 'lab:slug',
          label: 'Workspace',
          optional: true,
          mono: true,
          icon: 'branch',
          value: state.slug,
          hint: 'Lowercase letters, numbers and dashes.',
          error: /^[a-z0-9-]*$/.test(state.slug) ? null : 'Only lowercase letters, numbers and dashes.',
          oninput: set('slug'),
        }),
        kit.textField({
          fid: 'lab:secret',
          label: 'Password',
          type: 'password',
          value: state.secret,
          oninput: set('secret'),
        }),
        kit.textField({ fid: 'lab:ro', label: 'Account', value: 'acme', readOnly: true, size: 'sm' }),
        kit.textField({ fid: 'lab:off', label: 'Vendor', value: 'acme', disabled: true, size: 'lg' }),
        kit.textArea({
          fid: 'lab:notes',
          label: 'Notes',
          hint: 'Added to the release.',
          value: state.notes,
          counter: true,
          maxLength: 2000,
          minRows: 2,
          maxRows: 5,
          oninput: set('notes'),
        }),
        kit.textArea({
          fid: 'lab:body',
          label: 'Body',
          mono: true,
          value: state.body,
          minRows: 3,
          maxRows: 6,
          oninput: set('body'),
        }),
      );
      if (!fid || !caret) return;
      const again = dialog.querySelector<HTMLInputElement>('[data-fid="' + fid + '"]');
      if (!again) return;
      again.focus();
      again.setSelectionRange(caret[0], caret[1]);
    };
    window.__lab = { state, draw };
    draw();
  });
  await page.waitForSelector('#lab .fld:not([data-fresh])');
};

const frame = (page: Page, fid: string) =>
  page.evaluate((id) => {
    const input = document.querySelector<HTMLInputElement>('[data-fid="' + id + '"]')!,
      root = input.closest<HTMLElement>('.fld')!,
      box = getComputedStyle(input.closest('.fld-box')!);
    return {
      background: box.backgroundColor,
      edge: box.boxShadow,
      height: box.height,
      radius: box.borderRadius,
      invalid: root.hasAttribute('data-invalid'),
      message: root.querySelector('.fld-msg')?.textContent ?? null,
      count: root.querySelector('.fld-count')?.textContent ?? null,
      value: input.value,
      caret: [input.selectionStart, input.selectionEnd],
      focused: document.activeElement === input,
    };
  }, fid);
const field = (page: Page, fid: string) => page.locator('[data-fid="' + fid + '"]');

test('a text field and a text area take the shape and the motion of Affect UI and survive a view built again', async ({
  app: page,
  errors,
}) => {
  await openLab(page);
  await page.mouse.move(4, 4);

  await test.step('a field is a label, a frame and a line under it, on one grid', async () => {
    const look = await page.evaluate(() => {
      const root = document.querySelector('#lab .fld')!,
        box = root.querySelector('.fld-box')!,
        input = root.querySelector('input')!,
        label = root.querySelector('label')!,
        message = root.querySelector('.fld-msg')!,
        count = root.querySelector('.fld-count')!,
        i = getComputedStyle(input),
        left = (n: Element) => Math.round(n.getBoundingClientRect().left),
        right = (n: Element) => Math.round(n.getBoundingClientRect().right);
      return {
        tied: label.htmlFor === input.id && input.getAttribute('aria-describedby') === message.id + ' ' + count.id,
        input: [i.borderTopWidth, i.outlineStyle, i.backgroundColor, i.height],
        grid: [left(label) - left(box), left(message) - left(box), right(box) - right(count)],
        under: Math.round(message.getBoundingClientRect().top) === Math.round(count.getBoundingClientRect().top),
      };
    });
    expect(look.tied).toBe(true);
    expect(look.input).toEqual(['0px', 'none', 'rgba(0, 0, 0, 0)', '36px']);
    expect(look.grid).toEqual([0, 0, 0]);
    expect(look.under).toBe(true);
    const rest = await frame(page, 'lab:name');
    expect([rest.height, rest.radius, rest.background, rest.edge]).toEqual(['36px', '10px', DEEP, edge('0.1')]);
    expect([rest.message, rest.count]).toEqual(['Shown in the sidebar.', '8/12']);
  });

  await test.step('the edge gets lighter under the pointer and with the focus, with no ring', async () => {
    await page.locator('#lab .fld-box').first().hover();
    await expect.poll(async () => (await frame(page, 'lab:name')).edge).toBe(edge('0.17'));
    await field(page, 'lab:name').click();
    await expect.poll(async () => (await frame(page, 'lab:name')).edge).toBe(edge('0.3'));
    expect(await field(page, 'lab:name').evaluate((n) => getComputedStyle(n).outlineStyle)).toBe('none');
    await shot(page, 'f-lab-focus');
  });

  await test.step('three sizes, and the looks of a field that cannot be edited', async () => {
    const looks = await page.evaluate(() =>
      ['lab:ro', 'lab:off'].map((fid) => {
        const input = document.querySelector<HTMLInputElement>('[data-fid="' + fid + '"]')!,
          box = getComputedStyle(input.closest('.fld-box')!);
        return [box.height, box.backgroundColor, box.cursor, getComputedStyle(input.closest('.fld')!).opacity];
      }),
    );
    expect(looks).toEqual([
      ['32px', 'rgba(255, 255, 255, 0.03)', 'default', '1'],
      ['40px', 'rgba(255, 255, 255, 0.03)', 'not-allowed', '0.55'],
    ]);
    expect(await field(page, 'lab:ro').evaluate((n: HTMLInputElement) => [n.readOnly, n.disabled])).toEqual([
      true,
      false,
    ]);
    expect(await field(page, 'lab:off').isDisabled()).toBe(true);
    await page.locator('#lab .fld[data-readonly] .fld-box').hover();
    await page.waitForTimeout(250);
    expect((await frame(page, 'lab:ro')).edge).toBe(edge('0.1'));
  });

  await test.step('typing builds the view again on every key, and the caret stays where it was', async () => {
    await field(page, 'lab:name').click();
    await page.keyboard.press('End');
    for (const key of ['ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'X', 'Y']) await page.keyboard.press(key);
    const typed = await frame(page, 'lab:name');
    expect([typed.value, typed.caret, typed.focused, typed.count]).toEqual(['CheckXYout', [7, 7], true, '10/12']);
    await page.keyboard.type('abcdef');
    const full = await frame(page, 'lab:name');
    expect([full.value, full.count]).toEqual(['CheckXYabout', '12/12']);
    expect(
      await page.evaluate(() => {
        const count = document.querySelector('#lab .fld-count')!;
        return [count.hasAttribute('data-full'), getComputedStyle(count).color];
      }),
    ).toEqual([true, 'rgb(230, 232, 235)']);
    const over = await page.evaluate(() => {
      const lab = window.__lab!;
      lab.state.name = 'a'.repeat(15);
      lab.draw();
      const count = document.querySelector('#lab .fld-count')!;
      return [count.textContent, count.hasAttribute('data-over'), getComputedStyle(count).color];
    });
    expect(over).toEqual(['15/12', true, RED]);
  });

  await test.step('the button that empties a field shows and hides without moving anything', async () => {
    const widths = () =>
      page.evaluate(() => {
        const input = document.querySelector<HTMLInputElement>('[data-fid="lab:name"]')!,
          clear = input.closest('.fld-box')!.querySelector<HTMLElement>('.fld-clear')!;
        return {
          input: input.getBoundingClientRect().width,
          shown: getComputedStyle(clear).visibility,
          tab: clear.tabIndex,
        };
      });
    const withText = await widths();
    expect([withText.shown, withText.tab]).toEqual(['visible', -1]);
    await page.locator('#lab button[aria-label="Clear"]').click();
    const cleared = await frame(page, 'lab:name');
    expect([cleared.value, cleared.focused, cleared.count]).toEqual(['', true, '0/12']);
    await expect.poll(async () => (await widths()).shown).toBe('hidden');
    expect((await widths()).input).toBe(withText.input);
    await page.keyboard.type('Checkout');
    await page.keyboard.press('Escape');
    expect((await frame(page, 'lab:name')).value).toBe('');
    await page.keyboard.type('Checkout');
  });

  await test.step('an error takes the place of the hint, tints the frame and nudges it once', async () => {
    const nextTop = () =>
      page.evaluate(
        () => document.querySelector('[data-fid="lab:secret"]')!.closest('.fld')!.getBoundingClientRect().top,
      );
    const before = await nextTop();
    await field(page, 'lab:slug').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' ');
    const bad = await frame(page, 'lab:slug');
    expect([bad.invalid, bad.message, bad.value, bad.caret, bad.focused]).toEqual([
      true,
      'Only lowercase letters, numbers and dashes.',
      'checkout ',
      [9, 9],
      true,
    ]);
    expect(bad.background).not.toBe(DEEP);
    expect(await nextTop(), 'nothing under the field moves').toBe(before);
    const said = await field(page, 'lab:slug').evaluate((n) => [
      n.getAttribute('aria-invalid'),
      document.getElementById(n.getAttribute('aria-describedby') ?? '')?.textContent,
      getComputedStyle(n.closest('.fld')!.querySelector('.fld-msg')!).color,
    ]);
    expect(said).toEqual(['true', 'Only lowercase letters, numbers and dashes.', RED]);
    await expect.poll(async () => (await frame(page, 'lab:slug')).edge).toContain('inset');
    expect((await frame(page, 'lab:slug')).edge).not.toBe(edge('0.3'));
    await page.waitForTimeout(400);
    await shot(page, 'f-lab-error');
    const nudge = await page.evaluate(async () => {
      const lab = window.__lab!,
        wait = (ms: number) => new Promise((done) => setTimeout(done, ms)),
        running = () =>
          document
            .querySelector('[data-fid="lab:slug"]')!
            .closest('.fld-box')!
            .getAnimations()
            .filter((a) => !(a instanceof CSSTransition))
            .map((a) => Number(a.currentTime));
      const say = async (slug: string) => {
        lab.state.slug = slug;
        lab.draw();
        await wait(0);
        return running();
      };
      const still = await say('checkout  ');
      await say('checkout');
      const first = await say('checkout x x');
      await wait(60);
      const again = await say('checkout x x x');
      await wait(420);
      const done = running(),
        later = await say('checkout x');
      return { still, first, again, done, later };
    });
    expect(nudge.still, 'the same error drawn again does not nudge').toEqual([]);
    expect(nudge.first.length, 'a new error nudges once').toBe(1);
    expect(nudge.first[0]).toBeLessThan(60);
    expect(nudge.again.length, 'a view built in the middle goes on with it').toBe(1);
    expect(nudge.again[0]).toBeGreaterThanOrEqual(60);
    expect([nudge.done, nudge.later]).toEqual([[], []]);
    const fine = await page.evaluate(() => {
      const lab = window.__lab!;
      lab.state.slug = 'checkout';
      lab.draw();
      const root = document.querySelector('[data-fid="lab:slug"]')!.closest('.fld')!;
      return [root.hasAttribute('data-invalid'), root.querySelector('.fld-msg')?.textContent];
    });
    expect(fine).toEqual([false, 'Lowercase letters, numbers and dashes.']);
    expect(await nextTop()).toBe(before);
  });

  await test.step('nothing moves for someone who asked for less motion', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const quiet = await page.evaluate(async () => {
      const lab = window.__lab!;
      lab.state.slug = 'Not Valid';
      lab.draw();
      await new Promise((done) => setTimeout(done, 0));
      const root = document.querySelector('[data-fid="lab:slug"]')!.closest('.fld')!,
        box = root.querySelector('.fld-box')!;
      const seen = [
        root.hasAttribute('data-invalid'),
        box.getAnimations().length,
        root.querySelector('.fld-msg')!.getAnimations().length,
        parseFloat(getComputedStyle(box).transitionDuration) < 0.001,
      ];
      lab.state.slug = 'checkout';
      lab.draw();
      return seen;
    });
    expect(quiet).toEqual([true, 0, 0, true]);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  });

  await test.step('a password shows and hides in place, and the caret does not move', async () => {
    await field(page, 'lab:secret').click();
    await page.keyboard.press('Home');
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight']) await page.keyboard.press(key);
    const secret = () =>
      field(page, 'lab:secret').evaluate((n: HTMLInputElement) => {
        const button = n.closest('.fld-box')!.querySelector('button')!;
        return {
          type: n.type,
          value: n.value,
          caret: n.selectionStart,
          focused: document.activeElement === n,
          button: [button.getAttribute('aria-label'), button.getAttribute('aria-pressed')],
        };
      });
    expect(await secret()).toEqual({
      type: 'password',
      value: 'hunter22',
      caret: 3,
      focused: true,
      button: ['Show password', 'false'],
    });
    await page.locator('#lab button[aria-label="Show password"]').click();
    expect(await secret()).toEqual({
      type: 'text',
      value: 'hunter22',
      caret: 3,
      focused: true,
      button: ['Hide password', 'true'],
    });
    await page.keyboard.type('Z');
    expect(await secret(), 'a view built again keeps it shown').toEqual({
      type: 'text',
      value: 'hunZter22',
      caret: 4,
      focused: true,
      button: ['Hide password', 'true'],
    });
    await page.locator('#lab button[aria-label="Hide password"]').click();
    expect((await secret()).type).toBe('password');
    expect((await secret()).caret).toBe(4);
  });

  await test.step('a text area grows with its text, then scrolls inside, and counts', async () => {
    const area = (fid: string) =>
      field(page, fid).evaluate((n: HTMLTextAreaElement) => ({
        height: n.style.height,
        overflow: n.style.overflowY,
        scrolls: n.scrollHeight > n.clientHeight + 1,
        caretAtEnd: n.selectionStart === n.value.length,
        focused: document.activeElement === n,
        count: n.closest('.fld')!.querySelector('.fld-count')?.textContent ?? null,
        font: getComputedStyle(n).fontFamily.split(',')[0],
        resize: getComputedStyle(n).resize,
      }));
    const empty = await area('lab:notes');
    expect([empty.height, empty.overflow, empty.count, empty.resize]).toEqual(['54px', 'hidden', '0/2,000', 'none']);
    await field(page, 'lab:notes').click();
    await page.keyboard.type('Minicart: show the total\n\nIt was hidden on mobile.');
    const three = await area('lab:notes');
    expect(three).toMatchObject({
      height: '73px',
      overflow: 'hidden',
      scrolls: false,
      caretAtEnd: true,
      focused: true,
      count: '50/2,000',
    });
    await shot(page, 'f-lab-area');
    await page.keyboard.type('\nfour\nfive\nsix\nseven');
    const seven = await area('lab:notes');
    expect(seven).toMatchObject({ height: '111px', overflow: 'auto', scrolls: true, caretAtEnd: true, focused: true });
    const scrolled = await field(page, 'lab:notes').evaluate((n: HTMLTextAreaElement) => n.scrollTop);
    expect(scrolled).toBeGreaterThan(0);
    await page.keyboard.type('!');
    expect(
      await field(page, 'lab:notes').evaluate((n: HTMLTextAreaElement) => n.scrollTop),
      'a view built again keeps the text where it was scrolled',
    ).toBe(scrolled);
    const grouped = await page.evaluate(() => {
      const lab = window.__lab!;
      lab.state.notes = 'x'.repeat(1500);
      lab.draw();
      return document.querySelector('[data-fid="lab:notes"]')!.closest('.fld')!.querySelector('.fld-count')!
        .textContent;
    });
    expect(grouped).toBe('1,500/2,000');
    const body = await area('lab:body');
    expect([body.height, body.font, body.count]).toEqual(['73px', 'ui-monospace', null]);
  });

  await test.step('a text area measures again when its width changes', async () => {
    await page.evaluate(() => {
      const lab = window.__lab!;
      lab.state.notes = 'two lines';
      lab.state.body = 'word '.repeat(40).trim();
      lab.draw();
    });
    const height = () => field(page, 'lab:body').evaluate((n: HTMLTextAreaElement) => parseFloat(n.style.height) || 0);
    await expect.poll(height).toBeGreaterThan(0);
    const wide = await height();
    await page.evaluate(() => {
      document.querySelector<HTMLElement>('#lab .dialog')!.style.width = '300px';
    });
    await expect.poll(height).toBeGreaterThan(wide);
  });
  expect(errors).toEqual([]);
});

test('the dialogs and filters of the app draw their text with the field kit and work as before', async ({
  app: page,
  errors,
}) => {
  await test.step('New environment: labels tied to their fields, the first one focused, and it still validates', async () => {
    await page.locator('#side button', { hasText: 'New environment' }).click();
    await page.waitForSelector('#over .dialog[aria-label="New environment"] .fld');
    const fields = await page.evaluate(() =>
      [...document.querySelectorAll('#over .dialog .fld')].map((f) => {
        const input = f.querySelector('input')!,
          label = f.querySelector('label');
        return [label?.textContent, label?.htmlFor === input.id, input.dataset.fid, input.className];
      }),
    );
    expect(fields).toEqual([
      ['Name', true, 'newenv:name', 'fld-in t'],
      ['Workspace', true, 'newenv:workspace', 'fld-in mono t'],
    ]);
    expect((await frame(page, 'newenv:name')).focused).toBe(true);
    await expect.poll(async () => (await frame(page, 'newenv:name')).edge).toBe(edge('0.3'));
    expect(await field(page, 'newenv:name').evaluate((n) => getComputedStyle(n).outlineStyle)).toBe('none');
    await page.mouse.move(4, 4);
    await page.waitForTimeout(350);
    await shot(page, 'f-newenv-focus');
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await expect.poll(async () => (await frame(page, 'newenv:name')).edge).toBe(edge('0.1'));
    const rest = await frame(page, 'newenv:name');
    expect([rest.height, rest.radius, rest.background]).toEqual(['36px', '10px', DEEP]);
    await shot(page, 'f-newenv-rest');
    const create = page.locator('#over button', { hasText: 'Create environment' });
    await expect(create).toBeDisabled();
    await page.locator('#over label', { hasText: 'Name' }).click();
    expect((await frame(page, 'newenv:name')).focused, 'a click on the label focuses its field').toBe(true);
    await page.keyboard.type('Checkout 2');
    await expect(create).toBeEnabled();
    await field(page, 'newenv:workspace').fill('master');
    await expect(page.locator('#over p.small.red')).toContainText('master is live');
    await page.locator('#over .chipbtn', { hasText: '+ Another account…' }).click();
    await page.waitForSelector('#over input[aria-label="Account name"]');
    expect(
      await page.evaluate(() =>
        ['newenv:name', 'newenv:workspace'].map(
          (fid) => document.querySelector<HTMLInputElement>('[data-fid="' + fid + '"]')!.value,
        ),
      ),
    ).toEqual(['Checkout 2', 'master']);
    await expect(create).toBeDisabled();
    await field(page, 'newenv:account').fill('newco');
    await expect(create).toBeEnabled();
    await field(page, 'newenv:account').fill('');
    await field(page, 'newenv:account').press('Enter');
    expect(await page.locator('#over .dialog').count(), 'Enter does not create without an account').toBe(1);
    await page.keyboard.press('Escape');
    await until(page, () => !document.querySelector('#over .dialog'));
  });

  await test.step('Branches: the filter builds the dialog again on every key and keeps the caret', async () => {
    await page.locator('#pane .arow', { hasText: 'acme.store-theme' }).locator('.branchbtn').click();
    await page.waitForSelector('#over .brow');
    const all = await page.locator('#over .brow').count();
    expect((await frame(page, 'branchq')).focused).toBe(true);
    for (const key of ['h', 'e', 'a', 'e', 'r', 'ArrowLeft', 'ArrowLeft', 'd']) await page.keyboard.press(key);
    const typed = await frame(page, 'branchq');
    expect([typed.value, typed.caret, typed.focused, typed.height]).toEqual(['header', [4, 4], true, '32px']);
    await expect.poll(() => page.locator('#over .brow').count()).toBeLessThan(all);
    expect(
      await field(page, 'branchq').evaluate((n: HTMLInputElement) => [
        n.type,
        n.getAttribute('aria-label'),
        !!n.closest('.fld-box')!.querySelector('.fld-icon svg'),
      ]),
    ).toEqual(['search', 'Filter branches', true]);
    await page.waitForTimeout(350);
    await shot(page, 'f-branches-filter');
    await page.locator('#over button[aria-label="Clear"]').click();
    const cleared = await frame(page, 'branchq');
    expect([cleared.value, cleared.focused]).toEqual(['', true]);
    await expect.poll(() => page.locator('#over .brow').count()).toBe(all);
    await page.locator('#over button', { hasText: 'New branch' }).click();
    await field(page, 'newbranch').fill('feat/new banner');
    await expect(page.locator('#over button', { hasText: 'Create and switch' })).toBeDisabled();
    await field(page, 'newbranch').fill('feat/new-banner');
    await expect(page.locator('#over button', { hasText: 'Create and switch' })).toBeEnabled();
    expect((await frame(page, 'newbranch')).height).toBe('32px');
    await field(page, 'branchq').fill('header');
    await page.keyboard.press('Escape');
    await until(page, () => !document.querySelector('#over .dialog'));
  });

  await test.step('the commit message grows with what is written', async () => {
    await page.locator('#pane .arow', { hasText: 'acme.store-theme' }).locator('.chlink').click();
    await page.waitForSelector('#pane textarea.msg');
    const message = () =>
      page.locator('#pane textarea.msg').evaluate((n: HTMLTextAreaElement) => ({
        fid: n.dataset.fid,
        name: n.getAttribute('aria-label'),
        height: n.style.height,
        overflow: n.style.overflowY,
        focused: document.activeElement === n,
        caretAtEnd: n.selectionStart === n.value.length,
        resize: getComputedStyle(n).resize,
        frame: getComputedStyle(n.closest('.fld-box')!).backgroundColor,
      }));
    await expect.poll(async () => (await message()).height).toBe('54px');
    expect(await message()).toMatchObject({
      fid: 'commitmsg',
      name: 'Commit message',
      overflow: 'hidden',
      resize: 'none',
      frame: DEEP,
    });
    await page.locator('#pane textarea.msg').click();
    await page.keyboard.type('Header: show the mobile layout\n\nThe menu was cut on a narrow screen.\nNow it wraps.');
    expect(await message()).toMatchObject({ height: '92px', overflow: 'hidden', focused: true, caretAtEnd: true });
    await shot(page, 'f-commit-grown');
    await page.locator('#pane textarea.msg').fill('');
    await expect.poll(async () => (await message()).height).toBe('54px');
  });

  await test.step('the filter of the Workspace tab empties from its button and with Esc', async () => {
    await page.getByRole('tab', { name: /Workspace/ }).click();
    await page.waitForSelector('#pane .wrow.on');
    const all = await page.locator('#pane .wrow').count();
    await field(page, 'wsfilter').click();
    await page.keyboard.type('danielv');
    await until(page, () => document.querySelectorAll('#pane .wrow').length === 1);
    expect(await frame(page, 'wsfilter')).toMatchObject({
      value: 'danielv',
      caret: [7, 7],
      focused: true,
      height: '32px',
    });
    await page.locator('#pane button[aria-label="Clear"]').click();
    await expect.poll(() => page.locator('#pane .wrow').count()).toBe(all);
    expect(await frame(page, 'wsfilter')).toMatchObject({ value: '', focused: true });
    await page.keyboard.type('danielv');
    await until(page, () => document.querySelectorAll('#pane .wrow').length === 1);
    await page.keyboard.press('Escape');
    await expect.poll(() => page.locator('#pane .wrow').count()).toBe(all);
    expect((await frame(page, 'wsfilter')).focused).toBe(true);
  });
  expect(errors).toEqual([]);
});
