const { Client } = require('pg');
const fs = require('fs');
(async () => {
  const url = new URL(process.env.DATABASE_URL);
  const name = url.pathname.slice(1);
  url.pathname = '/postgres';
  const root = new Client({ connectionString: url.href });
  await root.connect();
  if (!(await root.query('SELECT 1 FROM pg_database WHERE datname=$1', [name])).rowCount) await root.query(`CREATE DATABASE "${name}"`);
  await root.end();
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(fs.readFileSync('schema.sql', 'utf8'));
  if (!(await db.query('SELECT 1 FROM cards')).rowCount)
    for (const [i, e] of ['💄','💅','🧴','🪞','🌸','✨','🧼','👄'].entries())
      await db.query('INSERT INTO cards (name,image) VALUES ($1,$2)', ['Demo ' + (i + 1),
        'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50" y="72" font-size="60" text-anchor="middle">${e}</text></svg>`)]);
  await db.end();
  console.log('Database ready');
})().catch(e => { console.error(e.message); process.exit(1); });
