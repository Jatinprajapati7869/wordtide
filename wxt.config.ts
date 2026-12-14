import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  outDir: 'output',
  manifestVersion: 3,
  // The store screenshots are not source; keep them out of the zip that Firefox reviewers read.
  zip: { excludeSources: ['docs/store-assets/**'] },
  manifest: ({ browser }) => ({
    // Chrome and Edge take the store name from the manifest, so it says what the extension does. Firefox's name field is 50 characters.
    name: browser === 'firefox' ? '__MSG_extName__' : '__MSG_extStoreName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    icons: { 16: 'icons/16.png', 32: 'icons/32.png', 48: 'icons/48.png', 128: 'icons/128.png' },
    permissions: ['storage', 'activeTab'],
    // Alt+Shift+W is not a Chrome, Edge or Firefox built-in (Ctrl+Shift+W closes the window).
    commands: {
      toggle: {
        suggested_key: { default: 'Alt+Shift+W' },
        description: '__MSG_cmdToggle__',
      },
    },
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: { id: 'wordtide@jatinprajapati', data_collection_permissions: { required: ['none'] } },
      },
    }),
  }),
});
