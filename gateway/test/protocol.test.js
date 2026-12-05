import { describe, expect, it } from 'vitest';
import { folderName, imapDate, parseSearchDate, seqSet, str, tokenize } from '../src/imap/protocol.js';

describe('IMAP 命令解析', () => {
  it('解析括号、引号、NIL 和带方括号的 atom', () => {
    expect(tokenize(['FETCH 1:* (FLAGS BODY.PEEK[HEADER.FIELDS (FROM TO)]<0.100>) "a \\"b\\"" NIL'])).toEqual([
      'FETCH',
      '1:*',
      ['FLAGS', 'BODY.PEEK[HEADER.FIELDS (FROM TO)]<0.100>'],
      { q: 'a "b"' },
      null,
    ]);
  });
  it('literal 片段原样保留', () => {
    const lit = Buffer.from('hello');
    const t = tokenize(['APPEND INBOX ', lit]);
    expect(str(t[2])).toBe('hello');
  });
  it('文件夹名不区分大小写，未知文件夹返回 null', () => {
    expect(folderName('inbox')).toBe('INBOX');
    expect(folderName({ q: 'sent' })).toBe('Sent');
    expect(folderName('Other')).toBeNull();
  });
});

describe('序列集合', () => {
  const has = seqSet('1,3:5,9:*', 12);
  it.each([
    [1, true],
    [2, false],
    [4, true],
    [8, false],
    [12, true],
  ])('%i -> %s', (n, ok) => expect(has(n)).toBe(ok));
  it('反向范围也能用', () => expect(seqSet('5:3', 10)(4)).toBe(true));
});

describe('日期', () => {
  it('INTERNALDATE 格式', () => expect(imapDate(Date.UTC(2026, 0, 2, 3, 4, 5))).toBe('02-Jan-2026 03:04:05 +0000'));
  it('SEARCH 日期', () => expect(parseSearchDate('5-Dec-2026')).toBe(Date.UTC(2026, 11, 5)));
  it('无效日期返回 null', () => expect(parseSearchDate('nope')).toBeNull());
});
