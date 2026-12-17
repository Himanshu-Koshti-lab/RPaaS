import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['server/test/**/*.test.ts', 'servicenow-mock/test/**/*.test.{js,ts}'],
    env: {
      NODE_ENV: 'test',
      SESSION_SECRET: 'test-session-secret',
      SN_INSTANCE_URL: 'http://sn.test',
      SN_CLIENT_ID: 'id',
      SN_CLIENT_SECRET: 'secret',
      SN_WEBHOOK_SECRET: 'test-webhook-secret',
      // Database tests run only when TEST_DATABASE_URL is set; they use their own schema
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://unused:unused@127.0.0.1:1/unused',
      DB_SCHEMA: 'rpaas_test',
      // Sign in with Heimdall (oidc.test.ts): one account mapped to a ServiceNow user, one by its own email
      HEIMDALL_ISSUER: 'http://heimdall.test',
      HEIMDALL_CLIENT_SECRET: 'test-client-secret',
      RPAAS_HEIMDALL_USERS: 'sub-mapped=abel.tuter@example.com, sub-own',
    },
  },
});
