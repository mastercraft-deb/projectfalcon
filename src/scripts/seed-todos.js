// Cadastra no banco os 6 cursos do site (pages/courses/<slug>.html + script/conteudo/<slug>.js).
//   npm run seed:teste         -> só confere os arquivos, não grava nada
//   npm run seed               -> grava no banco (para cada curso já cadastrado dá erro, sem mexer nele)
//   npm run seed -- --recriar  -> apaga e cadastra de novo cada curso
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const seed = path.join(raiz, 'src/scripts/seed-curso.js');
const extras = process.argv.slice(2);
const cursos = ['fisica', 'quimica', 'python', 'web', 'ingles', 'matematica'];

let falhou = 0;
for (const slug of cursos) {
    console.log(`\n=== ${slug} ===`);
    const r = spawnSync(process.execPath, [
        seed, slug, `pages/courses/${slug}.html`, `script/conteudo/${slug}.js`, ...extras,
    ], { cwd: raiz, stdio: 'inherit' });
    if (r.status !== 0) falhou++;
}
if (falhou) {
    console.error(`\n${falhou} curso(s) com erro.`);
    process.exitCode = 1;
}
