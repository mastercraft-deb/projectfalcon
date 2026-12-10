import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import { executar } from './adaptador.js';

// Garante que o .env já foi lido antes de criar o pool
// (os imports do ES Modules rodam antes do dotenv.config() do server.js)
dotenv.config();

const configurado = () => Boolean(process.env.DB_USER && process.env.DB_NAME);

const pool = mysql.createPool({
    // Na Hostinger, com o site e o banco na mesma conta, use 127.0.0.1 (não "localhost")
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    charset: 'utf8mb4',
    waitForConnections: true,
    connectionLimit: 10,
    dateStrings: true,      // DATE/TIMESTAMP chegam como texto, sem trocar de fuso
    decimalNumbers: true,   // DECIMAL chega como número, não como texto
    // Só para conectar de FORA da hospedagem: criptografa o trajeto (não confere o certificado)
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

const db = {
    query: (sql, params) => executar(pool, sql, params),

    // conexão exclusiva para transações: BEGIN ... COMMIT/ROLLBACK ... release()
    async connect() {
        const conn = await pool.getConnection();
        return {
            query: (sql, params) => executar(conn, sql, params),
            release: () => conn.release(),
        };
    },

    end: () => pool.end(),
};

export async function testarConexao() {
    if (!configurado()) return false;
    try {
        await db.query('SELECT 1');
        return true;
    } catch (err) {
        console.error('[Galea] Falha ao conectar no banco:', err.message);
        return false;
    }
}

export default db;
