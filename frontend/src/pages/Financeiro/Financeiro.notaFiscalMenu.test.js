import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const codigo = readFileSync(join(process.cwd(), 'src/pages/Financeiro/Financeiro.js'), 'utf8');

// Item 42 do histórico: o menu da parcela/multa troca "Gerar nota fiscal" por "Nota Fiscal"
// (submenu de baixar/cancelar/tentar de novo/excluir) assim que já existe uma nota ATIVA —
// uma nota CANCELADA não conta como ativa (libera "Gerar nota fiscal" de novo, item 41).
describe('Financeiro — menu "Nota Fiscal" da parcela/multa', () => {
  it('itemNotaFiscal: sem nota (ou só cancelada) oferece "Gerar nota fiscal"; com nota ativa vira submenu "Nota Fiscal"', () => {
    const trecho = codigo.slice(codigo.indexOf('function itemNotaFiscal'), codigo.indexOf('async function abrir()'));
    expect(trecho).toContain("if (!(nfseAtiva && podeEmitirNfse && origem && origem.status === 'pago')) return null;");
    expect(trecho).toContain("const nf = origem.notaFiscal;");
    expect(trecho).toContain("if (!nf) {");
    expect(trecho).toContain("label: 'Gerar nota fiscal'");
    expect(trecho).toContain("label: 'Nota Fiscal'");
  });

  it('submenu "Nota Fiscal": mesmas regras de visibilidade por status já usadas na aba Notas Fiscais', () => {
    const trecho = codigo.slice(codigo.indexOf('function itemNotaFiscal'), codigo.indexOf('async function abrir()'));
    expect(trecho).toContain("oculto: nf.status !== 'emitida', onClick: () => baixarXmlNota(nf)");
    expect(trecho).toContain("oculto: nf.status !== 'emitida', onClick: () => baixarPdfNota(nf)");
    expect(trecho).toContain("oculto: nf.status !== 'erro', onClick: () => tentarNovamenteNota(nf");
    expect(trecho).toContain("oculto: nf.status !== 'emitida', onClick: () => setCancelandoNotaFiscal(nf)");
    expect(trecho).toContain("oculto: nf.status !== 'erro', onClick: () => setExcluindoNotaFiscal(nf)");
  });

  it('o menu da parcela e o da multa usam itemNotaFiscal (não montam mais "Gerar nota fiscal" direto)', () => {
    expect(codigo).toContain('itemNotaFiscal(p, false)');
    expect(codigo).toContain('itemNotaFiscal(p, true)');
    // só a própria função e o modal "Gerar nota fiscal" (título) ainda citam o texto fixo
    const ocorrencias = (codigo.match(/label: 'Gerar nota fiscal'/g) || []).length;
    expect(ocorrencias).toBe(1); // só dentro de itemNotaFiscal
  });

  it('depois de gerar/cancelar/tentar de novo/excluir a nota, a parcela recarrega (mesmo padrão de toda ação do acordo)', () => {
    expect(codigo).toContain('function recarregarAposNotaFiscal() {');
    expect(codigo).toContain('onConfirmar={() => { setNotaFiscalDe(null); recarregarAposNotaFiscal(); }}');
    expect(codigo).toContain('onCancelada={() => { setCancelandoNotaFiscal(null); recarregarAposNotaFiscal(); }}');
    expect(codigo).toContain('onSucesso: () => { setExcluindoNotaFiscal(null); recarregarAposNotaFiscal(); }');
  });
});
