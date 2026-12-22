import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const diretorio = path.dirname(fileURLToPath(import.meta.url));
const codigo = fs.readFileSync(path.join(diretorio, 'Prazos.js'), 'utf8');

describe('Lista de Prazos — indicador de descrição na coluna Pasta', () => {
  it('só mostra o ícone quando o prazo tem descrição, e o tooltip traz o texto inteiro', () => {
    expect(codigo).toContain('{p.descricao && (');
    expect(codigo).toContain('aria-label="Este prazo tem uma descrição"');
    expect(codigo).toContain('title={p.descricao}');
    expect(codigo).toContain('📝');
  });

  it('o ícone vem ANTES do texto da pasta (na mesma célula), sem mexer no clique que abre os Detalhes', () => {
    const inicioCelulaPasta = codigo.indexOf('{p.descricao && (');
    const cliqueDetalhes    = codigo.indexOf('title="Ver detalhes do prazo"');
    expect(inicioCelulaPasta).toBeGreaterThan(0);
    expect(cliqueDetalhes).toBeGreaterThan(inicioCelulaPasta);
  });
});
