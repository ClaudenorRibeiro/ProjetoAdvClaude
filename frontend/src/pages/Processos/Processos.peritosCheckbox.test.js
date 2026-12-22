import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const codigo = readFileSync(join(process.cwd(), 'src/pages/Processos/Processos.js'), 'utf8');

describe('Peritos do processo — campo raramente usado, some atrás de um checkbox', () => {
  it('Novo Processo: começa com o checkbox desmarcado (campo oculto)', () => {
    expect(codigo).toContain('const [mostrarPeritos, setMostrarPeritos] = useState(false);');
  });

  it('Editar Processo: começa marcado (campo visível) se o processo já tiver pelo menos um perito', () => {
    expect(codigo).toContain("const [mostrarPeritos, setMostrarPeritos] = useState((processo.peritos || []).length > 0);");
  });

  it('as duas janelas escondem o campo de busca atrás de "mostrarPeritos &&"', () => {
    const ocorrencias = [...codigo.matchAll(/\{mostrarPeritos && \(/g)];
    expect(ocorrencias.length).toBe(2);
  });

  it('a busca de perito só traz gente com profissão de perito (somente_peritos), nas duas janelas', () => {
    const ocorrencias = [...codigo.matchAll(/buscarPessoas\(e\.target\.value, tipoPerito, setResultPerito, \{ somente_peritos: 1 \}\)/g)];
    expect(ocorrencias.length).toBe(2);
  });
});
