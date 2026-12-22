import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const diretorio = path.dirname(fileURLToPath(import.meta.url));
const codigo = fs.readFileSync(path.join(diretorio, 'Layout.js'), 'utf8');

describe('Menu do usuário (clicar no nome) — item "Meu Histórico"', () => {
  it('tem o item 📋 Meu Histórico, que abre o ModalMeuHistorico', () => {
    expect(codigo).toContain("import ModalMeuHistorico from '../ModalMeuHistorico';");
    expect(codigo).toContain('setModalMeuHistorico(true)');
    expect(codigo).toContain('📋 Meu Histórico');
    expect(codigo).toContain('{modalMeuHistorico && <ModalMeuHistorico onFechar={() => setModalMeuHistorico(false)} />}');
  });
});
