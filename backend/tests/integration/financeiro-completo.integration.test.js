// Financeiro — rotas e regras que os outros testes não cobriam, contra MySQL real:
// formas de pagamento, contas do escritório, beneficiários e suas contas, acordos (prévia, listar, buscar,
// editar, cancelar, excluir), recebimento, repasses (cliente/parceiro, bancário/em mãos), multa por atraso
// (ciclo completo), repasses pendentes/concluídos, consulta/exportação Excel, histórico e permissões.
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const ExcelJS = require('exceljs');

const { carregarAmbienteTeste } = require('../support/testEnvironment');
const { recriarBancoTeste, conectarBancoTeste } = require('../support/testDatabase');

carregarAmbienteTeste();
const { criarApp } = require('../../src/app');
const { pool } = require('../../src/config/database');

let app; let admin; let usuario; let semPermissao;
const F = {};   // identificadores criados em test.before

const token = (id, nivel, sessao) => jwt.sign({ id, nome: `Teste ${id}`, nivel, tipo: 'advogado', sessao }, process.env.JWT_SECRET, { expiresIn: '1h' });
const api = (t = admin) => ({
  get: p => request(app).get(p).set('Authorization', `Bearer ${t}`),
  post: p => request(app).post(p).set('Authorization', `Bearer ${t}`),
  put: p => request(app).put(p).set('Authorization', `Bearer ${t}`),
  delete: p => request(app).delete(p).set('Authorization', `Bearer ${t}`),
});
async function sql(q, params = []) {
  const conn = await conectarBancoTeste();
  try { return (await conn.execute(q, params))[0]; } finally { await conn.end(); }
}
const um = async (q, p) => (await sql(q, p))[0];
const msg = (r) => String(r.body.mensagem || '');
// Agora pode haver mais de um parceiro por parcela/multa (acordo_parcela_parceria /
// acordo_parcela_multa_parceria); os testes que repassam a "o parceiro" pegam o primeiro.
const parceriaIdDaParcela = async (parcelaId) => (await um('SELECT id FROM acordo_parcela_parceria WHERE parcela_id = ? ORDER BY id LIMIT 1', [parcelaId]))?.id;
const parceriaIdDaMulta = async (parcelaId) => (await um(
  `SELECT amp.id FROM acordo_parcela_multa_parceria amp JOIN acordo_parcela_multa m ON m.id = amp.multa_id
    WHERE m.parcela_id = ? ORDER BY amp.id LIMIT 1`, [parcelaId]))?.id;
const somaParceriaParcela = async (parcelaId) => Number((await um('SELECT COALESCE(SUM(valor),0) AS v FROM acordo_parcela_parceria WHERE parcela_id = ?', [parcelaId])).v);
const somaParceriaMulta = async (parcelaId) => Number((await um(
  `SELECT COALESCE(SUM(amp.valor),0) AS v FROM acordo_parcela_multa_parceria amp JOIN acordo_parcela_multa m ON m.id = amp.multa_id
    WHERE m.parcela_id = ?`, [parcelaId])).v);

// Acordo de 1 parcela de R$ 1.000: honorário 30% (300), líquido 700; parceria opcional de 50% do honorário (150).
async function novoAcordo({ parceria = false, cliente = true, valor = 1000, parcelas = 1, tipo } = {}) {
  const por = Math.round((valor / parcelas) * 100) / 100;
  const lista = Array.from({ length: parcelas }, (_, i) => ({
    numero: i + 1, vencimento: `2026-0${i + 1}-05`, valor_bruto: por, honor_tipo: 'percent', honor_percentual: 30,
    parcerias: parceria ? [{ pessoa_tipo: 'fisica', pessoa_id: F.parceiroId, tipo: 'percent', percentual: 50 }] : [],
  }));
  const corpo = { descricao: 'Acordo do teste', valor_total: por * parcelas, qtd_parcelas: parcelas, data_primeira: '2026-01-05', parcelas: lista, tipo,
    ...(cliente ? { beneficiario_cliente_tipo: 'fisica', beneficiario_cliente_id: F.clienteId, beneficiario_cliente_conta_id: F.contaClienteId } : {}) };
  const r = await api().post('/api/financeiro/processo/1/acordo').send(corpo);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const parcs = await sql('SELECT id FROM acordo_parcela WHERE acordo_id = ? ORDER BY numero', [r.body.dados.id]);
  return { acordoId: r.body.dados.id, parcelaId: parcs[0].id, parcelas: parcs.map(p => p.id) };
}
const receber = (id, extra = {}) => api().put(`/api/financeiro/parcela/${id}/pagar`)
  .send({ recebido_em: '2026-01-06', recebimento_forma_id: F.formaAmbos, recebimento_conta_financeira_id: F.contaBanco, recebimento_identificacao: 'PIX-1', ...extra });
const repasseCliente = (id, extra = {}) => api().put(`/api/financeiro/parcela/${id}/repasse`)
  .send({ tipo: 'cliente', data: '2026-01-07', forma_id: F.formaAmbos, conta_financeira_id: F.contaBanco, ...extra });

test.before(async () => {
  await recriarBancoTeste();
  const banco = await sql("INSERT INTO instituicao_financeira (nome, ativo) VALUES ('Banco de Teste', 1)");
  F.banco = banco.insertId;
  F.contaBanco = (await sql("INSERT INTO conta_financeira (instituicao_financeira_id, nome, tipo, ativo, principal) VALUES (?, 'Conta principal', 'bancaria', 1, 1)", [F.banco])).insertId;
  F.caixa = (await sql("INSERT INTO conta_financeira (nome, tipo, ativo, principal) VALUES ('Caixa físico', 'especie', 1, 0)")).insertId;
  F.formaAmbos = 1;   // semeada pelo banco de teste (uso "ambos")
  F.formaEspecie = (await sql("INSERT INTO forma_pagamento (nome, uso_permitido) VALUES ('Dinheiro', 'especie')")).insertId;
  F.formaFinanceira = (await sql("INSERT INTO forma_pagamento (nome, uso_permitido) VALUES ('Transferência bancária', 'financeira')")).insertId;
  F.clienteId = (await sql("INSERT INTO pessoas_fisicas (nome, cpf) VALUES ('Cliente Beneficiário', '52998224725')")).insertId;
  F.parceiroId = (await sql("INSERT INTO pessoas_fisicas (nome, cpf) VALUES ('Parceiro Advogado', '11144477735')")).insertId;
  F.parceiro2Id = (await sql("INSERT INTO pessoas_fisicas (nome, cpf) VALUES ('Segundo Parceiro', '93541134780')")).insertId;
  F.semCpfId = (await sql("INSERT INTO pessoas_fisicas (nome) VALUES ('Pessoa Sem Documento')")).insertId;
  await sql("INSERT INTO tbltituloprocautor (proc_id, tipo_pessoa, pessoa_id) VALUES (1, 'fisica', ?)", [F.clienteId]);
  await sql("INSERT INTO tbltituloprocreu (proc_id, tipo_pessoa, pessoa_id) VALUES (1, 'fisica', ?)", [F.semCpfId]);
  app = criarApp();
  admin = token(1, 1, 'sessao-admin'); usuario = token(2, 2, 'sessao-usuario'); semPermissao = token(3, 2, 'sessao-sem-permissao');
  // contas bancárias dos beneficiários (pela própria rota de cadastro rápido)
  const c1 = await api().post(`/api/financeiro/beneficiario/fisica/${F.clienteId}/conta`).send({ instituicao_financeira_id: F.banco, agencia: '0001', numero: '12345', digito: '6', principal: true });
  assert.equal(c1.status, 201, JSON.stringify(c1.body)); F.contaClienteId = c1.body.dados.id;
  const c2 = await api().post(`/api/financeiro/beneficiario/fisica/${F.parceiroId}/conta`).send({ instituicao_financeira_id: F.banco, chave_pix: 'parceiro@example.invalid' });
  assert.equal(c2.status, 201, JSON.stringify(c2.body)); F.contaParceiroId = c2.body.dados.id;
  const c3 = await api().post(`/api/financeiro/beneficiario/fisica/${F.parceiro2Id}/conta`).send({ instituicao_financeira_id: F.banco, chave_pix: 'parceiro2@example.invalid' });
  assert.equal(c3.status, 201, JSON.stringify(c3.body)); F.contaParceiro2Id = c3.body.dados.id;
});
test.after(async () => pool.end());

// ------------------------------------------------------------------ formas de pagamento
test('formas de pagamento: listar, criar, atualizar, desativar; nome vazio/duplicado recusados; só administrador altera', async () => {
  const lista = await api().get('/api/financeiro/formas-pagamento');
  assert.equal(lista.status, 200);
  assert.ok(lista.body.dados.some(f => f.nome === 'Dinheiro' && f.uso_permitido === 'especie'));

  assert.equal((await api().post('/api/financeiro/formas-pagamento').send({ nome: '  ', uso_permitido: 'ambos' })).status, 400);
  assert.match(msg(await api().post('/api/financeiro/formas-pagamento').send({ nome: 'Cheque' })), /onde esta forma pode ser usada/);
  assert.match(msg(await api().post('/api/financeiro/formas-pagamento').send({ nome: 'Dinheiro', uso_permitido: 'especie' })), /Já existe/);

  const criada = await api().post('/api/financeiro/formas-pagamento').send({ nome: 'Cheque', uso_permitido: 'ambos' });
  assert.equal(criada.status, 201);
  const id = criada.body.dados.id;
  assert.equal((await api().put(`/api/financeiro/formas-pagamento/${id}`).send({ nome: 'Cheque nominal', uso_permitido: 'financeira' })).status, 200);
  assert.deepEqual(await um('SELECT nome, uso_permitido FROM forma_pagamento WHERE id = ?', [id]), { nome: 'Cheque nominal', uso_permitido: 'financeira' });
  assert.match(msg(await api().put(`/api/financeiro/formas-pagamento/${id}`).send({ nome: 'Dinheiro', uso_permitido: 'ambos' })), /Já existe/);

  assert.equal((await api(usuario).post('/api/financeiro/formas-pagamento').send({ nome: 'X', uso_permitido: 'ambos' })).status, 403);
  assert.equal((await api(usuario).put(`/api/financeiro/formas-pagamento/${id}`).send({ nome: 'X', uso_permitido: 'ambos' })).status, 403);
  assert.equal((await api(usuario).delete(`/api/financeiro/formas-pagamento/${id}`)).status, 403);

  assert.equal((await api().delete(`/api/financeiro/formas-pagamento/${id}`)).status, 200);
  assert.equal((await um('SELECT ativo FROM forma_pagamento WHERE id = ?', [id])).ativo, 0);          // desativa, não apaga
  assert.ok(!(await api().get('/api/financeiro/formas-pagamento')).body.dados.some(f => f.id === id));
});

// ------------------------------------------------------------------ contas do escritório
test('contas do escritório: listar (principal primeiro), criar banco e caixa, validações, principal única, desativar e proteger o último caixa', async () => {
  const lista = (await api().get('/api/financeiro/contas-escritorio')).body.dados;
  assert.equal(lista[0].id, F.contaBanco);                                  // a principal vem primeiro
  assert.equal(lista[0].instituicao_nome, 'Banco de Teste');

  assert.match(msg(await api().post('/api/financeiro/contas-escritorio').send({ nome: '  ', tipo: 'bancaria', instituicao_financeira_id: F.banco })), /Dê um nome/);
  assert.match(msg(await api().post('/api/financeiro/contas-escritorio').send({ nome: 'Sem banco', tipo: 'bancaria' })), /instituição financeira/);
  assert.equal((await api().post('/api/financeiro/contas-escritorio').send({ nome: 'Banco inativo', tipo: 'bancaria', instituicao_financeira_id: 99999 })).status, 422);
  assert.equal((await api().post('/api/financeiro/contas-escritorio').send({ nome: 'Dígito ruim', tipo: 'bancaria', instituicao_financeira_id: F.banco, digito: 'ABCDEFG' })).status, 422);

  const nova = await api().post('/api/financeiro/contas-escritorio').send({ nome: 'Conta reserva', tipo: 'bancaria', instituicao_financeira_id: F.banco, agencia: '9', numero: '8', digito: '7', chave_pix: 'reserva@example.invalid' });
  assert.equal(nova.status, 201);
  assert.match(msg(await api().post('/api/financeiro/contas-escritorio').send({ nome: 'Conta reserva', tipo: 'bancaria', instituicao_financeira_id: F.banco })), /Já existe uma conta/);

  // tornar a nova principal tira a marca da antiga
  assert.equal((await api().put(`/api/financeiro/contas-escritorio/${nova.body.dados.id}`).send({ nome: 'Conta reserva', tipo: 'bancaria', instituicao_financeira_id: F.banco, principal: true })).status, 200);
  assert.deepEqual((await sql('SELECT id FROM conta_financeira WHERE principal = 1 AND ativo = 1')).map(c => c.id), [nova.body.dados.id]);
  assert.equal((await api().put('/api/financeiro/contas-escritorio/99999').send({ nome: 'Fantasma', tipo: 'especie' })).status, 404);

  // permissões: só administrador mexe
  assert.equal((await api(usuario).post('/api/financeiro/contas-escritorio').send({ nome: 'X', tipo: 'especie' })).status, 403);
  assert.equal((await api(usuario).delete(`/api/financeiro/contas-escritorio/${nova.body.dados.id}`)).status, 403);

  // desativar: histórico preservado, sai da lista; o único caixa físico não pode ser desativado
  assert.equal((await api().delete(`/api/financeiro/contas-escritorio/${nova.body.dados.id}`)).status, 200);
  assert.equal((await um('SELECT ativo, principal FROM conta_financeira WHERE id = ?', [nova.body.dados.id])).ativo, 0);
  assert.equal((await api().delete(`/api/financeiro/contas-escritorio/${nova.body.dados.id}`)).status, 404);
  const bloqueio = await api().delete(`/api/financeiro/contas-escritorio/${F.caixa}`);
  assert.equal(bloqueio.status, 422); assert.match(msg(bloqueio), /caixa físico/);
  const virarBanco = await api().put(`/api/financeiro/contas-escritorio/${F.caixa}`).send({ nome: 'Caixa físico', tipo: 'bancaria', instituicao_financeira_id: F.banco });
  assert.equal(virarBanco.status, 422); assert.match(msg(virarBanco), /ao menos um caixa/);
  await sql('UPDATE conta_financeira SET principal = 1 WHERE id = ?', [F.contaBanco]);          // devolve a principal para os demais testes
  await sql('UPDATE conta_financeira SET principal = 0 WHERE id <> ?', [F.contaBanco]);
});

// ------------------------------------------------------------------ beneficiários e contas
test('beneficiários do processo e contas de cada um: listar, cadastro rápido, terceiro, duplicada reativa, validações', async () => {
  const benef = (await api().get('/api/financeiro/processo/1/beneficiarios')).body.dados;
  assert.deepEqual(benef.map(b => b.nome).sort(), ['Cliente Beneficiário', 'Pessoa Sem Documento']);
  assert.equal((await api().get('/api/financeiro/processo/abc/beneficiarios')).status, 400);

  const contas = (await api().get(`/api/financeiro/beneficiario/contas?tipo=fisica&pessoa_id=${F.clienteId}`)).body.dados;
  assert.equal(contas.length, 1);
  assert.equal(contas[0].titular, 'Cliente Beneficiário');                                    // conta própria usa os dados da pessoa
  assert.equal(contas[0].documento_titular, '52998224725');
  assert.equal((await api().get('/api/financeiro/beneficiario/contas?tipo=xyz&pessoa_id=1')).status, 400);

  const cria = (corpo, pessoa = F.clienteId) => api().post(`/api/financeiro/beneficiario/fisica/${pessoa}/conta`).send(corpo);
  assert.match(msg(await cria({ agencia: '1' })), /instituição financeira/);
  assert.match(msg(await cria({ instituicao_financeira_id: 99999 })), /não está ativa/);
  assert.match(msg(await cria({ instituicao_financeira_id: F.banco, digito: 'ABCDEFG' })), /./);            // dígito fora do limite é recusado
  assert.match(msg(await cria({ instituicao_financeira_id: F.banco, agencia: '5', numero: '5' }, F.semCpfId)), /CPF\/CNPJ cadastrado ou a conta deve ser marcada como de terceiro/);
  assert.equal((await cria({ instituicao_financeira_id: F.banco }, 999999)).status, 404);
  assert.equal((await api().post('/api/financeiro/beneficiario/xyz/1/conta').send({ instituicao_financeira_id: F.banco })).status, 400);

  const terceiro = await cria({ instituicao_financeira_id: F.banco, agencia: '5', numero: '5', conta_terceiro: true, titular: 'Titular Terceiro', documento_titular: '111.444.777-35' }, F.semCpfId);
  assert.equal(terceiro.status, 201);
  const gravada = await um('SELECT titular, documento_titular, conta_terceiro FROM contas_bancarias_pf WHERE id = ?', [terceiro.body.dados.id]);
  assert.deepEqual(gravada, { titular: 'Titular Terceiro', documento_titular: '11144477735', conta_terceiro: 1 });

  // mesma conta de novo: reativa a existente (não duplica) e a marca como principal
  const repetida = await cria({ instituicao_financeira_id: F.banco, agencia: '0001', numero: '12345', digito: '6', principal: true });
  assert.equal(repetida.body.dados.id, F.contaClienteId);
  assert.equal((await um('SELECT COUNT(*) AS n FROM contas_bancarias_pf WHERE pessoa_id = ?', [F.clienteId])).n, 1);

  // permissão: quem não pode alterar Pessoas não cadastra conta
  assert.equal((await api(semPermissao).post(`/api/financeiro/beneficiario/fisica/${F.clienteId}/conta`).send({ instituicao_financeira_id: F.banco })).status, 403);
});

// ------------------------------------------------------------------ acordos
test('acordo: prévia divide o total (última parcela absorve os centavos), vencimentos em dia útil, validações', async () => {
  const previa = await api().post('/api/financeiro/acordo/previa').send({ valor_total: 100, qtd_parcelas: 3, data_primeira: '2026-01-05', honor_percentual: 20, multa_percentual: 10 });
  assert.equal(previa.status, 200);
  const p = previa.body.dados.parcelas;
  assert.deepEqual(p.map(x => x.valor_bruto), [33.33, 33.33, 33.34]);
  assert.equal(Math.round(p.reduce((s, x) => s + x.valor_bruto, 0) * 100), 10000);
  assert.deepEqual(p.map(x => x.honor_valor), [6.67, 6.67, 6.67]);                      // 20% de cada parcela
  assert.ok(p.every(x => x.multa_percentual === 10 && x.status === 'pendente'));
  assert.equal(p[0].vencimento, '2026-01-05');                                          // segunda-feira útil
  assert.match(p[1].vencimento, /^2026-02-/);
  assert.match(msg(await api().post('/api/financeiro/acordo/previa').send({ valor_total: 0, qtd_parcelas: 2, data_primeira: '2026-01-05' })), /maior que zero/);
  assert.match(msg(await api().post('/api/financeiro/acordo/previa').send({ valor_total: 10, qtd_parcelas: 0, data_primeira: '2026-01-05' })), /Quantidade de parcelas/);
  assert.match(msg(await api().post('/api/financeiro/acordo/previa').send({ valor_total: 10, qtd_parcelas: 2 })), /Data da primeira parcela/);
});

test('acordo: intervalo das parcelas (mensal padrão, quinzenal, semanal) na prévia; gravado e devolvido ao criar/buscar; réus marcados', async () => {
  const basePrevia = { valor_total: 300, qtd_parcelas: 3, data_primeira: '2026-01-05' };
  const vencs = (r) => r.body.dados.parcelas.map(p => p.vencimento);

  // quinzenal: 15 em 15 dias corridos (sem cair em dia útil "fixo" fora da pequena janela do calendário de teste)
  const quinzenal = await api().post('/api/financeiro/acordo/previa').send({ ...basePrevia, intervalo_tipo: 'quinzenal' });
  assert.equal(quinzenal.status, 200, JSON.stringify(quinzenal.body));
  assert.deepEqual(vencs(quinzenal), ['2026-01-05', '2026-01-20', '2026-02-04']);

  // semanal: sempre no mesmo dia da semana escolhido (3 = quarta-feira)
  const semanal = await api().post('/api/financeiro/acordo/previa').send({ ...basePrevia, intervalo_tipo: 'semanal', intervalo_dia_semana: 3 });
  assert.equal(semanal.status, 200, JSON.stringify(semanal.body));
  assert.deepEqual(vencs(semanal), ['2026-01-07', '2026-01-14', '2026-01-21']);

  // validações: tipo inválido, e semanal sem informar o dia da semana
  assert.match(msg(await api().post('/api/financeiro/acordo/previa').send({ ...basePrevia, intervalo_tipo: 'anual' })), /Intervalo das parcelas inválido/);
  assert.match(msg(await api().post('/api/financeiro/acordo/previa').send({ ...basePrevia, intervalo_tipo: 'semanal' })), /Escolha o dia da semana/);
  assert.match(msg(await api().post('/api/financeiro/acordo/previa').send({ ...basePrevia, intervalo_tipo: 'semanal', intervalo_dia_semana: 0 })), /Escolha o dia da semana/);   // domingo não vale

  // sem informar intervalo_tipo, continua mensal (padrão de sempre)
  const padrao = await api().post('/api/financeiro/acordo/previa').send(basePrevia);
  assert.match(vencs(padrao)[1], /^2026-02-/);

  // ao CRIAR o acordo: intervalo e réus marcados ficam gravados e voltam ao buscar
  const criado = await api().post('/api/financeiro/processo/1/acordo').send({
    descricao: 'Acordo quinzenal com réus marcados', valor_total: 300, qtd_parcelas: 3, data_primeira: '2026-01-05',
    intervalo_tipo: 'quinzenal',
    reus: [{ tipo: 'fisica', pessoa_id: F.semCpfId }, { tipo: 'fisica', pessoa_id: F.semCpfId }],   // repetido: só entra uma vez
    parcelas: [
      { numero: 1, vencimento: '2026-01-05', valor_bruto: 100 }, { numero: 2, vencimento: '2026-01-20', valor_bruto: 100 }, { numero: 3, vencimento: '2026-02-04', valor_bruto: 100 },
    ],
  });
  assert.equal(criado.status, 201, JSON.stringify(criado.body));
  const acordoId = criado.body.dados.id;
  const gravado = await um('SELECT intervalo_tipo, intervalo_dia_semana FROM acordo WHERE id = ?', [acordoId]);
  assert.deepEqual(gravado, { intervalo_tipo: 'quinzenal', intervalo_dia_semana: null });
  const buscado = await api().get(`/api/financeiro/acordo/${acordoId}`);
  assert.equal(buscado.status, 200);
  assert.equal(buscado.body.dados.reus.length, 1, 'réu repetido não duplica');
  assert.equal(Number(buscado.body.dados.reus[0].pessoa_id), Number(F.semCpfId));

  // tipo de réu inválido é recusado (nada gravado)
  const reuInvalido = await api().post('/api/financeiro/processo/1/acordo').send({
    valor_total: 100, reus: [{ tipo: 'inventado', pessoa_id: F.semCpfId }], parcelas: [{ vencimento: '2026-01-05', valor_bruto: 100 }],
  });
  assert.equal(reuInvalido.status, 422); assert.match(msg(reuInvalido), /Réu do acordo inválido/);

  // editar troca o intervalo e a lista de réus (substitui, não acumula)
  const editado = await api().put(`/api/financeiro/acordo/${acordoId}`).send({
    descricao: 'Acordo quinzenal com réus marcados', valor_total: 300, qtd_parcelas: 3, data_primeira: '2026-01-05',
    intervalo_tipo: 'semanal', intervalo_dia_semana: 2, reus: [],
    parcelas: [
      { numero: 1, vencimento: '2026-01-05', valor_bruto: 100 }, { numero: 2, vencimento: '2026-01-20', valor_bruto: 100 }, { numero: 3, vencimento: '2026-02-04', valor_bruto: 100 },
    ],
  });
  assert.equal(editado.status, 200, JSON.stringify(editado.body));
  const gravadoDepois = await um('SELECT intervalo_tipo, intervalo_dia_semana FROM acordo WHERE id = ?', [acordoId]);
  assert.deepEqual(gravadoDepois, { intervalo_tipo: 'semanal', intervalo_dia_semana: 2 });
  assert.equal((await api().get(`/api/financeiro/acordo/${acordoId}`)).body.dados.reus.length, 0, 'lista vazia substituiu os réus anteriores');
});

test('acordo: criar com parceria e beneficiário, listar, buscar, e recusar dados inválidos', async () => {
  const sem = await api().post('/api/financeiro/processo/1/acordo').send({ valor_total: 100, parcelas: [] });
  assert.match(msg(sem), /Informe as parcelas/);
  assert.match(msg(await api().post('/api/financeiro/processo/1/acordo').send({ valor_total: 0, parcelas: [{ vencimento: '2026-01-05', valor_bruto: 1 }] })), /Valor total inválido/);
  // parceria fixa maior que o honorário é recusada
  const parceriaGrande = await api().post('/api/financeiro/processo/1/acordo').send({ valor_total: 100, parcelas: [{ vencimento: '2026-01-05', valor_bruto: 100, honor_tipo: 'percent', honor_percentual: 10,
    parcerias: [{ pessoa_tipo: 'fisica', pessoa_id: F.parceiroId, tipo: 'fixo', valor: 50 }] }] });
  assert.equal(parceriaGrande.status, 422); assert.match(msg(parceriaGrande), /não pode ser maior que o honorário/);
  // conta de outra pessoa como destino do cliente é recusada
  const contaAlheia = await api().post('/api/financeiro/processo/1/acordo').send({ valor_total: 100, beneficiario_cliente_tipo: 'fisica', beneficiario_cliente_id: F.parceiroId, beneficiario_cliente_conta_id: F.contaClienteId, parcelas: [{ vencimento: '2026-01-05', valor_bruto: 100 }] });
  assert.equal(contaAlheia.status, 422); assert.match(msg(contaAlheia), /não pertence à pessoa/);

  const { acordoId, parcelaId } = await novoAcordo({ parceria: true, parcelas: 2 });
  const parc = await um('SELECT * FROM acordo_parcela WHERE id = ?', [parcelaId]);
  assert.deepEqual({ bruto: Number(parc.valor_bruto), honor: Number(parc.honor_valor), liq: Number(parc.valor_liquido), parceria: await somaParceriaParcela(parcelaId) }, { bruto: 500, honor: 150, liq: 350, parceria: 75 });
  assert.equal(parc.repasse_cliente_pessoa_id, F.clienteId);

  const lista = (await api().get('/api/financeiro/processo/1/acordos')).body.dados;
  assert.ok(lista.some(a => a.id === acordoId));
  const detalhe = await api().get(`/api/financeiro/acordo/${acordoId}`);
  assert.equal(detalhe.status, 200);
  assert.equal(detalhe.body.dados.parcelas.length, 2);
  assert.equal(Number(detalhe.body.dados.valor_total), 1000);
  assert.equal((await api().get('/api/financeiro/acordo/999999')).status, 404);
});

test('acordo: editar (recalcula, soma precisa bater), parcela recebida não muda, e as regras de cancelar e excluir', async () => {
  const { acordoId, parcelas: [p1, p2] } = await novoAcordo({ parcelas: 2, cliente: false });
  const atual = (await api().get(`/api/financeiro/acordo/${acordoId}`)).body.dados;
  const montar = (valores) => ({ descricao: 'Editado', valor_total: valores.reduce((s, v) => s + v, 0), qtd_parcelas: valores.length, data_primeira: '2026-01-05',
    parcelas: valores.map((v, i) => ({ id: atual.parcelas[i]?.id, numero: i + 1, vencimento: `2026-0${i + 1}-05`, valor_bruto: v, honor_tipo: 'percent', honor_percentual: 10 })) });

  assert.equal((await api().put(`/api/financeiro/acordo/${acordoId}`).send({ ...montar([600, 400]), valor_total: 999 })).status, 422);       // soma não bate
  assert.match(msg(await api().put(`/api/financeiro/acordo/${acordoId}`).send({ parcelas: [] })), /Informe as parcelas/);
  assert.equal((await api().put('/api/financeiro/acordo/999999').send(montar([1]))).status, 404);
  assert.equal((await api().put(`/api/financeiro/acordo/${acordoId}`).send(montar([600, 400]))).status, 200);
  const recalculada = await um('SELECT valor_bruto, honor_valor, valor_liquido FROM acordo_parcela WHERE id = ?', [p1]);
  assert.deepEqual({ b: Number(recalculada.valor_bruto), h: Number(recalculada.honor_valor), l: Number(recalculada.valor_liquido) }, { b: 600, h: 60, l: 540 });
  assert.equal((await um('SELECT descricao FROM acordo WHERE id = ?', [acordoId])).descricao, 'Editado');

  // parcela recebida: não pode ser alterada nem removida; o acordo não pode ser excluído
  assert.equal((await receber(p1)).status, 200);
  const mudaPaga = await api().put(`/api/financeiro/acordo/${acordoId}`).send(montar([700, 300]));
  assert.equal(mudaPaga.status, 422); assert.match(msg(mudaPaga), /já foi recebida e não pode ser alterada/);
  const removePaga = await api().put(`/api/financeiro/acordo/${acordoId}`).send({ ...montar([400]), parcelas: [{ id: p2, numero: 1, vencimento: '2026-02-05', valor_bruto: 400, honor_tipo: 'sem' }] });
  assert.equal(removePaga.status, 422); assert.match(msg(removePaga), /já foi recebida e não pode ser removida/);
  const excluiPaga = await api().delete(`/api/financeiro/acordo/${acordoId}`);
  assert.equal(excluiPaga.status, 400); assert.match(msg(excluiPaga), /Desfaça os recebimentos antes de excluir/);

  // cancelar: exige motivo; cancela só as pendentes; as pagas ficam
  assert.match(msg(await api().put(`/api/financeiro/acordo/${acordoId}/cancelar`).send({ motivo: '  ' })), /motivo do cancelamento/);
  assert.equal((await api().put('/api/financeiro/acordo/999999/cancelar').send({ motivo: 'x' })).status, 404);
  assert.equal((await api().put(`/api/financeiro/acordo/${acordoId}/cancelar`).send({ motivo: 'Réu quitou por fora' })).status, 200);
  assert.deepEqual((await sql('SELECT status FROM acordo_parcela WHERE acordo_id = ? ORDER BY numero', [acordoId])).map(x => x.status), ['pago', 'cancelada']);
  assert.equal((await um('SELECT status FROM acordo WHERE id = ?', [acordoId])).status, 'cancelado');
  assert.match(msg(await api().put(`/api/financeiro/acordo/${acordoId}/cancelar`).send({ motivo: 'de novo' })), /já está cancelado/);
  assert.match(msg(await api().delete(`/api/financeiro/acordo/${acordoId}`)), /registro permanente/);
  const hist = (await api().get(`/api/financeiro/parcela/${p2}/historico`)).body.dados;
  assert.ok(hist.some(h => h.acao === 'cancelada' && /Réu quitou por fora/.test(JSON.stringify(h))));
  // parcela cancelada não pode ser recebida
  assert.match(msg(await receber(p2)), /cancelada e não pode ser recebida/);
  // acordo cancelado não pode mais ser editado
  const editaCancelado = await api().put(`/api/financeiro/acordo/${acordoId}`).send(montar([600, 400]));
  assert.equal(editaCancelado.status, 400); assert.match(msg(editaCancelado), /registro permanente e não pode ser editado/);
  assert.deepEqual((await sql('SELECT status FROM acordo_parcela WHERE acordo_id = ? ORDER BY numero', [acordoId])).map(x => x.status), ['pago', 'cancelada']);   // nada mudou
});

test('acordo: excluir sem recebimentos apaga o acordo e as parcelas junto (sem órfãos); inexistente dá 404', async () => {
  const { acordoId, parcelas } = await novoAcordo({ parcelas: 3, cliente: false });
  assert.equal((await api().delete(`/api/financeiro/acordo/${acordoId}`)).status, 200);
  assert.equal((await um('SELECT COUNT(*) AS n FROM acordo WHERE id = ?', [acordoId])).n, 0);
  assert.equal((await um('SELECT COUNT(*) AS n FROM acordo_parcela WHERE id IN (?, ?, ?)', parcelas)).n, 0);
  assert.equal((await api().delete(`/api/financeiro/acordo/${acordoId}`)).status, 404);
});

// ------------------------------------------------------------------ receber parcela
test('receber parcela: exige conta e forma compatíveis, não repete, desfazer limpa tudo e a parcela volta a pendente', async () => {
  const { parcelaId } = await novoAcordo();
  assert.match(msg(await api().put(`/api/financeiro/parcela/${parcelaId}/pagar`).send({ recebido_em: '2026-01-06', recebimento_forma_id: F.formaAmbos })), /conta ou o caixa em espécie/);
  assert.match(msg(await receber(parcelaId, { recebimento_forma_id: null })), /forma de recebimento ou pagamento/);
  // forma só de dinheiro não serve para conta bancária; forma só financeira não serve para o caixa
  const dinheiroNoBanco = await receber(parcelaId, { recebimento_forma_id: F.formaEspecie });
  assert.equal(dinheiroNoBanco.status, 422); assert.match(msg(dinheiroNoBanco), /não é compatível com a conta ou caixa/);
  assert.equal((await receber(parcelaId, { recebimento_forma_id: F.formaFinanceira, recebimento_conta_financeira_id: F.caixa })).status, 422);
  assert.equal((await receber(parcelaId, { recebimento_conta_financeira_id: 99999 })).status, 422);
  assert.equal((await um('SELECT status FROM acordo_parcela WHERE id = ?', [parcelaId])).status, 'pendente');   // nada foi gravado nas recusas
  assert.equal((await um('SELECT COUNT(*) AS n FROM conta_corrente WHERE parcela_id = ?', [parcelaId])).n, 0);

  // dinheiro no caixa físico é aceito
  assert.equal((await receber(parcelaId, { recebimento_forma_id: F.formaEspecie, recebimento_conta_financeira_id: F.caixa, recebimento_identificacao: '' })).status, 200);
  const paga = await um('SELECT status, recebido_em, recebimento_conta_financeira_id FROM acordo_parcela WHERE id = ?', [parcelaId]);
  assert.equal(paga.status, 'pago'); assert.equal(paga.recebimento_conta_financeira_id, F.caixa);
  const entrada = await um("SELECT tipo, valor, conta_financeira_id, origem FROM conta_corrente WHERE parcela_id = ?", [parcelaId]);
  assert.deepEqual({ ...entrada, valor: Number(entrada.valor) }, { tipo: 'entrada', valor: 1000, conta_financeira_id: F.caixa, origem: 'recebimento' });
  assert.match(msg(await receber(parcelaId)), /já está recebida/);
  assert.equal((await api().put('/api/financeiro/parcela/999999/pagar').send({})).status, 404);

  assert.equal((await api().put(`/api/financeiro/parcela/${parcelaId}/desfazer`).send({})).status, 200);
  const volta = await um('SELECT status, recebido_em, recebimento_forma_id, recebimento_conta_financeira_id FROM acordo_parcela WHERE id = ?', [parcelaId]);
  assert.deepEqual(volta, { status: 'pendente', recebido_em: null, recebimento_forma_id: null, recebimento_conta_financeira_id: null });
  assert.equal((await um('SELECT COUNT(*) AS n FROM conta_corrente WHERE parcela_id = ?', [parcelaId])).n, 0);
  assert.match(msg(await api().put(`/api/financeiro/parcela/${parcelaId}/desfazer`).send({})), /./);          // desfazer duas vezes é recusado
  const hist = (await api().get(`/api/financeiro/parcela/${parcelaId}/historico`)).body.dados;
  assert.ok(hist.length >= 3, 'criada, recebida e recebimento desfeito aparecem no histórico da parcela');
  assert.equal((await api().get('/api/financeiro/parcela/999999/historico')).status, 200);
});

// ------------------------------------------------------------------ repasses
test('repasse ao cliente: só depois de receber, destino e forma obrigatórios, conta bancária ou em mãos, não repete, desfazer', async () => {
  const { parcelaId } = await novoAcordo();
  assert.match(msg(await repasseCliente(parcelaId)), /Registre o recebimento do réu antes de repassar/);
  assert.match(msg(await api().put(`/api/financeiro/parcela/${parcelaId}/repasse`).send({ tipo: 'outro' })), /Tipo de repasse inválido/);
  assert.equal((await receber(parcelaId)).status, 200);

  assert.equal((await repasseCliente(parcelaId, { conta_financeira_id: null })).status, 422);
  assert.equal((await repasseCliente(parcelaId, { forma_id: null })).status, 422);
  assert.equal((await repasseCliente(parcelaId, { forma_id: F.formaEspecie })).status, 422);                    // dinheiro não serve para conta bancária
  assert.equal((await repasseCliente(parcelaId, { conta_bancaria_id: F.contaParceiroId })).status, 422);       // conta de outra pessoa
  assert.match(msg(await repasseCliente(parcelaId, { observacao: 'x'.repeat(1001) })), /no máximo 1\.000 caracteres/);
  assert.equal((await um('SELECT repasse_cliente_em FROM acordo_parcela WHERE id = ?', [parcelaId])).repasse_cliente_em, null);

  assert.equal((await repasseCliente(parcelaId, { observacao: 'Pago pela recepção' })).status, 200);
  const rep = await um('SELECT repasse_cliente_destino_tipo, repasse_cliente_destino_snapshot, repasse_cliente_observacao, repasse_cliente_conta_financeira_id FROM acordo_parcela WHERE id = ?', [parcelaId]);
  assert.equal(rep.repasse_cliente_destino_tipo, 'bancaria');
  assert.equal(rep.repasse_cliente_observacao, 'Pago pela recepção');
  const snap = JSON.parse(rep.repasse_cliente_destino_snapshot);
  assert.deepEqual({ titular: snap.titular, doc: snap.documento_titular, agencia: snap.agencia, numero: snap.numero }, { titular: 'Cliente Beneficiário', doc: '52998224725', agencia: '0001', numero: '12345' });
  const saida = await um("SELECT tipo, valor, origem FROM conta_corrente WHERE parcela_id = ? AND origem = 'rep_cliente'", [parcelaId]);
  assert.deepEqual({ ...saida, valor: Number(saida.valor) }, { tipo: 'saida', valor: 700, origem: 'rep_cliente' });          // repassa o líquido (1000 − 30%)
  assert.match(msg(await repasseCliente(parcelaId)), /já registrado/);

  // a conta do beneficiário muda depois: o snapshot gravado NÃO muda (imutável)
  await sql('UPDATE contas_bancarias_pf SET numero = ? WHERE id = ?', ['99999', F.contaClienteId]);
  assert.equal(JSON.parse((await um('SELECT repasse_cliente_destino_snapshot AS s FROM acordo_parcela WHERE id = ?', [parcelaId])).s).numero, '12345');
  await sql('UPDATE contas_bancarias_pf SET numero = ? WHERE id = ?', ['12345', F.contaClienteId]);

  // desfazer repasse: apaga a saída, limpa os campos; o recebimento continua
  assert.equal((await api().put(`/api/financeiro/parcela/${parcelaId}/repasse/desfazer`).send({ tipo: 'cliente' })).status, 200);
  assert.equal((await um("SELECT COUNT(*) AS n FROM conta_corrente WHERE parcela_id = ? AND origem = 'rep_cliente'", [parcelaId])).n, 0);
  assert.equal((await um('SELECT status, repasse_cliente_em, repasse_cliente_destino_snapshot FROM acordo_parcela WHERE id = ?', [parcelaId])).repasse_cliente_em, null);
  assert.equal((await um('SELECT status FROM acordo_parcela WHERE id = ?', [parcelaId])).status, 'pago');
  assert.match(msg(await api().put(`/api/financeiro/parcela/${parcelaId}/repasse/desfazer`).send({ tipo: 'cliente' })), /Não há repasse ao cliente para desfazer/);
  assert.match(msg(await api().put(`/api/financeiro/parcela/${parcelaId}/repasse/desfazer`).send({ tipo: 'x' })), /Tipo de repasse inválido/);
});

test('listas de repasses aceitam ?processo_id= (só aquele processo); sem o filtro continuam globais; filtro inválido = 400', async () => {
  const { parcelaId } = await novoAcordo();
  assert.equal((await receber(parcelaId)).status, 200);
  const noProcesso = async (rota, id) => (await api().get(`/api/financeiro/${rota}?processo_id=${id}`)).body.dados;
  assert.ok((await noProcesso('repasses-pendentes', 1)).some(x => Number(x.id) === parcelaId), 'do processo 1 aparece');
  assert.deepEqual(await noProcesso('repasses-pendentes', 999999), [], 'de outro processo não aparece');
  assert.ok((await api().get('/api/financeiro/repasses-pendentes')).body.dados.some(x => Number(x.id) === parcelaId), 'sem filtro continua global');
  assert.equal((await repasseCliente(parcelaId)).status, 200);
  assert.ok((await noProcesso('repasses-concluidos', 1)).some(x => Number(x.id) === parcelaId), 'concluído do processo 1 aparece');
  assert.deepEqual(await noProcesso('repasses-concluidos', 999999), [], 'concluído de outro processo não aparece');
  for (const rota of ['repasses-pendentes', 'repasses-concluidos']) {
    for (const ruim of ['abc', '-1', '1%20OR%201=1', '1.5']) {
      const r = await api().get(`/api/financeiro/${rota}?processo_id=${ruim}`);
      assert.equal(r.status, 400, `${rota} ${ruim}`);
      assert.match(msg(r), /Processo inválido/);
    }
    assert.equal((await api().get(`/api/financeiro/${rota}?processo_id[]=1`)).status, 400);   // lista não vira "sem filtro"
  }
});

test('repasse em mãos (caixa + dinheiro) e ao parceiro; listas de repasses pendentes e concluídos acompanham', async () => {
  const { parcelaId } = await novoAcordo({ parceria: true });
  assert.equal((await receber(parcelaId)).status, 200);
  const pendentes = (await api().get('/api/financeiro/repasses-pendentes')).body.dados;
  assert.ok(pendentes.some(x => Number(x.id) === parcelaId), 'parcela recebida aparece nos repasses pendentes');

  // em mãos: exige caixa em espécie e forma de dinheiro; o beneficiário vem da parcela
  const emMaosComBanco = await repasseCliente(parcelaId, { destino_tipo: 'em_maos', forma_id: F.formaFinanceira });
  assert.equal(emMaosComBanco.status, 422); assert.match(msg(emMaosComBanco), /não é compatível com a conta ou caixa/);
  assert.equal((await repasseCliente(parcelaId, { destino_tipo: 'em_maos', forma_id: F.formaEspecie, conta_financeira_id: F.caixa })).status, 200);
  const emMaos = JSON.parse((await um('SELECT repasse_cliente_destino_snapshot AS s FROM acordo_parcela WHERE id = ?', [parcelaId])).s);
  assert.deepEqual({ destino: emMaos.destino, titular: emMaos.titular }, { destino: 'em_maos', titular: 'Cliente Beneficiário' });
  assert.match((await um("SELECT descricao FROM conta_corrente WHERE parcela_id = ? AND origem = 'rep_cliente'", [parcelaId])).descricao, /em mãos/);

  // parceiro: 50% do honorário (300) = 150; conta do parceiro é a escolhida
  const parceriaId = await parceriaIdDaParcela(parcelaId);
  const parceiro = await api().put(`/api/financeiro/parcela/${parcelaId}/repasse`).send({ tipo: 'parceiro', parceria_id: parceriaId, data: '2026-01-08', forma_id: F.formaAmbos, conta_financeira_id: F.contaBanco, conta_bancaria_id: F.contaParceiroId });
  assert.equal(parceiro.status, 200, JSON.stringify(parceiro.body));
  const saidaParceiro = await um("SELECT valor FROM conta_corrente WHERE parcela_id = ? AND origem = 'rep_parceiro'", [parcelaId]);
  assert.equal(Number(saidaParceiro.valor), 150);
  const aindaPendentes = (await api().get('/api/financeiro/repasses-pendentes')).body.dados;
  assert.ok(!aindaPendentes.some(x => Number(x.id) === parcelaId), 'com cliente e parceiro repassados, a parcela sai dos pendentes');
  const concluidos = (await api().get('/api/financeiro/repasses-concluidos')).body.dados;
  assert.ok(concluidos.some(x => Number(x.id) === parcelaId), 'repasses feitos aparecem nos concluídos');

  // parcela sem parceria não aceita repasse ao parceiro
  const { parcelaId: semParceria } = await novoAcordo();
  await receber(semParceria);
  assert.match(msg(await api().put(`/api/financeiro/parcela/${semParceria}/repasse`).send({ tipo: 'parceiro', parceria_id: 999999, forma_id: F.formaAmbos, conta_financeira_id: F.contaBanco })), /não encontrado/);
  // desfazer parceiro
  assert.equal((await api().put(`/api/financeiro/parcela/${parcelaId}/repasse/desfazer`).send({ tipo: 'parceiro', parceria_id: parceriaId })).status, 200);
  assert.equal((await um("SELECT COUNT(*) AS n FROM conta_corrente WHERE parcela_id = ? AND origem = 'rep_parceiro'", [parcelaId])).n, 0);
});

test('parceria: 2 parceiros na MESMA parcela (percentual + fixo) dividem o honorário; repasse de um não afeta o outro; soma de vários parceiros também não pode passar do honorário', async () => {
  // soma de DOIS parceiros (60% + 50% = 110% do honorário) é recusada, mesmo cada um sozinho sendo válido
  const somaDoisEstoura = await api().post('/api/financeiro/processo/1/acordo').send({
    descricao: 'x', valor_total: 1000, qtd_parcelas: 1, data_primeira: '2026-01-05',
    parcelas: [{ numero: 1, vencimento: '2026-01-05', valor_bruto: 1000, honor_tipo: 'percent', honor_percentual: 30,
      parcerias: [{ pessoa_tipo: 'fisica', pessoa_id: F.parceiroId, tipo: 'percent', percentual: 60 }, { pessoa_tipo: 'fisica', pessoa_id: F.parceiro2Id, tipo: 'percent', percentual: 50 }] }],
  });
  assert.equal(somaDoisEstoura.status, 422); assert.match(msg(somaDoisEstoura), /não pode ser maior que o honorário/);

  // válido: parceiro A fica com 50% do honorário (150), parceiro B fica com um valor FIXO de 100 — soma 250 ≤ 300
  const criado = await api().post('/api/financeiro/processo/1/acordo').send({
    descricao: 'Acordo com 2 parceiros', valor_total: 1000, qtd_parcelas: 1, data_primeira: '2026-01-05',
    beneficiario_cliente_tipo: 'fisica', beneficiario_cliente_id: F.clienteId, beneficiario_cliente_conta_id: F.contaClienteId,
    parcelas: [{ numero: 1, vencimento: '2026-01-05', valor_bruto: 1000, honor_tipo: 'percent', honor_percentual: 30,
      parcerias: [{ pessoa_tipo: 'fisica', pessoa_id: F.parceiroId, tipo: 'percent', percentual: 50 },
                  { pessoa_tipo: 'fisica', pessoa_id: F.parceiro2Id, tipo: 'fixo', valor: 100 }] }],
  });
  assert.equal(criado.status, 201, JSON.stringify(criado.body));
  const acordoId = criado.body.dados.id;
  const parcelaId = (await um('SELECT id FROM acordo_parcela WHERE acordo_id = ?', [acordoId])).id;
  const parcerias = await sql('SELECT id, pessoa_id, valor FROM acordo_parcela_parceria WHERE parcela_id = ? ORDER BY id', [parcelaId]);
  assert.equal(parcerias.length, 2, 'as duas parcerias foram gravadas, uma por parceiro');
  assert.equal(await somaParceriaParcela(parcelaId), 250);
  const parceriaA = parcerias.find(p => Number(p.pessoa_id) === Number(F.parceiroId));
  const parceriaB = parcerias.find(p => Number(p.pessoa_id) === Number(F.parceiro2Id));
  assert.equal(Number(parceriaA.valor), 150); assert.equal(Number(parceriaB.valor), 100);

  await receber(parcelaId);
  await repasseCliente(parcelaId);
  // enquanto SÓ o parceiro A foi repassado, a parcela continua nos "repasses pendentes" (falta o B)
  const repasseA = await api().put(`/api/financeiro/parcela/${parcelaId}/repasse`)
    .send({ tipo: 'parceiro', parceria_id: parceriaA.id, data: '2026-01-08', forma_id: F.formaAmbos, conta_financeira_id: F.contaBanco, conta_bancaria_id: F.contaParceiroId });
  assert.equal(repasseA.status, 200, JSON.stringify(repasseA.body));
  const aindaPendente = (await api().get('/api/financeiro/repasses-pendentes')).body.dados;
  assert.ok(aindaPendente.some(x => Number(x.id) === parcelaId), 'com o parceiro B ainda sem repasse, a parcela continua pendente');
  const pendenteNaLista = aindaPendente.find(x => Number(x.id) === parcelaId);
  assert.equal(pendenteNaLista.parcerias_pendentes.length, 1, 'só o parceiro B aparece como pendente');
  assert.equal(Number(pendenteNaLista.parcerias_pendentes[0].pessoa_id), Number(F.parceiro2Id));

  // repassa o parceiro B também — agora sim sai dos pendentes e os DOIS aparecem nos concluídos
  const repasseB = await api().put(`/api/financeiro/parcela/${parcelaId}/repasse`)
    .send({ tipo: 'parceiro', parceria_id: parceriaB.id, data: '2026-01-08', forma_id: F.formaAmbos, conta_financeira_id: F.contaBanco, conta_bancaria_id: F.contaParceiro2Id });
  assert.equal(repasseB.status, 200, JSON.stringify(repasseB.body));
  assert.ok(!(await api().get('/api/financeiro/repasses-pendentes')).body.dados.some(x => Number(x.id) === parcelaId));
  const concluida = (await api().get('/api/financeiro/repasses-concluidos')).body.dados.find(x => Number(x.id) === parcelaId);
  assert.equal(concluida.parcerias_feitas.length, 2, 'os dois repasses de parceiro aparecem nos concluídos');
  const saidas = await sql("SELECT valor FROM conta_corrente WHERE parcela_id = ? AND origem = 'rep_parceiro' ORDER BY valor", [parcelaId]);
  assert.deepEqual(saidas.map(s => Number(s.valor)), [100, 150], 'uma saída de R$100 (parceiro B) e outra de R$150 (parceiro A), cada uma uma vez só');

  // desfazer o repasse de A não mexe no de B (continuam independentes)
  assert.equal((await api().put(`/api/financeiro/parcela/${parcelaId}/repasse/desfazer`).send({ tipo: 'parceiro', parceria_id: parceriaA.id })).status, 200);
  assert.equal((await um('SELECT repasse_em FROM acordo_parcela_parceria WHERE id = ?', [parceriaA.id])).repasse_em, null);
  assert.ok((await um('SELECT repasse_em FROM acordo_parcela_parceria WHERE id = ?', [parceriaB.id])).repasse_em, 'o repasse do parceiro B continua de pé');
});

test('"Quitar tudo" (quitar-tudo): recebe várias parcelas pendentes de uma vez e repassa a cliente e a CADA parceiro diferente envolvido, uma vez por pessoa', async () => {
  const criado = await api().post('/api/financeiro/processo/1/acordo').send({
    descricao: 'Acordo pra quitar tudo', valor_total: 2000, qtd_parcelas: 2, data_primeira: '2026-03-05',
    beneficiario_cliente_tipo: 'fisica', beneficiario_cliente_id: F.clienteId, beneficiario_cliente_conta_id: F.contaClienteId,
    parcelas: [
      { numero: 1, vencimento: '2026-03-05', valor_bruto: 1000, honor_tipo: 'percent', honor_percentual: 30,
        parcerias: [{ pessoa_tipo: 'fisica', pessoa_id: F.parceiroId, tipo: 'percent', percentual: 100 }] },
      { numero: 2, vencimento: '2026-04-05', valor_bruto: 1000, honor_tipo: 'percent', honor_percentual: 30,
        parcerias: [{ pessoa_tipo: 'fisica', pessoa_id: F.parceiroId, tipo: 'percent', percentual: 50 },
                    { pessoa_tipo: 'fisica', pessoa_id: F.parceiro2Id, tipo: 'fixo', valor: 50 }] },
    ],
  });
  assert.equal(criado.status, 201, JSON.stringify(criado.body));
  const acordoId = criado.body.dados.id;
  const parcelas = await sql('SELECT id FROM acordo_parcela WHERE acordo_id = ? ORDER BY numero', [acordoId]);

  // falta informar a conta de um dos parceiros envolvidos (o parceiro 2, da 2ª parcela)
  const semContaDeTodos = await api().put(`/api/financeiro/acordo/${acordoId}/quitar-tudo`).send({
    recebido_em: '2026-03-10', recebimento_forma_id: F.formaAmbos, recebimento_conta_financeira_id: F.contaBanco,
    parceiros: [{ tipo: 'fisica', pessoa_id: F.parceiroId, destino_tipo: 'bancaria', conta_bancaria_id: F.contaParceiroId }],
  });
  assert.equal(semContaDeTodos.status, 422); assert.match(msg(semContaDeTodos), /Falta informar a conta de repasse de um dos parceiros/);
  assert.equal((await um('SELECT status FROM acordo_parcela WHERE id = ?', [parcelas[0].id])).status, 'pendente', 'nada foi gravado — tudo ou nada');

  // com a conta dos DOIS parceiros informada, quita as 2 parcelas de uma vez
  const quitado = await api().put(`/api/financeiro/acordo/${acordoId}/quitar-tudo`).send({
    recebido_em: '2026-03-10', recebimento_forma_id: F.formaAmbos, recebimento_conta_financeira_id: F.contaBanco,
    parceiros: [
      { tipo: 'fisica', pessoa_id: F.parceiroId, destino_tipo: 'bancaria', conta_bancaria_id: F.contaParceiroId },
      { tipo: 'fisica', pessoa_id: F.parceiro2Id, destino_tipo: 'bancaria', conta_bancaria_id: F.contaParceiro2Id },
    ],
  });
  assert.equal(quitado.status, 200, JSON.stringify(quitado.body));
  for (const p of parcelas) assert.equal((await um('SELECT status FROM acordo_parcela WHERE id = ?', [p.id])).status, 'pago');

  // repasse ao cliente: uma saída por parcela (2 no total)
  const saidasCliente = await sql("SELECT valor FROM conta_corrente WHERE parcela_id IN (?, ?) AND origem = 'rep_cliente'", [parcelas[0].id, parcelas[1].id]);
  assert.equal(saidasCliente.length, 2);

  // parceiro 1 recebeu nas DUAS parcelas (100% de 300 na 1ª, 50% de 300 na 2ª) — mas é UMA saída por parcela, não juntada numa só
  const saidasParceiro1 = await sql(
    `SELECT cc.valor FROM conta_corrente cc JOIN acordo_parcela_parceria app ON app.id = cc.parceria_id
      WHERE app.pessoa_id = ? AND cc.parcela_id IN (?, ?) AND cc.origem = 'rep_parceiro'`,
    [F.parceiroId, parcelas[0].id, parcelas[1].id]);
  assert.deepEqual(saidasParceiro1.map(s => Number(s.valor)).sort((a, b) => a - b), [150, 300]);

  // parceiro 2 só participa da 2ª parcela (fixo R$50) — uma única saída
  const saidasParceiro2 = await sql(
    `SELECT cc.valor FROM conta_corrente cc JOIN acordo_parcela_parceria app ON app.id = cc.parceria_id
      WHERE app.pessoa_id = ? AND cc.parcela_id IN (?, ?) AND cc.origem = 'rep_parceiro'`,
    [F.parceiro2Id, parcelas[0].id, parcelas[1].id]);
  assert.deepEqual(saidasParceiro2.map(s => Number(s.valor)), [50]);

  // acordo já quitado não tem mais parcela pendente — chamar de novo é recusado
  assert.match(msg(await api().put(`/api/financeiro/acordo/${acordoId}/quitar-tudo`).send({ recebido_em: '2026-03-10', parceiros: [] })), /Não há parcelas pendentes para quitar/);
});

test('desfazer recebimento da parcela é bloqueado enquanto houver repasse feito', async () => {
  const { parcelaId } = await novoAcordo();
  await receber(parcelaId); await repasseCliente(parcelaId);
  const bloqueio = await api().put(`/api/financeiro/parcela/${parcelaId}/desfazer`).send({});
  assert.equal(bloqueio.status, 400); assert.match(msg(bloqueio), /Desfaça os repasses \(cliente\/parceiro\) antes de desfazer o recebimento/);
  assert.equal((await um('SELECT status FROM acordo_parcela WHERE id = ?', [parcelaId])).status, 'pago');
  assert.match(msg(await api().put(`/api/financeiro/parcela/${(await novoAcordo()).parcelaId}/desfazer`).send({})), /Parcela não está recebida/);
});

// ------------------------------------------------------------------ multa por atraso
test('multa: lançar, editar, receber, repassar, desfazer e remover — ciclo completo', async () => {
  const { acordoId, parcelaId } = await novoAcordo({ parceria: true });
  const base = { percentual_juiz: 10, valor_bruto: 100, vencimento: '2026-02-05', repasse_cliente_habilitado: true, repasse_parceiro_habilitado: true };
  const multa = (corpo, metodo = 'post') => api()[metodo](`/api/financeiro/parcela/${parcelaId}/multa`).send(corpo);

  // validações do lançamento
  assert.match(msg(await multa({ ...base, vencimento: '' })), /informe a data em que a multa deve ser paga/);
  assert.match(msg(await multa({ ...base, valor_bruto: 0 })), /valor bruto maior que zero/);
  assert.equal((await api().post('/api/financeiro/parcela/999999/multa').send(base)).status, 404);
  const { parcelaId: semParceria } = await novoAcordo();
  const parceiroSemParceria = await api().post(`/api/financeiro/parcela/${semParceria}/multa`).send(base);
  assert.equal(parceiroSemParceria.status, 422); assert.match(msg(parceiroSemParceria), /não tem parceria/);

  // lançar: herda honorário (30%) e parceria (50% do honorário) da parcela; ainda não mexe na conta corrente
  assert.equal((await multa(base)).status, 201);
  const lancada = await um('SELECT * FROM acordo_parcela_multa WHERE parcela_id = ?', [parcelaId]);
  assert.deepEqual({ bruto: Number(lancada.valor_bruto), honor: Number(lancada.honor_valor), liq: Number(lancada.valor_liquido), parceria: await somaParceriaMulta(parcelaId), status: lancada.status },
    { bruto: 100, honor: 30, liq: 70, parceria: 15, status: 'pendente' });
  assert.equal((await um("SELECT COUNT(*) AS n FROM conta_corrente WHERE parcela_id = ? AND origem = 'multa'", [parcelaId])).n, 0);
  assert.match(msg(await multa(base)), /Já existe uma multa lançada/);

  // editar recalcula
  assert.equal((await multa({ ...base, valor_bruto: 200 }, 'put')).status, 200);
  assert.deepEqual({ b: Number((await um('SELECT valor_bruto FROM acordo_parcela_multa WHERE parcela_id = ?', [parcelaId])).valor_bruto), l: Number((await um('SELECT valor_liquido FROM acordo_parcela_multa WHERE parcela_id = ?', [parcelaId])).valor_liquido) }, { b: 200, l: 140 });
  assert.equal((await api().put('/api/financeiro/parcela/999999/multa').send(base)).status, 404);

  // receber a multa: exige conta e forma; gera a entrada separada no extrato
  assert.equal((await api().put(`/api/financeiro/parcela/${parcelaId}/multa/receber`).send({ recebido_em: '2026-02-06', recebimento_forma_id: F.formaAmbos })).status, 422);
  assert.equal((await api().put(`/api/financeiro/parcela/${semParceria}/multa/receber`).send({})).status, 404);                       // sem multa
  const recebida = await api().put(`/api/financeiro/parcela/${parcelaId}/multa/receber`).send({ recebido_em: '2026-02-06', recebimento_forma_id: F.formaAmbos, recebimento_conta_financeira_id: F.contaBanco, recebimento_identificacao: 'PIX-MULTA' });
  assert.equal(recebida.status, 200, JSON.stringify(recebida.body));
  const entrada = await um("SELECT tipo, valor, origem FROM conta_corrente WHERE parcela_id = ? AND origem = 'multa'", [parcelaId]);
  assert.deepEqual({ ...entrada, valor: Number(entrada.valor) }, { tipo: 'entrada', valor: 200, origem: 'multa' });
  assert.match(msg(await api().put(`/api/financeiro/parcela/${parcelaId}/multa/receber`).send({ recebimento_forma_id: F.formaAmbos, recebimento_conta_financeira_id: F.contaBanco })), /já está recebida/);

  // depois de recebida: não edita, não remove, e o acordo não pode ser excluído
  assert.match(msg(await multa(base, 'put')), /já foi recebida e não pode mais ser editada/);
  assert.match(msg(await api().delete(`/api/financeiro/parcela/${parcelaId}/multa`)), /Desfaça o recebimento da multa antes de removê-la/);
  assert.match(msg(await api().delete(`/api/financeiro/acordo/${acordoId}`)), /Há multa lançada e\/ou recebida/);

  // repasses da multa: cliente (líquido 140) e parceiro (parceria 30), cada um uma vez
  const repMulta = (corpo) => api().put(`/api/financeiro/parcela/${parcelaId}/multa/repasse`).send({ data: '2026-02-07', forma_id: F.formaAmbos, conta_financeira_id: F.contaBanco, ...corpo });
  assert.match(msg(await repMulta({ tipo: 'x' })), /Tipo de repasse inválido/);
  assert.equal((await repMulta({ tipo: 'cliente' })).status, 200);
  assert.equal(Number((await um("SELECT valor FROM conta_corrente WHERE parcela_id = ? AND origem = 'multa_rep_cli'", [parcelaId])).valor), 140);
  assert.match(msg(await repMulta({ tipo: 'cliente' })), /já registrado/);
  const parceriaIdMulta = await parceriaIdDaMulta(parcelaId);
  assert.equal((await repMulta({ tipo: 'parceiro', parceria_id: parceriaIdMulta, conta_bancaria_id: F.contaParceiroId })).status, 200);
  assert.equal(Number((await um("SELECT valor FROM conta_corrente WHERE parcela_id = ? AND origem = 'multa_rep_par'", [parcelaId])).valor), 30);

  // não dá para desfazer o recebimento da multa com repasses feitos; desfaz os repasses e depois o recebimento
  assert.match(msg(await api().put(`/api/financeiro/parcela/${parcelaId}/multa/desfazer`).send({})), /Desfaça os repasses da multa/);
  assert.equal((await api().put(`/api/financeiro/parcela/${parcelaId}/multa/repasse/desfazer`).send({ tipo: 'cliente' })).status, 200);
  assert.equal((await api().put(`/api/financeiro/parcela/${parcelaId}/multa/repasse/desfazer`).send({ tipo: 'parceiro', parceria_id: parceriaIdMulta })).status, 200);
  assert.match(msg(await api().put(`/api/financeiro/parcela/${parcelaId}/multa/repasse/desfazer`).send({ tipo: 'cliente' })), /Não há repasse da multa ao cliente para desfazer/);
  assert.equal((await um("SELECT COUNT(*) AS n FROM conta_corrente WHERE parcela_id = ? AND origem IN ('multa_rep_cli','multa_rep_par')", [parcelaId])).n, 0);

  // parcela e multa são independentes: com a multa recebida, a parcela é recebida e o recebimento dela pode ser
  // desfeito SEM tocar no lançamento da multa (que continua no extrato e "recebida")
  assert.equal((await receber(parcelaId)).status, 200);
  assert.equal((await api().put(`/api/financeiro/parcela/${parcelaId}/desfazer`).send({})).status, 200);
  assert.equal((await um('SELECT status FROM acordo_parcela WHERE id = ?', [parcelaId])).status, 'pendente');
  assert.equal((await um('SELECT status FROM acordo_parcela_multa WHERE parcela_id = ?', [parcelaId])).status, 'pago');
  assert.equal((await um("SELECT COUNT(*) AS n FROM conta_corrente WHERE parcela_id = ? AND origem = 'multa'", [parcelaId])).n, 1);
  assert.equal((await um("SELECT COUNT(*) AS n FROM conta_corrente WHERE parcela_id = ? AND origem = 'recebimento'", [parcelaId])).n, 0);
  assert.equal((await receber(parcelaId)).status, 200);
  assert.equal((await api().put(`/api/financeiro/parcela/${parcelaId}/multa/desfazer`).send({})).status, 200);
  assert.equal((await um("SELECT COUNT(*) AS n FROM conta_corrente WHERE parcela_id = ? AND origem = 'multa'", [parcelaId])).n, 0);
  assert.equal((await um('SELECT status FROM acordo_parcela WHERE id = ?', [parcelaId])).status, 'pago');          // desfazer a multa não mexe na parcela
  assert.match(msg(await api().put(`/api/financeiro/parcela/${parcelaId}/multa/desfazer`).send({})), /A multa não está recebida/);
  assert.equal((await api().put(`/api/financeiro/parcela/${parcelaId}/desfazer`).send({})).status, 200);

  // remover a multa pendente; depois dela não existir, receber/editar dão 404
  assert.equal((await api().delete(`/api/financeiro/parcela/${parcelaId}/multa`)).status, 200);
  assert.equal((await um('SELECT COUNT(*) AS n FROM acordo_parcela_multa WHERE parcela_id = ?', [parcelaId])).n, 0);
  assert.equal((await multa(base, 'put')).status, 404);
  assert.equal((await api().delete(`/api/financeiro/parcela/${parcelaId}/multa`)).status, 404);

  // multa só em parcela ainda não recebida
  await receber(parcelaId);
  assert.match(msg(await multa(base)), /Só é possível lançar multa em uma parcela ainda não recebida/);
  const hist = JSON.stringify((await api().get(`/api/financeiro/parcela/${parcelaId}/historico`)).body.dados);
  assert.match(hist, /multa-lancada/); assert.match(hist, /multa-recebida|multa/);
});

test('parcela e multa são independentes: a parcela é recebida com a multa pendente, a multa é recebida depois (e o contrário), cada uma dá baixa sozinha', async () => {
  const dados = { percentual_juiz: 10, valor_bruto: 100, vencimento: '2026-02-05', repasse_cliente_habilitado: true };
  const receberMulta = (id) => api().put(`/api/financeiro/parcela/${id}/multa/receber`).send({ recebido_em: '2026-02-06', recebimento_forma_id: F.formaAmbos, recebimento_conta_financeira_id: F.contaBanco });
  const contar = async (id, origem) => (await um('SELECT COUNT(*) AS n FROM conta_corrente WHERE parcela_id = ? AND origem = ?', [id, origem])).n;

  // 1) multa lançada e pendente; a parcela é recebida normalmente; a multa continua pendente e é recebida depois
  const a = (await novoAcordo()).parcelaId;
  assert.equal((await api().post(`/api/financeiro/parcela/${a}/multa`).send(dados)).status, 201);
  assert.equal((await receber(a)).status, 200);
  assert.equal((await um('SELECT status FROM acordo_parcela WHERE id = ?', [a])).status, 'pago');
  assert.equal((await um('SELECT status FROM acordo_parcela_multa WHERE parcela_id = ?', [a])).status, 'pendente');
  assert.equal(await contar(a, 'multa'), 0);
  assert.equal((await receberMulta(a)).status, 200);
  assert.equal(await contar(a, 'multa'), 1);
  assert.equal(await contar(a, 'recebimento'), 1);

  // 2) com as duas recebidas, desfazer só a parcela mantém a multa; depois desfazer a multa mantém a parcela
  assert.equal((await api().put(`/api/financeiro/parcela/${a}/desfazer`).send({})).status, 200);
  assert.equal(await contar(a, 'multa'), 1);
  assert.equal(await contar(a, 'recebimento'), 0);
  assert.equal((await um('SELECT status FROM acordo_parcela_multa WHERE parcela_id = ?', [a])).status, 'pago');

  // 3) o contrário: a multa é recebida primeiro e a parcela depois
  const b = (await novoAcordo()).parcelaId;
  assert.equal((await api().post(`/api/financeiro/parcela/${b}/multa`).send(dados)).status, 201);
  assert.equal((await receberMulta(b)).status, 200);
  assert.equal((await um('SELECT status FROM acordo_parcela WHERE id = ?', [b])).status, 'pendente');
  assert.equal((await receber(b)).status, 200);
  assert.equal(await contar(b, 'multa'), 1);
  assert.equal(await contar(b, 'recebimento'), 1);

  // 4) multa recebida com repasse feito também não impede desfazer a parcela, e o repasse da multa permanece
  assert.equal((await api().put(`/api/financeiro/parcela/${b}/multa/repasse`).send({ tipo: 'cliente', data: '2026-02-07', forma_id: F.formaAmbos, conta_financeira_id: F.contaBanco })).status, 200);
  assert.equal((await api().put(`/api/financeiro/parcela/${b}/desfazer`).send({})).status, 200);
  assert.equal(await contar(b, 'multa_rep_cli'), 1);
  assert.equal(await contar(b, 'multa'), 1);
});

// ------------------------------------------------------------------ consulta e exportação
async function acordoDaConsulta() {
  // Acordo bem identificável (valor e datas únicos) para os filtros não pegarem os dados dos outros testes
  const r = await api().post('/api/financeiro/processo/1/acordo').send({
    descricao: 'Acordo da consulta', valor_total: 7777.77, qtd_parcelas: 1, data_primeira: '2027-03-10',
    parcelas: [{ numero: 1, vencimento: '2027-03-10', valor_bruto: 7777.77, honor_tipo: 'percent', honor_percentual: 20,
      parcerias: [{ pessoa_tipo: 'fisica', pessoa_id: F.parceiroId, tipo: 'percent', percentual: 25 }] }],
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return (await um('SELECT id FROM acordo_parcela WHERE acordo_id = ?', [r.body.dados.id])).id;
}
const consulta = (q) => api().get(`/api/financeiro/consulta?${new URLSearchParams(q)}`);

test('consulta: cada filtro (datas, faixa de valor por campo, processo, pasta, status, parceiro, autor, réu), totais, paginação e entradas maliciosas', async () => {
  const parcelaId = await acordoDaConsulta();
  const nossa = { venc_de: '2027-03-01', venc_ate: '2027-03-31' };
  const ids = async (q) => (await consulta({ ...nossa, ...q })).body.dados.registros.map(x => x.id);

  assert.deepEqual(await ids({}), [parcelaId]);
  assert.deepEqual(await ids({ venc_de: '2027-03-11' }), []);
  assert.deepEqual(await ids({ venc_ate: '2027-03-09' }), []);
  // faixa de valor: bruto 7777.77, honorário 20% = 1555.55, líquido 6222.22
  assert.deepEqual(await ids({ valor_campo: 'bruto', valor_de: '7777', valor_ate: '7778' }), [parcelaId]);
  assert.deepEqual(await ids({ valor_campo: 'bruto', valor_de: '7778' }), []);
  assert.deepEqual(await ids({ valor_campo: 'honorario', valor_de: '1555', valor_ate: '1556' }), [parcelaId]);
  assert.deepEqual(await ids({ valor_campo: 'liquido', valor_ate: '6000' }), []);
  assert.deepEqual(await ids({ valor_campo: 'liquido', valor_de: '6222.22', valor_ate: '6222.22' }), [parcelaId]);
  assert.deepEqual(await ids({ valor_campo: 'coluna_inexistente', valor_de: '999999' }), [parcelaId]);       // campo fora da lista é ignorado
  // processo, pasta, status
  assert.deepEqual(await ids({ num_processo: '0000001-01' }), [parcelaId]);
  assert.deepEqual(await ids({ num_processo: '9999999' }), []);
  assert.deepEqual(await ids({ pasta: '99001' }), [parcelaId]);
  assert.deepEqual(await ids({ pasta: '1' }), []);
  assert.deepEqual(await ids({ status: 'pendente' }), [parcelaId]);
  assert.deepEqual(await ids({ status: 'pago' }), []);
  assert.deepEqual(await ids({ status: 'qualquer' }), [parcelaId]);                                         // status fora da lista é ignorado
  // pessoas
  assert.deepEqual(await ids({ parceiro: 'Parceiro Adv' }), [parcelaId]);
  assert.deepEqual(await ids({ parceiro: 'Ninguém assim' }), []);
  assert.deepEqual(await ids({ autor: 'Cliente Benef' }), [parcelaId]);
  assert.deepEqual(await ids({ autor: 'Sem Documento' }), []);
  assert.deepEqual(await ids({ reu: 'Sem Documento' }), [parcelaId]);
  assert.deepEqual(await ids({ reu: 'Cliente Benef' }), []);
  // recebida muda o filtro de status
  await receber(parcelaId);
  assert.deepEqual(await ids({ status: 'pago' }), [parcelaId]);
  assert.deepEqual(await ids({ status: 'pendente' }), []);
  await api().put(`/api/financeiro/parcela/${parcelaId}/desfazer`).send({});

  // totais somam todo o conjunto filtrado; os campos da linha vêm calculados
  const resp = (await consulta(nossa)).body.dados;
  assert.equal(resp.total, 1);
  assert.deepEqual({ b: Number(resp.totais.bruto), h: Number(resp.totais.honorario), l: Number(resp.totais.liquido), p: Number(resp.totais.parceria) }, { b: 7777.77, h: 1555.55, l: 6222.22, p: 388.89 });
  assert.equal(resp.registros[0].parceria_nome, 'Parceiro Advogado');

  // paginação: limite máximo de 100 por página, página fora do intervalo vem vazia mas com o total
  const todas = (await consulta({ limite: '1000' })).body.dados;
  assert.ok(todas.registros.length <= 100);
  assert.ok(todas.total >= 1);
  const pagina2 = (await consulta({ ...nossa, limite: '1', pagina: '2' })).body.dados;
  assert.deepEqual([pagina2.registros.length, pagina2.total], [0, 1]);

  // texto malicioso é só texto: nada quebra e nada vaza
  for (const lixo of ["' OR 1=1 --", "%' ; DROP TABLE acordo; --", '\\']) {
    const r = await consulta({ ...nossa, parceiro: lixo, autor: lixo, reu: lixo, num_processo: lixo });
    assert.equal(r.status, 200); assert.equal(r.body.dados.total, 0);
  }
  assert.ok((await um('SELECT COUNT(*) AS n FROM acordo')).n > 0);
});

test('exportar consulta para Excel: arquivo legível, cabeçalho, linha do acordo, totais e mesmos filtros da tela', async () => {
  const filtros = { venc_de: '2027-03-01', venc_ate: '2027-03-31' };
  const r = await api().get(`/api/financeiro/consulta/exportar?${new URLSearchParams(filtros)}`).buffer(true).parse((res, cb) => { const p = []; res.on('data', c => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /spreadsheetml\.sheet/);
  assert.match(r.headers['content-disposition'], /Consulta financeira - \d{2}-\d{2}-\d{4}\.xlsx/);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(r.body);
  const ws = wb.getWorksheet('Financeiro');
  assert.deepEqual(ws.getRow(1).values.slice(1), ['Pasta', 'Processo', 'Partes (Autor × Réu)', 'Origem', 'Parcela', 'Vencimento', 'Bruto', 'Honorário', 'Líquido', 'Parceria', 'Parceiro', 'Status']);
  const linha = ws.getRow(2).values.slice(1);
  assert.match(linha[3], /^Acordo \d+$/);                                       // o número é a ordem do acordo no processo
  assert.deepEqual([linha[0], linha[1], linha[4], linha[5], linha[10], linha[11]], ['99001', '0000001-01.2026.5.15.0001', '1/1', '10/03/2027', 'Parceiro Advogado', 'Pendente']);
  assert.deepEqual([linha[6], linha[7], linha[8], linha[9]], [7777.77, 1555.55, 6222.22, 388.89]);        // números de verdade, não texto
  const totais = ws.getRow(3).values.slice(1);
  assert.equal(totais[2], 'TOTAIS'); assert.deepEqual(totais.slice(6, 10), [7777.77, 1555.55, 6222.22, 388.89]);
  // filtro que não acha nada: só cabeçalho + totais zerados
  const vazio = await api().get('/api/financeiro/consulta/exportar?venc_de=2031-01-01').buffer(true).parse((res, cb) => { const p = []; res.on('data', c => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
  const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.load(vazio.body);
  assert.equal(wb2.getWorksheet('Financeiro').rowCount, 2);
  assert.equal((await api(semPermissao).get('/api/financeiro/consulta/exportar')).status, 403);
});

// ------------------------------------------------------------------ permissões
test('permissões: sem login 401; sem permissão de Financeiro 403 em TODAS as rotas; áreas de administrador recusam usuário comum', async () => {
  const rotas = [
    ['get', '/api/financeiro/processo/1'], ['post', '/api/financeiro/processo/1/lancamento'], ['put', '/api/financeiro/lancamento/1'],
    ['get', '/api/financeiro/lancamento/1/historico'], ['delete', '/api/financeiro/lancamento/1'],
    ['get', '/api/financeiro/processo/1/beneficiarios'], ['get', '/api/financeiro/beneficiario/contas?tipo=fisica&pessoa_id=1'],
    ['get', '/api/financeiro/contas-escritorio'], ['get', '/api/financeiro/processo/1/acordos'], ['post', '/api/financeiro/acordo/previa'],
    ['post', '/api/financeiro/processo/1/acordo'], ['get', '/api/financeiro/acordo/1'], ['put', '/api/financeiro/acordo/1'],
    ['delete', '/api/financeiro/acordo/1'], ['put', '/api/financeiro/acordo/1/cancelar'], ['put', '/api/financeiro/parcela/1/pagar'],
    ['put', '/api/financeiro/parcela/1/desfazer'], ['post', '/api/financeiro/parcela/1/multa'], ['put', '/api/financeiro/parcela/1/multa'],
    ['delete', '/api/financeiro/parcela/1/multa'], ['put', '/api/financeiro/parcela/1/multa/receber'], ['put', '/api/financeiro/parcela/1/multa/desfazer'],
    ['put', '/api/financeiro/parcela/1/multa/repasse'], ['put', '/api/financeiro/parcela/1/multa/repasse/desfazer'],
    ['get', '/api/financeiro/repasses-pendentes'], ['get', '/api/financeiro/repasses-concluidos'], ['get', '/api/financeiro/consulta'],
    ['get', '/api/financeiro/consulta/exportar'], ['put', '/api/financeiro/parcela/1/repasse'], ['put', '/api/financeiro/parcela/1/repasse/desfazer'],
    ['get', '/api/financeiro/parcela/1/historico'], ['get', '/api/financeiro/atividade'], ['get', '/api/financeiro/acordo/1/historico'],
  ];
  for (const [metodo, rota] of rotas) {
    assert.equal((await request(app)[metodo](rota)).status, 401, `sem login ${metodo.toUpperCase()} ${rota}`);
    assert.equal((await api(semPermissao)[metodo](rota).send({})).status, 403, `sem permissão ${metodo.toUpperCase()} ${rota}`);
  }
  const soAdmin = [
    ['post', '/api/financeiro/contas-escritorio'], ['put', '/api/financeiro/contas-escritorio/1'], ['delete', '/api/financeiro/contas-escritorio/1'],
    ['post', '/api/financeiro/formas-pagamento'], ['put', '/api/financeiro/formas-pagamento/1'], ['delete', '/api/financeiro/formas-pagamento/1'],
    ['post', '/api/financeiro/instituicoes-financeiras'], ['put', '/api/financeiro/instituicoes-financeiras/1'], ['delete', '/api/financeiro/instituicoes-financeiras/1'],
  ];
  for (const [metodo, rota] of soAdmin) assert.equal((await api(usuario)[metodo](rota).send({ nome: 'x' })).status, 403, `usuário comum ${metodo.toUpperCase()} ${rota}`);
});

// ------------------------------------------------------------------ perfis (pedido de 10/10/2026): cadastro, só repasses, tudo; e a consulta "quem fez e quando"
let seqPerfil = 500;
async function usuarioFin(rotulo, permissoes) {
  seqPerfil += 1;
  const id = (await sql(
    `INSERT INTO usuarios (nome, login, senha_hash, email, tipo, nivel, ativo, ver_todos_processos, sessao_atual, notif_email, google_agenda_ativo)
     VALUES (?, ?, 'x', ?, 'advogado', 2, 1, 0, ?, 0, 0)`, [`Usuário ${rotulo}`, `perfil${seqPerfil}`, `perfil${seqPerfil}@example.invalid`, `sessao-perfil-${seqPerfil}`])).insertId;
  for (const [sub, acao] of permissoes) await sql('INSERT INTO permissoes (usuario_id, modulo, submodulo, acao, permitido) VALUES (?, ?, ?, ?, 1)', [id, 'financeiro', sub, acao]);
  return { id, nome: `Usuário ${rotulo}`, token: token(id, 2, `sessao-perfil-${seqPerfil}`) };
}

test('perfis do Financeiro: quem só cadastra não repassa; quem só repassa não cadastra, não recebe e não edita; "Alterar" sozinho já não repassa; tudo continua com tudo', async () => {
  const cadastro = await usuarioFin('cadastra', [[null, 'visualizar'], [null, 'cadastrar']]);
  const repassa = await usuarioFin('repassa', [[null, 'visualizar'], ['repasses', 'alterar']]);
  const soAlterar = await usuarioFin('altera', [[null, 'visualizar'], [null, 'alterar']]);
  const tudo = await usuarioFin('tudo', [[null, 'visualizar'], [null, 'cadastrar'], [null, 'alterar'], [null, 'excluir'], ['repasses', 'alterar']]);
  const dados = { forma_id: F.formaAmbos, conta_financeira_id: F.contaBanco, data: '2026-01-07' };
  const repassar = (u, parcela, tipo = 'cliente') => api(u.token).put(`/api/financeiro/parcela/${parcela}/repasse`).send({ tipo, ...dados });
  const desfazerRepasse = (u, parcela, tipo = 'cliente') => api(u.token).put(`/api/financeiro/parcela/${parcela}/repasse/desfazer`).send({ tipo });

  const { parcelaId, parcelas } = await novoAcordo({ parcelas: 3 });
  assert.equal((await receber(parcelas[0])).status, 200); assert.equal((await receber(parcelas[1])).status, 200); assert.equal((await receber(parcelas[2])).status, 200);

  // Cadastro: cria acordo e lançamento, mas não repassa nem recebe
  const lanc = await api(cadastro.token).post('/api/financeiro/processo/1/lancamento').send({ tipo: 'entrada', data: '2026-01-10', descricao: 'Lançamento do perfil cadastro', valor: 10 });
  assert.equal(lanc.status, 201, JSON.stringify(lanc.body));
  assert.equal((await api(cadastro.token).post('/api/financeiro/acordo/previa').send({ valor_total: 100, qtd_parcelas: 2, data_primeira: '2026-02-05' })).status, 200);
  assert.equal((await repassar(cadastro, parcelaId)).status, 403);
  assert.equal((await desfazerRepasse(cadastro, parcelaId)).status, 403);
  assert.equal((await api(cadastro.token).put(`/api/financeiro/parcela/${parcelas[0]}/multa/repasse`).send({ tipo: 'cliente' })).status, 403);
  assert.equal((await api(cadastro.token).put(`/api/financeiro/parcela/${parcelas[0]}/desfazer`).send({})).status, 403);   // receber/desfazer recebimento é "Alterar"

  // Só repasses: repassa e desfaz, mas não cadastra, não recebe, não edita nem exclui
  assert.equal((await api(repassa.token).post('/api/financeiro/processo/1/lancamento').send({ tipo: 'entrada', data: '2026-01-10', descricao: 'x', valor: 1 })).status, 403);
  assert.equal((await api(repassa.token).post('/api/financeiro/acordo/previa').send({})).status, 403);
  assert.equal((await api(repassa.token).put(`/api/financeiro/parcela/${parcelas[1]}/desfazer`).send({})).status, 403);
  assert.equal((await api(repassa.token).put(`/api/financeiro/lancamento/${lanc.body.dados.id}`).send({ descricao: 'y' })).status, 403);
  assert.equal((await api(repassa.token).delete(`/api/financeiro/lancamento/${lanc.body.dados.id}`)).status, 403);
  const feito = await repassar(repassa, parcelaId);
  assert.equal(feito.status, 200, JSON.stringify(feito.body));
  assert.equal((await api(repassa.token).get('/api/financeiro/repasses-concluidos')).status, 200);       // vê as listas (tem Visualizar)
  assert.equal((await desfazerRepasse(repassa, parcelaId)).status, 200);

  // "Alterar" sozinho (sem o sub-item de repasses) NÃO repassa mais; continua recebendo e editando
  assert.equal((await repassar(soAlterar, parcelaId)).status, 403);
  assert.equal((await api(soAlterar.token).put(`/api/financeiro/parcela/${parcelas[2]}/desfazer`).send({})).status, 200);

  // Tudo: cadastra, recebe, repassa e exclui
  // (o desfazer limpou o destino da parcela: o novo repasse vai "em mãos", pelo caixa em espécie)
  const rt = await api(tudo.token).put(`/api/financeiro/parcela/${parcelaId}/repasse`).send({ tipo: 'cliente', data: '2026-01-08', destino_tipo: 'em_maos', forma_id: F.formaEspecie, conta_financeira_id: F.caixa });
  assert.equal(rt.status, 200, JSON.stringify(rt.body));
  assert.equal((await api(tudo.token).delete(`/api/financeiro/lancamento/${lanc.body.dados.id}`)).status, 200);
});

test('atividade do Financeiro: só com a permissão Histórico; mostra quem fez, quando e o quê, com filtros por usuário, período, tipo e acordo; entradas ruins dão aviso', async () => {
  const quemRepassa = await usuarioFin('repassa2', [[null, 'visualizar'], ['repasses', 'alterar']]);
  const quemVe = await usuarioFin('historico', [[null, 'visualizar'], [null, 'historico']]);
  const semHistorico = await usuarioFin('sem-historico', [[null, 'visualizar'], [null, 'cadastrar'], [null, 'alterar']]);
  const { acordoId, parcelaId } = await novoAcordo();
  assert.equal((await receber(parcelaId)).status, 200);
  const rep = await api(quemRepassa.token).put(`/api/financeiro/parcela/${parcelaId}/repasse`).send({ tipo: 'cliente', forma_id: F.formaAmbos, conta_financeira_id: F.contaBanco, data: '2026-01-07' });
  assert.equal(rep.status, 200, JSON.stringify(rep.body));

  assert.equal((await api(semHistorico.token).get('/api/financeiro/atividade')).status, 403);
  assert.equal((await api(semHistorico.token).get(`/api/financeiro/acordo/${acordoId}/historico`)).status, 403);
  const todos = await api(quemVe.token).get('/api/financeiro/atividade');
  assert.equal(todos.status, 200, JSON.stringify(todos.body));
  const dados = todos.body.dados;
  const repasse = dados.registros.find(r => r.acao === 'repasse-cliente' && r.registro_id === parcelaId);
  assert.ok(repasse, 'o repasse aparece na atividade');
  assert.equal(repasse.usuario_nome, quemRepassa.nome); assert.equal(repasse.usuario_id, quemRepassa.id);
  assert.equal(repasse.acao_rotulo, 'Repasse ao cliente'); assert.equal(repasse.processo_id, 1); assert.ok(repasse.criado_em, 'tem data e hora');
  assert.ok(dados.registros.some(r => r.acao === 'criar' && r.tabela === 'acordo' && r.registro_id === acordoId && r.acao_rotulo === 'Acordo/alvará criado'), 'a criação do acordo aparece');
  assert.ok(dados.usuarios.some(u => u.id === quemRepassa.id), 'a lista de usuários traz quem já agiu');
  // ordem: do mais novo para o mais antigo
  const datas = dados.registros.map(r => String(r.criado_em)); assert.deepEqual([...datas].sort().reverse(), datas);

  // filtros
  const por = async (q) => (await api(quemVe.token).get(`/api/financeiro/atividade?${q}`)).body.dados;
  const doUsuario = await por(`usuario_id=${quemRepassa.id}`);
  assert.ok(doUsuario.registros.length >= 1 && doUsuario.registros.every(r => r.usuario_id === quemRepassa.id));
  const soRepasses = await por('grupo=repasses');
  assert.ok(soRepasses.registros.length >= 1 && soRepasses.registros.every(r => /^(repasse-|desfazer-repasse|multa-rep-)/.test(r.acao)));
  const soLancamentos = await por('grupo=lancamentos');
  assert.ok(soLancamentos.registros.every(r => r.tabela === 'conta_corrente'));
  assert.equal((await por('data_de=2999-01-01')).total, 0);
  assert.ok((await por('data_ate=2999-01-01')).total >= 1);
  assert.equal((await por('limite=1')).registros.length, 1);
  const doAcordo = (await api(quemVe.token).get(`/api/financeiro/acordo/${acordoId}/historico`)).body.dados;
  assert.ok(doAcordo.registros.length >= 3 && doAcordo.registros.every(r => ['acordo', 'acordo_parcela'].includes(r.tabela)), 'só o acordo e as parcelas dele');
  assert.ok(doAcordo.registros.some(r => r.acao === 'repasse-cliente') && doAcordo.registros.some(r => r.acao === 'criar'));
  const outro = await novoAcordo();
  const doOutro = (await api(quemVe.token).get(`/api/financeiro/acordo/${outro.acordoId}/historico`)).body.dados;
  assert.ok(!doOutro.registros.some(r => r.acao === 'repasse-cliente'), 'o histórico de um acordo não mistura o de outro');

  // entradas ruins: aviso claro, nunca erro interno
  for (const q of ['grupo=xyz', 'usuario_id=abc', 'data_de=2026-13-01', 'data_ate=ontem', 'processo_id=-1', 'grupo[]=a']) {
    assert.equal((await api(quemVe.token).get(`/api/financeiro/atividade?${q}`)).status, 400, q);
  }
  assert.equal((await api(quemVe.token).get('/api/financeiro/acordo/abc/historico')).status, 404);
  assert.equal((await api(quemVe.token).get('/api/financeiro/atividade?pagina=-3&limite=zero')).status, 200);
});

// ------------------------------------------------------------------ cliente padrão sem conta e "em mãos" (pedido de 09/10/2026)
test('beneficiários do processo: diz quem é do lado do cliente (cliente_polo) e, sem o lado informado, deixa a decisão para a tela', async () => {
  const lista = async () => (await api().get('/api/financeiro/processo/1/beneficiarios')).body.dados;
  const achar = (l, id) => l.find(b => b.id === id);
  let l = await lista();
  assert.equal(achar(l, F.clienteId).cliente, true);        // autor, e o cliente do processo é o autor
  assert.equal(achar(l, F.semCpfId).cliente, false);        // réu = parte contrária
  try {
    await sql("UPDATE tblproc SET cliente_polo = 'reu' WHERE id = 1");
    l = await lista();
    assert.equal(achar(l, F.clienteId).cliente, false);
    assert.equal(achar(l, F.semCpfId).cliente, true);
    await sql('UPDATE tblproc SET cliente_polo = NULL WHERE id = 1');
    l = await lista();
    assert.equal(achar(l, F.clienteId).cliente, null);      // lado não informado: ninguém é marcado
    assert.equal(achar(l, F.semCpfId).cliente, null);
  } finally { await sql("UPDATE tblproc SET cliente_polo = 'autor' WHERE id = 1"); }
});

test('acordo: cliente padrão SEM conta é aceito (vira "principal ou em mãos" no repasse), conta sem cliente ou cliente inexistente são recusados', async () => {
  const corpo = (extra) => ({ descricao: 'Sem conta', valor_total: 100, qtd_parcelas: 1, data_primeira: '2026-01-05',
    parcelas: [{ numero: 1, vencimento: '2026-01-05', valor_bruto: 100, honor_tipo: 'percent', honor_percentual: 30 }], ...extra });
  const semConta = await api().post('/api/financeiro/processo/1/acordo').send(corpo({ beneficiario_cliente_tipo: 'fisica', beneficiario_cliente_id: F.clienteId }));
  assert.equal(semConta.status, 201, JSON.stringify(semConta.body));
  const id = semConta.body.dados.id;
  const ac = await um('SELECT beneficiario_cliente_tipo t, beneficiario_cliente_id p, beneficiario_cliente_conta_id c FROM acordo WHERE id = ?', [id]);
  assert.deepEqual({ t: ac.t, p: ac.p, c: ac.c }, { t: 'fisica', p: F.clienteId, c: null });
  const pa = await um('SELECT repasse_cliente_tipo t, repasse_cliente_pessoa_id p, repasse_cliente_conta_id c FROM acordo_parcela WHERE acordo_id = ?', [id]);
  assert.deepEqual({ t: pa.t, p: pa.p, c: pa.c }, { t: 'fisica', p: F.clienteId, c: null });

  for (const [rotulo, extra] of [
    ['conta sem cliente', { beneficiario_cliente_conta_id: F.contaClienteId }],
    ['cliente inexistente', { beneficiario_cliente_tipo: 'fisica', beneficiario_cliente_id: 999999 }],
    ['tipo de pessoa inválido', { beneficiario_cliente_tipo: 'robo', beneficiario_cliente_id: F.clienteId }],
    ['conta de outra pessoa', { beneficiario_cliente_tipo: 'fisica', beneficiario_cliente_id: F.parceiroId, beneficiario_cliente_conta_id: F.contaClienteId }],
  ]) {
    const antes = (await um('SELECT COUNT(*) n FROM acordo')).n;
    assert.equal((await api().post('/api/financeiro/processo/1/acordo').send(corpo(extra))).status, 422, rotulo);
    assert.equal((await um('SELECT COUNT(*) n FROM acordo')).n, antes, `${rotulo}: nada foi gravado`);
  }

  // o repasse "em mãos" funciona para esse cliente, que não tem conta definida no acordo
  const parcelaId = (await um('SELECT id FROM acordo_parcela WHERE acordo_id = ?', [id])).id;
  assert.equal((await receber(parcelaId)).status, 200);
  const rep = await repasseCliente(parcelaId, { destino_tipo: 'em_maos', forma_id: F.formaEspecie, conta_financeira_id: F.caixa });
  assert.equal(rep.status, 200, JSON.stringify(rep.body));
  const feito = await um('SELECT repasse_cliente_destino_tipo d, repasse_cliente_conta_id c, repasse_cliente_em em FROM acordo_parcela WHERE id = ?', [parcelaId]);
  assert.equal(feito.d, 'em_maos'); assert.equal(feito.c, null); assert.ok(feito.em);
});

test('acordo: ao editar, o cliente padrão novo vale para as parcelas pendentes (pessoa e conta juntas); a parcela já recebida não muda', async () => {
  const { acordoId, parcelas: [p1, p2] } = await novoAcordo({ parcelas: 2 });                // cliente + conta do cliente
  assert.equal((await receber(p1)).status, 200);
  const atual = (await api().get(`/api/financeiro/acordo/${acordoId}`)).body.dados;
  // a tela devolve cada parcela como veio do servidor (inclusive o cliente antigo gravado nela)
  const parcelas = atual.parcelas.map(p => ({ ...p, vencimento: String(p.vencimento).slice(0, 10), valor_bruto: Number(p.valor_bruto),
    honor_percentual: Number(p.honor_percentual), honor_valor: 0 }));
  const edit = await api().put(`/api/financeiro/acordo/${acordoId}`).send({ descricao: 'Editado', valor_total: 1000, qtd_parcelas: 2, data_primeira: '2026-01-05', parcelas,
    beneficiario_cliente_tipo: 'fisica', beneficiario_cliente_id: F.parceiroId });            // outro cliente, SEM conta
  assert.equal(edit.status, 200, JSON.stringify(edit.body));
  const linha = (id) => um('SELECT repasse_cliente_pessoa_id p, repasse_cliente_conta_id c FROM acordo_parcela WHERE id = ?', [id]);
  assert.deepEqual(await linha(p2), { p: F.parceiroId, c: null });                           // pendente: pessoa nova, e a conta antiga NÃO sobra
  assert.deepEqual(await linha(p1), { p: F.clienteId, c: F.contaClienteId });                // recebida: intacta
  const ac = await um('SELECT beneficiario_cliente_id p, beneficiario_cliente_conta_id c FROM acordo WHERE id = ?', [acordoId]);
  assert.deepEqual({ p: ac.p, c: ac.c }, { p: F.parceiroId, c: null });
});

test('repasses pendentes trazem o cliente padrão do acordo (para a janela de repasse sugerir o destino certo)', async () => {
  const { acordoId, parcelaId } = await novoAcordo();
  assert.equal((await receber(parcelaId)).status, 200);
  const pend = (await api().get('/api/financeiro/repasses-pendentes')).body.dados.find(r => r.id === parcelaId && r.origem === 'parcela');
  assert.ok(pend, 'a parcela recebida aparece nos pendentes');
  assert.deepEqual({ t: pend.acordo_cliente_tipo, p: pend.acordo_cliente_id, c: pend.acordo_cliente_conta_id },
    { t: 'fisica', p: F.clienteId, c: F.contaClienteId });
  assert.ok(acordoId);
});
