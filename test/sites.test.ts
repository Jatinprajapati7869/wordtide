import { describe, expect, it } from 'vitest';
import { isBuiltInSkip, isSiteDisabled, normalizeHost, siteToDisable, sitesWith, sitesWithout, SKIP_HOSTS } from '../src/lib/sites';

describe('normalizeHost', () => {
  it.each([
    ['example.com', 'example.com'],
    ['  Example.COM  ', 'example.com'],
    ['https://www.example.com/some/page?x=1#top', 'www.example.com'],
    ['example.com:8080/path', 'example.com'],
    ['news.example.co.uk.', 'news.example.co.uk'],
    ['[::1]', '[::1]'],
    ['http://[::1]:8080/path', '[::1]'],
    ['[2001:DB8::1]', '[2001:db8::1]'],
    ['[0:0:0:0:0:0:0:1]', '[::1]'],
    ['http://[::FFFF:192.0.2.1]:8080/', '[::ffff:c000:201]'],
    ['[::]', '[::]'],
  ])('turns %j into %j', (input, host) => expect(normalizeHost(input)).toBe(host));

  it.each(['', '   ', 'not a site', 'exa mple.com', '-bad.com', 'a..b', 'https://', 'http://exa_mple.com', '[::1', '[not-ipv6]', '[]', '[abcd]', '[1::2::3]', '[1:2:3:4:5:6:7:8:9]', '[fe80::1%25eth0]', '[::ffff:999.0.2.1]', '[::1]:99999'])('rejects %j', (input) => expect(normalizeHost(input)).toBeNull());
});

describe('isSiteDisabled', () => {
  const sites = ['example.com', 'blog.test.org'];
  it('matches the site and its subdomains', () => {
    expect(isSiteDisabled(sites, 'example.com')).toBe(true);
    expect(isSiteDisabled(sites, 'www.example.com')).toBe(true);
    expect(isSiteDisabled(sites, 'a.b.example.com')).toBe(true);
    expect(isSiteDisabled(sites, 'blog.test.org')).toBe(true);
  });
  it('does not match other sites that only end the same way', () => {
    expect(isSiteDisabled(sites, 'notexample.com')).toBe(false);
    expect(isSiteDisabled(sites, 'example.com.evil.net')).toBe(false);
    expect(isSiteDisabled(sites, 'test.org')).toBe(false);
  });
  it('is off nowhere when the list is empty', () => expect(isSiteDisabled([], 'example.com')).toBe(false));
  it('does not treat a built-in skip host as already on the saved list', () => {
    expect(isSiteDisabled([], 'paypal.com')).toBe(false);
    expect(isSiteDisabled([], 'docs.google.com')).toBe(false);
    expect(isSiteDisabled([], 'mail.google.com')).toBe(false);
    expect(isSiteDisabled(['paypal.com'], 'paypal.com')).toBe(true);
  });
  it('matches bracketed IPv6 hosts', () => {
    expect(siteToDisable('[::1]')).toBe('[::1]');
    expect(isSiteDisabled(['[::1]'], '[::1]')).toBe(true);
    expect(isSiteDisabled(['[::1]'], '[::2]')).toBe(false);
  });
});

describe('isBuiltInSkip', () => {
  it('lists only real host names', () => {
    for (const site of SKIP_HOSTS) expect(normalizeHost(site)).toBe(site);
  });

  it.each([
    ['docs.google.com', 'a document editor'],
    ['sheets.google.com', 'a spreadsheet editor'],
    ['vscode.dev', 'a web IDE'],
    ['insiders.vscode.dev', 'a web IDE subdomain'],
    ['codesandbox.io', 'a code playground'],
    ['mail.google.com', 'webmail'],
    ['outlook.live.com', 'webmail'],
    ['app.fastmail.com', 'webmail'],
    ['app.hey.com', 'webmail'],
    ['mail.zoho.com', 'webmail'],
    ['www.icloud.com', 'webmail and Notes'],
    ['wise.com', 'money transfer'],
    ['app.wise.com', 'money transfer subdomain'],
    ['revolut.com', 'banking'],
    ['app.revolut.com', 'banking subdomain'],
    ['coinbase.com', 'crypto wallet'],
    ['accounts.coinbase.com', 'crypto wallet subdomain'],
    ['binance.com', 'crypto exchange'],
    ['accounts.binance.com', 'crypto exchange subdomain'],
    ['monzo.com', 'bank'],
    ['web.monzo.com', 'bank subdomain'],
    ['n26.com', 'bank'],
    ['app.n26.com', 'bank subdomain'],
    ['accounts.google.com', 'a sign-in host'],
    ['login.microsoftonline.com', 'a sign-in host'],
    ['paypal.com', 'payments'],
    ['www.paypal.com', 'a payment subdomain'],
    ['chase.com', 'a bank'],
    ['secure.chase.com', 'a bank subdomain'],
    ['1password.com', 'a password manager'],
    ['notion.so', 'a notes editor'],
    ['figma.com', 'a design editor'],
  ])('skips %s (%s)', (host) => {
    expect(isBuiltInSkip(host)).toBe(true);
  });

  it.each([
    'nytimes.com',
    'www.bbc.co.uk',
    'github.com',
    'wikipedia.org',
    'en.wikipedia.org',
    'stackoverflow.com',
    'google.com',
    'microsoft.com',
    'notpaypal.com',
    'paypal.com.evil.net',
    'mail.example.com',
    'docs.python.org',
    'developer.mozilla.org',
    'developers.google.com',
    'learn.microsoft.com',
    'wordtide.readthedocs.io',
    'world.hey.com',
    'fastmail.com',
    'localhost',
    '127.0.0.1',
  ])('still runs on ordinary reading sites such as %s', (host) => {
    expect(isBuiltInSkip(host)).toBe(false);
  });

  it('skips .bank hosts', () => {
    expect(isBuiltInSkip('firstcitizens.bank')).toBe(true);
  });

  it('skips login, checkout and compose paths of otherwise allowed sites', () => {
    expect(isBuiltInSkip('nytimes.com', '/login')).toBe(true);
    expect(isBuiltInSkip('nytimes.com', '/account/login')).toBe(true);
    expect(isBuiltInSkip('shop.example', '/checkout')).toBe(true);
    expect(isBuiltInSkip('shop.example', '/checkout/start')).toBe(true);
    expect(isBuiltInSkip('shop.example', '/cart')).toBe(true);
    expect(isBuiltInSkip('shop.example', '/payment')).toBe(true);
    expect(isBuiltInSkip('mail.example.com', '/compose')).toBe(true);
    expect(isBuiltInSkip('github.com', '/login')).toBe(true);
    expect(isBuiltInSkip('example.com', '/wp-login.php')).toBe(true);
    expect(isBuiltInSkip('nytimes.com', '/world')).toBe(false);
    expect(isBuiltInSkip('github.com', '/wordtide/wordtide')).toBe(false);
    expect(isBuiltInSkip('blog.example', '/author/jane')).toBe(false);
    expect(isBuiltInSkip('blog.example', '/login-tips')).toBe(false);
    expect(isBuiltInSkip('shop.example', '/products')).toBe(false);
    expect(isBuiltInSkip('nytimes.com', '/account')).toBe(false);
  });

  it('takes a host name, not a page address', () => {
    expect(isBuiltInSkip('https://paypal.com', '/')).toBe(false);
    expect(isBuiltInSkip('paypal.com', '/')).toBe(true);
  });
});

describe('a trailing dot and capitals in the address', () => {
  const sites = ['example.com'];
  it('still match', () => {
    expect(isSiteDisabled(sites, 'example.com.')).toBe(true);
    expect(isSiteDisabled(sites, 'www.example.com.')).toBe(true);
    expect(isSiteDisabled(sites, 'WWW.Example.COM')).toBe(true);
    expect(isSiteDisabled(sites, 'notexample.com.')).toBe(false);
  });
});

describe('sitesWithout', () => {
  it('takes out the host and every parent domain above it, and nothing else', () => {
    expect(sitesWithout(['example.com', 'www.example.com', 'other.org', 'blog.example.com'], 'www.example.com')).toEqual(['other.org', 'blog.example.com']);
    expect(sitesWithout(['example.com'], 'example.com.')).toEqual([]);
    expect(sitesWithout(['example.com'], 'notexample.com')).toEqual(['example.com']);
  });
});

describe('siteToDisable', () => {
  it.each([
    ['www.example.com', 'example.com'],
    ['WWW.Example.COM', 'example.com'],
    ['www.example.com.', 'example.com'],
    ['example.com', 'example.com'],
    ['mail.google.com', 'mail.google.com'],
    ['www.news.example.co.uk', 'news.example.co.uk'],
    ['www2.example.com', 'www2.example.com'],
    ['www.com', 'www.com'],
    ['WWW.COM', 'www.com'],
  ])('turns %j into %j', (host, site) => expect(siteToDisable(host)).toBe(site));
});

describe('sitesWith', () => {
  it('saves www as the site itself, so the apex and other subdomains are off too', () => {
    expect(sitesWith([], 'www.example.com')).toEqual(['example.com']);
    expect(sitesWith(['other.org'], 'WWW.Example.COM.')).toEqual(['other.org', 'example.com']);
    const sites = sitesWith([], 'www.example.com');
    expect(isSiteDisabled(sites, 'example.com')).toBe(true);
    expect(isSiteDisabled(sites, 'www.example.com')).toBe(true);
    expect(isSiteDisabled(sites, 'news.example.com')).toBe(true);
  });
  it('leaves other hosts alone', () => {
    expect(sitesWith([], 'mail.google.com')).toEqual(['mail.google.com']);
  });
  it('does not turn off every .com site when the host is only www.com', () => {
    expect(sitesWith([], 'www.com')).toEqual(['www.com']);
    expect(isSiteDisabled(sitesWith([], 'www.com'), 'www.com')).toBe(true);
    expect(isSiteDisabled(sitesWith([], 'www.com'), 'nytimes.com')).toBe(false);
  });
  it('does not add a host that a parent domain already covers', () => {
    expect(sitesWith(['example.com'], 'www.example.com')).toEqual(['example.com']);
    expect(sitesWith(['example.com', 'other.org'], 'news.example.com')).toEqual(['example.com', 'other.org']);
  });
  it('drops subdomain entries the new site now covers', () => {
    expect(sitesWith(['www.example.com', 'other.org'], 'example.com')).toEqual(['other.org', 'example.com']);
    expect(sitesWith(['news.example.com', 'other.org'], 'www.example.com')).toEqual(['other.org', 'example.com']);
  });
  it('turning the current www host back on removes the saved apex', () => {
    expect(sitesWithout(sitesWith([], 'www.example.com'), 'www.example.com')).toEqual([]);
  });
});
