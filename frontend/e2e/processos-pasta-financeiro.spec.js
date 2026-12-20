import { test, expect } from '@playwright/test';
import { abrirMenuAcoes, aguardarRespostaProcessada, aguardarTelaPronta, bloquearRedeExterna, criarUsuarioComPermissoes, limparPastaPartes, loginPelaTela, prepararPastaPartes, restaurarPastaPartes, violacoesGraves } from './helpers';
import { createRequire } from 'node:module';

// Passo C8 do plano (PLANO-TESTES-PROCESSOS.md): a aba "Financeiro" da pasta — por processo: conta corrente (extrato e saldo), lançamento manual
// (novo, editar, histórico, excluir), acordo e alvará (novo, editar, cancelar, excluir), receber/desfazer parcela, lançamentos de acordo
// intocáveis, troca de processo, permissões e acessibilidade. (Multa e repasse têm testes próprios na tela Financeiro.)
const { conectarBancoTeste } = createRequire(import.meta.url)('../../backend/tests/support/testDatabase');
async function noBanco(sql, params = []) {
  const conn = await conectarBancoTeste();
  try { return (await conn.execute(sql, params))[0]; } finally { await conn.end(); }
}
async function semViolacoes(page, rotulo) {
  await page.mouse.move(0, 0);
  await expect(page.locator('.Toastify__toast')).toHaveCount(0, { timeout: 10000 });
  const v = await violacoesGraves(page);
  expect.soft(v, `acessibilidade — ${rotulo}: ${JSON.stringify(v, null, 1)}`).toEqual([]);   // soft: mostra TODOS os problemas
}
const doAcordoSaldo = (page) => page.locator('tbody tr').filter({ hasText: 'Recebimento do acordo' }).locator('td').nth(5);
const aviso = (page, texto) => expect(page.getByText(texto).first()).toBeVisible();
const janela = (page, titulo) => page.locator('.modal-box').filter({ has: page.getByRole('heading', { name: titulo }) }).last();
const CNJ1 = '9400001-00.2026.5.15.0001';
const CNJ2 = '9400002-00.2026.5.15.0001';
const linha = (page, texto) => page.locator('tbody tr').filter({ hasText: texto });
const filtroProcesso = (page) => page.getByLabel('Filtrar por processo', { exact: true });
const blocoAcordo = (page, descricao) => page.locator('div').filter({ hasText: descricao })
  .filter({ has: page.getByRole('button', { name: /Parcelas/ }) }).last();
// Item do menu ⋮ (o do fim da página: o bloco do acordo tem botões com o mesmo nome, e vem antes do extrato)
const itemMenu = (page, nome) => page.getByRole('button', { name: new RegExp(nome) }).last();
const DIA = '2099-04-06';   // segunda-feira útil no calendário do teste

let d;
test.describe.configure({ timeout: 150_000 });
test.beforeAll(async () => {
  d = await prepararPastaPartes();
  const dias = [];
  for (const [ano, mes, ultimo] of [[2001, 1, 31], [2099, 3, 31], [2099, 4, 30], [2099, 5, 31], [2099, 6, 30], [2099, 7, 31]]) {
    for (let dia = 1; dia <= ultimo; dia++) {
      const dt = new Date(Date.UTC(ano, mes - 1, dia, 12));
      dias.push(`('${dt.toISOString().slice(0, 10)}', ${[0, 6].includes(dt.getUTCDay()) ? 0 : 1})`);
    }
  }
  await noBanco(`INSERT IGNORE INTO calendario (data, dia_util) VALUES ${dias.join(',')}`);   // o banco de teste tem calendário esparso
  d.banco = (await noBanco("INSERT INTO instituicao_financeira (nome, ativo) VALUES ('Banco C8', 1)")).insertId;
  d.conta = (await noBanco("INSERT INTO conta_financeira (instituicao_financeira_id, nome, tipo, ativo, principal) VALUES (?, 'Conta C8', 'bancaria', 1, 0)", [d.banco])).insertId;
  d.forma = (await noBanco("INSERT INTO forma_pagamento (nome, uso_permitido) VALUES ('Pix C8', 'ambos')")).insertId;
});
test.afterAll(async () => {
  await limparPastaPartes(d);
  await noBanco("DELETE FROM conta_financeira WHERE nome = 'Conta C8'");
  await noBanco("DELETE FROM instituicao_financeira WHERE nome = 'Banco C8'");
  await noBanco("DELETE FROM forma_pagamento WHERE nome = 'Pix C8'");
  await noBanco("DELETE FROM conta_financeira WHERE nome = 'Caixa C8'");
  await noBanco("DELETE FROM forma_pagamento WHERE nome = 'Dinheiro C8'");
  await noBanco("DELETE FROM pessoas_fisicas WHERE nome IN ('Cliente Repasse C8', 'Parceiro Repasse C8')");
  await noBanco("DELETE FROM logs_auditoria WHERE tabela IN ('conta_corrente', 'acordo', 'acordo_parcela')");
  await noBanco("DELETE FROM calendario WHERE data >= '2099-03-01' AND data <= '2099-07-31'");
  await noBanco("DELETE FROM calendario WHERE data >= '2001-01-01' AND data <= '2001-01-31'");
});
test.beforeEach(async ({ page }) => {
  await restaurarPastaPartes(d);    // recria a pasta 7401 (e apaga lançamentos e acordos antigos em cascata)
  await bloquearRedeExterna(page);
  d.proc1 = (await noBanco('SELECT id FROM tblproc WHERE numProc = ?', [CNJ1]))[0].id;
  d.proc2 = (await noBanco('SELECT id FROM tblproc WHERE numProc = ?', [CNJ2]))[0].id;
  const lanc = async (proc, data, descricao, tipo, valor, origem = 'manual') => (await noBanco(
    'INSERT INTO conta_corrente (processo_id, data, descricao, tipo, valor, origem, usuario_id) VALUES (?, ?, ?, ?, ?, ?, 1)', [proc, data, descricao, tipo, valor, origem])).insertId;
  d.l1 = await lanc(d.proc1, '2099-03-01', 'Adiantamento do cliente', 'entrada', 1000);
  d.l2 = await lanc(d.proc1, '2099-03-02', 'Custas do cartório', 'saida', 250.5);
  d.l3 = await lanc(d.proc1, '2099-03-03', 'Recebimento do acordo', 'entrada', 300, 'recebimento');
  d.l4 = await lanc(d.proc2, '2099-03-04', 'Despesa do outro processo', 'saida', 80);
  d.ac = (await noBanco("INSERT INTO acordo (processo_id, tipo, descricao, valor_total, qtd_parcelas, data_primeira, criado_por) VALUES (?, 'acordo', 'Acordo C8', 2000, 2, ?, 1)", [d.proc1, DIA])).insertId;
  const parc = async (n, venc) => (await noBanco(
    `INSERT INTO acordo_parcela (acordo_id, numero, vencimento, valor_bruto, honor_tipo, honor_percentual, honor_valor, valor_liquido, status)
     VALUES (?, ?, ?, 1000, 'percent', 30, 300, 700, 'pendente')`, [d.ac, n, venc])).insertId;
  d.pa1 = await parc(1, DIA); d.pa2 = await parc(2, '2099-05-06');
});

async function abrirAba(page, processo = null) {
  await page.goto(`/processos/pasta/${d.pastaPartes}?aba=financeiro`); await aguardarTelaPronta(page);
  await expect(page.locator('.aba-btn.ativa')).toHaveText('Financeiro');
  if (processo) { await filtroProcesso(page).selectOption({ label: processo }); await aguardarTelaPronta(page); }
}
const preencherLanc = async (j, { tipo = 'Saída', data = '2099-03-10', descricao = 'cartório central', valor = '15050' } = {}) => {
  await j.getByLabel('Tipo', { exact: true }).selectOption({ label: tipo });
  await j.getByLabel('Data', { exact: true }).fill(data);
  await j.getByLabel('Descrição', { exact: true }).fill(descricao);
  await j.getByLabel('Valor (R$)', { exact: true }).fill(valor);
};
const lancNoBanco = (descricao) => noBanco("SELECT tipo, valor, origem, DATE_FORMAT(data, '%Y-%m-%d') AS dia FROM conta_corrente WHERE LOWER(descricao) = LOWER(?)", [descricao]);

test('@critical Aba Financeiro: sem processo escolhido pede o processo; com processo mostra botões, acordo, extrato, saldo e a marca "(acordo)" sem menu', async ({ page }) => {
  await loginPelaTela(page);
  await abrirAba(page);
  await expect(page.getByText('Selecione um processo para ver o financeiro')).toBeVisible();
  for (const nome of ['+ Lançamento', '+ Novo Acordo', '+ Novo Alvará']) await expect(page.getByRole('button', { name: nome })).toHaveCount(0);   // sem processo não há onde ligar o lançamento
  await filtroProcesso(page).selectOption({ label: CNJ1 }); await aguardarTelaPronta(page);
  for (const nome of ['+ Lançamento', '+ Novo Acordo', '+ Novo Alvará']) await expect(page.getByRole('button', { name: nome })).toBeVisible();
  await expect(page.getByText('Conta corrente')).toBeVisible();
  await expect(page.getByText(/1\.049,50/).first()).toBeVisible();                                   // 1.000 − 250,50 + 300
  await expect(page.getByRole('columnheader')).toHaveText(['Data', 'Descrição', 'Tipo', 'Entrada', 'Saída', 'Saldo', 'Ações']);   // as mesmas colunas do Financeiro geral
  await expect(page.locator('tbody tr')).toHaveCount(3);
  const l1 = linha(page, 'Adiantamento do cliente');
  await expect(l1.locator('td').nth(0)).toHaveText('01/03/2099');
  await expect(l1.locator('td').nth(2)).toHaveText('Entrada');
  await expect(l1.locator('td').nth(3)).toContainText('+');
  await expect(l1.locator('td').nth(3)).toContainText('1.000,00');
  await expect(linha(page, 'Custas do cartório').locator('td').nth(2)).toHaveText('Saída');
  await expect(l1.locator('td').nth(4)).toHaveText('');                                      // entrada não tem valor na coluna Saída
  await expect(linha(page, 'Custas do cartório').locator('td').nth(3)).toHaveText('');
  await expect(linha(page, 'Custas do cartório').locator('td').nth(4)).toContainText('250,50');
  // Saldo acumulado: no Diário cada dia mostra o seu; no Mensal (todos em março) só o último lançamento do mês
  await expect(l1.locator('td').nth(5)).toContainText('1.000,00');
  await expect(linha(page, 'Custas do cartório').locator('td').nth(5)).toContainText('749,50');
  await expect(doAcordoSaldo(page)).toContainText('1.049,50');
  await page.getByRole('button', { name: 'Mensal', exact: true }).click();
  await expect(l1.locator('td').nth(5)).toHaveText('');
  await expect(doAcordoSaldo(page)).toContainText('1.049,50');
  await page.getByRole('button', { name: 'Diário', exact: true }).click();
  const doAcordo = linha(page, 'Recebimento do acordo');
  await expect(doAcordo.getByText('(parcela de acordo)')).toBeVisible();
  await expect(doAcordo.getByTitle('Mais ações')).toHaveCount(0);                           // lançamento de acordo não se mexe aqui
  await expect(page.getByText('0/2 parcelas pagas')).toBeVisible();
  await expect(page.getByText('Acordo 1')).toBeVisible();
  await semViolacoes(page, 'aba Financeiro com extrato e acordo');
  await filtroProcesso(page).selectOption({ label: CNJ2 }); await aguardarTelaPronta(page);
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.getByText('Despesa do outro processo')).toBeVisible();
  await expect(page.getByText('Adiantamento do cliente')).toHaveCount(0);                   // um processo não mostra o lançamento do outro
  await expect(page.getByText('Acordo 1')).toHaveCount(0);
  await filtroProcesso(page).selectOption('todos'); await aguardarTelaPronta(page);
  await expect(page.getByText('Selecione um processo para ver o financeiro')).toBeVisible();
});

test('@critical Novo lançamento: janela, obrigatórios, grava entrada e saída, soma no saldo e aparece no extrato', async ({ page }) => {
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  await page.getByRole('button', { name: '+ Lançamento' }).click();
  const j = janela(page, 'Novo Lançamento');
  await expect(j).toBeVisible();
  await expect(j.getByLabel('Tipo', { exact: true })).toHaveValue('saida');
  await semViolacoes(page, 'janela Novo Lançamento');
  await j.getByRole('button', { name: 'Salvar', exact: true }).click();
  await aviso(page, 'Descrição é obrigatória');
  await j.getByLabel('Descrição', { exact: true }).fill('cartório central');
  await j.getByRole('button', { name: 'Salvar', exact: true }).click();
  await aviso(page, 'Valor deve ser maior que zero');
  await preencherLanc(j, { tipo: 'Entrada', descricao: 'depósito do réu', valor: '50000' });
  await j.getByRole('button', { name: 'Salvar', exact: true }).click();
  await aviso(page, 'Lançamento registrado!');
  await expect(janela(page, 'Novo Lançamento')).toHaveCount(0);
  const e = await lancNoBanco('Depósito Do Réu');
  expect(e.length, 'o lançamento não foi gravado (ou o título não foi ajustado)').toBe(1);
  expect({ t: e[0].tipo, v: Number(e[0].valor), o: e[0].origem, d: e[0].dia }).toEqual({ t: 'entrada', v: 500, o: 'manual', d: '2099-03-10' });
  await expect(linha(page, 'Depósito Do Réu')).toBeVisible();
  await expect(page.getByText(/1\.549,50/).first()).toBeVisible();                                   // saldo: 1.049,50 + 500
});

test('@critical Editar lançamento: janela preenchida, salva, o histórico mostra De → Para; só o lançamento manual tem menu', async ({ page }) => {
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  await abrirMenuAcoes(page, linha(page, 'Custas do cartório'));
  await itemMenu(page, 'Editar').click();
  const j = janela(page, 'Editar Lançamento');
  await expect(j.getByLabel('Descrição', { exact: true })).toHaveValue('Custas do cartório');
  await expect(j.getByLabel('Valor (R$)', { exact: true })).toHaveValue('250,50');
  await expect(j.getByLabel('Tipo', { exact: true })).toHaveValue('saida');
  await j.getByLabel('Valor (R$)', { exact: true }).fill('30000');
  await j.getByRole('button', { name: 'Salvar', exact: true }).click();
  await aviso(page, 'Lançamento atualizado!');
  expect(Number((await noBanco('SELECT valor FROM conta_corrente WHERE id = ?', [d.l2]))[0].valor)).toBe(300);
  await abrirMenuAcoes(page, linha(page, 'Custas do cartório'));
  await itemMenu(page, 'Histórico').click();
  const h = janela(page, 'Histórico do lançamento');
  await expect(h.getByRole('columnheader')).toHaveText(['Quando', 'Evento', 'Campo', 'De', 'Para', 'Usuário']);
  await expect(h.getByRole('cell', { name: 'Valor', exact: true })).toBeVisible();
  await expect(h.getByRole('cell', { name: /250,50/ })).toBeVisible();
  await expect(h.getByRole('cell', { name: /300,00/ })).toBeVisible();
  await semViolacoes(page, 'Histórico do lançamento');
});

test('@critical Excluir lançamento: pede confirmação, "Cancelar" não apaga, "Excluir" apaga e o saldo acompanha', async ({ page }) => {
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  await abrirMenuAcoes(page, linha(page, 'Custas do cartório'));
  await itemMenu(page, 'Excluir').click();
  await expect(page.getByText('Este lançamento será removido permanentemente.')).toBeVisible();
  await janela(page, 'Excluir lançamento').getByRole('button', { name: 'Cancelar', exact: true }).click();
  expect((await noBanco('SELECT id FROM conta_corrente WHERE id = ?', [d.l2])).length).toBe(1);
  await abrirMenuAcoes(page, linha(page, 'Custas do cartório'));
  await itemMenu(page, 'Excluir').click();
  await janela(page, 'Excluir lançamento').getByRole('button', { name: 'Excluir', exact: true }).click();
  await aviso(page, 'Lançamento removido');
  expect((await noBanco('SELECT id FROM conta_corrente WHERE id = ?', [d.l2])).length).toBe(0);
  await expect(page.locator('tbody tr')).toHaveCount(2);
  await expect(page.getByText(/1\.300,00/).first()).toBeVisible();                                   // 1.000 + 300
});

test('@critical Novo acordo: janela, obrigatórios, data retroativa pede confirmação, gera as parcelas, salva e aparece o bloco "Acordo 2"', async ({ page }) => {
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  await page.getByRole('button', { name: '+ Novo Acordo' }).click();
  const j = janela(page, 'Novo Acordo');
  await expect(j).toBeVisible();
  await expect(j.getByRole('button', { name: 'Salvar acordo' })).toBeDisabled();             // sem parcelas não salva
  await semViolacoes(page, 'janela Novo Acordo (vazia)');
  await j.getByRole('button', { name: 'Gerar parcelas' }).click();
  await aviso(page, 'Informe o valor total');
  await j.getByLabel('Valor total (R$)', { exact: true }).fill('300000');
  await j.getByRole('button', { name: 'Gerar parcelas' }).click();
  await aviso(page, 'Informe a quantidade de parcelas');
  await j.getByLabel('Nº de parcelas', { exact: true }).fill('3');
  await j.getByRole('button', { name: 'Gerar parcelas' }).click();
  await aviso(page, 'Informe a data da primeira parcela');
  await j.getByLabel('1ª parcela', { exact: true }).fill('2001-01-08');
  await j.getByRole('button', { name: 'Gerar parcelas' }).click();
  await expect(page.getByText('Data retroativa')).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar', exact: true }).last().click();
  await expect(j.getByLabel('Vencimento da parcela 1', { exact: true })).toHaveCount(0);      // cancelou: nada foi gerado
  await j.getByLabel('1ª parcela', { exact: true }).fill(DIA);
  await j.getByLabel('Descrição (opcional)', { exact: true }).fill('Acordo da audiência');
  await j.getByRole('button', { name: 'Gerar parcelas' }).click();
  await expect(j.getByLabel('Vencimento da parcela 3', { exact: true })).toBeVisible();
  await expect(j.getByLabel('Valor bruto da parcela 1', { exact: true })).toHaveValue('1.000,00');
  await expect(j.getByText(/Soma bruta/)).toContainText('3.000,00');
  await semViolacoes(page, 'janela Novo Acordo com parcelas');
  await j.getByLabel('Observação da parcela 2', { exact: true }).fill('Segunda parcela');
  await j.getByRole('button', { name: 'Salvar acordo' }).click();
  await aviso(page, 'Acordo criado!');
  const novo = (await noBanco("SELECT id, tipo, valor_total, qtd_parcelas, status FROM acordo WHERE descricao = 'Acordo da audiência'"))[0];
  expect({ t: novo.tipo, v: Number(novo.valor_total), q: novo.qtd_parcelas, s: novo.status }).toEqual({ t: 'acordo', v: 3000, q: 3, s: 'ativo' });
  const ps = await noBanco('SELECT numero, valor_bruto, honor_valor, valor_liquido, observacao FROM acordo_parcela WHERE acordo_id = ? ORDER BY numero', [novo.id]);
  expect(ps.map(p => [Number(p.valor_bruto), Number(p.honor_valor), Number(p.valor_liquido)])).toEqual([[1000, 300, 700], [1000, 300, 700], [1000, 300, 700]]);
  expect(ps[1].observacao).toBe('Segunda parcela');
  await expect(page.getByText('Acordo 2')).toBeVisible();
  await expect(page.getByText('0/3 parcelas pagas')).toBeVisible();
});

test('@critical Multa fixada pelo juiz: o percentual guardado no acordo já vem preenchido (com o valor calculado) ao lançar a multa de uma parcela, e não lança multa nenhuma ao salvar o acordo', async ({ page }) => {
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  await page.getByRole('button', { name: '+ Novo Acordo' }).click();
  const j = janela(page, 'Novo Acordo');
  await expect(j.getByText('Multa fixada pelo juiz (%)')).toBeVisible();
  await expect(j.getByText('Multa por atraso (%)')).toHaveCount(0);
  await j.getByLabel('Valor total (R$)', { exact: true }).fill('200000');
  await j.getByLabel('Nº de parcelas', { exact: true }).fill('2');
  await j.getByLabel('1ª parcela', { exact: true }).fill(DIA);
  await j.getByLabel('Multa fixada pelo juiz (%)', { exact: true }).fill('15');
  await j.getByLabel('Descrição (opcional)', { exact: true }).fill('Acordo com multa do juiz');
  await j.getByRole('button', { name: 'Gerar parcelas' }).click();
  await j.getByRole('button', { name: 'Salvar acordo' }).click();
  await aviso(page, 'Acordo criado!');
  const novo = (await noBanco("SELECT id FROM acordo WHERE descricao = 'Acordo com multa do juiz'"))[0];
  const ps = await noBanco('SELECT numero, multa_percentual FROM acordo_parcela WHERE acordo_id = ? ORDER BY numero', [novo.id]);
  expect(ps.map(p => Number(p.multa_percentual))).toEqual([15, 15]);
  expect((await noBanco('SELECT COUNT(*) AS n FROM acordo_parcela_multa WHERE parcela_id IN (SELECT id FROM acordo_parcela WHERE acordo_id = ?)', [novo.id]))[0].n).toBe(0);   // só guardou a informação
  const bloco = page.locator('div').filter({ hasText: 'Acordo com multa do juiz' }).filter({ has: page.getByRole('button', { name: /Parcelas/ }) }).last();
  const botaoParcelas = bloco.getByRole('button', { name: /Parcelas/ });
  await expect(botaoParcelas).toBeVisible();                       // espera a lista recarregar (em máquina lenta o botão chega depois)
  if ((await botaoParcelas.textContent()).includes('▶')) await botaoParcelas.click();
  await abrirMenuAcoes(page, page.locator('tbody tr').filter({ hasText: 'Pendente' }).first());
  await page.getByRole('button', { name: /Lançar multa/ }).click();
  const m = janela(page, /Lançar multa/);
  await expect(m.getByLabel('Percentual da multa (%)')).toHaveValue(/^15(\.00)?$/);
  await expect(m.getByLabel('Valor da multa (R$)')).toHaveValue('150,00');
  await semViolacoes(page, 'janela Lançar multa pré-preenchida');
});

test('@critical Novo alvará: mesma janela com o nome "Alvará", valor com centavos, bloco "Alvará 1"', async ({ page }) => {
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  await page.getByRole('button', { name: '+ Novo Alvará' }).click();
  const j = janela(page, 'Novo Alvará');
  await expect(j).toBeVisible();
  await j.getByLabel('Valor total (R$)', { exact: true }).fill('123456');
  await j.getByLabel('Nº de parcelas', { exact: true }).fill('1');
  await j.getByLabel('1ª parcela', { exact: true }).fill(DIA);
  await j.getByLabel('Descrição (opcional)', { exact: true }).fill('Alvará de levantamento');
  await j.getByRole('button', { name: 'Gerar parcelas' }).click();
  await expect(j.getByLabel('Valor bruto da parcela 1', { exact: true })).toHaveValue('1.234,56');
  await j.getByRole('button', { name: 'Salvar alvará' }).click();
  await aviso(page, 'Alvará criado!');
  const novo = (await noBanco("SELECT tipo, valor_total FROM acordo WHERE descricao = 'Alvará de levantamento'"))[0];
  expect({ t: novo.tipo, v: Number(novo.valor_total) }).toEqual({ t: 'alvara', v: 1234.56 });
  await expect(page.getByText('Alvará 1')).toBeVisible();
});

test('@critical Editar acordo: janela carregada com as parcelas, muda uma parcela na mão e a OUTRA se reajusta sozinha (o total continua o mesmo, sem pedir confirmação) e o histórico das duas parcelas registra', async ({ page }) => {
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  await blocoAcordo(page, 'Acordo C8').getByRole('button', { name: 'Editar', exact: true }).click();
  const j = janela(page, 'Editar Acordo');
  await expect(j.getByLabel('Descrição (opcional)', { exact: true })).toHaveValue('Acordo C8');
  await expect(j.getByLabel('Valor bruto da parcela 1', { exact: true })).toHaveValue('1.000,00');
  await expect(j.getByLabel('Valor bruto da parcela 2', { exact: true })).toHaveValue('1.000,00');
  await j.getByLabel('Valor bruto da parcela 2', { exact: true }).fill('150000');
  // o valor total do acordo é soberano: a parcela 1 (não editada na mão) se ajusta sozinha para a soma continuar batendo com o total
  await expect(j.getByLabel('Valor bruto da parcela 1', { exact: true })).toHaveValue('500,00');
  await j.getByRole('button', { name: 'Salvar alterações' }).click();
  // o total do acordo não mudou (2.000,00 continua 2.000,00): não há confirmação para pedir
  await aviso(page, 'Acordo atualizado!');
  const a = (await noBanco('SELECT valor_total FROM acordo WHERE id = ?', [d.ac]))[0];
  expect(Number(a.valor_total)).toBe(2000);
  expect(Number((await noBanco('SELECT valor_bruto FROM acordo_parcela WHERE id = ?', [d.pa1]))[0].valor_bruto)).toBe(500);
  expect(Number((await noBanco('SELECT valor_bruto FROM acordo_parcela WHERE id = ?', [d.pa2]))[0].valor_bruto)).toBe(1500);
  const h1 = await noBanco("SELECT campo_alterado FROM auditoria_parcela WHERE parcela_id = ? AND acao = 'editada'", [d.pa1]);
  expect(h1.map(x => x.campo_alterado)).toContain('Valor bruto');
  const h2 = await noBanco("SELECT campo_alterado FROM auditoria_parcela WHERE parcela_id = ? AND acao = 'editada'", [d.pa2]);
  expect(h2.map(x => x.campo_alterado)).toContain('Valor bruto');
});

test('@critical Receber e desfazer parcela pela aba: pede data, conta e forma; gera a entrada no extrato; desfazer limpa tudo', async ({ page }) => {
  // a sugestão automática de conta precisa de um caixa em espécie (sem conta principal): este teste não pode depender de outro para criá-lo (o afterAll apaga)
  if (!(await noBanco("SELECT id FROM conta_financeira WHERE nome = 'Caixa C8'")).length) {
    await noBanco("INSERT INTO conta_financeira (nome, tipo, ativo, principal) VALUES ('Caixa C8', 'especie', 1, 0)");
  }
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  const bloco = () => blocoAcordo(page, 'Acordo C8');
  await bloco().getByRole('button', { name: /Parcelas/ }).click();
  const p1 = linha(page, 'Pendente').first();
  await expect(p1).toBeVisible();
  await abrirMenuAcoes(page, p1);
  await page.getByRole('button', { name: /Receber/ }).click();
  const j = janela(page, 'Receber parcela 1');
  await j.getByLabel('Data do recebimento', { exact: true }).fill('2099-03-15');
  await expect(j.getByLabel('Conta ou caixa de recebimento', { exact: true })).not.toHaveValue('');   // sugestão automática: conta principal (ou o único caixa em espécie)
  await j.getByLabel('Conta ou caixa de recebimento', { exact: true }).selectOption('');              // a pessoa pode limpar: a conta continua obrigatória
  await j.getByRole('button', { name: 'Confirmar recebimento' }).click();
  await aviso(page, 'Informe a conta ou caixa de recebimento');
  await j.getByLabel('Conta ou caixa de recebimento', { exact: true }).selectOption({ label: 'Banco C8 — Conta C8' });
  await j.getByRole('button', { name: 'Confirmar recebimento' }).click();
  await aviso(page, 'Informe a forma de recebimento');
  await j.getByLabel('Forma de recebimento', { exact: true }).selectOption({ label: 'Pix C8' });
  await semViolacoes(page, 'janela Receber parcela');
  await j.getByRole('button', { name: 'Confirmar recebimento' }).click();
  await aviso(page, 'Recebimento registrado');
  const par = (await noBanco('SELECT status, DATE_FORMAT(recebido_em, "%Y-%m-%d") AS dia FROM acordo_parcela WHERE id = ?', [d.pa1]))[0];
  expect(par).toEqual({ status: 'pago', dia: '2099-03-15' });
  await expect(page.getByText('1/2 parcelas pagas')).toBeVisible();
  expect((await noBanco("SELECT COUNT(*) AS n FROM conta_corrente WHERE parcela_id = ? AND tipo = 'entrada'", [d.pa1]))[0].n).toBe(1);
  await expect(page.getByText(/2\.049,50/).first()).toBeVisible();                                    // 1.049,50 + 1.000 recebidos
  // desfazer
  await bloco().getByRole('button', { name: /Parcelas/ }).click();
  await abrirMenuAcoes(page, linha(page, 'Recebida'));
  await page.getByRole('button', { name: /Desfazer recebimento/ }).click();
  await aviso(page, 'Recebimento desfeito');
  expect((await noBanco('SELECT status FROM acordo_parcela WHERE id = ?', [d.pa1]))[0].status).toBe('pendente');
  expect((await noBanco("SELECT COUNT(*) AS n FROM conta_corrente WHERE parcela_id = ?", [d.pa1]))[0].n).toBe(0);
  await expect(page.getByText('0/2 parcelas pagas')).toBeVisible();
  // histórico da parcela
  await bloco().getByRole('button', { name: /Parcelas/ }).click();
  await abrirMenuAcoes(page, linha(page, 'Pendente').first());
  await itemMenu(page, 'Histórico').click();
  const h = janela(page, 'Histórico da parcela 1');
  for (const evento of ['Recebida', 'Recebimento desfeito']) await expect(h.getByRole('cell', { name: evento, exact: true }).first()).toBeVisible();
});

// Depois de cada ação a tela recarrega o Financeiro da pasta e, quando a ÚLTIMA resposta chega (repasses-pendentes), RECRIA o bloco do acordo: a lista de parcelas
// e as janelas dele fecham. Em máquina lenta isso chegava depois do clique seguinte e derrubava o passo. Por isso cada ação só termina quando essa resposta chegou
// e a tela a desenhou (a espera é combinada ANTES do clique, senão a resposta rápida passaria despercebida).
const comRecargaFinanceiro = async (page, acao) => {
  const recarga = page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/financeiro/repasses-pendentes'));
  await acao();
  await aguardarRespostaProcessada(page, await recarga);
};

test('@critical Parcela e multa são independentes: recebe a parcela com a multa pendente, recebe a multa depois e desfaz só a parcela sem perder o recebimento da multa', async ({ page }) => {
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  const bloco = () => blocoAcordo(page, 'Acordo C8');
  await bloco().getByRole('button', { name: /Parcelas/ }).click();
  // lança a multa na parcela 1 (pendente)
  await abrirMenuAcoes(page, linha(page, 'Pendente').first());
  await itemMenu(page, 'Lançar multa').click();
  const m = janela(page, /Lançar multa/);
  await m.getByLabel('Valor da multa (R$)').fill('100,00');
  await comRecargaFinanceiro(page, async () => { await m.getByRole('button', { name: 'Salvar multa' }).click(); await aviso(page, 'Multa lançada'); });
  await bloco().getByRole('button', { name: /Parcelas/ }).click();
  await expect(page.getByText('Multa pendente')).toBeVisible();
  // recebe a PARCELA com a multa ainda pendente (antes bloqueava)
  await abrirMenuAcoes(page, linha(page, 'Pendente').first());
  await itemMenu(page, 'Receber').click();
  const r = janela(page, 'Receber parcela 1');
  await r.getByLabel('Data do recebimento', { exact: true }).fill('2099-03-15');
  await r.getByLabel('Conta ou caixa de recebimento', { exact: true }).selectOption({ label: 'Banco C8 — Conta C8' });
  await r.getByLabel('Forma de recebimento', { exact: true }).selectOption({ label: 'Pix C8' });
  await comRecargaFinanceiro(page, async () => { await r.getByRole('button', { name: 'Confirmar recebimento' }).click(); await aviso(page, 'Recebimento registrado'); });
  expect((await noBanco('SELECT status FROM acordo_parcela WHERE id = ?', [d.pa1]))[0].status).toBe('pago');
  expect((await noBanco('SELECT status FROM acordo_parcela_multa WHERE parcela_id = ?', [d.pa1]))[0].status).toBe('pendente');
  // recebe a MULTA depois
  await bloco().getByRole('button', { name: /Parcelas/ }).click();
  await abrirMenuAcoes(page, linha(page, 'Recebida'));
  await itemMenu(page, 'Multa').hover();
  await itemMenu(page, 'Receber multa').click();
  const rm = janela(page, 'Receber multa da parcela 1');
  await rm.getByLabel('Data do recebimento', { exact: true }).fill('2099-03-20');
  await rm.getByLabel('Conta ou caixa de recebimento', { exact: true }).selectOption({ label: 'Banco C8 — Conta C8' });
  await rm.getByLabel('Forma de recebimento', { exact: true }).selectOption({ label: 'Pix C8' });
  await comRecargaFinanceiro(page, async () => { await rm.getByRole('button', { name: 'Confirmar recebimento' }).click(); await aviso(page, 'Multa recebida'); });
  // desfaz SÓ a parcela: a multa continua recebida e no extrato
  await bloco().getByRole('button', { name: /Parcelas/ }).click();
  await abrirMenuAcoes(page, linha(page, 'Recebida').first());
  await comRecargaFinanceiro(page, async () => { await page.getByRole('button', { name: 'Desfazer recebimento', exact: true }).click(); await aviso(page, 'Recebimento desfeito'); });
  expect((await noBanco('SELECT status FROM acordo_parcela WHERE id = ?', [d.pa1]))[0].status).toBe('pendente');
  expect((await noBanco('SELECT status FROM acordo_parcela_multa WHERE parcela_id = ?', [d.pa1]))[0].status).toBe('pago');
  expect((await noBanco("SELECT COUNT(*) AS n FROM conta_corrente WHERE parcela_id = ? AND origem = 'multa'", [d.pa1]))[0].n).toBe(1);
  expect((await noBanco("SELECT COUNT(*) AS n FROM conta_corrente WHERE parcela_id = ? AND origem = 'recebimento'", [d.pa1]))[0].n).toBe(0);
});

test('@critical Cancelar acordo: pede o motivo, cancela as parcelas pendentes, vira registro permanente (sem Editar, Cancelar nem Excluir)', async ({ page }) => {
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  const bloco = () => blocoAcordo(page, 'Acordo C8');
  await bloco().getByRole('button', { name: 'Cancelar', exact: true }).click();
  const j = janela(page, 'Cancelar acordo');
  await expect(j).toBeVisible();
  await semViolacoes(page, 'janela Cancelar acordo');
  await j.getByRole('button', { name: 'Cancelar acordo' }).click();
  await aviso(page, 'Informe o motivo do cancelamento');
  await j.getByLabel('Motivo do cancelamento', { exact: true }).fill('Réu quitou por fora');
  await j.getByRole('button', { name: 'Cancelar acordo' }).click();
  await aviso(page, 'Acordo cancelado');
  expect((await noBanco('SELECT status FROM acordo WHERE id = ?', [d.ac]))[0].status).toBe('cancelado');
  expect((await noBanco("SELECT COUNT(*) AS n FROM acordo_parcela WHERE acordo_id = ? AND status = 'cancelada'", [d.ac]))[0].n).toBe(2);
  await expect(bloco().getByText('Cancelado', { exact: true })).toBeVisible();
  for (const nome of ['Editar', 'Cancelar', 'Excluir']) await expect(bloco().getByRole('button', { name: nome, exact: true })).toHaveCount(0);
});

test('@critical Excluir acordo: pede confirmação, "Cancelar" não apaga; com parcela recebida a exclusão é recusada com o motivo; sem recebimento apaga acordo e parcelas', async ({ page }) => {
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  const bloco = () => blocoAcordo(page, 'Acordo C8');
  await bloco().getByRole('button', { name: 'Excluir', exact: true }).click();
  await expect(page.getByText('O acordo e todas as parcelas serão removidos.')).toBeVisible();
  await janela(page, 'Excluir acordo').getByRole('button', { name: 'Cancelar', exact: true }).click();
  expect((await noBanco('SELECT id FROM acordo WHERE id = ?', [d.ac])).length).toBe(1);
  await noBanco("UPDATE acordo_parcela SET status = 'pago', recebido_em = '2099-03-20' WHERE id = ?", [d.pa1]);
  await abrirAba(page, CNJ1);
  await bloco().getByRole('button', { name: 'Excluir', exact: true }).click();
  await janela(page, 'Excluir acordo').getByRole('button', { name: 'Excluir', exact: true }).click();
  await aviso(page, 'Há parcelas já recebidas. Desfaça os recebimentos antes de excluir o acordo.');
  expect((await noBanco('SELECT id FROM acordo WHERE id = ?', [d.ac])).length).toBe(1);
  await noBanco("UPDATE acordo_parcela SET status = 'pendente', recebido_em = NULL WHERE id = ?", [d.pa1]);
  await abrirAba(page, CNJ1);
  await bloco().getByRole('button', { name: 'Excluir', exact: true }).click();
  await janela(page, 'Excluir acordo').getByRole('button', { name: 'Excluir', exact: true }).click();
  await aviso(page, 'Acordo excluído');
  expect((await noBanco('SELECT id FROM acordo WHERE id = ?', [d.ac])).length).toBe(0);
  expect((await noBanco('SELECT id FROM acordo_parcela WHERE acordo_id = ?', [d.ac])).length).toBe(0);
  await expect(page.getByText('Acordo 1')).toHaveCount(0);
});

test('@critical Permissões: só visualizar vê tudo mas não tem nenhuma ação; com cadastrar, alterar e excluir aparecem todas', async ({ page }) => {
  const ver = await criarUsuarioComPermissoes('ver_financeiro', [['processos', null, 'visualizar'], ['financeiro', null, 'visualizar']]);
  await loginPelaTela(page, ver);
  await abrirAba(page, CNJ1);
  await expect(page.getByText('Conta corrente')).toBeVisible();
  for (const nome of ['+ Lançamento', '+ Novo Acordo', '+ Novo Alvará']) await expect(page.getByRole('button', { name: nome })).toHaveCount(0);
  for (const nome of ['Editar', 'Cancelar', 'Excluir']) await expect(blocoAcordo(page, 'Acordo C8').getByRole('button', { name: nome, exact: true })).toHaveCount(0);
  await abrirMenuAcoes(page, linha(page, 'Custas do cartório'));
  await expect(itemMenu(page, 'Histórico')).toBeVisible();
  for (const nome of ['Editar', 'Excluir']) await expect(itemMenu(page, nome)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await blocoAcordo(page, 'Acordo C8').getByRole('button', { name: /Parcelas/ }).click();
  await abrirMenuAcoes(page, linha(page, 'Pendente').first());
  await expect(itemMenu(page, 'Histórico')).toBeVisible();
  for (const nome of [/Receber/, /Lançar multa/]) await expect(page.getByRole('button', { name: nome })).toHaveCount(0);
});

test('@critical Permissões: com cadastrar, alterar e excluir aparecem todas as ações', async ({ page }) => {
  const tudo = await criarUsuarioComPermissoes('tudo_financeiro', [['processos', null, 'visualizar'], ['financeiro', null, 'visualizar'], ['financeiro', null, 'cadastrar'], ['financeiro', null, 'alterar'], ['financeiro', null, 'excluir']]);
  await loginPelaTela(page, tudo);
  await abrirAba(page, CNJ1);
  for (const nome of ['+ Lançamento', '+ Novo Acordo', '+ Novo Alvará']) await expect(page.getByRole('button', { name: nome })).toBeVisible();
  for (const nome of ['Editar', 'Cancelar', 'Excluir']) await expect(blocoAcordo(page, 'Acordo C8').getByRole('button', { name: nome, exact: true })).toBeVisible();
  await abrirMenuAcoes(page, linha(page, 'Custas do cartório'));
  for (const nome of ['Editar', 'Histórico', 'Excluir']) await expect(itemMenu(page, nome)).toBeVisible();
});

test('@critical Quem não tem permissão de ver o financeiro recebe um aviso claro (não "nenhum lançamento" nem tela quebrada)', async ({ page }) => {
  const sem = await criarUsuarioComPermissoes('sem_financeiro', [['processos', null, 'visualizar']]);
  await loginPelaTela(page, sem);
  await abrirAba(page, CNJ1);
  await expect(page.getByText('Não foi possível carregar esta tela')).toHaveCount(0);
  await expect(page.getByText('Você não tem permissão para ver o financeiro deste processo.')).toBeVisible();
  await expect(page.getByText('Nenhum lançamento neste processo')).toHaveCount(0);
  await expect(page.getByText('Conta corrente')).toHaveCount(0);
});

test('@critical Sem lançamentos nem acordos: a aba mostra "Nenhum lançamento neste processo" e saldo zero', async ({ page }) => {
  await noBanco('DELETE FROM conta_corrente WHERE processo_id = ?', [d.proc1]);
  await noBanco('DELETE FROM acordo WHERE processo_id = ?', [d.proc1]);
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  await expect(page.getByText('Nenhum lançamento neste processo')).toBeVisible();
  await expect(page.getByText(/R\$\s?0,00/).first()).toBeVisible();
  await semViolacoes(page, 'aba Financeiro vazia');
});

// ---- Repasse DESTA parcela, direto do menu ⋮ da parcela (a aba "Repasses pendentes" da tela Financeiro continua igual) ----
// Prepara: caixa e forma de dinheiro, cliente e parceiro; a parcela 1 do acordo vira "recebida" com o cliente como beneficiário padrão.
// CPF válido que não colide com os de outros testes (o banco de teste é compartilhado): 9 dígitos vindos do relógio + 2 dígitos verificadores.
function cpfUnico(deslocamento) {
  const base = String((Date.now() + deslocamento) % 1000000000).padStart(9, '0').split('').map(Number);
  const dv = (lista, peso) => { const r = (lista.reduce((t, x, i) => t + x * (peso - i), 0) * 10) % 11; return r === 10 ? 0 : r; };
  const d1 = dv(base, 10); const d2 = dv([...base, d1], 11);
  return [...base, d1, d2].join('');
}
async function prepararRepasse({ comParceiro = false } = {}) {
  // cadastros de apoio ficam entre os testes deste bloco (limpos no afterAll): cria só se ainda não existir
  const achaOuCria = async (sqlBusca, sqlInsere) => (await noBanco(sqlBusca))[0]?.id ?? (await noBanco(sqlInsere)).insertId;
  const caixa = await achaOuCria("SELECT id FROM conta_financeira WHERE nome = 'Caixa C8'", "INSERT INTO conta_financeira (nome, tipo, ativo, principal) VALUES ('Caixa C8', 'especie', 1, 0)");
  const forma = await achaOuCria("SELECT id FROM forma_pagamento WHERE nome = 'Dinheiro C8'", "INSERT INTO forma_pagamento (nome, uso_permitido) VALUES ('Dinheiro C8', 'especie')");
  const cliente = await achaOuCria("SELECT id FROM pessoas_fisicas WHERE nome = 'Cliente Repasse C8'", `INSERT INTO pessoas_fisicas (nome, cpf) VALUES ('Cliente Repasse C8', '${cpfUnico(1)}')`);
  const parceiro = await achaOuCria("SELECT id FROM pessoas_fisicas WHERE nome = 'Parceiro Repasse C8'", `INSERT INTO pessoas_fisicas (nome, cpf) VALUES ('Parceiro Repasse C8', '${cpfUnico(2)}')`);
  await noBanco("UPDATE acordo_parcela SET status = 'pago', recebido_em = '2099-03-15', repasse_cliente_tipo = 'fisica', repasse_cliente_pessoa_id = ? WHERE id = ?", [cliente, d.pa1]);
  if (comParceiro) await noBanco("DELETE FROM acordo_parcela_parceria WHERE parcela_id = ?", [d.pa1]);
  if (comParceiro) await noBanco("INSERT INTO acordo_parcela_parceria (parcela_id, pessoa_tipo, pessoa_id, tipo, valor) VALUES (?, 'fisica', ?, 'fixo', 100)", [d.pa1, parceiro]);
  return { caixa, forma, cliente, parceiro };
}
const parcelaRecebida = (page) => linha(page, 'Recebida').first();
async function abrirParcelas(page) {
  const bloco = blocoAcordo(page, 'Acordo C8');
  await bloco.getByRole('button', { name: /Parcelas/ }).click();
  await expect(parcelaRecebida(page)).toBeVisible();
}

test('@critical Repassar pelo menu da parcela: só aparece na recebida com repasse pendente; abre a janela do repasse ao cliente; Cancelar não grava; em mãos grava e some do menu', async ({ page }) => {
  await prepararRepasse();
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  await abrirParcelas(page);
  await expect(parcelaRecebida(page).getByText('Falta repassar ao cliente')).toBeVisible();
  // a parcela PENDENTE não oferece repasse (só a recebida)
  await abrirMenuAcoes(page, linha(page, 'Pendente').first());
  await expect(page.getByRole('button', { name: /Receber/ }).last()).toBeVisible();
  await expect(page.getByRole('button', { name: /Repassar/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  // a recebida oferece "Repassar" (um só repasse pendente: abre direto, sem submenu)
  await abrirMenuAcoes(page, parcelaRecebida(page));
  await expect(page.getByRole('button', { name: /Desfazer recebimento/ })).toBeVisible();   // o que já existia continua
  await expect(page.getByRole('button', { name: /Histórico/ }).last()).toBeVisible();
  await page.getByRole('button', { name: /^\S*\s*Repassar ao cliente$/ }).click();
  const j = janela(page, 'Repassar ao cliente');
  await expect(j).toBeVisible();
  await semViolacoes(page, 'janela Repassar (pelo menu da parcela)');
  // Cancelar não grava nada
  await j.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(j).toHaveCount(0);
  expect((await noBanco('SELECT repasse_cliente_em FROM acordo_parcela WHERE id = ?', [d.pa1]))[0].repasse_cliente_em).toBeNull();
  // repasse em dinheiro em mãos desta parcela
  await abrirMenuAcoes(page, parcelaRecebida(page));
  await page.getByRole('button', { name: /^\S*\s*Repassar ao cliente$/ }).click();
  await j.getByLabel('Conta ou caixa de saída', { exact: true }).selectOption({ label: 'Caixa C8' });
  await j.getByLabel('Destino do repasse', { exact: true }).selectOption({ label: 'Dinheiro em espécie — em mãos' });
  await j.getByLabel('Forma do repasse', { exact: true }).selectOption({ label: 'Dinheiro C8' });
  await j.getByRole('button', { name: 'Confirmar repasse' }).click();
  await aviso(page, 'Repasse registrado');
  const par = (await noBanco('SELECT repasse_cliente_em, repasse_cliente_destino_tipo FROM acordo_parcela WHERE id = ?', [d.pa1]))[0];
  expect(par.repasse_cliente_em).not.toBeNull();
  expect(par.repasse_cliente_destino_tipo).toBe('em_maos');
  expect((await noBanco('SELECT COUNT(*) AS n FROM acordo_parcela WHERE id <> ? AND repasse_cliente_em IS NOT NULL AND acordo_id = (SELECT acordo_id FROM acordo_parcela WHERE id = ?)', [d.pa1, d.pa1]))[0].n).toBe(0);   // só ESTA parcela
  // depois: a parcela mostra o repasse feito e o menu não oferece mais "Repassar"
  await abrirParcelas(page);
  await expect(parcelaRecebida(page).getByText(/Cliente/)).toBeVisible();
  await expect(parcelaRecebida(page).getByText('Falta repassar ao cliente')).toHaveCount(0);
  await abrirMenuAcoes(page, parcelaRecebida(page));
  await expect(page.getByRole('button', { name: /Desfazer recebimento/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Repassar ao/ })).toHaveCount(0);
  // a aba "Repasses pendentes" da tela Financeiro continua mostrando o que ainda falta (a parcela 2 ainda não foi recebida: nada dela)
  await page.keyboard.press('Escape');
});

test('@critical Repassar pelo menu da parcela: com cliente E parceiro pendentes vira submenu (ao cliente / ao parceiro) e cada item abre a janela do repasse certo', async ({ page }) => {
  await prepararRepasse({ comParceiro: true });
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  await abrirParcelas(page);
  await expect(parcelaRecebida(page).getByText('Falta repassar ao cliente')).toBeVisible();
  await expect(parcelaRecebida(page).getByText('Falta repassar a Parceiro Repasse C8')).toBeVisible();
  await abrirMenuAcoes(page, parcelaRecebida(page));
  await page.getByRole('button', { name: /^\S*\s*Repassar/ }).first().hover();
  await expect(page.getByRole('button', { name: /Repassar ao cliente/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^\S*\s*Repassar ao parceiro: Parceiro Repasse C8$/ })).toBeVisible();   // o item do menu leva o nome do parceiro
  // o painel do submenu acompanha o tamanho do texto e NÃO invade o menu principal (antes o texto comprido passava da borda e ficava por cima de "Histórico")
  const painelSub = page.getByRole('button', { name: /Repassar ao parceiro/ }).locator('..');
  const menuPrincipal = page.getByRole('button', { name: /Desfazer recebimento/ }).locator('..');
  const caixaSub = await painelSub.boundingBox(); const caixaMenu = await menuPrincipal.boundingBox();
  const textoParceiro = await page.getByRole('button', { name: /Repassar ao parceiro/ }).boundingBox();
  expect(textoParceiro.x).toBeGreaterThanOrEqual(caixaSub.x); expect(textoParceiro.x + textoParceiro.width).toBeLessThanOrEqual(caixaSub.x + caixaSub.width + 1);   // o texto cabe dentro do painel
  const seCruzam = caixaSub.x < caixaMenu.x + caixaMenu.width - 3 && caixaSub.x + caixaSub.width > caixaMenu.x + 3;
  expect(seCruzam).toBe(false);                                                                                                                                       // um painel ao lado do outro, sem se sobrepor
  await page.getByRole('button', { name: /Repassar ao parceiro/ }).click();
  const j = janela(page, 'Repassar ao parceiro (Parceiro Repasse C8)');
  await expect(j).toBeVisible();
  await j.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await abrirMenuAcoes(page, parcelaRecebida(page));
  await page.getByRole('button', { name: /^\S*\s*Repassar/ }).first().hover();
  await page.getByRole('button', { name: /Repassar ao cliente/ }).click();
  await expect(janela(page, 'Repassar ao cliente')).toBeVisible();
  expect((await noBanco('SELECT repasse_cliente_em FROM acordo_parcela WHERE id = ?', [d.pa1]))[0]).toEqual({ repasse_cliente_em: null });
  expect((await noBanco('SELECT COUNT(*) AS n FROM acordo_parcela_parceria WHERE parcela_id = ? AND repasse_em IS NOT NULL', [d.pa1]))[0].n).toBe(0);
});

test('@critical Repassar pelo menu da parcela: cliente já repassado e parceiro pendente — o item diz "Repassar ao parceiro" e abre a janela do parceiro', async ({ page }) => {
  await prepararRepasse({ comParceiro: true });
  await noBanco("UPDATE acordo_parcela SET repasse_cliente_em = '2099-03-16' WHERE id = ?", [d.pa1]);
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  await abrirParcelas(page);
  await expect(parcelaRecebida(page).getByText('Falta repassar a Parceiro Repasse C8')).toBeVisible();
  await abrirMenuAcoes(page, parcelaRecebida(page));
  await expect(page.getByRole('button', { name: /Repassar ao cliente/ })).toHaveCount(0);
  await page.getByRole('button', { name: /^\S*\s*Repassar ao parceiro: Parceiro Repasse C8$/ }).click();
  await expect(janela(page, 'Repassar ao parceiro (Parceiro Repasse C8)')).toBeVisible();
});

test('@critical Repassar pelo menu da parcela: quem só VISUALIZA o financeiro não vê o item', async ({ page }) => {
  await prepararRepasse();
  const so = await criarUsuarioComPermissoes('so_ve_financeiro_c8', [['processos', null, 'visualizar'], ['financeiro', null, 'visualizar']]);
  await loginPelaTela(page, so);
  await abrirAba(page, CNJ1);
  await abrirParcelas(page);
  await expect(parcelaRecebida(page).getByText('Falta repassar ao cliente')).toBeVisible();
  // o menu existe (tem "Histórico"), mas sem permissão de alterar não oferece Repassar nem Desfazer recebimento
  await abrirMenuAcoes(page, parcelaRecebida(page));
  await expect(page.getByRole('button', { name: /Histórico/ }).last()).toBeVisible();
  await expect(page.getByRole('button', { name: /Repassar/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Desfazer recebimento/ })).toHaveCount(0);
});

// ---- cliente e destino padrão (pedido de 09/10/2026): o cliente já vem escolhido; sem conta principal vem "Dinheiro em espécie — em mãos" ----
async function ligarPartes(proc, { clientes = [], contrarios = [], polo = 'autor' }) {
  await noBanco('UPDATE tblproc SET cliente_polo = ? WHERE id = ?', [polo, proc]);
  await noBanco('DELETE FROM tbltituloprocautor WHERE proc_id = ?', [proc]);      // a pasta de teste já traz partes: só valem as deste teste (recriadas a cada teste)
  await noBanco('DELETE FROM tbltituloprocreu WHERE proc_id = ?', [proc]);
  for (const id of clientes) await noBanco("INSERT INTO tbltituloprocautor (proc_id, tipo_pessoa, pessoa_id) VALUES (?, 'fisica', ?)", [proc, id]);
  for (const id of contrarios) await noBanco("INSERT INTO tbltituloprocreu (proc_id, tipo_pessoa, pessoa_id) VALUES (?, 'fisica', ?)", [proc, id]);
}
async function abrirRepasseCliente(page) {
  await abrirParcelas(page);
  await abrirMenuAcoes(page, parcelaRecebida(page));
  await page.getByRole('button', { name: /^\S*\s*Repassar ao cliente$/ }).click();
  const j = janela(page, 'Repassar ao cliente');
  await expect(j).toBeVisible();
  return j;
}

test('@critical Repassar ao cliente (caso do João): o único cliente do processo já vem escolhido, a parte contrária não aparece e, sem conta principal, vem "Dinheiro em espécie — em mãos"', async ({ page }) => {
  const x = await prepararRepasse();
  await noBanco('UPDATE acordo_parcela SET repasse_cliente_tipo = NULL, repasse_cliente_pessoa_id = NULL WHERE id = ?', [d.pa1]);   // acordo sem cliente definido
  await ligarPartes(d.proc1, { clientes: [x.cliente], contrarios: [x.parceiro] });
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  const j = await abrirRepasseCliente(page);
  const benef = j.getByLabel('Beneficiário', { exact: true });
  await expect(benef).toHaveValue(`fisica:${x.cliente}`);                                       // já vem escolhido
  await expect(benef.locator('option')).toHaveText(['Selecione...', 'Cliente Repasse C8']);    // a parte contrária não é oferecida
  await expect(j.getByLabel('Destino do repasse', { exact: true })).toHaveValue('em_maos');    // cliente sem conta: dinheiro em mãos
  await expect(j.getByText(/não tem conta principal cadastrada/)).toBeVisible();
  await semViolacoes(page, 'janela Repassar com cliente e destino já escolhidos');
  await j.getByLabel('Conta ou caixa de saída', { exact: true }).selectOption({ label: 'Caixa C8' });
  await j.getByLabel('Forma do repasse', { exact: true }).selectOption({ label: 'Dinheiro C8' });
  await j.getByRole('button', { name: 'Confirmar repasse' }).click();
  await aviso(page, 'Repasse registrado');
  const par = (await noBanco('SELECT repasse_cliente_destino_tipo AS dest, repasse_cliente_destino_snapshot AS snap FROM acordo_parcela WHERE id = ?', [d.pa1]))[0];
  expect(par.dest).toBe('em_maos');
  expect(JSON.parse(par.snap).pessoa_id).toBe(x.cliente);                                       // o repasse foi para o cliente certo
});

test('@critical Repassar ao cliente: com mais de um cliente no processo mostra a lista só dos clientes, sem escolher ninguém, e pede a escolha', async ({ page }) => {
  const x = await prepararRepasse();
  await noBanco('UPDATE acordo_parcela SET repasse_cliente_tipo = NULL, repasse_cliente_pessoa_id = NULL WHERE id = ?', [d.pa1]);
  const contrario = (await noBanco("INSERT INTO pessoas_fisicas (nome, cpf) VALUES ('Contrario Repasse C8', ?)", [cpfUnico(3)])).insertId;
  try {
    await ligarPartes(d.proc1, { clientes: [x.cliente, x.parceiro], contrarios: [contrario] });
    await loginPelaTela(page);
    await abrirAba(page, CNJ1);
    const j = await abrirRepasseCliente(page);
    const benef = j.getByLabel('Beneficiário', { exact: true });
    await expect(benef).toHaveValue('');                                                          // dois clientes: quem decide é o usuário
    await expect(benef.locator('option')).toHaveText(['Selecione...', 'Cliente Repasse C8', 'Parceiro Repasse C8']);
    await j.getByRole('button', { name: 'Confirmar repasse' }).click();
    await expect(page.getByText('Beneficiário obrigatório')).toBeVisible();
  } finally { await noBanco("DELETE FROM pessoas_fisicas WHERE nome = 'Contrario Repasse C8'"); }
});

test('@critical Repassar ao cliente: parcela sem cliente próprio usa o cliente padrão do acordo (e a conta dele, se houver)', async ({ page }) => {
  const x = await prepararRepasse();
  await noBanco('UPDATE acordo_parcela SET repasse_cliente_tipo = NULL, repasse_cliente_pessoa_id = NULL WHERE id = ?', [d.pa1]);
  await noBanco("UPDATE acordo SET beneficiario_cliente_tipo = 'fisica', beneficiario_cliente_id = ?, beneficiario_cliente_conta_id = NULL WHERE id = ?", [x.cliente, d.ac]);
  await ligarPartes(d.proc1, { clientes: [x.cliente, x.parceiro], polo: 'autor' });          // dois clientes: sem o padrão do acordo a lista ficaria em branco
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  const j = await abrirRepasseCliente(page);
  await expect(j.getByLabel('Beneficiário', { exact: true })).toHaveValue(`fisica:${x.cliente}`);
  await expect(j.getByLabel('Destino do repasse', { exact: true })).toHaveValue('em_maos');
});

test('@critical Novo acordo: o único cliente do processo já vem como cliente padrão e a conta é opcional (sem conta = "Dinheiro em espécie — em mãos")', async ({ page }) => {
  const x = await prepararRepasse();
  await ligarPartes(d.proc1, { clientes: [x.cliente], contrarios: [x.parceiro] });
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  await page.getByRole('button', { name: '+ Novo Acordo' }).click();
  const j = janela(page, 'Novo Acordo');
  const benef = j.getByLabel('Beneficiário padrão das parcelas', { exact: true });
  await expect(benef).toHaveValue(`fisica:${x.cliente}`);
  await expect(benef.locator('option')).toHaveText(['Definir depois, no repasse', 'Cliente Repasse C8']);   // sem a parte contrária
  await expect(j.getByLabel('Conta padrão do beneficiário', { exact: true }).locator('option').first()).toHaveText(/Dinheiro em espécie — em mãos/);
  await semViolacoes(page, 'janela Novo Acordo com cliente padrão');
  await j.getByLabel('Valor total (R$)', { exact: true }).fill('100000');
  await j.getByLabel('Nº de parcelas', { exact: true }).fill('1');
  await j.getByLabel('1ª parcela', { exact: true }).fill(DIA);
  await j.getByLabel('Descrição (opcional)', { exact: true }).fill('Acordo cliente sem conta');
  await j.getByRole('button', { name: 'Gerar parcelas' }).click();
  await j.getByRole('button', { name: 'Salvar acordo' }).click();
  await aviso(page, 'Acordo criado!');
  const a = (await noBanco("SELECT id, beneficiario_cliente_id AS pessoa, beneficiario_cliente_conta_id AS conta FROM acordo WHERE descricao = 'Acordo cliente sem conta'"))[0];
  expect({ pessoa: a.pessoa, conta: a.conta }).toEqual({ pessoa: x.cliente, conta: null });
  const p = (await noBanco('SELECT repasse_cliente_pessoa_id AS pessoa, repasse_cliente_conta_id AS conta FROM acordo_parcela WHERE acordo_id = ?', [a.id]))[0];
  expect({ pessoa: p.pessoa, conta: p.conta }).toEqual({ pessoa: x.cliente, conta: null });
});

test('@critical Editar acordo com parcela já recebida: a parceria do acordo vale só para as parcelas ainda não recebidas', async ({ page }) => {
  const x = await prepararRepasse();
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  await blocoAcordo(page, 'Acordo C8').getByRole('button', { name: 'Editar', exact: true }).click();
  const j = janela(page, 'Editar Acordo');
  const botao = j.getByRole('button', { name: /Parceria do acordo/ });
  await expect(botao).toBeEnabled();                                                          // antes ficava desligado por causa da parcela recebida
  await botao.click();
  const pm = janela(page, 'Parceria do acordo (parcelas ainda não recebidas)');
  await expect(pm).toBeVisible();
  await pm.getByLabel('Buscar parceiro', { exact: true }).fill('Parceiro Repasse');
  await pm.getByText('Parceiro Repasse C8', { exact: true }).click();
  await pm.getByRole('button', { name: '+ Adicionar parceiro à lista' }).click();
  await pm.getByRole('button', { name: 'Aplicar' }).click();
  await j.getByRole('button', { name: 'Salvar alterações' }).click();
  await aviso(page, 'Acordo atualizado!');
  const ps = await noBanco('SELECT id FROM acordo_parcela WHERE acordo_id = ? ORDER BY numero', [d.ac]);
  const parceirosPorParcela = await Promise.all(ps.map(p => noBanco('SELECT pessoa_id FROM acordo_parcela_parceria WHERE parcela_id = ?', [p.id])));
  expect(parceirosPorParcela.map(lista => lista[0]?.pessoa_id ?? null)).toEqual([null, x.parceiro]);   // a recebida não mudou; a pendente ganhou o parceiro
});

// ---- Botão "Repasses" da aba Financeiro da pasta (10/10/2026): lista os repasses SÓ do processo escolhido, fechada por padrão ----
const botaoRepasses = (page) => page.getByRole('button', { name: /Repasses/ }).first();
const quadroRepasses = (page) => page.getByTestId('repasses-do-processo');
async function repassarEmMaos(page) {
  await abrirMenuAcoes(page, quadroRepasses(page).locator('tbody tr').first());
  await page.getByRole('button', { name: /^\S*\s*Repassar$/ }).last().click();
  const j = janela(page, 'Repassar ao cliente');
  await j.getByLabel('Conta ou caixa de saída', { exact: true }).selectOption({ label: 'Caixa C8' });
  await j.getByLabel('Destino do repasse', { exact: true }).selectOption({ label: 'Dinheiro em espécie — em mãos' });
  await j.getByLabel('Forma do repasse', { exact: true }).selectOption({ label: 'Dinheiro C8' });
  await j.getByRole('button', { name: 'Confirmar repasse' }).click();
  await aviso(page, 'Repasse registrado');
}

test('@critical Botão Repasses: vem fechado com o número do que falta; abre a lista só deste processo (sem outro processo), repassa e desfaz por ela', async ({ page }) => {
  await prepararRepasse();
  // um repasse pendente de OUTRO processo da pasta: não pode aparecer nem contar
  const ac2 = (await noBanco("INSERT INTO acordo (processo_id, tipo, descricao, valor_total, qtd_parcelas, data_primeira, criado_por) VALUES (?, 'acordo', 'Acordo outro C8', 500, 1, ?, 1)", [d.proc2, DIA])).insertId;
  await noBanco(`INSERT INTO acordo_parcela (acordo_id, numero, vencimento, valor_bruto, honor_tipo, honor_percentual, honor_valor, valor_liquido, status, recebido_em)
                 VALUES (?, 1, ?, 500, 'percent', 30, 150, 350, 'pago', '2099-03-15')`, [ac2, DIA]);
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  await expect(botaoRepasses(page)).toHaveText(/Repasses \(1\)/);
  await expect(quadroRepasses(page)).toHaveCount(0);                                         // fechado: tela limpa
  await botaoRepasses(page).click();
  await expect(quadroRepasses(page)).toBeVisible();
  await expect(quadroRepasses(page).getByRole('columnheader', { name: 'Processo' })).toHaveCount(0);
  await expect(quadroRepasses(page).locator('tbody tr')).toHaveCount(1);
  await expect(quadroRepasses(page).locator('tbody tr').first()).toContainText('parc 1/2');
  await semViolacoes(page, 'lista de repasses dentro da pasta');
  await repassarEmMaos(page);
  await expect(botaoRepasses(page)).toHaveText(/^\S*\s*Repasses$/);                          // não falta mais nada: sem número
  await expect(quadroRepasses(page).getByText('Nenhum repasse pendente')).toBeVisible();
  await quadroRepasses(page).getByRole('button', { name: /Concluídos \(1\)/ }).click();
  await expect(quadroRepasses(page).locator('tbody tr')).toHaveCount(1);
  expect((await noBanco('SELECT repasse_cliente_em FROM acordo_parcela WHERE id = ?', [d.pa1]))[0].repasse_cliente_em).not.toBeNull();
  // desfazer pela lista
  await abrirMenuAcoes(page, quadroRepasses(page).locator('tbody tr').first());
  await page.getByRole('button', { name: /^\S*\s*Desfazer$/ }).last().click();
  await aviso(page, 'Repasse desfeito');
  await expect(botaoRepasses(page)).toHaveText(/Repasses \(1\)/);
  expect((await noBanco('SELECT repasse_cliente_em FROM acordo_parcela WHERE id = ?', [d.pa1]))[0].repasse_cliente_em).toBeNull();
  expect((await noBanco('SELECT repasse_cliente_em FROM acordo_parcela WHERE acordo_id = ?', [ac2]))[0].repasse_cliente_em).toBeNull();   // o do outro processo nem foi tocado
  await botaoRepasses(page).click();                                                         // fecha de novo
  await expect(quadroRepasses(page)).toHaveCount(0);
});

test('@critical Botão Repasses: "Desfazer recebimento" de parcela com repasse feito abre a lista de concluídos sozinha', async ({ page }) => {
  await prepararRepasse();
  await noBanco("UPDATE acordo_parcela SET repasse_cliente_em = '2099-03-16', repasse_cliente_destino_tipo = 'em_maos' WHERE id = ?", [d.pa1]);
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  await expect(quadroRepasses(page)).toHaveCount(0);
  await abrirParcelas(page);
  await abrirMenuAcoes(page, parcelaRecebida(page));
  await page.getByRole('button', { name: /Desfazer recebimento/ }).click();
  await expect(quadroRepasses(page)).toBeVisible();
  await expect(quadroRepasses(page).getByRole('button', { name: /Concluídos \(1\)/ })).toHaveClass(/btn-primary/);
  await expect(quadroRepasses(page).locator('tbody tr')).toHaveCount(1);
});

test('@critical Botão Repasses: quem só VISUALIZA vê a lista mas sem Repassar nem Desfazer', async ({ page }) => {
  await prepararRepasse();
  const so = await criarUsuarioComPermissoes('so_ve_repasses_c8', [['processos', null, 'visualizar'], ['financeiro', null, 'visualizar']]);
  await loginPelaTela(page, so);
  await abrirAba(page, CNJ1);
  await botaoRepasses(page).click();
  await expect(quadroRepasses(page).locator('tbody tr')).toHaveCount(1);
  await expect(quadroRepasses(page).getByTitle('Mais ações')).toHaveCount(0);
});

// ---- Menu ⋮ na própria linha da MULTA (10/10/2026): receber, repassar e desfazer o recebimento da multa ----
async function lancarMultaNoBanco(parcelaId) {
  await noBanco(`INSERT INTO acordo_parcela_multa (parcela_id, vencimento, valor_bruto, honor_tipo, honor_percentual, honor_valor, valor_liquido, repasse_cliente_habilitado, status, criado_por)
                 VALUES (?, '2099-03-20', 100, 'percent', 30, 30, 70, 1, 'pendente', 1)`, [parcelaId]);
}
const linhaMulta = (page) => page.locator('tbody tr').filter({ hasText: 'Multa ·' });

test('@critical Linha da multa tem menu: Receber multa, Repassar ao cliente (só a multa) e Desfazer recebimento (com repasse feito, abre os Repasses)', async ({ page }) => {
  await prepararRepasse();
  await lancarMultaNoBanco(d.pa1);
  await loginPelaTela(page);
  await abrirAba(page, CNJ1);
  await abrirParcelas(page);
  // multa pendente: o menu da própria linha oferece só "Receber multa" (ainda não há o que repassar ou desfazer)
  await abrirMenuAcoes(page, linhaMulta(page));
  await expect(page.getByRole('button', { name: /Repassar/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Desfazer recebimento da multa/ })).toHaveCount(0);
  await page.getByRole('button', { name: /^\S*\s*Receber multa$/ }).last().click();
  const rm = janela(page, 'Receber multa da parcela 1');
  await rm.getByLabel('Data do recebimento', { exact: true }).fill('2099-03-20');
  await rm.getByLabel('Conta ou caixa de recebimento', { exact: true }).selectOption({ label: 'Banco C8 — Conta C8' });
  await rm.getByLabel('Forma de recebimento', { exact: true }).selectOption({ label: 'Pix C8' });
  await rm.getByRole('button', { name: 'Confirmar recebimento' }).click();
  await aviso(page, 'Multa recebida');
  expect((await noBanco('SELECT status FROM acordo_parcela_multa WHERE parcela_id = ?', [d.pa1]))[0].status).toBe('pago');
  // multa recebida com repasse pendente: oferece "Repassar ao cliente" (abre a janela da multa)
  await abrirParcelas(page);
  await expect(linhaMulta(page).getByText('Falta repassar ao cliente')).toBeVisible();
  await abrirMenuAcoes(page, linhaMulta(page));
  await expect(page.getByRole('button', { name: /^\S*\s*Receber multa$/ })).toHaveCount(0);
  await page.getByRole('button', { name: /^\S*\s*Repassar ao cliente$/ }).last().click();
  const j = janela(page, 'Repassar ao cliente');
  await expect(j).toBeVisible();
  await j.getByLabel('Conta ou caixa de saída', { exact: true }).selectOption({ label: 'Caixa C8' });
  await j.getByLabel('Destino do repasse', { exact: true }).selectOption({ label: 'Dinheiro em espécie — em mãos' });
  await j.getByLabel('Forma do repasse', { exact: true }).selectOption({ label: 'Dinheiro C8' });
  await j.getByRole('button', { name: 'Confirmar repasse' }).click();
  await aviso(page, 'Repasse registrado');
  const multa = (await noBanco('SELECT repasse_cliente_em, repasse_cliente_destino_tipo FROM acordo_parcela_multa WHERE parcela_id = ?', [d.pa1]))[0];
  expect(multa.repasse_cliente_em).not.toBeNull();
  expect(multa.repasse_cliente_destino_tipo).toBe('em_maos');
  expect((await noBanco('SELECT repasse_cliente_em FROM acordo_parcela WHERE id = ?', [d.pa1]))[0].repasse_cliente_em).toBeNull();   // a PARCELA continua sem repasse: só a multa foi repassada
  // desfazer o recebimento da multa com repasse feito: só explica e abre a lista de Repasses concluídos
  await abrirParcelas(page);
  await abrirMenuAcoes(page, linhaMulta(page));
  await page.getByRole('button', { name: /Desfazer recebimento da multa/ }).last().click();
  await expect(quadroRepasses(page)).toBeVisible();
  await expect(quadroRepasses(page).getByRole('button', { name: /Concluídos \(1\)/ })).toHaveClass(/btn-primary/);
  expect((await noBanco('SELECT status FROM acordo_parcela_multa WHERE parcela_id = ?', [d.pa1]))[0].status).toBe('pago');
});

test('@critical Linha da multa: quem só VISUALIZA o financeiro não vê menu na linha da multa', async ({ page }) => {
  await prepararRepasse();
  await lancarMultaNoBanco(d.pa1);

  const so = await criarUsuarioComPermissoes('so_ve_multa_c8', [['processos', null, 'visualizar'], ['financeiro', null, 'visualizar']]);
  await loginPelaTela(page, so);
  await abrirAba(page, CNJ1);
  await abrirParcelas(page);
  await expect(linhaMulta(page)).toBeVisible();
  await expect(linhaMulta(page).getByTitle('Mais ações')).toHaveCount(0);
});

// ---- Perfis do Financeiro (10/10/2026): cadastro, só repasses, tudo — e a aba "Atividade" (quem fez o quê e quando) ----
const botoesDeCadastro = (page) => page.getByRole('button', { name: /^\+ (Lançamento|Novo Acordo|Novo Alvará)$/ });

test('@critical Perfil "só repasses": vê tudo, repassa, mas não cadastra, não recebe, não edita nem exclui', async ({ page }) => {
  await prepararRepasse();
  const login = await criarUsuarioComPermissoes('perfil_so_repasses_c8', [['processos', null, 'visualizar'], ['financeiro', null, 'visualizar'], ['financeiro', 'repasses', 'alterar']]);
  await loginPelaTela(page, login);
  await abrirAba(page, CNJ1);
  await expect(botoesDeCadastro(page)).toHaveCount(0);                                         // nada de + Lançamento / + Novo Acordo / + Novo Alvará
  const bloco = blocoAcordo(page, 'Acordo C8');
  for (const nome of ['Editar', 'Cancelar', 'Excluir']) await expect(bloco.getByRole('button', { name: nome, exact: true })).toHaveCount(0);
  await abrirParcelas(page);
  await abrirMenuAcoes(page, parcelaRecebida(page));
  await expect(page.getByRole('button', { name: /^\S*\s*Repassar ao cliente$/ })).toBeVisible();   // repassa
  await expect(page.getByRole('button', { name: /Desfazer recebimento/ })).toHaveCount(0);          // não mexe no recebimento
  await expect(page.getByRole('button', { name: /^\S*\s*Receber$/ })).toHaveCount(0);
  await page.getByRole('button', { name: /^\S*\s*Repassar ao cliente$/ }).click();
  await expect(janela(page, 'Repassar ao cliente')).toBeVisible();
  await janela(page, 'Repassar ao cliente').getByRole('button', { name: 'Cancelar', exact: true }).click();
  // a lista de Repasses do processo também oferece "Repassar"
  await page.getByRole('button', { name: /Repasses/ }).first().click();
  await abrirMenuAcoes(page, quadroRepasses(page).locator('tbody tr').first());
  await expect(page.getByRole('button', { name: /^\S*\s*Repassar$/ }).last()).toBeVisible();
});

test('@critical Perfil "só cadastro": cadastra acordo, alvará e lançamento, mas não vê "Repassar" em lugar nenhum', async ({ page }) => {
  await prepararRepasse();
  const login = await criarUsuarioComPermissoes('perfil_so_cadastro_c8', [['processos', null, 'visualizar'], ['financeiro', null, 'visualizar'], ['financeiro', null, 'cadastrar']]);
  await loginPelaTela(page, login);
  await abrirAba(page, CNJ1);
  await expect(botoesDeCadastro(page)).toHaveCount(3);
  await abrirParcelas(page);
  await abrirMenuAcoes(page, parcelaRecebida(page));
  await expect(page.getByRole('button', { name: /Histórico/ }).last()).toBeVisible();          // o menu existe...
  await expect(page.getByRole('button', { name: /Repassar/ })).toHaveCount(0);                   // ...mas sem repasse
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Repasses/ }).first().click();
  await expect(quadroRepasses(page).locator('tbody tr').first()).toBeVisible();
  await expect(quadroRepasses(page).getByTitle('Mais ações')).toHaveCount(0);                    // a lista não tem ações
});

test('@critical Quem tem "Alterar" mas não o sub-item Repasses recebe e edita, e NÃO repassa; quem tem tudo vê "Repassar" e "Desfazer recebimento"', async ({ page }) => {
  await prepararRepasse();
  const soAlterar = await criarUsuarioComPermissoes('perfil_alterar_sem_repasse_c8', [['processos', null, 'visualizar'], ['financeiro', null, 'visualizar'], ['financeiro', null, 'alterar']]);
  await loginPelaTela(page, soAlterar);
  await abrirAba(page, CNJ1);
  await abrirParcelas(page);
  await abrirMenuAcoes(page, parcelaRecebida(page));
  await expect(page.getByRole('button', { name: /Desfazer recebimento/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Repassar/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  const tudo = await criarUsuarioComPermissoes('perfil_tudo_c8', [['processos', null, 'visualizar'], ['financeiro', null, 'visualizar'], ['financeiro', null, 'cadastrar'],
    ['financeiro', null, 'alterar'], ['financeiro', null, 'excluir'], ['financeiro', 'repasses', 'alterar']]);
  await loginPelaTela(page, tudo);
  await abrirAba(page, CNJ1);
  await abrirParcelas(page);
  await abrirMenuAcoes(page, parcelaRecebida(page));
  await expect(page.getByRole('button', { name: /Desfazer recebimento/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^\S*\s*Repassar ao cliente$/ })).toBeVisible();
  await expect(botoesDeCadastro(page)).toHaveCount(3);
});

test('@critical Configurações > Permissões > Financeiro: o administrador vê o sub-item "Repasses", marca para um usuário, salva, e a linha certa vai para o banco', async ({ page }) => {
  const login = await criarUsuarioComPermissoes('libera_repasses_c8', [['financeiro', null, 'visualizar']]);
  await loginPelaTela(page, 'admteste');
  await page.goto('/configuracoes'); await aguardarTelaPronta(page);
  await page.getByRole('button', { name: 'Permissões', exact: true }).click();
  await page.getByLabel('Selecionar usuário', { exact: true }).selectOption({ label: `Usuário ${login} (${login})` });
  await page.locator('td', { hasText: /^▶\s*Financeiro/ }).click();
  const caixa = page.getByLabel('Repasses (registrar e desfazer) — marque Alterar: alterar', { exact: true });
  await expect(caixa).toBeVisible();
  await expect(caixa).not.toBeChecked();
  await caixa.check();
  await page.getByRole('button', { name: 'Salvar Permissões' }).click();
  await aviso(page, 'Permissões salvas!');
  const linhas = await noBanco("SELECT p.permitido FROM permissoes p JOIN usuarios u ON u.id = p.usuario_id WHERE u.login = ? AND p.modulo = 'financeiro' AND p.submodulo = 'repasses' AND p.acao = 'alterar'", [login]);
  expect(linhas.map(l => Number(l.permitido))).toEqual([1]);
});

test('@critical Atividade do Financeiro: quem tem Histórico vê a aba, quem fez o quê e quando, filtra por tipo e vê o Histórico do acordo; quem não tem não vê nada disso', async ({ page }) => {
  await prepararRepasse();
  await noBanco("DELETE FROM logs_auditoria WHERE tabela IN ('conta_corrente', 'acordo', 'acordo_parcela', 'conta_bancaria')");   // só valem os registros deste teste (os outros testes também deixam rastro)
  await noBanco(`INSERT INTO logs_auditoria (usuario_id, tabela, acao, registro_id, descricao, criado_em) VALUES
    (1, 'acordo', 'criar', ?, 'Acordo: Acordo C8', '2099-03-10 09:15:00'),
    (1, 'acordo_parcela', 'pagar', ?, 'Parcela nº 1', '2099-03-15 10:30:00'),
    (1, 'acordo_parcela', 'repasse-cliente', ?, 'Parcela nº 1', '2099-03-16 11:45:00')`, [d.ac, d.pa1, d.pa1]);
  const comHistorico = await criarUsuarioComPermissoes('perfil_historico_c8', [['processos', null, 'visualizar'], ['financeiro', null, 'visualizar'], ['financeiro', null, 'historico']]);
  await loginPelaTela(page, comHistorico);
  await page.goto('/financeiro'); await aguardarTelaPronta(page);
  await page.getByRole('button', { name: 'Atividade', exact: true }).click();
  const quando = (iso) => iso.split('-').reverse().join('/');
  const repasse = linha(page, 'Repasse ao cliente');
  await expect(repasse).toBeVisible();
  await expect(repasse).toContainText('Administrador de Testes');                                 // quem
  await expect(repasse).toContainText('16/03/2099');                                               // quando
  await expect(repasse).toContainText('(parcela 1)');
  await expect(repasse).toContainText(CNJ1);                                                       // em que processo
  await expect(linha(page, 'Acordo/alvará criado')).toBeVisible();
  await semViolacoes(page, 'aba Atividade do Financeiro');
  await page.getByLabel('Tipo de ação', { exact: true }).selectOption({ label: 'Repasses' });
  await expect(linha(page, 'Acordo/alvará criado')).toHaveCount(0);
  await expect(repasse).toBeVisible();
  await page.getByLabel('Usuário', { exact: true }).selectOption({ label: 'Administrador de Testes' });
  await expect(repasse).toBeVisible();
  await page.getByLabel('De', { exact: true }).fill('2099-12-01');
  await expect(page.getByText('Nenhuma atividade encontrada')).toBeVisible();
  // Histórico do acordo (na pasta)
  await abrirAba(page, CNJ1);
  await blocoAcordo(page, 'Acordo C8').getByRole('button', { name: 'Histórico', exact: true }).click();
  const h = janela(page, /Histórico — Acordo/);
  await expect(h.getByText('Acordo/alvará criado')).toBeVisible();
  await expect(h.getByText('Repasse ao cliente (parcela 1)')).toBeVisible();
  await expect(h.getByText('Parcela recebida (parcela 1)')).toBeVisible();
  await expect(h.getByText('Administrador de Testes').first()).toBeVisible();
  await h.getByRole('button', { name: 'Fechar', exact: true }).click();
  // sem Histórico: nem a aba nem o botão
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  const semHistorico = await criarUsuarioComPermissoes('perfil_sem_historico_c8', [['processos', null, 'visualizar'], ['financeiro', null, 'visualizar'], ['financeiro', null, 'cadastrar']]);
  await loginPelaTela(page, semHistorico);
  await page.goto('/financeiro'); await aguardarTelaPronta(page);
  await expect(page.getByRole('button', { name: 'Atividade', exact: true })).toHaveCount(0);
  await abrirAba(page, CNJ1);
  await expect(blocoAcordo(page, 'Acordo C8').getByRole('button', { name: 'Histórico', exact: true })).toHaveCount(0);
});
