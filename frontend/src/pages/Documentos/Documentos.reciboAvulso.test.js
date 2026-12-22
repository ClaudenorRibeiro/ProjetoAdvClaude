import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const codigo = readFileSync(join(process.cwd(), 'src/pages/Documentos/Documentos.js'), 'utf8');

describe('Documentos — novo destino "Recibo de recebimento avulso"', () => {
  it('aparece na lista de destinos do cadastro de modelo e tem o rótulo/badge certos', () => {
    expect(codigo).toContain('<option value="recibo_avulso">Recibo de recebimento avulso</option>');
    expect(codigo).toContain("case 'recibo_avulso':   return { texto: 'Recibo: Recebimento avulso', cor: 'badge-roxo' };");
  });
});
