import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  outDir: 'output',
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: '__MSG_extName__',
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
