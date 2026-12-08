import { defineConfig } from 'wxt';

export default defineConfig({
  manifestVersion: 3,
  manifest: {
    name: 'X Account Age Filter',
    description: 'Hide activity from new X accounts, with local allowlist and mutual-connection exceptions.',
    version: '0.1.0',
    permissions: ['storage'],
    host_permissions: ['https://x.com/*'],
    browser_specific_settings: {
      gecko: {
        id: '@x-account-age-filter.local',
        strict_min_version: '128.0',
        data_collection_permissions: {
          required: ['none'],
        },
      },
    },
  },
});
