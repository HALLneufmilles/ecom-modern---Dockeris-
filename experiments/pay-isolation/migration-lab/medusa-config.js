'use strict';
// Deliberately raw config: defineConfig would add native modules and plugins.
// Never import the application's config or call loadEnv here.
const { ModulesDefinition } = require('@medusajs/modules-sdk');
const modules = Object.fromEntries(Object.keys(ModulesDefinition).map(k => [k, false]));
modules.r649Probe = {
  resolve: require.resolve('./probe'),
  options: {},
  definition: { key: 'r649Probe', label: 'Disposable migration proof',
    isQueryable: false, dependencies: [] }
};
module.exports = {
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    databaseSchema: 'public',
    databaseDriverOptions: { connection: { ssl: false }, pool: { min: 0, max: 2 } },
    http: { jwtSecret: 'disposable-proof-only', cookieSecret: 'disposable-proof-only' }
  },
  modules, plugins: [], featureFlags: {}, admin: { disable: true }
};
