import { config } from './config';
import { createApp } from './app';

createApp().listen(config.PORT, () => console.log(`Server on :${config.PORT} → ServiceNow ${config.SN_INSTANCE_URL}`));
