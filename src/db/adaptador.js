// Camada fina entre o código das rotas e o mysql2.
// As consultas do projeto usam $1, $2... (e "INSERT ... RETURNING id"); aqui elas viram
// "?" do MySQL/MariaDB. Assim o resto do código não precisa saber qual banco está embaixo.
//
// Regras:
//  - $n é trocado por "?"; se o mesmo $n aparece duas vezes, o valor é repetido na ordem certa.
//  - "INSERT ... RETURNING id" no FIM da consulta vira um INSERT normal e devolve o id novo
//    (MySQL não tem RETURNING). Qualquer outro RETURNING dá erro claro.
//  - O resultado tem o mesmo formato de antes: { rows, rowCount, insertId }.

export function converter(sql, params = []) {
    const valores = [];
    const texto = sql.replace(/\$(\d+)/g, (_, n) => {
        const i = Number(n) - 1;
        if (i < 0 || i >= params.length) {
            throw new Error(`A consulta usa $${n}, mas só foram passados ${params.length} parâmetro(s).`);
        }
        const v = params[i];
        valores.push(v === undefined ? null : v);
        return '?';
    });
    return { texto, valores };
}

const FIM_RETURNING_ID = /\s+RETURNING\s+id\s*$/i;

// conn: pool ou conexão do mysql2/promise (qualquer objeto com query(sql, valores))
export async function executar(conn, sql, params) {
    let { texto, valores } = converter(sql, params);

    const pedeId = FIM_RETURNING_ID.test(texto);
    if (pedeId) {
        if (!/^\s*INSERT\b/i.test(texto)) throw new Error('RETURNING id só funciona em INSERT.');
        texto = texto.replace(FIM_RETURNING_ID, '');
    }
    if (/\bRETURNING\b/i.test(texto)) {
        throw new Error('RETURNING não é suportado no MySQL/MariaDB: faça um SELECT depois.');
    }

    const [resultado] = await conn.query(texto, valores);

    if (Array.isArray(resultado)) {
        return { rows: resultado, rowCount: resultado.length, insertId: 0 };
    }
    return {
        rows: pedeId ? [{ id: resultado.insertId }] : [],
        rowCount: resultado.affectedRows,
        insertId: resultado.insertId,
    };
}
