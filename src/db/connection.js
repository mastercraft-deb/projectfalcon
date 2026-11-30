import pg from 'pg';
import dotenv from 'dotenv';

// Garante que o .env já foi lido antes de criar o pool
// (os imports do ES Modules rodam antes do dotenv.config() do server.js)
dotenv.config();

const { Pool } = pg;

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    // Supabase exige SSL
    ssl: { rejectUnauthorized: false },
    max: 10,
});

pool.on('error', (err) => {
    console.error('[Galea] Erro inesperado no pool do banco:', err.message);
});

export async function testarConexao() {
    if (!process.env.DATABASE_URL) return false;
    try {
        await pool.query('SELECT 1');
        return true;
    } catch (err) {
        console.error('[Galea] Falha ao conectar no banco:', err.message);
        return false;
    }
}

export default pool;