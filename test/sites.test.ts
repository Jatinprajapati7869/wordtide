import { describe, expect, it } from 'vitest';
import { isSiteDisabled, normalizeHost, siteToDisable, sitesWith, sitesWithout } from '../src/lib/sites';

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
