import { env } from './config/env';
import { app } from './app';
import { startForwardRetry } from './modules/mpesa/mpesa.service';

const port = Number(process.env.PORT ?? env.port);
app.listen(port, () => console.log(`Ecosystem API on port ${port}`));
startForwardRetry();
startReminders();
import { startReminders } from './jobs/reminders';
