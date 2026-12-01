import { describe, expect, it } from 'vitest';
import { parseEnvOutput } from './shell.js';

describe('parseEnvOutput', () => {
  it('reads the variables between the marks, joining continued lines', () => {
    expect(
      parseEnvOutput('noise\n__S__\nPATH=/a:/b\nHOME=/Users/d\nMULTI=one\ntwo\n__E__\n', '__S__', '__E__'),
    ).toEqual({
      PATH: '/a:/b',
      HOME: '/Users/d',
      MULTI: 'one\ntwo',
    });
  });
});
