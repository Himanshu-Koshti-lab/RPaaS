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
    },
  },
});
