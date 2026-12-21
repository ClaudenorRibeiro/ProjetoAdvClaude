import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Achado real (20/12/2026): salvarModulo() tinha catch sem parâmetro, sempre mostrando "Erro ao
// salvar" — a mensagem específica do backend (ex.: "senha incorreta...") nunca chegava na tela,
// em NENHUM módulo de Configurações > Integrações (Nota Fiscal incluída).
const diretorio = path.dirname(fileURLToPath(import.meta.url));
const codigo = fs.readFileSync(path.join(diretorio, 'Configuracoes.js'), 'utf8');

describe('Configurações > Integrações: salvar mostra a mensagem real do servidor', () => {
  it('salvarModulo() captura o erro e usa err.response?.data?.mensagem (não um catch mudo)', () => {
    const inicio = codigo.indexOf('async function salvarModulo');
    expect(inicio).toBeGreaterThan(-1);
    const fim = codigo.indexOf('\n}', inicio);
    const trecho = codigo.slice(inicio, fim);
    expect(trecho).toMatch(/catch \(err\)/);
    expect(trecho).toMatch(/err\.response\?\.\s*data\?\.\s*mensagem \|\| 'Erro ao salvar'/);
  });
});
