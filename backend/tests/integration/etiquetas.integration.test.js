// Etiquetas — PESSOAIS ("Minhas Etiquetas", tela ModalAparencia) e DO ESCRITÓRIO (catálogo
// genérico, uso e histórico). Contra MySQL real isolado.
//
// O que JÁ tinha teste (não repetido aqui): a cor automática "Acordo"
// (etiqueta-acordo.integration.test.js) e a aplicação da etiqueta do escritório em PROCESSOS com
// vínculo de status, que arquiva/bloqueia por pendência (arquivar-processo.integration.test.js,
// processos-apensos-arquivar.integration.test.js, e vários e2e). O que NÃO tinha nenhum teste
// (achado na varredura de cobertura de 22/12/2026): a configuração pessoal ("Minhas Etiquetas":
// listar/salvar as 5 definições, marcar/desmarcar um registro) e o catálogo do escritório em
// módulos SEM vínculo de status (pessoas_juridicas), o "uso" e o histórico.
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const request = require('supertest');

const { carregarAmbienteTeste } = require('../support/testEnvironment');
const { recriarBancoTeste, conectarBancoTeste } = require('../support/testDatabase');

carregarAmbienteTeste();
const { criarApp } = require('../../src/app');
const { pool } = require('../../src/config/database');

let app; let admin; let comum;
const F = {};
const token = (id, nivel, sessao) => jwt.sign({ id, nome: `Teste ${id}`, nivel, tipo: 'advogado', sessao }, process.env.JWT_SECRET, { expiresIn: '1h' });
const api = (t = admin) => ({
  get: p => request(app).get(p).set('Authorization', `Bearer ${t}`),
  put: p => request(app).put(p).set('Authorization', `Bearer ${t}`),
});
async function sql(q, params = []) {
  const conn = await conectarBancoTeste();
  try { return (await conn.execute(q, params))[0]; } finally { await conn.end(); }
}
const um = async (q, p) => (await sql(q, p))[0];
const msg = (r) => String(r.body.mensagem || '');

test.before(async () => {
  await recriarBancoTeste();
  app = criarApp();
  admin = token(1, 1, 'sessao-admin');
  comum = token(2, 2, 'sessao-usuario');
  F.tarefa = (await sql("INSERT INTO tarefas (titulo, processo_id, data_vencimento, criado_por) VALUES ('Tarefa pra etiquetar', 1, '2099-01-05', 1)")).insertId;
  F.pjA = (await sql("INSERT INTO pessoas_juridicas (razao_social, cnpj) VALUES ('Empresa Etiqueta A', '11222333000181')")).insertId;
});
test.after(async () => pool.end());

// ------------------------------------------------------------------ PESSOAL ("Minhas Etiquetas")
test('pessoal: lista vazia no começo; salvar grava as 5, cada usuário só mexe nas SUAS (nunca vê/mexe na do outro)', async () => {
  assert.deepEqual((await api().get('/api/etiquetas/definicoes/tarefas')).body.dados, []);

  const definicoes = [
    { slot: 1, cor: '#ff0000', significado: 'Urgente' },
    { slot: 2, cor: '#00ff00', significado: 'Aguardando' },
  ];
  const salvo = await api().put('/api/etiquetas/definicoes/tarefas').send({ definicoes });
  assert.equal(salvo.status, 200, JSON.stringify(salvo.body));
  assert.deepEqual(salvo.body.dados, { ok: true, protegidos: [] });

  const lida = (await api().get('/api/etiquetas/definicoes/tarefas')).body.dados;
  assert.deepEqual(lida.map(d => [d.slot, d.cor, d.significado]), [[1, '#ff0000', 'Urgente'], [2, '#00ff00', 'Aguardando']]);

  // o usuário comum tem a SUA PRÓPRIA lista, vazia — nunca vê a do admin
  assert.deepEqual((await api(comum).get('/api/etiquetas/definicoes/tarefas')).body.dados, []);
  await api(comum).put('/api/etiquetas/definicoes/tarefas').send({ definicoes: [{ slot: 1, cor: '#0000ff', significado: 'Minha do comum' }] });
  assert.deepEqual((await api().get('/api/etiquetas/definicoes/tarefas')).body.dados.map(d => d.significado), ['Urgente', 'Aguardando'], 'o admin continua vendo só as dele');
});

test('pessoal: salvar ignora slot fora de 1-5, cor/significado vazios, e corta o significado em 60 caracteres', async () => {
  await api().put('/api/etiquetas/definicoes/prazos').send({
    definicoes: [
      { slot: 0, cor: '#111111', significado: 'Fora do intervalo' },
      { slot: 6, cor: '#222222', significado: 'Fora do intervalo' },
      { slot: 1, cor: '', significado: 'Sem cor' },
      { slot: 2, cor: '#333333', significado: '' },
      { slot: 3, cor: '#444444', significado: 'x'.repeat(100) },
    ],
  });
  const lida = (await api().get('/api/etiquetas/definicoes/prazos')).body.dados;
  assert.deepEqual(lida.map(d => d.slot), [3]);
  assert.equal(lida[0].significado.length, 60);
});

test('pessoal: slot em uso (marcado em algum registro) trava a COR e a existência — só o nome pode mudar; remover tentativa é ignorada', async () => {
  await api().put('/api/etiquetas/definicoes/tarefas').send({ definicoes: [{ slot: 1, cor: '#ff0000', significado: 'Urgente' }] });
  const marcado = await api().put('/api/etiquetas/marcar').send({ modulo: 'tarefas', registro_id: F.tarefa, slot: 1 });
  assert.equal(marcado.status, 200, JSON.stringify(marcado.body));
  assert.deepEqual((await um('SELECT slot FROM tarefas_etiquetas WHERE tarefa_id = ? AND usuario_id = 1', [F.tarefa])), { slot: 1 });
  assert.deepEqual((await api().get('/api/etiquetas/uso/tarefas')).body.dados, [1]);

  // tenta trocar a cor do slot 1 (em uso) e remover — o backend protege: cor mantida, o nome novo entra, "protegidos" avisa
  const tentativa = await api().put('/api/etiquetas/definicoes/tarefas').send({ definicoes: [{ slot: 1, cor: '#999999', significado: 'Nome novo' }] });
  assert.deepEqual(tentativa.body.dados, { ok: true, protegidos: [1] });
  const depois = (await api().get('/api/etiquetas/definicoes/tarefas')).body.dados;
  assert.deepEqual(depois.map(d => [d.slot, d.cor, d.significado]), [[1, '#ff0000', 'Nome novo']], 'cor continua a antiga, só o nome mudou');

  // tentar REMOVER o slot em uso (não mandando ele na lista) também é ignorado — continua existindo
  const semEnviar = await api().put('/api/etiquetas/definicoes/tarefas').send({ definicoes: [] });
  assert.deepEqual(semEnviar.body.dados, { ok: true, protegidos: [1] });
  assert.equal((await api().get('/api/etiquetas/definicoes/tarefas')).body.dados.length, 1);

  // desmarcar (slot=0) libera o slot pra poder mudar de verdade
  assert.equal((await api().put('/api/etiquetas/marcar').send({ modulo: 'tarefas', registro_id: F.tarefa, slot: 0 })).status, 200);
  assert.equal(await um('SELECT COUNT(*) AS n FROM tarefas_etiquetas WHERE tarefa_id = ?', [F.tarefa]).then(r => r.n), 0);
  assert.deepEqual((await api().get('/api/etiquetas/uso/tarefas')).body.dados, []);
  const livre = await api().put('/api/etiquetas/definicoes/tarefas').send({ definicoes: [{ slot: 1, cor: '#999999', significado: 'Agora livre' }] });
  assert.deepEqual(livre.body.dados, { ok: true, protegidos: [] });
});

test('pessoal: marcar recusa módulo inválido e registro inválido; slot fora de 0-5 é recusado', async () => {
  assert.match(msg(await api().put('/api/etiquetas/marcar').send({ modulo: 'modulo_inventado', registro_id: F.tarefa, slot: 1 })), /Módulo inválido/);
  assert.match(msg(await api().put('/api/etiquetas/marcar').send({ modulo: 'tarefas', registro_id: 0, slot: 1 })), /Registro inválido/);
  assert.match(msg(await api().put('/api/etiquetas/marcar').send({ modulo: 'tarefas', registro_id: F.tarefa, slot: 6 })), /Cor de etiqueta inválida/);
});

test('pessoal: sem login = 401 em todas as rotas', async () => {
  for (const [metodo, rota] of [['get', '/api/etiquetas/definicoes/tarefas'], ['put', '/api/etiquetas/definicoes/tarefas'], ['get', '/api/etiquetas/uso/tarefas'], ['put', '/api/etiquetas/marcar']]) {
    assert.equal((await request(app)[metodo](rota).send({})).status, 401, `${metodo} ${rota}`);
  }
});

// ------------------------------------------------------------------ DO ESCRITÓRIO (catálogo genérico)
// A tela (Configurações > Etiquetas do escritório) só conhece 2 catálogos: "processos" e "pessoas"
// (este último compartilhado por física e jurídica — ver MODULOS_ETIQUETA_ESCRITORIO no frontend).
// A MARCAÇÃO em si, porém, é separada por tabela (pessoas_fisicas_etiquetas_escritorio /
// pessoas_juridicas_etiquetas_escritorio), por isso o "uso" do catálogo "pessoas" soma as duas.
test('escritório — catálogo "pessoas" (sem vínculo de status): só admin salva; todo mundo lê; slot em uso trava a cor, igual à pessoal', async () => {
  assert.deepEqual((await api().get('/api/etiquetas/escritorio/catalogo/pessoas')).body.dados, []);
  assert.equal((await api(comum).put('/api/etiquetas/escritorio/catalogo/pessoas').send({ definicoes: [{ slot: 1, cor: '#ff0000', significado: 'VIP' }] })).status, 403);

  const salvo = await api().put('/api/etiquetas/escritorio/catalogo/pessoas').send({
    definicoes: [{ slot: 1, cor: '#ff0000', significado: 'VIP' }, { slot: 2, cor: '#00ff00', significado: 'Inadimplente' }],
  });
  assert.equal(salvo.status, 200, JSON.stringify(salvo.body));
  const catalogo = (await api(comum).get('/api/etiquetas/escritorio/catalogo/pessoas')).body.dados; // qualquer logado lê
  assert.deepEqual(catalogo.map(d => [d.slot, d.cor, d.significado, d.status_id]), [[1, '#ff0000', 'VIP', null], [2, '#00ff00', 'Inadimplente', null]]);

  // módulo sem vínculo de status (só "processos" tem): status_id enviado é ignorado — mantém o slot 2 (Inadimplente) junto, senão seria removido (ainda não está em uso)
  const comStatus = await api().put('/api/etiquetas/escritorio/catalogo/pessoas').send({
    definicoes: [{ slot: 1, cor: '#ff0000', significado: 'VIP', status_id: 1 }, { slot: 2, cor: '#00ff00', significado: 'Inadimplente' }],
  });
  assert.equal(comStatus.status, 200);
  assert.equal((await um('SELECT status_id FROM etiquetas_escritorio_catalogo WHERE modulo = ? AND slot = 1', ['pessoas'])).status_id, null);

  // em uso: marcar slot 2 na empresa (marcação é por pessoas_juridicas) e tentar mudar a cor/remover no catálogo "pessoas" é protegido
  assert.equal((await api().put('/api/etiquetas/escritorio/marcar').send({ modulo: 'pessoas_juridicas', registro_id: F.pjA, slot: 2 })).status, 200);
  assert.deepEqual((await api().get('/api/etiquetas/escritorio/uso/pessoas')).body.dados, [2]);
  const protegido = await api().put('/api/etiquetas/escritorio/catalogo/pessoas').send({
    definicoes: [{ slot: 1, cor: '#ff0000', significado: 'VIP' }], // slot 2 nem mandado — tentando remover
  });
  assert.deepEqual(protegido.body.dados, { ok: true, protegidos: [2] });
  assert.equal((await um('SELECT cor FROM etiquetas_escritorio_catalogo WHERE modulo = ? AND slot = 2', ['pessoas'])).cor, '#00ff00', 'slot em uso continua existindo com a cor antiga');
});

test('escritório — status_id inválido ou de status INATIVO vira "sem vínculo" (não derruba o salvamento)', async () => {
  const statusInativo = (await sql("INSERT INTO tblstatusproc (nome, ativo, criado_por) VALUES ('Status Inativo p/ Etiqueta', 0, 1)")).insertId;
  const r = await api().put('/api/etiquetas/escritorio/catalogo/processos').send({
    definicoes: [
      { slot: 3, cor: '#ff0000', significado: 'Com status válido', status_id: 1 },     // status 1 = "Ativo" (seed), ativo
      { slot: 4, cor: '#00ff00', significado: 'Status inativo', status_id: statusInativo },
      { slot: 5, cor: '#0000ff', significado: 'Status inexistente', status_id: 999999 },
    ],
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const linhas = await sql('SELECT slot, status_id FROM etiquetas_escritorio_catalogo WHERE modulo = ? ORDER BY slot', ['processos']);
  assert.deepEqual(linhas.map(l => [l.slot, l.status_id]), [[3, 1], [4, null], [5, null]]);
});

test('escritório — uso: módulo "pessoas" soma as marcações de física E jurídica (catálogo compartilhado)', async () => {
  const pfA = (await sql("INSERT INTO pessoas_fisicas (nome, cpf) VALUES ('Pessoa Etiqueta Física', '52998224725')")).insertId;
  await api().put('/api/etiquetas/escritorio/catalogo/pessoas').send({ definicoes: [{ slot: 1, cor: '#ff0000', significado: 'Física' }, { slot: 2, cor: '#00ff00', significado: 'Jurídica' }] });
  await api().put('/api/etiquetas/escritorio/marcar').send({ modulo: 'pessoas_fisicas', registro_id: pfA, slot: 1 });
  await api().put('/api/etiquetas/escritorio/marcar').send({ modulo: 'pessoas_juridicas', registro_id: F.pjA, slot: 2 });
  assert.deepEqual((await api().get('/api/etiquetas/escritorio/uso/pessoas')).body.dados.sort(), [1, 2]);
});

test('escritório — histórico: ordem do mais recente pro mais antigo, com quem fez; módulo/registro inválidos recusam, não derrubam', async () => {
  const pjHist = (await sql("INSERT INTO pessoas_juridicas (razao_social, cnpj) VALUES ('Empresa Historico', '44555666000199')")).insertId;
  await api().put('/api/etiquetas/escritorio/marcar').send({ modulo: 'pessoas_juridicas', registro_id: pjHist, slot: 3 });
  // criado_em só tem precisão de SEGUNDO (sem fração) — espera passar pro próximo segundo pra
  // garantir que a ordem "mais recente primeiro" seja determinística (não dependa de empate).
  await new Promise(r => setTimeout(r, 1100));
  // "comum" ainda não tem a permissão "etiqueta_escritorio > alterar" (só ganha no teste seguinte,
  // que começa sem ela de propósito) — dá aqui só pra essa 2ª marcação e desfaz logo depois.
  await sql("INSERT INTO permissoes (usuario_id, modulo, submodulo, acao, permitido) VALUES (2, 'pessoas', 'etiqueta_escritorio', 'alterar', 1)");
  await api(comum).put('/api/etiquetas/escritorio/marcar').send({ modulo: 'pessoas_juridicas', registro_id: pjHist, slot: 0 });
  await sql("DELETE FROM permissoes WHERE usuario_id = 2 AND modulo = 'pessoas' AND submodulo = 'etiqueta_escritorio' AND acao = 'alterar'");

  const hist = (await api().get(`/api/etiquetas/escritorio/historico/pessoas_juridicas/${pjHist}`)).body.dados;
  assert.deepEqual(hist.map(h => [h.slot_anterior, h.slot_novo, h.usuario_nome]), [[3, null, 'Usuário de Testes'], [null, 3, 'Administrador de Testes']]);

  assert.match(msg(await api().get(`/api/etiquetas/escritorio/historico/modulo_invalido/${pjHist}`)), /Módulo inválido/);
  assert.match(msg(await api().get('/api/etiquetas/escritorio/historico/pessoas_juridicas/0')), /Registro inválido/);
});

test('escritório — marcar recusa quem não tem a permissão "etiqueta_escritorio > alterar" naquele módulo (visualizar sozinho não basta)', async () => {
  // comum (id 2) ainda sem nenhuma permissão de etiqueta_escritorio até aqui
  assert.equal((await api(comum).put('/api/etiquetas/escritorio/marcar').send({ modulo: 'pessoas_juridicas', registro_id: F.pjA, slot: 1 })).status, 403);
  await sql("INSERT INTO permissoes (usuario_id, modulo, submodulo, acao, permitido) VALUES (2, 'pessoas', 'etiqueta_escritorio', 'alterar', 1)");
  assert.equal((await api(comum).put('/api/etiquetas/escritorio/marcar').send({ modulo: 'pessoas_juridicas', registro_id: F.pjA, slot: 1 })).status, 200);
});
