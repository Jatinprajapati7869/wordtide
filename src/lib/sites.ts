/** Turns what a person typed or pasted (a host name or a page address) into a lowercase host name, or null if it is not one. */
export function normalizeHost(input: string): string | null {
  const text = input.trim().toLowerCase();
  let host: string;
  try {
    host = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(text) ? text : `https://${text}`).hostname;
  } catch {
    return null;
  }
  host = host.replace(/\.$/, '');
  // URL already parses and canonicalizes bracketed IPv6 literals; malformed ones throw above.
  const valid = /^\[|^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(host);
  return valid ? host : null;
}

const MAX_SITES = 2000;

/** Keep the first MAX_SITES distinct valid hosts from a backup or sync value, in input order. */
export function normalizeDisabledSites(sites: readonly unknown[]): string[] {
  const hosts = new Set<string>();
  for (const site of sites) {
    if (typeof site !== 'string') continue;
    const host = normalizeHost(site);
    if (host && hosts.add(host).size === MAX_SITES) break;
  }
  return [...hosts];
}

/** The host as saved in the list: lowercase, without the trailing dot a page address can carry (`example.com.`). */
export const canonicalHost = (host: string): string => host.toLowerCase().replace(/\.$/, '');

const covers = (site: string, host: string) => host === site || host.endsWith(`.${site}`);

/**
 * Hosts where swapping words would get in the way: editors, webmail, sign-in
 * and payments. A listed host also covers its subdomains. Article sites stay off this list.
 */
export const SKIP_HOSTS: readonly string[] = [
  'accounts.google.com',
  'myaccount.google.com',
  'pay.google.com',
  'payments.google.com',
  'checkout.google.com',
  'mail.google.com',
  'docs.google.com',
  'sheets.google.com',
  'slides.google.com',
  'forms.google.com',
  'login.microsoftonline.com',
  'login.microsoft.com',
  'account.microsoft.com',
  'login.live.com',
  'account.live.com',
  'signup.live.com',
  'office.com',
  'microsoft365.com',
  'office365.com',
  'officeapps.live.com',
  'onedrive.live.com',
  'outlook.live.com',
  'outlook.office.com',
  'outlook.office365.com',
  'appleid.apple.com',
  'id.apple.com',
  'auth0.com',
  'okta.com',
  '1password.com',
  'bitwarden.com',
  'lastpass.com',
  'dashlane.com',
  'keepersecurity.com',
  'paypal.com',
  'stripe.com',
  'square.com',
  'venmo.com',
  'chase.com',
  'bankofamerica.com',
  'wellsfargo.com',
  'capitalone.com',
  'americanexpress.com',
  'discover.com',
  'citi.com',
  'citibank.com',
  'hsbc.com',
  'barclays.co.uk',
  'wise.com',
  'revolut.com',
  'coinbase.com',
  'binance.com',
  'monzo.com',
  'n26.com',
  'vscode.dev',
  'github.dev',
  'codesandbox.io',
  'stackblitz.com',
  'jsbin.com',
  'codepen.io',
  'replit.com',
  'jsfiddle.net',
  'leetcode.com',
  'hackerrank.com',
  'coderpad.io',
  'mail.yahoo.com',
  'mail.proton.me',
  'app.fastmail.com',
  'app.hey.com',
  'mail.zoho.com',
  'www.icloud.com',
  'outlook.office365.us',
  'notion.so',
  'figma.com',
];

/** Path segments that mean sign-in, checkout, or compose, including `login.php`. */
const SKIP_PATH_SEGMENTS = new Set([
  'login',
  'log-in',
  'signin',
  'sign-in',
  'signin-oidc',
  'signup',
  'sign-up',
  'register',
  'checkout',
  'cart',
  'basket',
  'payment',
  'payments',
  'billing',
  'pay',
  'compose',
  'auth',
  'oauth',
  'authorize',
  'sso',
  'saml',
  'saml2',
  'password',
  'passwd',
  'reset-password',
  'forgot-password',
  'change-password',
  'changepassword',
  'wp-login',
  'wp-admin',
]);

function isSensitivePath(path: string): boolean {
  return path
    .toLowerCase()
    .split('/')
    .filter(Boolean)
    .map((part) => part.replace(/\.(html?|php|aspx?|jsp|cgi)$/i, ''))
    .some((part) => SKIP_PATH_SEGMENTS.has(part));
}

/**
 * True when swapping this host (and optional path) would get in the way.
 * `host` is a host name, not a page address. Documentation sites are left alone.
 */
export function isBuiltInSkip(host: string, path = '/'): boolean {
  const here = canonicalHost(host);
  if (here === 'bank' || here.endsWith('.bank')) return true;
  if (SKIP_HOSTS.some((site) => covers(site, here))) return true;
  return isSensitivePath(path);
}

/**
 * The host stored when turning a site off. A leading `www.` is the site itself, so pausing
 * www.example.com also pauses example.com and news.example.com. Other labels stay (`mail.google.com`).
 * `www.com` stays `www.com`: stripping that `www.` would leave the TLD `com` and turn every .com site off.
 */
export function siteToDisable(host: string): string {
  const here = canonicalHost(host);
  const rest = here.startsWith('www.') ? here.slice(4) : here;
  return rest.includes('.') ? rest : here;
}

/** True when `host` is one of the sites, or a subdomain of one. Turning off example.com also turns it off on www.example.com. */
export function isSiteDisabled(sites: readonly string[], host: string): boolean {
  const here = canonicalHost(host);
  return sites.some((site) => covers(site, here));
}

/** The sites without any entry that keeps wordtide off at `host`: the host itself and the parent domains above it. */
export function sitesWithout(sites: readonly string[], host: string): string[] {
  const here = canonicalHost(host);
  return sites.filter((site) => !covers(site, here));
}

/**
 * The list with `host` turned off. Uses `siteToDisable`, skips the add when a parent already covers
 * it, and drops subdomain entries the new site now covers.
 */
export function sitesWith(sites: readonly string[], host: string): string[] {
  const added = siteToDisable(host);
  if (isSiteDisabled(sites, added)) return [...sites];
  return [...sites.filter((site) => !covers(added, canonicalHost(site))), added];
}
