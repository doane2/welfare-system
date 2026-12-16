import { env } from './config/env';
import { app } from './app';

app.listen(env.port, () => console.log(`Ecosystem API on http://localhost:${env.port}`));
