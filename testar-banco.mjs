import mysql from 'mysql2/promise';
import 'dotenv/config';
try {
  const c = await mysql.createConnection({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME, ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  });
  console.log('OK, conectou. Host usado:', process.env.DB_HOST, '| usuário:', process.env.DB_USER);
  await c.end();
} catch (e) { console.log('ERRO:', e.code, e.message); }