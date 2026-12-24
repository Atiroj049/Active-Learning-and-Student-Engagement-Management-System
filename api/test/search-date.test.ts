import { expect, it } from 'vitest';
import { typedDate } from '../../web/src/lib/search-date.js'; // the web app has no test runner of its own

it.each([
  ['15', '', { day: 15 }], ['15/', '', { day: 15 }], ['15/1', '', { day: 15, month: 1 }], ['15-01-2027', '', { day: 15, month: 1, year: 2027 }],
  ['15/1/2570', '', { day: 15, month: 1, year: 2027 }], ['15 มกราคม 2570', '', { day: 15, month: 1, year: 2027 }],
  ['15 ม.ค 2570', '', { day: 15, month: 1, year: 2027 }], ['15 ม.ค. 2570', '', { day: 15, month: 1, year: 2027 }], ['15ม.ค.2570', '', { day: 15, month: 1, year: 2027 }],
  ['ธ.ค.', '', { month: 12 }], ['1/2570', '', { month: 1, year: 2027 }], ['2570', '', { year: 2027 }],
  ['ค่าย Next.js ม.ค. 2570', 'ค่าย Next.js', { month: 1, year: 2027 }], ['รุ่น 15', 'รุ่น', { day: 15 }],
])('reads the date in "%s" (P5-FR01.08)', (q, words, date) => expect(typedDate(q)).toEqual({ words, date }));

it.each(['', 'ค่าย', 'Git 100%', '45/1', '1/13', '1/2/3', '15/1/70'])('finds no date in "%s"', (q) => expect(typedDate(q)).toBeNull());
