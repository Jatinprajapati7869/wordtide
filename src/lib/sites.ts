/** Turns what a person typed or pasted (a host name or a page address) into a lowercase host name, or null if it is not one. */
export function normalizeHost(input: string): string | null {
  const text = input.trim().toLowerCase();
  if (!text) return null;
  let host: string;
  try {
    host = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(text) ? text : `https://${text}`).hostname;
  } catch {
    return null;
  }
  host = host.replace(/\.$/, '');
  const valid = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(host);
  return valid ? host : null;
}

/** The host as saved in the list: lowercase, without the trailing dot a page address can carry (`example.com.`). */
export const canonicalHost = (host: string): string => host.toLowerCase().replace(/\.$/, '');

const covers = (site: string, host: string) => host === site || host.endsWith(`.${site}`);

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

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
  'account',
]);

function pagePlace(input: string): { host: string; path?: string } {
  const text = input.trim();
  if (HAS_SCHEME.test(text) || text.includes('/')) {
    try {
      const url = new URL(HAS_SCHEME.test(text) ? text : `https://${text}`);
      return { host: canonicalHost(url.hostname), path: url.pathname || '/' };
    } catch {
      return { host: canonicalHost(text) };
    }
  }
  return { host: canonicalHost(text) };
}

/** When the content script passes `location.hostname`, use this page's path so /login is skipped. */
function pathOnThisPage(host: string): string {
  try {
    if (typeof location === 'undefined') return '/';
    if (canonicalHost(location.hostname) !== host) return '/';
    return location.pathname || '/';
  } catch {
    return '/';
  }
}

function isDocsHost(host: string): boolean {
  if (host === 'readthedocs.io' || host.endsWith('.readthedocs.io')) return true;
  if (host === 'readthedocs.org' || host.endsWith('.readthedocs.org')) return true;
  if (host === 'learn.microsoft.com' || host.endsWith('.learn.microsoft.com')) return true;
  const labels = host.split('.');
  const first = labels[0];
  return labels.length >= 3 && (first === 'docs' || first === 'developer' || first === 'developers');
}

function isSensitivePath(path: string): boolean {
  return path
    .toLowerCase()
    .split('/')
    .filter(Boolean)
    .map((part) => part.replace(/\.(html?|php|aspx?|jsp|cgi)$/i, ''))
    .some((part) => SKIP_PATH_SEGMENTS.has(part));
}

function isUnsafePlace(host: string, path: string): boolean {
  if (host === 'bank' || host.endsWith('.bank')) return true;
  if (SKIP_HOSTS.some((site) => covers(site, host))) return true;
  if (isDocsHost(host)) return true;
  return isSensitivePath(path);
}

function isListed(sites: readonly string[], host: string): boolean {
  return sites.some((site) => covers(canonicalHost(site), host));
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

/**
 * True when `host` is one of the sites, or a subdomain of one, or a built-in skip.
 * Turning off example.com also turns it off on www.example.com. `host` may be a
 * host name or a page address; a third `path` is used when the caller has one.
 * The content script passes `location.hostname`, and on that same page a login
 * or checkout path is skipped too.
 */
export function isSiteDisabled(sites: readonly string[], host: string, path?: string): boolean {
  const page = pagePlace(host);
  const here = page.host;
  const herePath = path ?? page.path ?? pathOnThisPage(here);
  return isUnsafePlace(here, herePath) || isListed(sites, here);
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
  if (isListed(sites, added)) return [...sites];
  return [...sites.filter((site) => !covers(added, canonicalHost(site))), added];
}
