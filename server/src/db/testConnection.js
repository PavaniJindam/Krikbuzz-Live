import pool from './pool.js';

async function testConnection() {
  try {
    const result = await pool.query('SELECT 1 AS connected');
    if (result.rows[0]?.connected === 1) {
      console.log('Database connection successful: SELECT 1 returned 1.');
      process.exitCode = 0;
    } else {
      console.error('Database connection check returned an unexpected result.');
      process.exitCode = 1;
    }
  } catch (err) {
    console.error(
      `Database connection failed${err.code ? ` [${err.code}]` : ''}: ${err.message}`
    );
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

testConnection();
