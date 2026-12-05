import { describe, expect, it } from 'vitest';
import { MAIL_SCOPE } from '../src/lib/auth';
import { isAutomated, ruleMatches } from '../src/lib/rules';
import { normalizePattern, parseAuthResults } from '../src/lib/security';
import { parseAddressList, parseReferences } from '../src/lib/util';

const mail = { from: { name: 'GitHub', address: 'noreply@github.com' }, to: [{ name: '', address: 'me@msfts.org' }], cc: [{ name: '', address: 'team@msfts.org' }], subject: 'New Invoice', text: 'Your bill' };

describe('收件规则', () => {
  it('没有条件的规则不匹配任何邮件', () => expect(ruleMatches({}, mail)).toBe(false));
  it('包含匹配，不区分大小写', () => expect(ruleMatches({ from: '@GITHUB.com', subject: 'invoice' }, mail)).toBe(true));
  it('所有条件都要满足', () => expect(ruleMatches({ from: 'github', subject: 'receipt' }, mail)).toBe(false));
  it('收件人条件也查抄送', () => expect(ruleMatches({ to: 'team@' }, mail)).toBe(true));
  it('匹配显示名称', () => expect(ruleMatches({ from: 'GitHub' }, { ...mail, from: { name: 'GitHub', address: 'a@b.com' } })).toBe(true));
});

describe('自动回复防循环', () => {
  const h = (key: string, value: string) => [{ key, value }];
  it('普通来信会回复', () => expect(isAutomated('alice@x.com', [])).toBe(false));
  it('noreply 和退信地址不回复', () => {
    expect(isAutomated('noreply@x.com', [])).toBe(true);
    expect(isAutomated('mailer-daemon@x.com', [])).toBe(true);
  });
  it('其他自动回复、邮件列表、群发不回复', () => {
    expect(isAutomated('a@x.com', h('Auto-Submitted', 'auto-replied'))).toBe(true);
    expect(isAutomated('a@x.com', h('Auto-Submitted', 'no'))).toBe(false);
    expect(isAutomated('a@x.com', h('List-Id', '<news.x.com>'))).toBe(true);
    expect(isAutomated('a@x.com', h('Precedence', 'bulk'))).toBe(true);
  });
});

describe('邮件客户端密码的权限范围', () => {
  it.each(['/api/sync/state', '/api/sync', '/api/send', '/api/auth/me'])('允许 %s', (p) => expect(MAIL_SCOPE.test(p)).toBe(true));
  it.each(['/api/threads', '/api/settings/users', '/api/auth/password', '/api/sendx', '/api/synchronize'])('拒绝 %s', (p) => expect(MAIL_SCOPE.test(p)).toBe(false));
});

describe('地址解析', () => {
  it('解析显示名和多个分隔符，地址转小写，丢掉无效地址', () =>
    expect(parseAddressList('"张三" <Zhang@X.com>， b@y.com; nope')).toEqual([
      { name: '张三', address: 'zhang@x.com' },
      { name: '', address: 'b@y.com' },
    ]));
  it('数组输入同样转小写', () => expect(parseAddressList([{ name: 'A', address: ' A@X.COM ' }, 'B <b@y.com>'])).toEqual([{ name: 'A', address: 'a@x.com' }, { name: 'B', address: 'b@y.com' }]));
  it('References 取尖括号里的 ID', () => expect(parseReferences('<a@x> <b@y>')).toEqual(['a@x', 'b@y']));
});

describe('发件人验证与名单', () => {
  it('只采信最上面的验证结果，下面伪造的不算', () =>
    expect(
      parseAuthResults([
        { key: 'Authentication-Results', value: 'mx.cloudflare.net; spf=fail; dkim=none; dmarc=fail' },
        { key: 'Authentication-Results', value: 'evil; spf=pass; dkim=pass; dmarc=pass' },
      ]),
    ).toEqual({ spf: 'fail', dkim: 'none', dmarc: 'fail' }));
  it('名单条目规范化', () => {
    expect(normalizePattern(' Mailto:Bob@X.com ')).toBe('bob@x.com');
    expect(normalizePattern('*.example.com')).toBe('@example.com');
    expect(normalizePattern('@example.com')).toBe('@example.com');
    expect(normalizePattern('not a domain')).toBeNull();
  });
});
