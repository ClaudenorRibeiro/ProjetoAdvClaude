import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// "Vencimento de" empurra o "Até" junto (mesmo valor), nas 4 telas que ganharam esse comportamento:
// Prazos, Tarefas, Perícias (telas de lista) e as abas Prazos/Tarefas dentro da Pasta do processo.
// O usuário pode depois mudar o "Até" à vontade — só muda sozinho quando o "De" muda.
const diretorio = path.dirname(fileURLToPath(import.meta.url));
const ler = (relativo) => fs.readFileSync(path.join(diretorio, '..', relativo), 'utf8');

describe('filtro "Vencimento de" empurra o "Até" junto', () => {
  it('Prazos.js: setDataDeFiltro grava data_de e data_ate com o mesmo valor', () => {
    const codigo = ler('pages/Prazos/Prazos.js');
    expect(codigo).toContain('function setDataDeFiltro(v) {');
    const trecho = codigo.slice(codigo.indexOf('function setDataDeFiltro'), codigo.indexOf('function setDataDeFiltro') + 200);
    expect(trecho).toMatch(/data_de:\s*v,\s*data_ate:\s*v/);
    expect(codigo).toContain('onChange={e=>setDataDeFiltro(e.target.value)}');
  });

  it('Tarefas.js: setFiltro empurra data_ate junto quando a chave é data_de', () => {
    const codigo = ler('pages/Tarefas/Tarefas.js');
    expect(codigo).toMatch(/\[k\]:\s*v,\s*\.\.\.\(k === 'data_de' \? \{ data_ate: v \} : \{\}\)/);
  });

  it('Pericias.js: setDataDeFiltro grava data_de e data_ate com o mesmo valor', () => {
    const codigo = ler('pages/Pericias/Pericias.js');
    expect(codigo).toMatch(/function setDataDeFiltro\(v\) \{ setFiltros\(f => \(\{\.\.\.f, data_de: v, data_ate: v, pagina: 1\}\)\); \}/);
    expect(codigo).toContain('onChange={e => setDataDeFiltro(e.target.value)}');
  });

  it('PastaDetalhe.js (aba Prazos): o onChange do "Vencimento de" grava os dois campos de uma vez', () => {
    const codigo = ler('pages/Processos/PastaDetalhe.js');
    expect(codigo).toMatch(/setFiltrosPrazo\(f => \(\{ \.\.\.f, data_de: e\.target\.value, data_ate: e\.target\.value \}\)\)/);
  });

  it('PastaDetalhe.js (aba Tarefas): o onChange do "Vencimento de" grava os dois campos de uma vez', () => {
    const codigo = ler('pages/Processos/PastaDetalhe.js');
    expect(codigo).toMatch(/setFiltrosTarefa\(f => \(\{ \.\.\.f, data_de: e\.target\.value, data_ate: e\.target\.value \}\)\)/);
  });

  it('nas 5 telas, o campo "Até" sozinho continua mudando só ele (não reseta o "De")', () => {
    const prazos = ler('pages/Prazos/Prazos.js');
    expect(prazos).toContain("onChange={e=>setFiltro('data_ate',e.target.value)}");
    const pastaDetalhe = ler('pages/Processos/PastaDetalhe.js');
    expect(pastaDetalhe).toMatch(/setFiltrosPrazo\(f => \(\{ \.\.\.f, data_ate: e\.target\.value \}\)\)/);
    expect(pastaDetalhe).toMatch(/setFiltrosTarefa\(f => \(\{ \.\.\.f, data_ate: e\.target\.value \}\)\)/);
  });
});
