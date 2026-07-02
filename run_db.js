require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL
});

async function run() {
  try {
    console.log('Running migrations...');
    const migration = fs.readFileSync(path.join(__dirname, 'src/migrations/001_create_tables.sql'), 'utf-8');
    await pool.query(migration);
    console.log('Migrations complete.');

    console.log('Running seeds...');
    const seed = fs.readFileSync(path.join(__dirname, 'src/seeds/seed.sql'), 'utf-8');
    await pool.query(seed);
    console.log('Seeds complete.');
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  } finally {
    pool.end();
  }
}

run();
