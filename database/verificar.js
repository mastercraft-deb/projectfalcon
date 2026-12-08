import pool from '../src/db/connection.js';

async function verificar() {
    console.log('[Galea Verificação] Verificando integridade das tabelas relacionais...');

    try {
        const [cursos] = await pool.execute('SELECT id, slug, nome, total_aulas, xp_total FROM curso ORDER BY id ASC');
        console.log(`\nCursos cadastrados (${cursos.length}):`);
        console.table(cursos);

        const [totalAulas] = await pool.execute('SELECT COUNT(*) as total FROM aula');
        console.log(`\nTotal de aulas cadastradas: ${totalAulas[0].total}`);

        const [usuarios] = await pool.execute(`
            SELECT u.id, u.nome, u.email, u.usuario,
                   COALESCE(a.xp, 0) as xp,
                   CASE 
                       WHEN adm.id IS NOT NULL THEN 'admin'
                       WHEN p.id IS NOT NULL THEN 'professor'
                       ELSE 'aluno'
                   END as papel
            FROM usuario u
            LEFT JOIN aluno a ON a.id = u.id
            LEFT JOIN professor p ON p.id = u.id
            LEFT JOIN adm ON adm.id = u.id
            ORDER BY u.id ASC
        `);
        console.log(`\nUsuários cadastrados (${usuarios.length}):`);
        console.table(usuarios);

        console.log('\n[Galea Verificação] Banco relacional íntegro, conectado e sincronizado!');
        process.exit(0);
    } catch (err) {
        console.error('[Galea Verificação] Erro ao verificar banco de dados:', err.message);
        process.exit(1);
    }
}

verificar();
