import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Nota Fiscal: campo "Próximo número de DPS" (22/12/2026) — mudar esse número é uma ação
// sensível (muda a numeração fiscal oficial enviada ao governo), então precisa confirmar a
// senha do administrador antes de salvar. Ver backend: configuracaoController.js (salvarIntegracao).
const diretorio = path.dirname(fileURLToPath(import.meta.url));
const codigo = fs.readFileSync(path.join(diretorio, 'Configuracoes.js'), 'utf8');

function trechoDaFuncao(nomeInicio) {
  const inicio = codigo.indexOf(nomeInicio);
  expect(inicio, `não achei "${nomeInicio}" em Configuracoes.js`).toBeGreaterThan(-1);
  const fim = codigo.indexOf('\n  }', inicio);
  return codigo.slice(inicio, fim);
}

describe('Configurações > Nota Fiscal: campo "Próximo número de DPS"', () => {
  it('a tela tem o campo, só com dígitos, e um texto avisando que é diferente do número da NFS-e', () => {
    expect(codigo).toMatch(/aria-label="Próximo número de DPS"/);
    expect(codigo).toMatch(/setModulo\('nfse','proximoNumeroDps', e\.target\.value\.replace\(\/\\D\/g, ''\)\)/);
  });

  it('salvarModulo(\'nfse\') abre o modal de senha quando o número digitado é diferente do que veio do servidor, e NÃO salva direto', () => {
    const trecho = trechoDaFuncao('async function salvarModulo');
    expect(trecho).toMatch(/numeroDigitado !== nfseNumeroDpsOriginalRef\.current/);
    expect(trecho).toMatch(/setModalSenhaDps\(true\)/);
  });

  it('salvarModulo(\'nfse\', senha) manda a senha confirmada no payload pro backend conferir de novo', () => {
    const trecho = trechoDaFuncao('async function salvarModulo');
    expect(trecho).toMatch(/if \(senhaConfirmacao\) payload\.senhaConfirmacao = senhaConfirmacao;/);
  });

  it('o modal de senha, ao confirmar, chama salvarModulo(\'nfse\', senha) — não salva sem confirmar', () => {
    const inicio = codigo.indexOf('{modalSenhaDps && (');
    expect(inicio).toBeGreaterThan(-1);
    const trecho = codigo.slice(inicio, inicio + 600);
    expect(trecho).toMatch(/onConfirmar=\{async \(senha\) => \{ setModalSenhaDps\(false\); await salvarModulo\('nfse', senha\); \}\}/);
  });
});
