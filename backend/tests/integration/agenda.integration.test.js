// Agenda (compromissos pessoais/avulsos) e integração com o Google Agenda — contra MySQL real isolado.
// Não tinha arquivo próprio: só um teste genérico de validação em validacoes-cadastros.integration.test.js
// (criar/editar/excluir básico, sem permissões, sem "ver todos", sem baixa, sem Google Agenda).
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const request = require('supertest');

const { carregarAmbienteTeste } = require('../support/testEnvironment');
const { recriarBancoTeste, conectarBancoTeste } = require('../support/testDatabase');

carregarAmbienteTeste();
const { criarApp } = require('../../src/app');
const { pool } = require('../../src/config/database');

let app; let admin;
const F = {};
const emitir = (id, nivel, sessao) => jwt.sign({ id, nome: `Teste ${id}`, nivel, tipo: 'advogado', sessao }, process.env.JWT_SECRET, { expiresIn: '1h' });
const api = (token = admin) => ({
  get: p => request(app).get(p).set('Authorization', `Bearer ${token}`),
  post: p => request(app).post(p).set('Authorization', `Bearer ${token}`),
  put: p => request(app).put(p).set('Authorization', `Bearer ${token}`),
  delete: p => request(app).delete(p).set('Authorization', `Bearer ${token}`),
});
async function sql(q, params = []) {
  const conn = await conectarBancoTeste();
  try { return (await conn.execute(q, params))[0]; } finally { await conn.end(); }
}
const um = async (q, p) => (await sql(q, p))[0];
const msg = (r) => String(r.body.mensagem || '');

let seq = 100;
async function criarUsuario(rotulo, nivel, { permissoes = [], google_ativo = false, google_email = null } = {}) {
  seq += 1;
  const id = (await sql(
    `INSERT INTO usuarios (nome, login, senha_hash, email, tipo, nivel, ativo, ver_todos_processos, sessao_atual, notif_email, google_agenda_ativo, google_agenda_email)
     VALUES (?, ?, 'x', ?, 'advogado', ?, 1, 0, ?, 0, ?, ?)`,
    [`Usuário ${rotulo}`, `u${seq}`, `u${seq}@example.invalid`, nivel, `sessao-${seq}`, google_ativo ? 1 : 0, google_email])).insertId;
  for (const [m, s, a] of permissoes) await sql('INSERT INTO permissoes (usuario_id, modulo, submodulo, acao, permitido) VALUES (?, ?, ?, ?, 1)', [id, m, s, a]);
  return { id, token: emitir(id, nivel, `sessao-${seq}`) };
}

// Fuso de Brasília (não UTC): perto da meia-noite local, toISOString() já pode estar no dia
// seguinte em UTC e confundir "ontem" com "hoje" — mesmo cálculo de hojeBrasilia() (helpers.js).
const dia = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const corpo = (extra = {}) => ({ titulo: 'Reunião', data: dia(3), ...extra });

test.before(async () => {
  await recriarBancoTeste();
  app = criarApp();
  admin = emitir(1, 1, 'sessao-admin');
  F.comum = await criarUsuario('comum', 2, {});
  F.comum2 = await criarUsuario('comum2', 2, {});
});
test.after(async () => pool.end());

test('criar: grava os campos, "dia todo" zera as horas, delegar define o dono, e data passada só o admin pode', async () => {
  const r = await api().post('/api/agenda/compromissos').send(corpo({ descricao: 'Pauta da reunião', dia_todo: 0, hora_inicio: '09:00', hora_fim: '10:00' }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const linha = await um('SELECT * FROM agenda_compromisso WHERE id = ?', [r.body.dados.id]);
  assert.deepEqual(
    { titulo: linha.titulo, descricao: linha.descricao, dia_todo: linha.dia_todo, usuario_id: linha.usuario_id, delegado_para: linha.delegado_para },
    { titulo: 'Reunião', descricao: 'Pauta da reunião', dia_todo: 0, usuario_id: 1, delegado_para: null }
  );

  const diaInteiro = await api().post('/api/agenda/compromissos').send(corpo({ dia_todo: true, hora_inicio: '09:00', hora_fim: '10:00' }));
  const linhaDia = await um('SELECT hora_inicio, hora_fim, dia_todo FROM agenda_compromisso WHERE id = ?', [diaInteiro.body.dados.id]);
  assert.deepEqual(linhaDia, { hora_inicio: null, hora_fim: null, dia_todo: 1 });

  const delegado = await api().post('/api/agenda/compromissos').send(corpo({ delegado_para: F.comum.id }));
  assert.equal((await um('SELECT delegado_para FROM agenda_compromisso WHERE id = ?', [delegado.body.dados.id])).delegado_para, F.comum.id);

  // usuário comum não agenda no passado; admin pode
  assert.match(msg(await api(F.comum.token).post('/api/agenda/compromissos').send(corpo({ data: dia(-1) }))), /Apenas o administrador pode agendar/);
  assert.equal((await api().post('/api/agenda/compromissos').send(corpo({ data: dia(-1) }))).status, 201);
});

test('criar: título e data obrigatórios; campos inválidos (tamanho, hora, delegado inexistente) são recusados sem gravar nada', async () => {
  const antes = (await um('SELECT COUNT(*) AS n FROM agenda_compromisso', [])).n;
  for (const ruim of [
    { ...corpo(), titulo: '' },
    { ...corpo(), titulo: '  ' },
    { ...corpo(), titulo: 'x'.repeat(151) },
    { ...corpo(), data: '' },
    { ...corpo(), data: '2099-02-30' },
    { ...corpo(), hora_inicio: '25:00' },
    { ...corpo(), descricao: 'x'.repeat(5001) },
    { ...corpo(), delegado_para: 'abc' },
  ]) {
    const r = await api().post('/api/agenda/compromissos').send(ruim);
    assert.equal(r.status, 400, `${JSON.stringify(ruim).slice(0, 60)} → ${r.status}: ${msg(r)}`);
  }
  assert.equal((await um('SELECT COUNT(*) AS n FROM agenda_compromisso', [])).n, antes, 'nada foi gravado');
});

test('listar: filtro de/até; modo "escritório" só traz os compartilhados; usuário comum só vê os seus (ou do que foi delegado), nunca de outro mesmo pedindo usuario_id', async () => {
  await sql('DELETE FROM agenda_compromisso');
  const meu = (await api().post('/api/agenda/compromissos').send(corpo({ titulo: 'Do admin', data: dia(5) }))).body.dados.id;
  const doComum = (await api(F.comum.token).post('/api/agenda/compromissos').send(corpo({ titulo: 'Do comum', data: dia(5) }))).body.dados.id;
  const compartilhado = (await api().post('/api/agenda/compromissos').send(corpo({ titulo: 'Compartilhado', data: dia(5), escritorio: true }))).body.dados.id;
  const foraDoPeriodo = (await api().post('/api/agenda/compromissos').send(corpo({ titulo: 'Fora do período', data: dia(30) }))).body.dados.id;

  const titulos = async (qs, token) => (await api(token).get(`/api/agenda/compromissos?${qs}`)).body.dados.map(x => x.titulo);
  assert.deepEqual((await titulos(`de=${dia(4)}&ate=${dia(6)}`, admin)).sort(), ['Compartilhado', 'Do admin', 'Do comum'].sort());
  assert.ok(!(await titulos(`de=${dia(4)}&ate=${dia(6)}`, admin)).includes('Fora do período'));
  assert.deepEqual(await titulos('escritorio=1', admin), ['Compartilhado']);

  // comum só vê o que é dele (criado por ele ou delegado a ele) — mesmo pedindo usuario_id de outro
  const vistoPeloComum = await titulos(`de=${dia(4)}&ate=${dia(6)}`, F.comum.token);
  assert.deepEqual(vistoPeloComum, ['Do comum']);
  const tentandoBurlar = await titulos(`de=${dia(4)}&ate=${dia(6)}&usuario_id=1`, F.comum.token);
  assert.deepEqual(tentandoBurlar, ['Do comum'], 'usuario_id enviado pelo comum é ignorado');

  // admin sem usuario_id = todos; com usuario_id = só daquela pessoa
  assert.deepEqual((await titulos(`de=${dia(4)}&ate=${dia(6)}&usuario_id=${F.comum.id}`, admin)), ['Do comum']);
  assert.ok(meu && doComum && compartilhado && foraDoPeriodo);
});

test('listar: permissão granular "agenda.ver_todos" deixa o usuário comum ver a agenda de todo mundo (mesma regra de Tarefas/Prazos)', async () => {
  await sql('DELETE FROM agenda_compromisso');
  await api().post('/api/agenda/compromissos').send(corpo({ titulo: 'Do admin', data: dia(7) }));
  await api(F.comum.token).post('/api/agenda/compromissos').send(corpo({ titulo: 'Do comum', data: dia(7) }));
  const comPermissao = await criarUsuario('vetodos', 2, { permissoes: [['agenda', 'ver_todos', 'visualizar']] });
  const titulos = (await api(comPermissao.token).get(`/api/agenda/compromissos?de=${dia(6)}&ate=${dia(8)}`)).body.dados.map(x => x.titulo);
  assert.deepEqual(titulos.sort(), ['Do admin', 'Do comum'].sort());
});

test('editar e excluir: só o criador, o delegado ou o admin podem mexer; terceiro sem vínculo é recusado', async () => {
  const idDoComum = (await api(F.comum.token).post('/api/agenda/compromissos').send(corpo({ titulo: 'Reunião do comum' }))).body.dados.id;
  const idDelegado = (await api(F.comum.token).post('/api/agenda/compromissos').send(corpo({ titulo: 'Delegada', delegado_para: F.comum2.id }))).body.dados.id;

  // terceiro (comum2) não pode mexer na reunião que não é dele nem foi delegada a ele
  assert.match(msg(await api(F.comum2.token).put(`/api/agenda/compromissos/${idDoComum}`).send(corpo({ titulo: 'Tentando editar' }))), /não tem permissão/);
  assert.match(msg(await api(F.comum2.token).delete(`/api/agenda/compromissos/${idDoComum}`)), /não tem permissão/);

  // o delegado PODE editar/excluir a que foi delegada a ele
  assert.equal((await api(F.comum2.token).put(`/api/agenda/compromissos/${idDelegado}`).send(corpo({ titulo: 'Editada pelo delegado', delegado_para: F.comum2.id }))).status, 200);
  assert.equal((await um('SELECT titulo FROM agenda_compromisso WHERE id = ?', [idDelegado])).titulo, 'Editada pelo delegado');

  // o admin pode mexer em qualquer uma
  assert.equal((await api().put(`/api/agenda/compromissos/${idDoComum}`).send(corpo({ titulo: 'Editada pelo admin' }))).status, 200);
  assert.equal((await api().delete(`/api/agenda/compromissos/${idDelegado}`)).status, 200);

  // inexistente e id não numérico = 404
  assert.equal((await api().put('/api/agenda/compromissos/999999').send(corpo())).status, 404);
  assert.equal((await api().put('/api/agenda/compromissos/abc').send(corpo())).status, 404);
  assert.equal((await api().delete('/api/agenda/compromissos/999999')).status, 404);
});

test('dar baixa: alterna concluído/reaberto, grava quem e quando; delegado e admin também podem; terceiro não pode', async () => {
  const id = (await api(F.comum.token).post('/api/agenda/compromissos').send(corpo({ titulo: 'Pra concluir' }))).body.dados.id;
  assert.match(msg(await api(F.comum2.token).put(`/api/agenda/compromissos/${id}/baixa`).send({})), /não tem permissão/);

  const concluir = await api(F.comum.token).put(`/api/agenda/compromissos/${id}/baixa`).send({});
  assert.equal(concluir.status, 200);
  const linha1 = await um('SELECT concluido, concluido_por FROM agenda_compromisso WHERE id = ?', [id]);
  assert.deepEqual(linha1, { concluido: 1, concluido_por: F.comum.id });

  const reabrir = await api().put(`/api/agenda/compromissos/${id}/baixa`).send({}); // admin também pode
  assert.equal(reabrir.status, 200);
  const linha2 = await um('SELECT concluido, concluido_por, concluido_em FROM agenda_compromisso WHERE id = ?', [id]);
  assert.deepEqual(linha2, { concluido: 0, concluido_por: null, concluido_em: null });

  assert.equal((await api().put('/api/agenda/compromissos/999999/baixa').send({})).status, 404);
});

test('usuários ativos (seletor "Delegar para"): só ativos, nunca o superusuário (nível 0)', async () => {
  const inativo = await criarUsuario('inativo', 2, {});
  await sql('UPDATE usuarios SET ativo = 0 WHERE id = ?', [inativo.id]);
  const lista = (await api(F.comum.token).get('/api/agenda/usuarios')).body.dados;
  assert.ok(lista.some(u => u.id === F.comum.id));
  assert.ok(!lista.some(u => u.id === inativo.id), 'inativo não aparece');
  assert.ok(!lista.some(u => Number(u.id) === 0), 'superusuário (nível 0) nunca aparece');
});

test('permissões: sem login = 401 em todas as rotas de agenda', async () => {
  const semToken = { get: p => request(app).get(p), post: p => request(app).post(p), put: p => request(app).put(p), delete: p => request(app).delete(p) };
  for (const [metodo, rota] of [
    ['get', '/api/agenda/compromissos'], ['get', '/api/agenda/usuarios'], ['post', '/api/agenda/compromissos'],
    ['put', '/api/agenda/compromissos/1'], ['delete', '/api/agenda/compromissos/1'], ['put', '/api/agenda/compromissos/1/baixa'],
  ]) {
    assert.equal((await semToken[metodo](rota).send({})).status, 401, `${metodo} ${rota}`);
  }
});

test('Google Agenda: ao criar/editar/excluir um compromisso, o convite só é enviado para quem ATIVOU a sincronização (e some do antigo dono quando o delegado muda)', async () => {
  const agendaGoogle = require('../../src/services/agendaGoogleService');
  const original = agendaGoogle.enviarConviteEvento;
  const chamadas = [];
  agendaGoogle.enviarConviteEvento = async (args) => { chamadas.push(args); };
  try {
    const comGoogle = await criarUsuario('google', 2, { google_ativo: true, google_email: 'comgoogle@example.invalid' });
    const semGoogle = await criarUsuario('semgoogle', 2, { google_ativo: false });

    // criar sem delegado (dono = o próprio criador): só dispara se o CRIADOR tem o Google ativo
    chamadas.length = 0;
    await api(semGoogle.token).post('/api/agenda/compromissos').send(corpo({ titulo: 'Sem google' }));
    await new Promise(r => setTimeout(r, 200)); // "melhor esforço" roda em 2º plano
    assert.equal(chamadas.length, 0, 'criador sem Google ativo não dispara convite');

    chamadas.length = 0;
    const idComGoogle = (await api().post('/api/agenda/compromissos').send(corpo({ titulo: 'Delegada pro Google', delegado_para: comGoogle.id }))).body.dados.id;
    await new Promise(r => setTimeout(r, 200));
    assert.equal(chamadas.length, 1);
    assert.deepEqual({ cancelar: chamadas[0].cancelar, email: chamadas[0].destinatarioEmail, resumo: chamadas[0].resumo }, { cancelar: false, email: 'comgoogle@example.invalid', resumo: 'Delegada pro Google' });

    // editar mudando o dono: cancela no antigo (comGoogle) e cria no novo (semGoogle não dispara, pois não tem Google ativo)
    chamadas.length = 0;
    await api().put(`/api/agenda/compromissos/${idComGoogle}`).send(corpo({ titulo: 'Delegada pro Google', delegado_para: semGoogle.id }));
    await new Promise(r => setTimeout(r, 200));
    assert.equal(chamadas.length, 1, 'só o cancelamento no dono antigo (o novo dono não tem Google ativo)');
    assert.equal(chamadas[0].cancelar, true);

    // excluir um compromisso de quem tem Google ativo dispara o cancelamento
    const idParaExcluir = (await api().post('/api/agenda/compromissos').send(corpo({ titulo: 'Vai excluir', delegado_para: comGoogle.id }))).body.dados.id;
    await new Promise(r => setTimeout(r, 200)); // espera o aviso da CRIAÇÃO (2º plano) terminar antes de zerar a lista
    chamadas.length = 0;
    await api().delete(`/api/agenda/compromissos/${idParaExcluir}`);
    await new Promise(r => setTimeout(r, 200));
    assert.equal(chamadas.length, 1);
    assert.equal(chamadas[0].cancelar, true);
  } finally {
    agendaGoogle.enviarConviteEvento = original;
  }
});
