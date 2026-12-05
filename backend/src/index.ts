import 'dotenv/config';
import { app } from './app.js';
import { startPeriodicSync } from './imports/sync.js';

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`API sur http://localhost:${port}`));
startPeriodicSync();
