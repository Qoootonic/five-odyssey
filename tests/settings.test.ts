import { expect, it } from 'vitest';
import { isTimeWord, settings } from '../src/settings.ts';

it('試合時間は、合言葉を入れるまで選べない', () => {
  expect(settings.longer).toBe(false);
  for (const s of ['five', 'FIVE', ' Five ', 'ｆｉｖｅ']) expect(isTimeWord(s)).toBe(true);
  for (const s of ['', '5', 'fiv', 'five5', 'ファイブ']) expect(isTimeWord(s)).toBe(false);
});
