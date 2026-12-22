import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const codigo = readFileSync(join(process.cwd(), 'src/pages/Financeiro/Financeiro.js'), 'utf8');

describe('Financeiro — Recibo do recebimento avulso', () => {
  it('só aparece no recebimento avulso (sem honorário) e com a parcela já paga; gera com destino "avulso"', () => {
    const trecho = codigo.slice(codigo.indexOf("label: 'Recibo — Recebimento'"), codigo.indexOf("label: 'Recibo — Recebimento'") + 400);
    expect(trecho).toContain("oculto: !(temPermissao('documentos','cadastrar') && semHonorario && p.status === 'pago')");
    expect(trecho).toContain("gerarDoc: { ancoraTipo: 'pagamento', ancoraId: p.id, beneficiario: 'avulso' }");
  });
});
