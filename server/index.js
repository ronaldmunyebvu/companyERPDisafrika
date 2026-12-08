import app from './app.js';
import { initDb } from './db.js';

const port = Number(process.env.PORT) || 4000;

try {
  await initDb();
  console.log('Connected to Postgres database');
} catch (error) {
  console.error('Failed to initialise the database:', error.message);
  process.exit(1);
}

app.listen(port, () => {
  console.log(`Disafrika Accounts API running at http://localhost:${port}`);
});
