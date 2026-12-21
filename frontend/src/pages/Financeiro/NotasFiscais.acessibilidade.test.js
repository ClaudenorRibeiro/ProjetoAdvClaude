import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Achado real ao preparar os testes e2e da Nota Fiscal (20/12/2026): os filtros De/Até/Status
// não tinham rótulo associado (aria-label) — axe reprova "campo sem rótulo" (CLAUDE.md regra 7).
// Já protegido pelo teste geral de acessibilidade (qualidade.spec.js), mas aqui conferimos o
// ponto exato da correção, sem depender de rodar o navegador inteiro.
const diretorio = path.dirname(fileURLToPath(import.meta.url));
const codigo = fs.readFileSync(path.join(diretorio, 'NotasFiscais.js'), 'utf8');

describe('NotasFiscais: filtros De/Até/Status com aria-label', () => {
  it('o campo "De" tem aria-label="De"', () => {
    expect(codigo).toMatch(/aria-label="De" type="date"/);
  });
  it('o campo "Até" tem aria-label="Até"', () => {
    expect(codigo).toMatch(/aria-label="Até" type="date"/);
  });
  it('o select "Status" tem aria-label="Status"', () => {
    expect(codigo).toMatch(/<select aria-label="Status"/);
  });
});
