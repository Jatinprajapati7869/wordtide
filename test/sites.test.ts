import { describe, expect, it } from 'vitest';
import { isSiteDisabled, normalizeHost, siteToDisable, sitesWith, sitesWithout, SKIP_HOSTS } from '../src/lib/sites';

describe('normalizeHost', () => {
  it.each([
    ['example.com', 'example.com'],
    ['  Example.COM  ', 'example.com'],
    ['https://www.example.com/some/page?x=1#top', 'www.example.com'],
    ['example.com:8080/path', 'example.com'],
    ['news.example.co.uk.', 'news.example.co.uk'],
  ])('turns %j into %j', (input, host) => expect(normalizeHost(input)).toBe(host));

  it.each(['', '   ', 'not a site', 'exa mple.com', '-bad.com', 'a..b', 'https://', 'http://exa_mple.com'])(
    'rejects %j',
    (input) => expect(normalizeHost(input)).toBeNull(),
  );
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
  it('matches a saved host from a page address, including a subdomain', () => {
    expect(isSiteDisabled(sites, 'https://www.example.com/world/article')).toBe(true);
    expect(isSiteDisabled(sites, 'https://news.example.com/world/article')).toBe(true);
    expect(isSiteDisabled(sites, 'https://notexample.com/world')).toBe(false);
  });
});

describe('built-in skips', () => {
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
    ['accounts.google.com', 'a sign-in host'],
    ['login.microsoftonline.com', 'a sign-in host'],
    ['paypal.com', 'payments'],
    ['www.paypal.com', 'a payment subdomain'],
    ['chase.com', 'a bank'],
    ['secure.chase.com', 'a bank subdomain'],
    ['1password.com', 'a password manager'],
    ['notion.so', 'a notes editor'],
    ['figma.com', 'a design editor'],
  ])('stays off on %s (%s) with an empty user list', (host) => {
    expect(isSiteDisabled([], host)).toBe(true);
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
  ])('still runs on ordinary reading sites such as %s', (host) => {
    expect(isSiteDisabled([], host)).toBe(false);
  });

  it('stays off on documentation hosts, not the rest of the site', () => {
    expect(isSiteDisabled([], 'docs.python.org')).toBe(true);
    expect(isSiteDisabled([], 'developer.mozilla.org')).toBe(true);
    expect(isSiteDisabled([], 'developers.google.com')).toBe(true);
    expect(isSiteDisabled([], 'learn.microsoft.com')).toBe(true);
    expect(isSiteDisabled([], 'wordtide.readthedocs.io')).toBe(true);
    expect(isSiteDisabled([], 'python.org')).toBe(false);
    expect(isSiteDisabled([], 'mozilla.org')).toBe(false);
    expect(isSiteDisabled([], 'google.com')).toBe(false);
  });

  it('stays off on .bank hosts and still runs on localhost', () => {
    expect(isSiteDisabled([], 'firstcitizens.bank')).toBe(true);
    expect(isSiteDisabled([], 'localhost')).toBe(false);
    expect(isSiteDisabled([], '127.0.0.1')).toBe(false);
  });

  it('stays off on login, checkout and compose paths of otherwise allowed sites', () => {
    expect(isSiteDisabled([], 'https://nytimes.com/login')).toBe(true);
    expect(isSiteDisabled([], 'https://nytimes.com/account/login')).toBe(true);
    expect(isSiteDisabled([], 'https://shop.example/checkout')).toBe(true);
    expect(isSiteDisabled([], 'https://shop.example/cart')).toBe(true);
    expect(isSiteDisabled([], 'https://shop.example/payment')).toBe(true);
    expect(isSiteDisabled([], 'https://mail.example.com/compose')).toBe(true);
    expect(isSiteDisabled([], 'https://github.com/login')).toBe(true);
    expect(isSiteDisabled([], 'github.com/login')).toBe(true);
    expect(isSiteDisabled([], 'shop.example', '/checkout/start')).toBe(true);
    expect(isSiteDisabled([], 'example.com', '/wp-login.php')).toBe(true);
    expect(isSiteDisabled([], 'https://nytimes.com/world')).toBe(false);
    expect(isSiteDisabled([], 'https://github.com/wordtide/wordtide')).toBe(false);
    expect(isSiteDisabled([], 'https://blog.example/author/jane')).toBe(false);
    expect(isSiteDisabled([], 'https://blog.example/login-tips')).toBe(false);
    expect(isSiteDisabled([], 'shop.example', '/products')).toBe(false);
  });

  it('keeps the saved list as the reader\'s choices, even for a built-in skip host', () => {
    expect(sitesWith([], 'paypal.com')).toEqual(['paypal.com']);
    expect(sitesWithout(['paypal.com'], 'paypal.com')).toEqual([]);
  });

  it('uses this page\'s path when the host is location.hostname', () => {
    const previous = `${location.pathname}${location.search}${location.hash}` || '/';
    history.pushState({}, '', '/login');
    try {
      expect(isSiteDisabled([], location.hostname)).toBe(true);
    } finally {
      history.pushState({}, '', previous);
    }
    expect(isSiteDisabled([], location.hostname)).toBe(false);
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
