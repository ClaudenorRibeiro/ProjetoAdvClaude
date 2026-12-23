import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Achado real (23/12/2026): a aba Financeiro DENTRO da pasta do processo usa o mesmo
// AcordoBloco do módulo Financeiro, mas não passava nfseAtiva/podeEmitirNfse/nfseConfig/
// numProc — por isso "Gerar nota fiscal" nunca aparecia ali (só pelo menu Financeiro),
// mesmo com a Nota Fiscal ativada e com a permissão certa.
const diretorio = path.dirname(fileURLToPath(import.meta.url));
const codigo = fs.readFileSync(path.join(diretorio, 'PastaDetalhe.js'), 'utf8');

describe('Aba Financeiro da Pasta: Nota Fiscal (NFS-e)', () => {
  it('carrega a situação ativa da Nota Fiscal e a permissão de emitir, como o módulo Financeiro faz', () => {
    expect(codigo).toMatch(/const podeEmitirNfse\s*=\s*temPermissao\('notas_fiscais', 'cadastrar'\)/);
    expect(codigo).toMatch(/financeiroAPI\.nfseSituacaoAtiva\(\)\.then\(\(\{ data \}\) => \{ if \(data\.ok\) setNfseConfig\(data\.dados\); \}\)/);
    expect(codigo).toMatch(/const nfseAtiva\s*=\s*!!nfseConfig\?\.ativo/);
  });

  it('o AcordoBloco da aba Financeiro da pasta recebe numProc, nfseAtiva, podeEmitirNfse e nfseConfig', () => {
    const inicio = codigo.indexOf('<AcordoBloco key={`${a.id}-${repassesVersao}`}');
    expect(inicio).toBeGreaterThan(-1);
    const trecho = codigo.slice(inicio, codigo.indexOf('/>', inicio));
    expect(trecho).toMatch(/numProc=\{processoSelecionado\?\.numProc\}/);
    expect(trecho).toMatch(/nfseAtiva=\{nfseAtiva\}/);
    expect(trecho).toMatch(/podeEmitirNfse=\{podeEmitirNfse\}/);
    expect(trecho).toMatch(/nfseConfig=\{nfseConfig\}/);
  });
});
