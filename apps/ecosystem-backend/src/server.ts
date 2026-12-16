import { env } from './config/env';
import { app } from './app';

const port = Number(process.env.PORT ?? env.port);
app.listen(port, () => console.log(`Ecosystem API on port ${port}`));