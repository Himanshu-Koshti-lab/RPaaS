import { config } from './config';
import { createApp } from './app';
import { migrate } from './db/migrate';

migrate()
  .then(() => {
    createApp().listen(config.PORT, () => console.log(`Server on :${config.PORT} → ServiceNow ${config.SN_INSTANCE_URL}`));
  })
  .catch((e) => {
    console.error('Could not prepare the database:', e.message ?? e);
    console.error('Is Postgres running? Start it with: npm run db:up');
    process.exit(1);
  });
