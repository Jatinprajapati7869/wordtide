import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  outDir: 'output',
  manifestVersion: 3,
  // Store screenshots, local verify captures, and packaged zips are not source.
  zip: { excludeSources: ['docs/store-assets/**', 'screenshots/**', 'release/**', '**/__pycache__/**'] },
  manifest: ({ browser }) => ({
    // Chrome and Edge take the store name from the manifest, so it says what the extension does. Firefox's name field is 50 characters.
    name: browser === 'firefox' ? '__MSG_extName__' : '__MSG_extStoreName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    icons: { 16: 'icons/16.png', 32: 'icons/32.png', 48: 'icons/48.png', 128: 'icons/128.png' },
    // storage: settings and word marks (local, and sync when the user turns that on).
    // activeTab: the popup reads this tab's host for "Off on this site".
    // No host_permissions: the content script match injects on pages. Nothing calls permissions.request.
    permissions: ['storage', 'activeTab'],
    // Extension pages ship their own scripts. They do not eval or load plugins.
    // connect-src 'self' keeps packaged files (runtime.getURL) fetchable; 'none' would block that.
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'none'; connect-src 'self'",
    },
    // Alt+Shift+W/N/P avoid Chrome, Edge and Firefox built-ins (Ctrl+Shift+W/N/P open/close windows).
    commands: {
      toggle: {
        suggested_key: { default: 'Alt+Shift+W' },
        description: '__MSG_cmdToggle__',
      },
      'next-word': {
        suggested_key: { default: 'Alt+Shift+N' },
        description: '__MSG_cmdNextWord__',
      },
      'prev-word': {
        suggested_key: { default: 'Alt+Shift+P' },
        description: '__MSG_cmdPrevWord__',
      },
    },
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: 'wordtide@jatinprajapati',
          // data_collection_permissions is only read from Firefox 140. A lower floor makes addons-linter warn and ignores the key.
          strict_min_version: '140.0',
          data_collection_permissions: { required: ['none'] },
        },
      },
    }),
  }),
});
