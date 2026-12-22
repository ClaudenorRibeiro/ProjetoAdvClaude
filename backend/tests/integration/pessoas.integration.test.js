// Teste de servidor do módulo PESSOAS (físicas e jurídicas), contra MySQL real isolado.
// Cobre: permissões de cada rota, cadastrar/editar/buscar/listar/excluir (com os bloqueios por vínculo, sem órfãos),
// responsável legal, avisos de idade, anotações de atendimento, listas auxiliares, profissões (Controle), unificar
// cadastros duplicados, exportar para Excel, processos da pessoa, parabéns, WhatsApp/SMS/e-mail (só as validações).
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

let app;
const T = {};   // tokens
const F = {};   // ids fixos criados no começo

const token = (id, nivel, sessao) => jwt.sign({ id, nome: `Teste ${id}`, nivel, tipo: 'advogado', sessao }, process.env.JWT_SECRET, { expiresIn: '1h' });
const como = (t) => ({
  get: p => request(app).get(p).set('Authorization', `Bearer ${t}`),
  post: p => request(app).post(p).set('Authorization', `Bearer ${t}`),
  put: p => request(app).put(p).set('Authorization', `Bearer ${t}`),
  delete: p => request(app).delete(p).set('Authorization', `Bearer ${t}`),
});
const api = () => como(T.admin);          // administrador (nível 1)
const usu = () => como(T.usuario);        // usuário comum com todas as permissões de Pessoas
const binario = (res, cb) => { const p = []; res.on('data', c => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); };

async function sql(q, params = []) {
  const conn = await conectarBancoTeste();
  try { return (await conn.execute(q, params))[0]; } finally { await conn.end(); }
}
const um = async (q, p) => (await sql(q, p))[0];
const total = async (q, p) => Number((await um(q, p)).n);
const msg = (r) => String(r.body.mensagem || '');
const auditoria = (tabela, id, acao) => sql('SELECT * FROM logs_auditoria WHERE tabela = ? AND registro_id = ? AND acao = ?', [tabela, id, acao]);

let seq = 0;
const cpfDe = (n) => String(10000000000 + n);                       // 11 dígitos únicos (o servidor não valida o dígito verificador)
const cnpjDe = (n) => String(10000000000000 + n);                   // 14 dígitos únicos
const fisica = (extra = {}) => { seq += 1; return { nome: `Pessoa Teste ${seq}`, cpf: cpfDe(seq), ...extra }; };
const juridica = (extra = {}) => { seq += 1; return { razao_social: `Empresa Teste ${seq} Ltda`, cnpj: cnpjDe(seq), ...extra }; };
async function criarPF(extra = {}) {
  const r = await api().post('/api/pessoas/fisicas').send(fisica(extra));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.dados.id;
}
async function criarPJ(extra = {}) {
  const r = await api().post('/api/pessoas/juridicas').send(juridica(extra));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.dados.id;
}
// Processo de teste (cliente = parte do polo escolhido), direto no banco
let seqProc = 0;
async function novoProcesso({ autores = [], reus = [], polo = 'autor', ativo = 1 } = {}) {
  seqProc += 1;
  const pasta = (await sql('INSERT INTO tblpasta (numPasta, criado_por) VALUES (?, 1)', [7000 + seqProc])).insertId;
  const proc = (await sql(
    "INSERT INTO tblproc (pasta_id, numProc, cliente_polo, NomeTituloProc, tipo_id, status_id, ativo, criado_por) VALUES (?, ?, ?, ?, 1, 1, ?, 1)",
    [pasta, `99${String(seqProc).padStart(5, '0')}-00.2026.5.15.0001`, polo, `PROCESSO PESSOAS ${seqProc}`, ativo]
  )).insertId;
  for (const [tipo, id] of autores) await sql('INSERT INTO tbltituloprocautor (proc_id, tipo_pessoa, pessoa_id, criado_por) VALUES (?, ?, ?, 1)', [proc, tipo, id]);
  for (const [tipo, id] of reus) await sql('INSERT INTO tbltituloprocreu (proc_id, tipo_pessoa, pessoa_id, criado_por) VALUES (?, ?, ?, 1)', [proc, tipo, id]);
  return proc;
}

test.before(async () => {
  await recriarBancoTeste();
  app = criarApp();
  T.admin = token(1, 1, 'sessao-admin');
  T.usuario = token(2, 2, 'sessao-usuario');
  T.semPermissao = token(3, 2, 'sessao-sem-permissao');
  // usuário 4: só pode VISUALIZAR Pessoas
  await sql("INSERT INTO usuarios (id, nome, login, senha_hash, email, tipo, nivel, ativo, ver_todos_processos, sessao_atual, notif_email, google_agenda_ativo) VALUES (4, 'Só Visualiza', 'sovisualiza', 'x', 'sovisualiza@example.invalid', 'advogado', 2, 1, 0, 'sessao-so-visualiza', 0, 0)");
  await sql("INSERT INTO permissoes (usuario_id, modulo, submodulo, acao, permitido) VALUES (4, 'pessoas', NULL, 'visualizar', 1)");
  T.soVisualiza = token(4, 2, 'sessao-so-visualiza');
  F.advogado = (await sql("INSERT INTO profissao (nome) VALUES ('Advogado')")).insertId;
  F.perito = (await sql("INSERT INTO profissao (nome) VALUES ('Perícia Médica')")).insertId;
  F.parentesco = (await sql("INSERT INTO parentesco (nome) VALUES ('Mãe')")).insertId;
});
test.after(async () => pool.end());

// ------------------------------------------------------------------ permissões
test('sem login: TODAS as rotas de Pessoas respondem 401', async () => {
  const rotas = [
    ['get', '/api/pessoas/fisicas'], ['get', '/api/pessoas/fisicas/1'], ['get', '/api/pessoas/fisicas/exportar'], ['get', '/api/pessoas/fisicas/cpf/12345678901'],
    ['post', '/api/pessoas/fisicas'], ['put', '/api/pessoas/fisicas/1'], ['delete', '/api/pessoas/fisicas/1'], ['post', '/api/pessoas/fisicas/unificar'],
    ['get', '/api/pessoas/juridicas'], ['get', '/api/pessoas/juridicas/1'], ['get', '/api/pessoas/juridicas/exportar'],
    ['post', '/api/pessoas/juridicas'], ['put', '/api/pessoas/juridicas/1'], ['delete', '/api/pessoas/juridicas/1'], ['post', '/api/pessoas/juridicas/unificar'],
    ['post', '/api/pessoas/fisicas/1/historico'], ['post', '/api/pessoas/juridicas/1/historico'], ['put', '/api/pessoas/historico/1'], ['delete', '/api/pessoas/historico/1'],
    ['get', '/api/pessoas/auxiliares'], ['post', '/api/pessoas/auxiliares/generos'], ['get', '/api/pessoas/fisicas/1/processos'],
    ['get', '/api/pessoas/aniversariantes'], ['get', '/api/pessoas/aniversariantes-periodo'], ['get', '/api/pessoas/1/parabens'], ['post', '/api/pessoas/1/parabens'],
    ['post', '/api/pessoas/enviar-email'], ['post', '/api/pessoas/registrar-zap'], ['get', '/api/pessoas/sms-ativo'], ['post', '/api/pessoas/enviar-sms'],
    ['get', '/api/controle/auxiliares/profissoes'], ['get', '/api/controle/auxiliares/profissoes/1/pessoas'], ['post', '/api/controle/auxiliares/profissoes'],
    ['put', '/api/controle/auxiliares/profissoes/1'], ['delete', '/api/controle/auxiliares/profissoes/1'],
  ];
  for (const [metodo, caminho] of rotas) {
    const r = await request(app)[metodo](caminho).send({});
    assert.equal(r.status, 401, `${metodo.toUpperCase()} ${caminho} → ${r.status}`);
  }
});

test('permissões: sem nenhuma permissão = 403; só visualizar lê mas não grava; áreas de administrador recusam usuário comum', async () => {
  const pf = await criarPF(); const pj = await criarPJ();
  const exigem = [   // [método, caminho] que exigem alguma permissão de Pessoas (ou do módulo citado)
    ['get', '/api/pessoas/fisicas'], ['get', `/api/pessoas/fisicas/${pf}`], ['get', '/api/pessoas/fisicas/exportar'], ['get', '/api/pessoas/fisicas/cpf/12345678901'],
    ['post', '/api/pessoas/fisicas'], ['put', `/api/pessoas/fisicas/${pf}`], ['delete', `/api/pessoas/fisicas/${pf}`],
    ['get', '/api/pessoas/juridicas'], ['get', `/api/pessoas/juridicas/${pj}`], ['get', '/api/pessoas/juridicas/exportar'],
    ['post', '/api/pessoas/juridicas'], ['put', `/api/pessoas/juridicas/${pj}`], ['delete', `/api/pessoas/juridicas/${pj}`],
    ['post', `/api/pessoas/fisicas/${pf}/historico`], ['post', `/api/pessoas/juridicas/${pj}/historico`], ['put', '/api/pessoas/historico/1'], ['delete', '/api/pessoas/historico/1'],
    ['post', '/api/pessoas/auxiliares/generos'], ['get', `/api/pessoas/fisicas/${pf}/processos`], ['get', `/api/pessoas/${pf}/parabens`], ['post', `/api/pessoas/${pf}/parabens`],
    ['post', '/api/pessoas/enviar-email'], ['post', '/api/pessoas/registrar-zap'],
  ];
  for (const [metodo, caminho] of exigem) {
    const r = await como(T.semPermissao)[metodo](caminho).send({});
    assert.equal(r.status, 403, `sem permissão: ${metodo.toUpperCase()} ${caminho} → ${r.status}`);
  }
  // só visualizar: leitura passa, escrita é 403 (e nada muda)
  const antes = await total('SELECT COUNT(*) AS n FROM pessoas_fisicas');
  for (const caminho of ['/api/pessoas/fisicas', `/api/pessoas/fisicas/${pf}`, '/api/pessoas/juridicas', `/api/pessoas/juridicas/${pj}`, `/api/pessoas/fisicas/${pf}/processos`, '/api/pessoas/fisicas/cpf/12345678901']) {
    const r = await como(T.soVisualiza).get(caminho);
    assert.equal(r.status, 200, `só visualiza: GET ${caminho} → ${r.status}`);
  }
  for (const [metodo, caminho] of [['post', '/api/pessoas/fisicas'], ['put', `/api/pessoas/fisicas/${pf}`], ['delete', `/api/pessoas/fisicas/${pf}`], ['post', '/api/pessoas/juridicas'],
    ['post', `/api/pessoas/fisicas/${pf}/historico`], ['post', '/api/pessoas/auxiliares/generos']]) {
    const r = await como(T.soVisualiza)[metodo](caminho).send(fisica());
    assert.equal(r.status, 403, `só visualiza: ${metodo.toUpperCase()} ${caminho} → ${r.status}`);
  }
  assert.equal(await total('SELECT COUNT(*) AS n FROM pessoas_fisicas'), antes);
  // administrador: unificar e profissões (Controle) recusam usuário comum, mesmo com todas as permissões de Pessoas
  for (const [metodo, caminho] of [['post', '/api/pessoas/fisicas/unificar'], ['post', '/api/pessoas/juridicas/unificar'], ['get', '/api/controle/auxiliares/profissoes'],
    ['get', '/api/controle/auxiliares/profissoes/1/pessoas'], ['post', '/api/controle/auxiliares/profissoes'], ['put', '/api/controle/auxiliares/profissoes/1'], ['delete', '/api/controle/auxiliares/profissoes/1']]) {
    const r = await usu()[metodo](caminho).send({});
    assert.equal(r.status, 403, `usuário comum: ${metodo.toUpperCase()} ${caminho} → ${r.status}`);
  }
  // abertas a qualquer usuário logado
  assert.equal((await como(T.semPermissao).get('/api/pessoas/auxiliares')).status, 200);
  assert.equal((await como(T.semPermissao).get('/api/pessoas/sms-ativo')).status, 200);
  // aniversariantes pedem "relatórios > visualizar"; SMS pede "sms > cadastrar" (o usuário de teste não tem)
  assert.equal((await como(T.semPermissao).get('/api/pessoas/aniversariantes')).status, 403);
  assert.equal((await como(T.semPermissao).get('/api/pessoas/aniversariantes-periodo?data_de=2026-01-01&data_ate=2026-01-31')).status, 403);
  assert.equal((await usu().post('/api/pessoas/enviar-sms').send({ numero: '19999990000', mensagem: 'oi' })).status, 403);
});

// ------------------------------------------------------------------ pessoa física: criar
test('física — criar: grava tudo (CPF só dígitos, nome aparado, telefones e e-mails sem repetir, avisos de idade) e registra a auditoria', async () => {
  const r = await api().post('/api/pessoas/fisicas').send({
    nome: '  Maria da Silva  ', cpf: '529.982.247-25', rg: '12.345.678-9', rg_orgao: 'SSP', pis: '123.45678.90-1', ctps_numero: '123456', ctps_serie: '0001',
    data_nascimento: '1990-05-17', profissao_id: F.advogado, nome_pai: 'José da Silva', nome_mae: 'Ana da Silva',
    cep: '13010-000', logradouro: 'Rua Direita', numero: '100', complemento: 'Sala 2', bairro: 'Centro', cidade: 'Campinas', estado: 'SP', observacoes: 'Cliente antiga',
    telefones: [{ numero: '(19) 99999-0000', principal: true }, { numero: '19999990000' }, { numero: '(19) 3333-4444', tipo: 'comercial' }],
    emails: [{ email: ' MARIA@Exemplo.com ', principal: true }, { email: 'maria@exemplo.com' }, { email: 'outro@exemplo.com' }],
    avisos_idade: [{ idade: 18 }, 60],
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const id = r.body.dados.id;
  const linha = await um('SELECT * FROM pessoas_fisicas WHERE id = ?', [id]);
  assert.equal(linha.nome, 'Maria da Silva'); assert.equal(linha.cpf, '52998224725'); assert.equal(linha.criado_por, 1);
  assert.equal(linha.cidade, 'Campinas'); assert.equal(linha.estado, 'SP'); assert.equal(String(linha.data_nascimento).slice(0, 10), '1990-05-17');
  const tels = await sql('SELECT numero, tipo, principal FROM telefones_pf WHERE pessoa_id = ? ORDER BY id', [id]);
  assert.deepEqual(tels.map(t => [t.numero, t.tipo, Number(t.principal)]), [['(19) 99999-0000', 'celular', 1], ['(19) 3333-4444', 'comercial', 0]]);   // o repetido (mesmos dígitos) saiu; tipo padrão = celular
  const mails = await sql('SELECT email, principal FROM emails_pf WHERE pessoa_id = ? ORDER BY id', [id]);
  assert.deepEqual(mails.map(e => [e.email, Number(e.principal)]), [['maria@exemplo.com', 1], ['outro@exemplo.com', 0]]);          // minúsculas, sem repetir
  assert.deepEqual((await sql('SELECT idade FROM pessoas_avisos_idade WHERE pessoa_id = ? ORDER BY idade', [id])).map(a => a.idade), [18, 60]);
  assert.equal((await auditoria('pessoas_fisicas', id, 'criar')).length, 1);
  // o que a ficha mostra (GET) é o que foi gravado
  const ficha = (await api().get(`/api/pessoas/fisicas/${id}`)).body.dados;
  assert.equal(ficha.nome, 'Maria da Silva'); assert.equal(ficha.profissao_nome, 'Advogado');
  assert.equal(ficha.telefones.length, 2); assert.equal(ficha.emails.length, 2); assert.equal(ficha.avisos_idade.length, 2);
  for (const campo of ['historico', 'representados', 'contas_bancarias']) assert.deepEqual(ficha[campo], [], campo);
  assert.equal(ficha.pendencias_documento_abertas, 0);
});

test('física — criar: nome obrigatório, CPF repetido, avisos de idade inválidos e conta bancária sem banco são recusados, sem gravar nada', async () => {
  const antes = await total('SELECT COUNT(*) AS n FROM pessoas_fisicas');
  const recusa = async (corpo, regex, status = 400) => {
    const r = await api().post('/api/pessoas/fisicas').send(corpo);
    assert.equal(r.status, status, `${JSON.stringify(corpo).slice(0, 120)} → ${r.status} ${JSON.stringify(r.body)}`);
    assert.match(msg(r), regex);
  };
  await recusa({}, /O nome é obrigatório/);
  await recusa({ nome: '' }, /O nome é obrigatório/);
  const existente = await criarPF({ cpf: '529.982.247-26' });
  await recusa(fisica({ cpf: '52998224726' }), /CPF já cadastrado/);
  await recusa(fisica({ cpf: '529.982.247-26' }), /CPF já cadastrado/);          // mesmo CPF, com pontuação
  await recusa(fisica({ avisos_idade: [-1] }), /Idade de aviso inválida/);
  await recusa(fisica({ avisos_idade: [121] }), /Idade de aviso inválida/);
  await recusa(fisica({ avisos_idade: ['x'] }), /Idade de aviso inválida/);
  await recusa(fisica({ avisos_idade: [18, 18] }), /A idade 18 está repetida/);
  await recusa(fisica({ contasBancarias: [{ agencia: '1234', numero: '5678' }] }), /Escolha a instituição financeira/, 422);
  assert.equal(await total('SELECT COUNT(*) AS n FROM pessoas_fisicas'), antes + 1);                // só a "existente" foi criada
  assert.ok(existente);
});

test('física — responsável legal: parentesco obrigatório, não pode ser a própria pessoa, nem inativo, nem alguém que já é representado; quem representa não é representado', async () => {
  const resp = await criarPF({ nome: 'Responsável Legal', cpf: '' });
  const inativa = (await sql("INSERT INTO pessoas_fisicas (nome, cpf, ativo) VALUES ('Responsável Inativa', ?, 0)", [cpfDe(900001)])).insertId;
  const recusa = async (corpo, regex) => {
    const r = await api().post('/api/pessoas/fisicas').send(fisica(corpo));
    assert.equal(r.status, 400, JSON.stringify(corpo)); assert.match(msg(r), regex, JSON.stringify(corpo));
  };
  await recusa({ responsavel_id: resp }, /Informe o parentesco do responsável legal/);
  await recusa({ responsavel_id: 999999, parentesco_id: F.parentesco }, /Responsável legal não encontrado/);
  await recusa({ responsavel_id: inativa, parentesco_id: F.parentesco }, /está inativo/);
  await recusa({ responsavel_id: resp, parentesco_id: 999999 }, /Parentesco do responsável legal inválido/);
  // válido
  const menor = await criarPF({ nome: 'Menor Representado', responsavel_id: resp, parentesco_id: F.parentesco });
  const fichaMenor = (await api().get(`/api/pessoas/fisicas/${menor}`)).body.dados;
  assert.equal(fichaMenor.responsavel_nome, 'Responsável Legal'); assert.equal(fichaMenor.parentesco_nome, 'Mãe');
  assert.deepEqual((await api().get(`/api/pessoas/fisicas/${resp}`)).body.dados.representados.map(x => x.nome), ['Menor Representado']);
  // quem já é representado não pode ser responsável de outro (corta corrente e ciclo)
  await recusa({ responsavel_id: menor, parentesco_id: F.parentesco }, /é representado\(a\) por outra pessoa/);
  // edição: por ela mesma / quem representa alguém não pode passar a ser representado
  const porSiMesma = await api().put(`/api/pessoas/fisicas/${menor}`).send({ nome: 'Menor Representado', responsavel_id: menor, parentesco_id: F.parentesco });
  assert.equal(porSiMesma.status, 400); assert.match(msg(porSiMesma), /por ela mesma/);
  const outraResp = await criarPF({ cpf: '' });
  const inverso = await api().put(`/api/pessoas/fisicas/${resp}`).send({ nome: 'Responsável Legal', responsavel_id: outraResp, parentesco_id: F.parentesco });
  assert.equal(inverso.status, 400); assert.match(msg(inverso), /é responsável legal de outra\(s\)/);
  // quem representa alguém não pode ser excluído, nem unificado
  const exclusao = await api().delete(`/api/pessoas/fisicas/${resp}`);
  assert.equal(exclusao.status, 400); assert.match(msg(exclusao), /1 pessoa\(s\) que representa como responsável legal/);
  const unif = await api().post('/api/pessoas/fisicas/unificar').send({ principal_id: resp, duplicados_ids: [outraResp] });
  assert.equal(unif.status, 400); assert.match(msg(unif), /responsável legal/);
  assert.equal(await total('SELECT COUNT(*) AS n FROM pessoas_fisicas WHERE id IN (?, ?)', [resp, outraResp]), 2);
});

// ------------------------------------------------------------------ pessoa física: editar / buscar
test('física — editar: regrava telefones e e-mails, guarda a auditoria, aceita data com horário, não mexe nos avisos se a lista não vier e mantém o "já avisei"', async () => {
  const id = await criarPF({ nome: 'Para Editar', telefones: [{ numero: '19911110000' }], emails: [{ email: 'antes@x.com' }], avisos_idade: [18, 21] });
  await sql('UPDATE pessoas_avisos_idade SET avisado_em = NOW() WHERE pessoa_id = ? AND idade = 18', [id]);
  await sql("INSERT INTO historico_atendimento (tipo_pessoa, pessoa_id, descricao, usuario_id) VALUES ('fisica', ?, 'anotação que deve continuar', 1)", [id]);
  const r = await api().put(`/api/pessoas/fisicas/${id}`).send({
    nome: '  Editada  ', cpf: '', data_nascimento: '1972-03-27T03:00:00.000Z', cidade: 'Valinhos',
    telefones: [{ numero: '19922220000', principal: true }], emails: [{ email: 'DEPOIS@x.com' }],
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const linha = await um('SELECT * FROM pessoas_fisicas WHERE id = ?', [id]);
  assert.equal(linha.nome, 'Editada'); assert.equal(linha.cpf, null); assert.equal(String(linha.data_nascimento).slice(0, 10), '1972-03-27'); assert.equal(linha.alterado_por, 1);
  assert.deepEqual((await sql('SELECT numero FROM telefones_pf WHERE pessoa_id = ?', [id])).map(t => t.numero), ['19922220000']);
  assert.deepEqual((await sql('SELECT email FROM emails_pf WHERE pessoa_id = ?', [id])).map(t => t.email), ['depois@x.com']);
  assert.equal(await total('SELECT COUNT(*) AS n FROM pessoas_avisos_idade WHERE pessoa_id = ?', [id]), 2);          // avisos_idade não veio: não mexe
  assert.equal(await total('SELECT COUNT(*) AS n FROM historico_atendimento WHERE pessoa_id = ?', [id]), 1);         // anotações intactas
  assert.equal((await auditoria('pessoas_fisicas', id, 'editar')).length, 1);
  // avisos: quem continua na lista mantém o "já avisei"; quem saiu é removido; quem entrou é criado
  const r2 = await api().put(`/api/pessoas/fisicas/${id}`).send({ nome: 'Editada', avisos_idade: [18, 30] });
  assert.equal(r2.status, 200);
  const avisos = await sql('SELECT idade, avisado_em FROM pessoas_avisos_idade WHERE pessoa_id = ? ORDER BY idade', [id]);
  assert.deepEqual(avisos.map(a => a.idade), [18, 30]);
  assert.ok(avisos[0].avisado_em, 'o aviso dos 18 anos perdeu o "já avisei"'); assert.equal(avisos[1].avisado_em, null);
  // lista vazia apaga todos
  assert.equal((await api().put(`/api/pessoas/fisicas/${id}`).send({ nome: 'Editada', avisos_idade: [] })).status, 200);
  assert.equal(await total('SELECT COUNT(*) AS n FROM pessoas_avisos_idade WHERE pessoa_id = ?', [id]), 0);
});

test('física — editar: pessoa inexistente = 404; CPF de outra pessoa é recusado; avisos inválidos são recusados e nada muda', async () => {
  const a = await criarPF({ nome: 'Dona do CPF' }); const b = await criarPF({ nome: 'Outra Pessoa' });
  const cpfA = (await um('SELECT cpf FROM pessoas_fisicas WHERE id = ?', [a])).cpf;
  assert.equal((await api().put('/api/pessoas/fisicas/999999').send({ nome: 'x' })).status, 404);
  assert.equal((await api().put('/api/pessoas/fisicas/abc').send({ nome: 'x' })).status, 404);
  const dup = await api().put(`/api/pessoas/fisicas/${b}`).send({ nome: 'Outra Pessoa', cpf: cpfA });
  assert.equal(dup.status, 400); assert.match(msg(dup), /Este CPF já está cadastrado em outra pessoa/);
  assert.equal((await um('SELECT nome FROM pessoas_fisicas WHERE id = ?', [b])).nome, 'Outra Pessoa');
  const aviso = await api().put(`/api/pessoas/fisicas/${b}`).send({ nome: 'Mudou?', avisos_idade: [200] });
  assert.equal(aviso.status, 400);
  assert.equal((await um('SELECT nome FROM pessoas_fisicas WHERE id = ?', [b])).nome, 'Outra Pessoa');
  // o próprio CPF pode ser regravado
  assert.equal((await api().put(`/api/pessoas/fisicas/${a}`).send({ nome: 'Dona do CPF', cpf: cpfA })).status, 200);
});

test('física — buscar uma: devolve contatos, anotações, representados e avisos; inexistente e id que não é número = 404; CPF por /cpf/:cpf', async () => {
  const id = await criarPF({ nome: 'Ficha Completa', telefones: [{ numero: '19900001111', principal: true }], emails: [{ email: 'ficha@x.com' }] });
  await sql("INSERT INTO historico_atendimento (tipo_pessoa, pessoa_id, descricao, usuario_id) VALUES ('fisica', ?, 'ligou', 1)", [id]);
  const ficha = (await api().get(`/api/pessoas/fisicas/${id}`)).body.dados;
  assert.equal(ficha.id, id); assert.equal(ficha.historico.length, 1); assert.equal(ficha.historico[0].usuario_nome, 'Administrador de Testes');
  assert.equal(ficha.telefones[0].numero, '19900001111'); assert.equal(ficha.emails[0].email, 'ficha@x.com');
  for (const ruim of ['999999', 'abc', '-1']) assert.equal((await api().get(`/api/pessoas/fisicas/${ruim}`)).status, 404, ruim);
  // CPF
  const cpf = ficha.cpf;
  const achou = (await api().get(`/api/pessoas/fisicas/cpf/${cpf}`)).body.dados;
  assert.equal(achou.existe, true); assert.equal(achou.pessoa.id, id);
  assert.equal((await api().get(`/api/pessoas/fisicas/cpf/${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`)).body.dados.existe, true);   // com pontuação
  assert.equal((await api().get('/api/pessoas/fisicas/cpf/00000000000')).body.dados.existe, false);
  for (const ruim of ['123', 'abc', '1234567890123']) assert.equal((await api().get(`/api/pessoas/fisicas/cpf/${ruim}`)).status, 400, ruim);
  await sql('UPDATE pessoas_fisicas SET ativo = 0 WHERE id = ?', [id]);
  assert.equal((await api().get(`/api/pessoas/fisicas/cpf/${cpf}`)).body.dados.existe, false);     // inativa não conta
});

// ------------------------------------------------------------------ pessoa física: listar
test('física — listar: busca por nome, CPF, RG e telefone; só ativos; ordem pelo nome; modo "escolher pessoa" busca só nome e CPF e põe quem COMEÇA pelo termo primeiro', async () => {
  const prefixo = `Zeta${Date.now() % 100000}`;
  const a = await criarPF({ nome: `Ana ${prefixo} Maria`, rg: 'RGWXYZ' });
  const b = await criarPF({ nome: `${prefixo} Beatriz`, telefones: [{ numero: '(19) 98877-6655' }] });
  const c = await criarPF({ nome: `Carlos ${prefixo}`, logradouro: `Rua ${prefixo} Maria` });
  const d = (await sql("INSERT INTO pessoas_fisicas (nome, cpf, ativo) VALUES (?, ?, 0)", [`Inativa ${prefixo}`, cpfDe(910001)])).insertId;
  const nomes = async (qs) => (await api().get(`/api/pessoas/fisicas?${qs}`)).body.dados.registros.map(r => r.nome);
  assert.deepEqual(await nomes(`busca=${prefixo}`), [`Ana ${prefixo} Maria`, `Carlos ${prefixo}`, `${prefixo} Beatriz`]);   // sem a inativa, ordem alfabética
  assert.deepEqual(await nomes(`busca=${prefixo.toLowerCase()}`), [`Ana ${prefixo} Maria`, `Carlos ${prefixo}`, `${prefixo} Beatriz`]);   // sem diferenciar maiúscula
  assert.deepEqual(await nomes('busca=RGWXYZ'), [`Ana ${prefixo} Maria`]);
  assert.deepEqual(await nomes('busca=98877-6655'), [`${prefixo} Beatriz`]);
  const cpfB = (await um('SELECT cpf FROM pessoas_fisicas WHERE id = ?', [b])).cpf;
  assert.deepEqual(await nomes(`busca=${cpfB}`), [`${prefixo} Beatriz`]);
  assert.deepEqual(await nomes('busca=NinguemComEsseNome'), []);
  // escolher pessoa: não acha pelo endereço, e quem começa pelo termo vem primeiro
  assert.deepEqual(await nomes(`busca=Rua%20${prefixo}`), [`Carlos ${prefixo}`]);                 // na tela de Pessoas acha pelo endereço
  assert.deepEqual(await nomes(`busca=Rua%20${prefixo}&selecao=1`), []);                         // no "escolher pessoa" não
  assert.deepEqual(await nomes(`busca=${prefixo}&selecao=1`), [`${prefixo} Beatriz`, `Ana ${prefixo} Maria`, `Carlos ${prefixo}`]);   // quem começa pelo termo primeiro; depois, alfabética
  assert.ok(a && c && d);
});

test('física — somente_peritos: casa profissão que CONTÉM "perit"/"peric" em qualquer parte (não só começando com "Perícia")', async () => {
  const marca = `Perit${Date.now() % 100000}`;
  const profPericia = (await sql("INSERT INTO profissao (nome) VALUES (?)", [`Perícia Contábil ${marca}`])).insertId;
  const profPerito = (await sql("INSERT INTO profissao (nome) VALUES (?)", [`Perito Judicial ${marca}`])).insertId;
  const profMedicoPerito = (await sql("INSERT INTO profissao (nome) VALUES (?)", [`Médico Perito ${marca}`])).insertId;
  const profOutra = (await sql("INSERT INTO profissao (nome) VALUES (?)", [`Contador ${marca}`])).insertId;
  await criarPF({ nome: `${marca} Pericia`, profissao_id: profPericia });
  await criarPF({ nome: `${marca} Perito`, profissao_id: profPerito });
  await criarPF({ nome: `${marca} MedicoPerito`, profissao_id: profMedicoPerito });
  await criarPF({ nome: `${marca} Outra`, profissao_id: profOutra });
  const nomes = (await api().get(`/api/pessoas/fisicas?busca=${marca}&somente_peritos=1`)).body.dados.registros.map(r => r.nome);
  assert.deepEqual(nomes.sort(), [`${marca} MedicoPerito`, `${marca} Perito`, `${marca} Pericia`].sort());
});

test('física — listar: paginação, "qtde_proc", etiqueta do escritório, advogados e peritos', async () => {
  const marca = `Pag${Date.now() % 100000}`;
  const ids = [];
  for (let i = 1; i <= 5; i += 1) ids.push(await criarPF({ nome: `${marca} ${String(i).padStart(2, '0')}`, profissao_id: i === 1 ? F.advogado : (i === 2 ? F.perito : null) }));
  const p1 = (await api().get(`/api/pessoas/fisicas?busca=${marca}&limite=2&pagina=1`)).body.dados;
  assert.equal(p1.total, 5); assert.deepEqual(p1.registros.map(r => r.nome), [`${marca} 01`, `${marca} 02`]);
  const p3 = (await api().get(`/api/pessoas/fisicas?busca=${marca}&limite=2&pagina=3`)).body.dados;
  assert.deepEqual(p3.registros.map(r => r.nome), [`${marca} 05`]);
  assert.equal((await api().get(`/api/pessoas/fisicas?busca=${marca}&limite=500`)).body.dados.registros.length, 5);   // teto de 100 não corta 5
  assert.deepEqual((await api().get(`/api/pessoas/fisicas?busca=${marca}&somente_advogados=1`)).body.dados.registros.map(r => r.nome), [`${marca} 01`]);
  assert.deepEqual((await api().get(`/api/pessoas/fisicas?busca=${marca}&somente_peritos=1`)).body.dados.registros.map(r => r.nome), [`${marca} 02`]);
  // quantidade de processos (autor + réu do mesmo processo conta 1; processos diferentes somam)
  await novoProcesso({ autores: [['fisica', ids[2]]], reus: [['fisica', ids[2]]] });
  await novoProcesso({ autores: [['fisica', ids[2]]] });
  const linha = (await api().get(`/api/pessoas/fisicas?busca=${marca}%2003`)).body.dados.registros[0];
  assert.equal(Number(linha.qtde_proc), 2);
  // etiqueta do escritório
  await sql('INSERT INTO pessoas_fisicas_etiquetas_escritorio (pessoa_id, slot, marcado_por) VALUES (?, 3, 1)', [ids[3]]);
  const etq = (await api().get(`/api/pessoas/fisicas?busca=${marca}&etiquetaEscritorio=3`)).body.dados.registros;
  assert.deepEqual(etq.map(r => r.nome), [`${marca} 04`]); assert.equal(Number(etq[0].etiqueta_escritorio), 3);
  assert.equal((await api().get(`/api/pessoas/fisicas?busca=${marca}&etiquetaEscritorio=9`)).body.dados.total, 5);     // fora de 1..5 = ignora
});

test('física — cabeçalho clicável (ordenar=nome/qtde_proc): ordena crescente e decrescente; campo/direção inválidos mantêm a ordem alfabética padrão', async () => {
  const marca = `Ord${Date.now() % 100000}`;
  const a = await criarPF({ nome: `${marca} Antonio` });
  const b = await criarPF({ nome: `${marca} Bruno` });
  const c = await criarPF({ nome: `${marca} Carlos` });
  await novoProcesso({ autores: [['fisica', c]] });   // só o Carlos tem processo
  const nomes = async (qs) => (await api().get(`/api/pessoas/fisicas?busca=${marca}&${qs}`)).body.dados.registros.map(r => r.nome);
  assert.deepEqual(await nomes('ordenar=nome&direcao=ASC'), [`${marca} Antonio`, `${marca} Bruno`, `${marca} Carlos`]);
  assert.deepEqual(await nomes('ordenar=nome&direcao=DESC'), [`${marca} Carlos`, `${marca} Bruno`, `${marca} Antonio`]);
  assert.deepEqual(await nomes('ordenar=qtde_proc&direcao=ASC').then(n => n.at(-1)), `${marca} Carlos`);
  assert.deepEqual(await nomes('ordenar=qtde_proc&direcao=DESC').then(n => n[0]), `${marca} Carlos`);
  // campo fora do mapa, ou direção que não é ASC/DESC: cai no padrão (alfabética)
  assert.deepEqual(await nomes('ordenar=coisa_inventada&direcao=ASC'), [`${marca} Antonio`, `${marca} Bruno`, `${marca} Carlos`]);
  assert.deepEqual(await nomes('ordenar=nome&direcao=lixo'), [`${marca} Antonio`, `${marca} Bruno`, `${marca} Carlos`]);
  assert.ok(a);
});

// ------------------------------------------------------------------ pessoa física: excluir
test('física — excluir: sem vínculo apaga junto telefones e e-mails (sem órfão) e deixa a auditoria; inexistente e id texto = 404', async () => {
  const id = await criarPF({ telefones: [{ numero: '19900002222' }], emails: [{ email: 'apagar@x.com' }], avisos_idade: [18] });
  assert.equal((await api().delete(`/api/pessoas/fisicas/${id}`)).status, 200);
  assert.equal(await total('SELECT COUNT(*) AS n FROM pessoas_fisicas WHERE id = ?', [id]), 0);
  for (const tabela of ['telefones_pf', 'emails_pf', 'pessoas_avisos_idade']) assert.equal(await total(`SELECT COUNT(*) AS n FROM ${tabela} WHERE pessoa_id = ?`, [id]), 0, tabela);
  assert.equal((await auditoria('pessoas_fisicas', id, 'excluir')).length, 1);
  assert.equal((await api().delete(`/api/pessoas/fisicas/${id}`)).status, 404);                 // já apagada
  assert.equal((await api().delete('/api/pessoas/fisicas/abc')).status, 404);
  const inativa = (await sql("INSERT INTO pessoas_fisicas (nome, cpf, ativo) VALUES ('Inativa p/ excluir', ?, 0)", [cpfDe(910002)])).insertId;
  assert.equal((await api().delete(`/api/pessoas/fisicas/${inativa}`)).status, 404);            // a regra só enxerga ativas
});

test('física — excluir: qualquer vínculo BLOQUEIA com o motivo e nada é apagado (processo, histórico, comunicação, perito do processo e pendência de documentos)', async () => {
  const bloqueia = async (id, regex, rotulo) => {
    const r = await api().delete(`/api/pessoas/fisicas/${id}`);
    assert.equal(r.status, 400, `${rotulo} → ${r.status}`); assert.match(msg(r), regex, rotulo);
    assert.equal(await total('SELECT COUNT(*) AS n FROM pessoas_fisicas WHERE id = ?', [id]), 1, `${rotulo}: a pessoa sumiu`);
  };
  const autor = await criarPF(); await novoProcesso({ autores: [['fisica', autor]] });
  await bloqueia(autor, /1 processo\(s\) como autor/, 'autor');
  const reu = await criarPF(); await novoProcesso({ reus: [['fisica', reu]] });
  await bloqueia(reu, /1 processo\(s\) como réu/, 'réu');
  const comHist = await criarPF(); await sql("INSERT INTO historico_atendimento (tipo_pessoa, pessoa_id, descricao, usuario_id) VALUES ('fisica', ?, 'x', 1)", [comHist]);
  await bloqueia(comHist, /1 registro\(s\) de histórico/, 'histórico');
  const comLog = await criarPF(); await sql("INSERT INTO log_comunicacoes (canal, destinatario, pessoa_id, tipo_pessoa, usuario_id) VALUES ('email', 'a@b.c', ?, 'fisica', 1)", [comLog]);
  await bloqueia(comLog, /1 comunicação\(ões\)/, 'comunicação');
  const perito = await criarPF(); const proc = await novoProcesso();
  await sql("INSERT INTO processo_perito (proc_id, tipo_pessoa, pessoa_id, criado_por) VALUES (?, 'fisica', ?, 1)", [proc, perito]);
  await bloqueia(perito, /1 perícia\(s\) como perito/, 'perito do processo');
  const pendencia = await criarPF();
  await sql("INSERT INTO pendencia_documento (tipo_pessoa, pessoa_id, status, criado_por) VALUES ('fisica', ?, 'aberta', 1)", [pendencia]);
  await bloqueia(pendencia, /1 pendência\(s\) de documentos/, 'pendência de documentos');
});

// ------------------------------------------------------------------ pessoa jurídica
test('jurídica — criar: grava tudo (CNPJ só dígitos, razão aparada, "recuperação judicial", telefones e e-mails sem repetir) e registra a auditoria', async () => {
  const r = await api().post('/api/pessoas/juridicas').send({
    razao_social: '  Empresa Completa Ltda  ', nome_fantasia: 'Completa', cnpj: '11.222.333/0001-81', inscricao_estadual: '123456', em_recuperacao_judicial: true,
    cep: '13010-000', logradouro: 'Av. Brasil', numero: '10', bairro: 'Centro', cidade: 'Campinas', estado: 'SP', observacoes: 'obs',
    telefones: [{ numero: '(19) 3333-0000', principal: true }, { numero: '1933330000' }, { numero: '19999990000', tipo: 'celular do sócio' }],
    emails: [{ email: 'CONTATO@empresa.com', principal: true }, { email: 'contato@empresa.com' }],
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const id = r.body.dados.id;
  const linha = await um('SELECT * FROM pessoas_juridicas WHERE id = ?', [id]);
  assert.equal(linha.razao_social, 'Empresa Completa Ltda'); assert.equal(linha.cnpj, '11222333000181'); assert.equal(Number(linha.em_recuperacao_judicial), 1); assert.equal(linha.criado_por, 1);
  assert.deepEqual((await sql('SELECT numero, tipo FROM telefones_pj WHERE pessoa_id = ? ORDER BY id', [id])).map(t => [t.numero, t.tipo]), [['(19) 3333-0000', 'comercial'], ['19999990000', 'celular do sócio']]);
  assert.deepEqual((await sql('SELECT email FROM emails_pj WHERE pessoa_id = ?', [id])).map(e => e.email), ['contato@empresa.com']);
  assert.equal((await auditoria('pessoas_juridicas', id, 'criar')).length, 1);
  const ficha = (await api().get(`/api/pessoas/juridicas/${id}`)).body.dados;
  assert.equal(ficha.razao_social, 'Empresa Completa Ltda'); assert.equal(ficha.telefones.length, 2); assert.deepEqual(ficha.historico, []); assert.deepEqual(ficha.contas_bancarias, []);
  assert.equal((await api().get('/api/pessoas/juridicas/999999')).status, 404);
  assert.equal((await api().get('/api/pessoas/juridicas/abc')).status, 404);
});

test('jurídica — criar e editar: razão social obrigatória, CNPJ repetido recusado, inexistente = 404, regrava telefones e e-mails e guarda a auditoria', async () => {
  const antes = await total('SELECT COUNT(*) AS n FROM pessoas_juridicas');
  for (const corpo of [{}, { razao_social: '' }]) {
    const r = await api().post('/api/pessoas/juridicas').send(corpo);
    assert.equal(r.status, 400); assert.match(msg(r), /A razão social é obrigatória/);
  }
  const a = await criarPJ({ cnpj: '11.222.333/0001-99' });
  const dup = await api().post('/api/pessoas/juridicas').send(juridica({ cnpj: '11222333000199' }));
  assert.equal(dup.status, 400); assert.match(msg(dup), /CNPJ já cadastrado/);
  assert.equal(await total('SELECT COUNT(*) AS n FROM pessoas_juridicas'), antes + 1);
  const b = await criarPJ({ telefones: [{ numero: '1933330001' }], emails: [{ email: 'antes@x.com' }] });
  const ok = await api().put(`/api/pessoas/juridicas/${b}`).send({ razao_social: ' Editada Ltda ', cnpj: '', telefones: [{ numero: '1933330002' }], emails: [{ email: 'DEPOIS@x.com' }], em_recuperacao_judicial: true });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const linha = await um('SELECT * FROM pessoas_juridicas WHERE id = ?', [b]);
  assert.equal(linha.razao_social, 'Editada Ltda'); assert.equal(linha.cnpj, null); assert.equal(Number(linha.em_recuperacao_judicial), 1); assert.equal(linha.alterado_por, 1);
  assert.deepEqual((await sql('SELECT numero FROM telefones_pj WHERE pessoa_id = ?', [b])).map(t => t.numero), ['1933330002']);
  assert.deepEqual((await sql('SELECT email FROM emails_pj WHERE pessoa_id = ?', [b])).map(t => t.email), ['depois@x.com']);
  assert.equal((await auditoria('pessoas_juridicas', b, 'editar')).length, 1);
  const cnpjA = (await um('SELECT cnpj FROM pessoas_juridicas WHERE id = ?', [a])).cnpj;
  const dupEdit = await api().put(`/api/pessoas/juridicas/${b}`).send({ razao_social: 'Editada Ltda', cnpj: cnpjA });
  assert.equal(dupEdit.status, 400); assert.match(msg(dupEdit), /Este CNPJ já está cadastrado em outra empresa/);
  assert.equal((await api().put(`/api/pessoas/juridicas/${b}`).send({})).status, 400);
  assert.equal((await api().put('/api/pessoas/juridicas/999999').send({ razao_social: 'x' })).status, 404);
  assert.equal((await api().put('/api/pessoas/juridicas/abc').send({ razao_social: 'x' })).status, 404);
});

test('jurídica — listar (busca por razão, fantasia e CNPJ, paginação, escolher empresa) e excluir (com os bloqueios por vínculo)', async () => {
  const marca = `Jur${Date.now() % 100000}`;
  const a = await criarPJ({ razao_social: `${marca} Alfa Ltda`, nome_fantasia: 'Fantasia Alfa' });
  const b = await criarPJ({ razao_social: `Beta ${marca} SA`, telefones: [{ numero: '1933335555' }] });
  const c = await criarPJ({ razao_social: `${marca} Gama Ltda` });
  await sql("INSERT INTO pessoas_juridicas (razao_social, cnpj, ativo) VALUES (?, ?, 0)", [`${marca} Inativa`, cnpjDe(920001)]);
  const razoes = async (qs) => (await api().get(`/api/pessoas/juridicas?${qs}`)).body.dados.registros.map(r => r.razao_social);
  assert.deepEqual(await razoes(`busca=${marca}`), [`Beta ${marca} SA`, `${marca} Alfa Ltda`, `${marca} Gama Ltda`]);
  assert.deepEqual(await razoes('busca=Fantasia%20Alfa'), [`${marca} Alfa Ltda`]);
  assert.deepEqual(await razoes('busca=1933335555'), [`Beta ${marca} SA`]);
  assert.deepEqual(await razoes(`busca=${marca}&selecao=1`), [`${marca} Alfa Ltda`, `${marca} Gama Ltda`, `Beta ${marca} SA`]);
  const pag = (await api().get(`/api/pessoas/juridicas?busca=${marca}&limite=2&pagina=2`)).body.dados;
  assert.equal(pag.total, 3); assert.equal(pag.registros.length, 1);
  // excluir
  const livre = await criarPJ({ telefones: [{ numero: '1933336666' }], emails: [{ email: 'a@b.com' }] });
  assert.equal((await api().delete(`/api/pessoas/juridicas/${livre}`)).status, 200);
  for (const tabela of ['telefones_pj', 'emails_pj']) assert.equal(await total(`SELECT COUNT(*) AS n FROM ${tabela} WHERE pessoa_id = ?`, [livre]), 0, tabela);
  assert.equal((await auditoria('pessoas_juridicas', livre, 'excluir')).length, 1);
  assert.equal((await api().delete(`/api/pessoas/juridicas/${livre}`)).status, 404);
  assert.equal((await api().delete('/api/pessoas/juridicas/abc')).status, 404);
  await novoProcesso({ autores: [['juridica', a]] });
  const r1 = await api().delete(`/api/pessoas/juridicas/${a}`);
  assert.equal(r1.status, 400); assert.match(msg(r1), /1 processo\(s\) como autor/);
  await sql("INSERT INTO historico_atendimento (tipo_pessoa, pessoa_id, descricao, usuario_id) VALUES ('juridica', ?, 'x', 1)", [c]);
  const r2 = await api().delete(`/api/pessoas/juridicas/${c}`);
  assert.equal(r2.status, 400); assert.match(msg(r2), /1 registro\(s\) de histórico/);
  assert.equal(await total('SELECT COUNT(*) AS n FROM pessoas_juridicas WHERE id IN (?, ?, ?)', [a, b, c]), 3);
});

test('jurídica — cabeçalho clicável (ordenar=razao_social/qtde_proc): ordena crescente e decrescente; campo/direção inválidos mantêm a ordem alfabética padrão', async () => {
  const marca = `OrdJ${Date.now() % 100000}`;
  const a = await criarPJ({ razao_social: `${marca} Alfa` });
  const b = await criarPJ({ razao_social: `${marca} Beta` });
  const c = await criarPJ({ razao_social: `${marca} Gama` });
  await novoProcesso({ autores: [['juridica', c]] });   // só a Gama tem processo
  const razoes = async (qs) => (await api().get(`/api/pessoas/juridicas?busca=${marca}&${qs}`)).body.dados.registros.map(r => r.razao_social);
  assert.deepEqual(await razoes('ordenar=razao_social&direcao=ASC'), [`${marca} Alfa`, `${marca} Beta`, `${marca} Gama`]);
  assert.deepEqual(await razoes('ordenar=razao_social&direcao=DESC'), [`${marca} Gama`, `${marca} Beta`, `${marca} Alfa`]);
  assert.deepEqual(await razoes('ordenar=qtde_proc&direcao=ASC').then(n => n.at(-1)), `${marca} Gama`);
  assert.deepEqual(await razoes('ordenar=qtde_proc&direcao=DESC').then(n => n[0]), `${marca} Gama`);
  assert.deepEqual(await razoes('ordenar=coisa_inventada&direcao=ASC'), [`${marca} Alfa`, `${marca} Beta`, `${marca} Gama`]);
  assert.deepEqual(await razoes('ordenar=razao_social&direcao=lixo'), [`${marca} Alfa`, `${marca} Beta`, `${marca} Gama`]);
  assert.ok(a);
});

// ------------------------------------------------------------------ anotações de atendimento (histórico)
test('anotações: adicionar (física e jurídica), texto aparado, vazio recusado; dono edita/exclui só a do dia, administrador qualquer; inexistente = 404', async () => {
  const pf = await criarPF(); const pj = await criarPJ();
  const vazias = ['', '   '];
  for (const descricao of vazias) {
    const r = await api().post(`/api/pessoas/fisicas/${pf}/historico`).send({ descricao });
    assert.equal(r.status, 400); assert.match(msg(r), /A anotação é obrigatória/);
  }
  assert.equal((await api().post(`/api/pessoas/fisicas/${pf}/historico`).send({})).status, 400);
  assert.equal((await usu().post(`/api/pessoas/fisicas/${pf}/historico`).send({ descricao: '  anotação do usuário  ' })).status, 201);
  assert.equal((await api().post(`/api/pessoas/juridicas/${pj}/historico`).send({ descricao: 'da empresa', tipo_pessoa: 'juridica' })).status, 201);
  const minha = await um("SELECT * FROM historico_atendimento WHERE pessoa_id = ? AND tipo_pessoa = 'fisica'", [pf]);
  assert.equal(minha.descricao, 'anotação do usuário'); assert.equal(minha.usuario_id, 2);
  assert.equal(await total("SELECT COUNT(*) AS n FROM historico_atendimento WHERE pessoa_id = ? AND tipo_pessoa = 'juridica'", [pj]), 1);
  assert.equal((await api().get(`/api/pessoas/juridicas/${pj}`)).body.dados.historico[0].descricao, 'da empresa');
  // o dono edita a própria, do dia
  const editou = await usu().put(`/api/pessoas/historico/${minha.id}`).send({ descricao: ' corrigida ' });
  assert.equal(editou.status, 200);
  assert.equal((await um('SELECT descricao FROM historico_atendimento WHERE id = ?', [minha.id])).descricao, 'corrigida');
  assert.equal((await auditoria('historico_atendimento', minha.id, 'alterar')).length, 1);
  assert.equal((await usu().put(`/api/pessoas/historico/${minha.id}`).send({ descricao: '  ' })).status, 400);
  // de OUTRO usuário (do administrador): usuário comum não mexe
  await api().post(`/api/pessoas/fisicas/${pf}/historico`).send({ descricao: 'do administrador' });
  const doAdmin = await um("SELECT id FROM historico_atendimento WHERE pessoa_id = ? AND usuario_id = 1", [pf]);
  const negada = await usu().put(`/api/pessoas/historico/${doAdmin.id}`).send({ descricao: 'invadida' });
  assert.equal(negada.status, 403); assert.match(msg(negada), /só pode editar ou excluir as anotações que você escreveu hoje/);
  assert.equal((await usu().delete(`/api/pessoas/historico/${doAdmin.id}`)).status, 403);
  // própria, mas de ontem: usuário comum não mexe; administrador sim
  await sql('UPDATE historico_atendimento SET criado_em = DATE_SUB(NOW(), INTERVAL 2 DAY) WHERE id = ?', [minha.id]);
  assert.equal((await usu().put(`/api/pessoas/historico/${minha.id}`).send({ descricao: 'velha' })).status, 403);
  assert.equal((await usu().delete(`/api/pessoas/historico/${minha.id}`)).status, 403);
  assert.equal((await api().put(`/api/pessoas/historico/${minha.id}`).send({ descricao: 'admin edita antiga' })).status, 200);
  assert.equal((await api().delete(`/api/pessoas/historico/${minha.id}`)).status, 200);
  assert.equal(await total('SELECT COUNT(*) AS n FROM historico_atendimento WHERE id = ?', [minha.id]), 0);
  assert.equal((await auditoria('historico_atendimento', minha.id, 'excluir')).length, 1);
  // inexistente / id que não é número
  for (const ruim of ['999999', 'abc']) {
    assert.equal((await api().put(`/api/pessoas/historico/${ruim}`).send({ descricao: 'x' })).status, 404, ruim);
    assert.equal((await api().delete(`/api/pessoas/historico/${ruim}`)).status, 404, ruim);
  }
});

// ------------------------------------------------------------------ listas auxiliares e profissões
test('auxiliares: listar tudo; cadastrar normaliza a grafia e recusa repetido (sem diferenciar maiúscula), vazio e tipo inventado; banco entra pelo catálogo', async () => {
  const lista = (await api().get('/api/pessoas/auxiliares')).body.dados;
  for (const chave of ['estados_civis', 'generos', 'profissoes', 'nacionalidades', 'parentescos', 'instituicoes_financeiras']) assert.ok(Array.isArray(lista[chave]), chave);
  for (const tipo of ['generos', 'estados_civis', 'profissoes', 'nacionalidades', 'parentescos']) {
    const r = await api().post(`/api/pessoas/auxiliares/${tipo}`).send({ nome: '  NOVO ITEM TESTE  ' });
    assert.equal(r.status, 201, `${tipo}: ${JSON.stringify(r.body)}`); assert.equal(r.body.dados.nome, 'Novo item teste');
    const igual = await api().post(`/api/pessoas/auxiliares/${tipo}`).send({ nome: 'novo ITEM teste' });
    assert.equal(igual.status, 400, tipo); assert.match(msg(igual), /já está cadastrado na lista/);
    for (const vazio of [{}, { nome: '' }, { nome: '   ' }]) assert.equal((await api().post(`/api/pessoas/auxiliares/${tipo}`).send(vazio)).status, 400, `${tipo} ${JSON.stringify(vazio)}`);
  }
  assert.ok((await api().get('/api/pessoas/auxiliares')).body.dados.generos.some(g => g.nome === 'Novo item teste'));
  const invalido = await api().post('/api/pessoas/auxiliares/tabela_qualquer').send({ nome: 'x' });
  assert.equal(invalido.status, 400); assert.match(msg(invalido), /Tipo inválido/);
  const banco = await api().post('/api/pessoas/auxiliares/instituicoes_financeiras').send({ nome: 'Banco Pessoas Teste' });
  assert.equal(banco.status, 201, JSON.stringify(banco.body));
  assert.equal((await api().post('/api/pessoas/auxiliares/instituicoes_financeiras').send({ nome: 'Banco Pessoas Teste' })).status, 400);
  assert.ok((await api().get('/api/pessoas/auxiliares')).body.dados.instituicoes_financeiras.some(b => b.nome === 'Banco Pessoas Teste'));
});

test('profissões (Controle): listar com o total de pessoas, criar, renomear e excluir; em uso por pessoa ou por freelancer não exclui; inexistente = 404', async () => {
  const nova = await api().post('/api/controle/auxiliares/profissoes').send({ nome: '  engenheira civil  ' });
  assert.equal(nova.status, 201); assert.equal(nova.body.dados.nome, 'Engenheira civil');
  const id = nova.body.dados.id;
  assert.equal((await api().post('/api/controle/auxiliares/profissoes').send({ nome: 'ENGENHEIRA CIVIL' })).status, 400);
  for (const vazio of [{}, { nome: '' }, { nome: '  ' }]) assert.equal((await api().post('/api/controle/auxiliares/profissoes').send(vazio)).status, 400);
  const pf = await criarPF({ profissao_id: id });
  const lista = (await api().get('/api/controle/auxiliares/profissoes')).body.dados;
  assert.equal(Number(lista.find(p => p.id === id).total_pessoas), 1);
  const dePessoas = (await api().get(`/api/controle/auxiliares/profissoes/${id}/pessoas`)).body.dados;
  assert.equal(dePessoas.profissao.nome, 'Engenheira civil'); assert.deepEqual(dePessoas.pessoas.map(p => p.id), [pf]);
  assert.equal((await api().get('/api/controle/auxiliares/profissoes/999999/pessoas')).status, 404);
  // renomear
  assert.equal((await api().put(`/api/controle/auxiliares/profissoes/${id}`).send({ nome: 'Engenheira de obras' })).status, 200);
  assert.equal((await um('SELECT nome FROM profissao WHERE id = ?', [id])).nome, 'Engenheira de obras');
  assert.equal((await api().put(`/api/controle/auxiliares/profissoes/${id}`).send({ nome: 'advogado' })).status, 400);          // já existe (outra)
  assert.equal((await api().put(`/api/controle/auxiliares/profissoes/${id}`).send({ nome: ' ' })).status, 400);
  assert.equal((await api().put('/api/controle/auxiliares/profissoes/999999').send({ nome: 'x' })).status, 404);
  // em uso por pessoa: não exclui
  const emUso = await api().delete(`/api/controle/auxiliares/profissoes/${id}`);
  assert.equal(emUso.status, 400); assert.match(msg(emUso), /1 pessoa\(s\) usando esta profissão/);
  await sql('UPDATE pessoas_fisicas SET profissao_id = NULL WHERE id = ?', [pf]);
  // em uso por freelancer: não exclui
  await sql("INSERT INTO advogados_freela (nome, profissao_id) VALUES ('Freela', ?)", [id]);
  const freela = await api().delete(`/api/controle/auxiliares/profissoes/${id}`);
  assert.equal(freela.status, 400); assert.match(msg(freela), /1 freelancer\(s\) usando esta profissão/);
  await sql('UPDATE advogados_freela SET profissao_id = NULL WHERE profissao_id = ?', [id]);
  assert.equal((await api().delete(`/api/controle/auxiliares/profissoes/${id}`)).status, 200);
  assert.equal(await total('SELECT COUNT(*) AS n FROM profissao WHERE id = ?', [id]), 0);
  assert.equal((await api().delete(`/api/controle/auxiliares/profissoes/${id}`)).status, 404);
  assert.equal((await api().delete('/api/controle/auxiliares/profissoes/abc')).status, 404);
});

// ------------------------------------------------------------------ unificar duplicados
test('unificar físicas: valida a seleção, trava CPFs diferentes, move partes/telefones/anotações para o principal, apaga os duplicados e o principal herda o CPF', async () => {
  const unir = (corpo) => api().post('/api/pessoas/fisicas/unificar').send(corpo);
  assert.match(msg(await unir({})), /Cadastro principal é obrigatório/);
  const principal = await criarPF({ nome: 'Principal Sem CPF', cpf: '' });
  assert.match(msg(await unir({ principal_id: principal })), /ao menos um cadastro duplicado/);
  assert.match(msg(await unir({ principal_id: principal, duplicados_ids: [principal] })), /ao menos um cadastro duplicado/);   // o principal na lista de duplicados é ignorado
  assert.match(msg(await unir({ principal_id: principal, duplicados_ids: [999999] })), /Algum cadastro selecionado não foi encontrado/);
  const dupA = await criarPF({ nome: 'Duplicado A', cpf: '39053344705', telefones: [{ numero: '19900009999' }], emails: [{ email: 'dupa@x.com' }] });
  const dupB = await criarPF({ nome: 'Duplicado B', cpf: '' });
  // CPFs diferentes entre os selecionados = pessoas diferentes
  const outroCpf = await criarPF({ cpf: '11144477735' });
  const trava = await unir({ principal_id: dupA, duplicados_ids: [outroCpf] });
  assert.equal(trava.status, 400); assert.match(msg(trava), /CPFs diferentes/);
  assert.equal(await total('SELECT COUNT(*) AS n FROM pessoas_fisicas WHERE id IN (?, ?)', [dupA, outroCpf]), 2);
  // vínculos que valem
  const proc = await novoProcesso({ autores: [['fisica', dupA]], reus: [['fisica', dupB]] });
  const procRepetido = await novoProcesso({ autores: [['fisica', principal], ['fisica', dupB]] });   // principal e duplicado no MESMO polo
  await sql("INSERT INTO historico_atendimento (tipo_pessoa, pessoa_id, descricao, usuario_id) VALUES ('fisica', ?, 'nota do duplicado', 1)", [dupB]);
  await sql("INSERT INTO log_comunicacoes (canal, destinatario, pessoa_id, tipo_pessoa, usuario_id) VALUES ('whatsapp', '1999', ?, 'fisica', 1)", [dupB]);
  const ok = await unir({ principal_id: principal, duplicados_ids: [dupA, dupB, dupA] });
  assert.equal(ok.status, 200, JSON.stringify(ok.body)); assert.equal(ok.body.dados.unificados, 2);
  assert.equal(await total('SELECT COUNT(*) AS n FROM pessoas_fisicas WHERE id IN (?, ?)', [dupA, dupB]), 0);
  assert.equal((await um('SELECT cpf FROM pessoas_fisicas WHERE id = ?', [principal])).cpf, '39053344705');            // herdou o CPF do duplicado
  assert.deepEqual((await sql('SELECT pessoa_id FROM tbltituloprocautor WHERE proc_id = ?', [proc])).map(r => r.pessoa_id), [principal]);
  assert.deepEqual((await sql('SELECT pessoa_id FROM tbltituloprocreu WHERE proc_id = ?', [proc])).map(r => r.pessoa_id), [principal]);
  assert.equal(await total('SELECT COUNT(*) AS n FROM tbltituloprocautor WHERE proc_id = ? AND pessoa_id = ?', [procRepetido, principal]), 1);   // repetição no mesmo processo some
  assert.equal(await total("SELECT COUNT(*) AS n FROM telefones_pf WHERE pessoa_id = ?", [principal]), 1);
  assert.equal(await total("SELECT COUNT(*) AS n FROM emails_pf WHERE pessoa_id = ?", [principal]), 1);
  assert.equal(await total("SELECT COUNT(*) AS n FROM historico_atendimento WHERE tipo_pessoa = 'fisica' AND pessoa_id = ?", [principal]), 1);
  assert.equal(await total("SELECT COUNT(*) AS n FROM log_comunicacoes WHERE tipo_pessoa = 'fisica' AND pessoa_id = ?", [principal]), 1);
  assert.equal((await auditoria('pessoas_fisicas', principal, 'unificar')).length, 1);
  for (const tabela of ['tbltituloprocautor', 'tbltituloprocreu', 'historico_atendimento', 'log_comunicacoes']) {
    assert.equal(await total(`SELECT COUNT(*) AS n FROM ${tabela} WHERE pessoa_id IN (?, ?)`, [dupA, dupB]), 0, `órfão em ${tabela}`);
  }
});

test('unificar físicas: aviso de idade configurado e pendência de documentos bloqueiam (nada é apagado)', async () => {
  const principal = await criarPF({ cpf: '' }); const comAviso = await criarPF({ cpf: '', avisos_idade: [18] });
  const r = await api().post('/api/pessoas/fisicas/unificar').send({ principal_id: principal, duplicados_ids: [comAviso] });
  assert.equal(r.status, 400); assert.match(msg(r), /aviso de idade configurado/);
  assert.equal(await total('SELECT COUNT(*) AS n FROM pessoas_fisicas WHERE id IN (?, ?)', [principal, comAviso]), 2);
});

test('unificar jurídicas: valida a seleção, move partes/telefones/e-mails/anotações, apaga os duplicados e preserva a marca de recuperação judicial', async () => {
  const unir = (corpo) => api().post('/api/pessoas/juridicas/unificar').send(corpo);
  assert.match(msg(await unir({})), /Cadastro principal é obrigatório/);
  const principal = await criarPJ({ razao_social: 'Empresa Principal Ltda' });
  assert.match(msg(await unir({ principal_id: principal })), /ao menos um cadastro duplicado/);
  assert.match(msg(await unir({ principal_id: principal, duplicados_ids: [999999] })), /Algum cadastro selecionado não foi encontrado/);
  const dup = await criarPJ({ razao_social: 'Empresa Duplicada Ltda', em_recuperacao_judicial: true, telefones: [{ numero: '1933330099' }], emails: [{ email: 'dup@emp.com' }] });
  const proc = await novoProcesso({ autores: [['juridica', dup]] });
  await sql("INSERT INTO historico_atendimento (tipo_pessoa, pessoa_id, descricao, usuario_id) VALUES ('juridica', ?, 'nota da duplicada', 1)", [dup]);
  const ok = await unir({ principal_id: principal, duplicados_ids: [dup] });
  assert.equal(ok.status, 200, JSON.stringify(ok.body)); assert.equal(ok.body.dados.unificados, 1);
  assert.equal(await total('SELECT COUNT(*) AS n FROM pessoas_juridicas WHERE id = ?', [dup]), 0);
  assert.equal(Number((await um('SELECT em_recuperacao_judicial AS e FROM pessoas_juridicas WHERE id = ?', [principal])).e), 1);   // a marca não some
  assert.deepEqual((await sql('SELECT pessoa_id FROM tbltituloprocautor WHERE proc_id = ?', [proc])).map(r => r.pessoa_id), [principal]);
  assert.equal(await total('SELECT COUNT(*) AS n FROM telefones_pj WHERE pessoa_id = ?', [principal]), 1);
  assert.equal(await total('SELECT COUNT(*) AS n FROM emails_pj WHERE pessoa_id = ?', [principal]), 1);
  assert.equal(await total("SELECT COUNT(*) AS n FROM historico_atendimento WHERE tipo_pessoa = 'juridica' AND pessoa_id = ?", [principal]), 1);
  assert.equal((await auditoria('pessoas_juridicas', principal, 'unificar')).length, 1);
});

// ------------------------------------------------------------------ exportar para Excel
test('exportar Excel tem permissão PRÓPRIA: só visualizar Pessoas = 403; com "Exportar" = 200; administrador sempre pode; ter só "Exportar" sem visualizar também é 403', async () => {
  // usuário 5: visualiza Pessoas E tem o sub-módulo "exportar" (marcado em Visualizar, como a tela de Permissões grava)
  await sql("INSERT INTO usuarios (id, nome, login, senha_hash, email, tipo, nivel, ativo, ver_todos_processos, sessao_atual, notif_email, google_agenda_ativo) VALUES (5, 'Pode Exportar', 'podeexportar', 'x', 'podeexportar@example.invalid', 'advogado', 2, 1, 0, 'sessao-pode-exportar', 0, 0)");
  await sql("INSERT INTO permissoes (usuario_id, modulo, submodulo, acao, permitido) VALUES (5, 'pessoas', NULL, 'visualizar', 1), (5, 'pessoas', 'exportar', 'visualizar', 1)");
  const pode = token(5, 2, 'sessao-pode-exportar');
  for (const caminho of ['/api/pessoas/fisicas/exportar?campos=nome', '/api/pessoas/juridicas/exportar?campos=razao_social']) {
    assert.equal((await como(T.soVisualiza).get(caminho)).status, 403, `só visualiza: ${caminho}`);
    assert.equal((await como(T.semPermissao).get(caminho)).status, 403, `sem permissão: ${caminho}`);
    assert.equal((await como(pode).get(caminho)).status, 200, `com Exportar: ${caminho}`);
    assert.equal((await como(T.admin).get(caminho)).status, 200, `administrador: ${caminho}`);
  }
  // "Exportar" desmarcado (permitido = 0) também recusa
  await sql("UPDATE permissoes SET permitido = 0 WHERE usuario_id = 5 AND submodulo = 'exportar'");
  assert.equal((await como(pode).get('/api/pessoas/fisicas/exportar?campos=nome')).status, 403);
  // a lista continua aberta a quem visualiza (a nova permissão só trata do arquivo)
  assert.equal((await como(pode).get('/api/pessoas/fisicas')).status, 200);
});

test('exportar Excel (física e jurídica): arquivo legível, só os campos permitidos, mesma busca da lista, só ativos', async () => {
  const marca = `Exp${Date.now() % 100000}`;
  await criarPF({ nome: `${marca} Bruno`, cpf: '39053344706', data_nascimento: '1985-12-01', telefones: [{ numero: '19900007777' }] });
  await criarPF({ nome: `${marca} Aline`, cpf: '39053344707' });
  await sql("INSERT INTO pessoas_fisicas (nome, cpf, ativo) VALUES (?, ?, 0)", [`${marca} Inativa`, cpfDe(930001)]);
  const baixar = async (caminho) => {
    const r = await api().get(caminho).buffer(true).parse(binario);
    assert.equal(r.status, 200, caminho);
    assert.match(r.headers['content-type'], /spreadsheetml\.sheet/);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(r.body);
    return { wb, r };
  };
  const { wb, r } = await baixar(`/api/pessoas/fisicas/exportar?busca=${marca}&campos=cpf,nome,data_nascimento,telefone,campo_inventado,senha_hash`);
  assert.match(r.headers['content-disposition'], /Pessoas F.sicas - \d{2}-\d{2}-\d{4}\.xlsx/);
  const ws = wb.getWorksheet('Pessoas Físicas');
  assert.deepEqual(ws.getRow(1).values.slice(1), ['Nome', 'CPF', 'Data de nascimento', 'Telefone']);       // ordem canônica; campos inventados ficam de fora
  assert.deepEqual(ws.getRow(2).values.slice(1), [`${marca} Aline`, '39053344707', '', '']);
  assert.deepEqual(ws.getRow(3).values.slice(1), [`${marca} Bruno`, '39053344706', '01/12/1985', '19900007777']);
  assert.equal(ws.rowCount, 3);                                                                          // a inativa não sai
  const semCampos = await baixar(`/api/pessoas/fisicas/exportar?busca=${marca}`);
  assert.deepEqual(semCampos.wb.getWorksheet('Pessoas Físicas').getRow(1).values.slice(1), ['Nome']);    // sem campos pedidos = só o nome
  const vazio = await baixar('/api/pessoas/fisicas/exportar?busca=NinguemMesmoNaoExiste');
  assert.equal(vazio.wb.getWorksheet('Pessoas Físicas').rowCount, 1);
  await criarPJ({ razao_social: `${marca} Empresa Ltda`, cnpj: '11222333000200', telefones: [{ numero: '1933330200' }] });
  const pj = await baixar(`/api/pessoas/juridicas/exportar?busca=${marca}&campos=razao_social,cnpj,telefone`);
  const wsj = pj.wb.getWorksheet('Pessoas Jurídicas');
  assert.deepEqual(wsj.getRow(1).values.slice(1), ['Razão social', 'CNPJ', 'Telefone']);
  assert.deepEqual(wsj.getRow(2).values.slice(1), [`${marca} Empresa Ltda`, '11222333000200', '1933330200']);
});

// ------------------------------------------------------------------ processos da pessoa
test('processos da pessoa: junta autor e réu sem repetir (inclusive processo inativo, como a contagem da lista), tipo inválido = 400, sem processo = lista vazia', async () => {
  const pf = await criarPF(); const pj = await criarPJ(); const sem = await criarPF();
  const p1 = await novoProcesso({ autores: [['fisica', pf]], reus: [['fisica', pf]] });         // mesma pessoa nos dois polos: 1 processo
  const p2 = await novoProcesso({ reus: [['fisica', pf]], ativo: 0 });
  const p3 = await novoProcesso({ autores: [['juridica', pj]] });
  const lista = (await api().get(`/api/pessoas/fisicas/${pf}/processos`)).body.dados;
  assert.deepEqual(lista.map(p => p.id).sort(), [p1, p2].sort());
  assert.ok(lista[0].titulo && lista[0].pasta_numero_fmt && lista[0].pasta_id);
  assert.deepEqual((await api().get(`/api/pessoas/juridicas/${pj}/processos`)).body.dados.map(p => p.id), [p3]);
  assert.deepEqual((await api().get(`/api/pessoas/fisicas/${sem}/processos`)).body.dados, []);
  assert.deepEqual((await api().get('/api/pessoas/fisicas/999999/processos')).body.dados, []);
  const ruim = await api().get(`/api/pessoas/clientes/${pf}/processos`);
  assert.equal(ruim.status, 400); assert.match(msg(ruim), /Tipo de pessoa inválido/);
  // o número da lista (qtde_proc) bate com a quantidade de processos devolvida
  const linha = (await api().get(`/api/pessoas/fisicas?busca=${encodeURIComponent((await um('SELECT nome FROM pessoas_fisicas WHERE id = ?', [pf])).nome)}`)).body.dados.registros[0];
  assert.equal(Number(linha.qtde_proc), lista.length);
});

// ------------------------------------------------------------------ parabéns, WhatsApp, SMS, e-mail avulso
test('parabéns: só cliente ativo com nascimento; dados prontos; WhatsApp registra uma vez por ano; e-mail exige e-mail cadastrado; canal e pessoa inválidos são recusados', async () => {
  const hoje = (await um("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS d")).d;
  const nascimento = `1990${hoje.slice(4)}`;                                                      // faz aniversário HOJE
  const cliente = await criarPF({ nome: 'Cliente Aniversariante', data_nascimento: nascimento, telefones: [{ numero: '19900003333' }] });
  await novoProcesso({ autores: [['fisica', cliente]], polo: 'autor' });
  const naoCliente = await criarPF({ nome: 'Não é cliente', data_nascimento: nascimento });
  const dados = await api().get(`/api/pessoas/${cliente}/parabens`);
  assert.equal(dados.status, 200, JSON.stringify(dados.body));
  assert.equal(dados.body.dados.nome, 'Cliente Aniversariante'); assert.equal(dados.body.dados.telefone, '19900003333'); assert.equal(dados.body.dados.ja_parabenizado, false);
  assert.match(dados.body.dados.mensagem, /Cliente/);
  assert.equal((await api().get(`/api/pessoas/${naoCliente}/parabens`)).status, 404);          // quem não é parte-cliente de processo ativo
  assert.equal((await api().get('/api/pessoas/999999/parabens')).status, 404);
  const hojeLista = (await api().get('/api/pessoas/aniversariantes?filtro=hoje')).body.dados.registros.map(r => r.id);
  assert.ok(hojeLista.includes(cliente)); assert.ok(!hojeLista.includes(naoCliente));
  // canal inválido / pessoa inexistente / e-mail sem e-mail cadastrado
  assert.equal((await api().post(`/api/pessoas/${cliente}/parabens`).send({ canal: 'pombo' })).status, 400);
  assert.equal((await api().post(`/api/pessoas/${cliente}/parabens`).send({})).status, 400);
  assert.equal((await api().post('/api/pessoas/999999/parabens').send({ canal: 'whatsapp' })).status, 404);
  const semEmail = await api().post(`/api/pessoas/${cliente}/parabens`).send({ canal: 'email' });
  assert.equal(semEmail.status, 400); assert.match(msg(semEmail), /não tem e-mail cadastrado/);
  // WhatsApp: só registra
  assert.equal((await api().post(`/api/pessoas/${cliente}/parabens`).send({ canal: 'whatsapp' })).status, 200);
  assert.equal(await total("SELECT COUNT(*) AS n FROM parabens_enviados WHERE pessoa_id = ? AND canal = 'whatsapp'", [cliente]), 1);
  const depois = (await api().get(`/api/pessoas/${cliente}/parabens`)).body.dados;
  assert.equal(depois.ja_parabenizado, true); assert.equal(depois.parabens[0].canal, 'whatsapp'); assert.equal(depois.parabens[0].usuario_nome, 'Administrador de Testes');
  // apagar a pessoa leva junto o registro de parabéns (sem órfão): feito por CASCADE do banco
  await sql('DELETE FROM pessoas_fisicas WHERE id = ?', [naoCliente]);
});

// ------------------------------------------------------------------ aniversariantes num período escolhido (fim de semana/feriado)
test('aniversariantes-periodo: acha a ocorrência certa em cada ano do período, diz o dia da semana, cruza com feriados, e só clientes ativos entram', async () => {
  // sábado (15/03/2025), domingo (16/03/2025) e segunda-feira normal (17/03/2025) — fatos de calendário, não achismo.
  const sabado  = await criarPF({ nome: 'Nasceu Sábado',  data_nascimento: '1995-03-15' });
  const domingo = await criarPF({ nome: 'Nasceu Domingo', data_nascimento: '1995-03-16' });
  const diaUtil = await criarPF({ nome: 'Nasceu Dia Útil', data_nascimento: '1995-03-17' });
  const naoCliente = await criarPF({ nome: 'Não é cliente', data_nascimento: '1995-03-15' });
  for (const id of [sabado, domingo, diaUtil]) await novoProcesso({ autores: [['fisica', id]], polo: 'autor' });

  const r = await api().get('/api/pessoas/aniversariantes-periodo?data_de=2025-03-01&data_ate=2025-03-31');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const porId = Object.fromEntries(r.body.dados.registros.map(x => [x.id, x]));
  assert.equal(porId[sabado].data, '2025-03-15'); assert.equal(porId[sabado].dia_semana, 'sábado'); assert.equal(porId[sabado].fora_do_expediente, true); assert.equal(porId[sabado].motivo, 'sábado');
  assert.equal(porId[domingo].dia_semana, 'domingo'); assert.equal(porId[domingo].fora_do_expediente, true); assert.equal(porId[domingo].motivo, 'domingo');
  assert.equal(porId[diaUtil].dia_semana, 'segunda-feira'); assert.equal(porId[diaUtil].fora_do_expediente, false); assert.equal(porId[diaUtil].motivo, null);
  assert.equal(porId[sabado].idade, 30);
  assert.ok(!porId[naoCliente], 'quem não é parte-cliente de processo ativo não pode aparecer');

  // feriado cadastrado (não cai em fim de semana: 25/12/2026 é sexta-feira — fato de calendário) + os dois motivos juntos quando coincidem
  const natalino = await criarPF({ nome: 'Nasceu no Natal', data_nascimento: '1990-12-25' });
  await novoProcesso({ autores: [['fisica', natalino]], polo: 'autor' });
  await sql("INSERT INTO feriados (data, descricao, criado_por) VALUES ('2026-12-25', 'Natal', 1)");
  const rFeriado = await api().get('/api/pessoas/aniversariantes-periodo?data_de=2026-12-01&data_ate=2026-12-31');
  const reg = rFeriado.body.dados.registros.find(x => x.id === natalino);
  assert.equal(reg.dia_semana, 'sexta-feira'); assert.equal(reg.fora_do_expediente, true); assert.equal(reg.motivo, 'Natal');

  // 29/fev: em ano não bissexto comemora no dia 28 (convenção) — idade e data batem
  const bissexto = await criarPF({ nome: 'Nasceu em Ano Bissexto', data_nascimento: '2000-02-29' });
  await novoProcesso({ autores: [['fisica', bissexto]], polo: 'autor' });
  const rBissexto = await api().get('/api/pessoas/aniversariantes-periodo?data_de=2025-02-01&data_ate=2025-02-28');
  const regBissexto = rBissexto.body.dados.registros.find(x => x.id === bissexto);
  assert.equal(regBissexto.data, '2025-02-28'); assert.equal(regBissexto.dia, '28/02'); assert.equal(regBissexto.idade, 25);

  // "apenas_fora_expediente": só devolve quem caiu fora do expediente
  const rFiltrado = await api().get('/api/pessoas/aniversariantes-periodo?data_de=2025-03-01&data_ate=2025-03-31&apenas_fora_expediente=1');
  const idsFiltrados = rFiltrado.body.dados.registros.map(x => x.id);
  assert.ok(idsFiltrados.includes(sabado)); assert.ok(idsFiltrados.includes(domingo)); assert.ok(!idsFiltrados.includes(diaUtil));

  // validações: datas obrigatórias, fim antes do início, período maior que 5 anos
  assert.equal((await api().get('/api/pessoas/aniversariantes-periodo')).status, 400);
  assert.equal((await api().get('/api/pessoas/aniversariantes-periodo?data_de=2025-03-31&data_ate=2025-03-01')).status, 400);
  assert.equal((await api().get('/api/pessoas/aniversariantes-periodo?data_de=abc&data_ate=2025-03-01')).status, 400);
  assert.equal((await api().get('/api/pessoas/aniversariantes-periodo?data_de=2020-01-01&data_ate=2027-01-01')).status, 400);
});

test('WhatsApp, SMS e e-mail avulso: validações (telefone, mensagem, destino, assunto, tipo de arquivo) e registro da comunicação', async () => {
  // registrar o clique no WhatsApp
  const semTel = await api().post('/api/pessoas/registrar-zap').send({});
  assert.equal(semTel.status, 400); assert.match(msg(semTel), /Telefone é obrigatório/);
  const pf = await criarPF();
  assert.equal((await api().post('/api/pessoas/registrar-zap').send({ telefone: '19999990000', tipo_pessoa: 'fisica', pessoa_id: pf })).status, 200);
  const log = await um("SELECT * FROM log_comunicacoes WHERE canal = 'whatsapp' AND pessoa_id = ?", [pf]);
  assert.equal(log.destinatario, '19999990000'); assert.equal(log.tipo_pessoa, 'fisica'); assert.equal(log.usuario_id, 1); assert.equal(Number(log.enviado), 1);
  // SMS: sem configuração = aviso claro
  assert.equal((await api().get('/api/pessoas/sms-ativo')).body.dados.ativo, false);
  const sms = (corpo) => api().post('/api/pessoas/enviar-sms').send(corpo);
  assert.match(msg(await sms({ mensagem: 'oi' })), /Telefone é obrigatório/);
  assert.match(msg(await sms({ numero: '19999990000' })), /A mensagem do SMS é obrigatória/);
  assert.match(msg(await sms({ numero: '19999990000', mensagem: 'oi' })), /não está configurado/);
  // e-mail avulso: validações (o envio de verdade está no teste de e-mail com servidor falso)
  const email = (corpo) => api().post('/api/pessoas/enviar-email').send(corpo);
  assert.match(msg(await email({ assunto: 'a', mensagem: 'b' })), /e-mail de destino válido/);
  assert.match(msg(await email({ para: 'sem-arroba', assunto: 'a', mensagem: 'b' })), /e-mail de destino válido/);
  assert.match(msg(await email({ para: 'a@b.com', mensagem: 'b' })), /assunto do e-mail/);
  assert.match(msg(await email({ para: 'a@b.com', assunto: 'a' })), /Escreva a mensagem/);
  const executavel = await request(app).post('/api/pessoas/enviar-email').set('Authorization', `Bearer ${T.admin}`)
    .field('para', 'a@b.com').field('assunto', 'a').field('mensagem', 'b').attach('anexos', Buffer.from('MZ'), 'virus.exe');
  assert.equal(executavel.status, 400); assert.match(msg(executavel), /Tipo de arquivo não permitido/);
});

// ------------------------------------------------------------------ integridade dos dados (pacote A)
test('nome em branco NUNCA é gravado: criar e editar (física e jurídica) recusam vazio, só espaços, não-texto, ausente e acima de 200; 200 passa', async () => {
  const brancos = [undefined, '', '    ', 123, ['x'], { a: 1 }, true];
  const antesPF = await total('SELECT COUNT(*) AS n FROM pessoas_fisicas'); const antesPJ = await total('SELECT COUNT(*) AS n FROM pessoas_juridicas');
  for (const nome of brancos) {
    const r = await api().post('/api/pessoas/fisicas').send({ cpf: cpfDe(++seq), nome });
    assert.equal(r.status, 400, `criar física nome=${JSON.stringify(nome)} → ${r.status}`); assert.match(msg(r), /O nome é obrigatório/);
    const j = await api().post('/api/pessoas/juridicas').send({ cnpj: cnpjDe(++seq), razao_social: nome });
    assert.equal(j.status, 400, `criar jurídica razão=${JSON.stringify(nome)} → ${j.status}`); assert.match(msg(j), /A razão social é obrigatória/);
  }
  const longaPF = await api().post('/api/pessoas/fisicas').send({ cpf: cpfDe(++seq), nome: 'A'.repeat(201) });
  assert.equal(longaPF.status, 400); assert.match(msg(longaPF), /O nome muito longo \(máximo 200 caracteres\)/);
  const longaPJ = await api().post('/api/pessoas/juridicas').send({ cnpj: cnpjDe(++seq), razao_social: 'A'.repeat(201) });
  assert.equal(longaPJ.status, 400); assert.match(msg(longaPJ), /A razão social muito longa \(máximo 200 caracteres\)/);
  assert.equal(await total('SELECT COUNT(*) AS n FROM pessoas_fisicas'), antesPF); assert.equal(await total('SELECT COUNT(*) AS n FROM pessoas_juridicas'), antesPJ);
  assert.equal(await total("SELECT COUNT(*) AS n FROM pessoas_fisicas WHERE TRIM(nome) = ''"), 0); assert.equal(await total("SELECT COUNT(*) AS n FROM pessoas_juridicas WHERE TRIM(razao_social) = ''"), 0);
  // no limite (200) passa
  assert.equal((await api().post('/api/pessoas/fisicas').send({ cpf: cpfDe(++seq), nome: 'B'.repeat(200) })).status, 201);
  assert.equal((await api().post('/api/pessoas/juridicas').send({ cnpj: cnpjDe(++seq), razao_social: 'B'.repeat(200) })).status, 201);
  // editar: o nome que já existe NUNCA é apagado nem trocado por branco
  const pf = await criarPF({ nome: 'Nome Que Deve Ficar' }); const pj = await criarPJ({ razao_social: 'Razão Que Deve Ficar Ltda' });
  for (const nome of brancos) {
    const r = await api().put(`/api/pessoas/fisicas/${pf}`).send(nome === undefined ? { cidade: 'X' } : { nome, cidade: 'X' });
    assert.equal(r.status, 400, `editar física nome=${JSON.stringify(nome)} → ${r.status}`); assert.match(msg(r), /O nome é obrigatório/);
    const j = await api().put(`/api/pessoas/juridicas/${pj}`).send(nome === undefined ? { cidade: 'X' } : { razao_social: nome, cidade: 'X' });
    assert.equal(j.status, 400, `editar jurídica razão=${JSON.stringify(nome)} → ${j.status}`); assert.match(msg(j), /A razão social é obrigatória/);
  }
  assert.equal((await api().put(`/api/pessoas/fisicas/${pf}`).send({ nome: 'A'.repeat(201) })).status, 400);
  assert.equal((await api().put(`/api/pessoas/juridicas/${pj}`).send({ razao_social: 'A'.repeat(201) })).status, 400);
  assert.equal((await um('SELECT nome FROM pessoas_fisicas WHERE id = ?', [pf])).nome, 'Nome Que Deve Ficar');
  assert.equal((await um('SELECT razao_social FROM pessoas_juridicas WHERE id = ?', [pj])).razao_social, 'Razão Que Deve Ficar Ltda');
  assert.equal(await total("SELECT COUNT(*) AS n FROM pessoas_fisicas WHERE id = ? AND cidade = 'X'", [pf]), 0);        // nada mudou
});

test('anotações: só para pessoa que EXISTE (404 e nada gravado), o tipo vem da rota, o texto é de verdade (até 2.000) — sem anotação órfã', async () => {
  const antes = await total('SELECT COUNT(*) AS n FROM historico_atendimento');
  for (const [rota, id] of [['fisicas', '999999'], ['juridicas', '999999'], ['fisicas', 'abc'], ['juridicas', 'abc'], ['fisicas', '0'], ['fisicas', '-3']]) {
    const r = await api().post(`/api/pessoas/${rota}/${id}/historico`).send({ descricao: 'para ninguém' });
    assert.equal(r.status, 404, `${rota}/${id} → ${r.status}`); assert.match(msg(r), /Pessoa não encontrada/);
  }
  const pf = await criarPF(); const pj = await criarPJ();
  // um id que só existe do OUTRO tipo também é "não encontrado" (PF e PJ têm numerações separadas)
  const soDaJuridica = (await um('SELECT MAX(id) + 1000 AS n FROM pessoas_juridicas')).n;
  assert.equal((await api().post(`/api/pessoas/fisicas/${soDaJuridica}/historico`).send({ descricao: 'x' })).status, 404);
  assert.equal(await total('SELECT COUNT(*) AS n FROM historico_atendimento'), antes);                                    // nenhuma anotação órfã
  // o tipo é decidido pela rota, mesmo que o corpo diga outra coisa (ou nada)
  assert.equal((await api().post(`/api/pessoas/juridicas/${pj}/historico`).send({ descricao: 'sem tipo no corpo' })).status, 201);
  assert.equal((await api().post(`/api/pessoas/juridicas/${pj}/historico`).send({ descricao: 'tipo errado no corpo', tipo_pessoa: 'fisica' })).status, 201);
  assert.equal((await api().post(`/api/pessoas/fisicas/${pf}/historico`).send({ descricao: 'física com tipo errado', tipo_pessoa: 'juridica' })).status, 201);
  assert.equal(await total("SELECT COUNT(*) AS n FROM historico_atendimento WHERE pessoa_id = ? AND tipo_pessoa = 'juridica'", [pj]), 2);
  assert.equal(await total("SELECT COUNT(*) AS n FROM historico_atendimento WHERE pessoa_id = ? AND tipo_pessoa = 'fisica'", [pj]), 0);
  assert.equal(await total("SELECT COUNT(*) AS n FROM historico_atendimento WHERE pessoa_id = ? AND tipo_pessoa = 'fisica'", [pf]), 1);
  assert.equal(await total("SELECT COUNT(*) AS n FROM historico_atendimento WHERE pessoa_id = ? AND tipo_pessoa = 'juridica'", [pf]), 0);
  assert.equal((await api().get(`/api/pessoas/juridicas/${pj}`)).body.dados.historico.length, 2);                         // a ficha da empresa mostra as suas
  // texto de verdade
  for (const descricao of [undefined, '', '   ', 123, ['x'], { a: 1 }, true]) {
    const r = await api().post(`/api/pessoas/fisicas/${pf}/historico`).send(descricao === undefined ? {} : { descricao });
    assert.equal(r.status, 400, `descricao=${JSON.stringify(descricao)} → ${r.status}`); assert.match(msg(r), /A anotação é obrigatória/);
  }
  const limite = await api().post(`/api/pessoas/fisicas/${pf}/historico`).send({ descricao: 'a'.repeat(2000) });
  assert.equal(limite.status, 201);                                                                                       // 2.000 passa
  const passou = await api().post(`/api/pessoas/fisicas/${pf}/historico`).send({ descricao: `  ${'a'.repeat(2001)}  ` });
  assert.equal(passou.status, 400); assert.match(msg(passou), /A anotação muito longa \(máximo 2000 caracteres\)/);
  assert.equal((await api().post(`/api/pessoas/fisicas/${pf}/historico`).send({ descricao: ` ${'a'.repeat(2000)} ` })).status, 201);   // o limite vale depois de tirar os espaços
  // editar: mesma regra de texto
  const nota = await um("SELECT id FROM historico_atendimento WHERE pessoa_id = ? AND tipo_pessoa = 'fisica' ORDER BY id LIMIT 1", [pf]);
  for (const descricao of [undefined, '', '  ', 123, ['x'], { a: 1 }, 'a'.repeat(2001)]) {
    const r = await api().put(`/api/pessoas/historico/${nota.id}`).send(descricao === undefined ? {} : { descricao });
    assert.equal(r.status, 400, `editar descricao=${String(JSON.stringify(descricao)).slice(0, 30)} → ${r.status}`);
  }
  assert.equal((await um('SELECT descricao FROM historico_atendimento WHERE id = ?', [nota.id])).descricao, 'física com tipo errado');
});

// ------------------------------------------------------------------ aviso claro no lugar de "Erro interno" (pacote B)
const grande = (n) => 'A'.repeat(n);
const cpfComMascara = () => { const d = cpfDe(++seq); return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`; };   // CPF único, digitado com pontuação
const tiposErrados = [123, ['x'], { a: 1 }, true];
async function banco() { return (await api().post('/api/pessoas/auxiliares/instituicoes_financeiras').send({ nome: `Banco B ${Date.now()} ${++seq}` })).body.dados.id; }

test('física — campos do cadastro: tudo no limite da coluna passa (e é guardado aparado); 1 acima do limite dá aviso 400 com o máximo, em criar e em editar, sem gravar nada', async () => {
  const limites = { rg: 20, rg_orgao: 20, pis: 20, ctps_numero: 30, ctps_serie: 20, nome_pai: 200, nome_mae: 200, cep: 9, logradouro: 200, numero: 10, complemento: 100, bairro: 100, cidade: 100, estado: 2, observacoes: 5000 };
  const noLimite = {}; for (const [campo, max] of Object.entries(limites)) noLimite[campo] = campo === 'estado' ? 'SP' : (campo === 'cep' ? '123456789' : grande(max));
  const ok = await api().post('/api/pessoas/fisicas').send(fisica({ ...noLimite, cidade: `  ${grande(100)}  ` }));
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal((await um('SELECT cidade FROM pessoas_fisicas WHERE id = ?', [ok.body.dados.id])).cidade, grande(100));      // aparado
  const id = await criarPF();
  const antes = await total('SELECT COUNT(*) AS n FROM pessoas_fisicas');
  for (const [campo, max] of Object.entries(limites)) {
    const valor = campo === 'estado' ? 'SPX' : grande(max + 1);
    const c = await api().post('/api/pessoas/fisicas').send(fisica({ [campo]: valor }));
    assert.equal(c.status, 400, `criar ${campo}(${max}) → ${c.status} ${JSON.stringify(c.body)}`); assert.match(msg(c), new RegExp(`muito long[oa] \\(máximo ${max} caracteres\\)`), campo);
    const e = await api().put(`/api/pessoas/fisicas/${id}`).send({ nome: 'Editada B', [campo]: valor });
    assert.equal(e.status, 400, `editar ${campo}(${max}) → ${e.status}`); assert.match(msg(e), /muito long[oa]/, campo);
  }
  assert.equal(await total('SELECT COUNT(*) AS n FROM pessoas_fisicas'), antes);
  assert.notEqual((await um('SELECT nome FROM pessoas_fisicas WHERE id = ?', [id])).nome, 'Editada B');                    // nada mudou
  // o que não é texto (lista, objeto, booleano) também é aviso; número só vale em campos de código (RG, CEP, número...)
  for (const campo of ['nome_pai', 'nome_mae', 'logradouro', 'bairro', 'cidade', 'estado', 'rg_orgao', 'observacoes']) {
    for (const ruim of [['x'], { a: 1 }, true, 123]) {
      const r = await api().post('/api/pessoas/fisicas').send(fisica({ [campo]: ruim }));
      assert.equal(r.status, 400, `${campo}=${JSON.stringify(ruim)} → ${r.status}`);
    }
  }
  assert.equal((await api().post('/api/pessoas/fisicas').send(fisica({ rg: 1234567, numero: 100, cep: 13010000 }))).status, 201);   // número em campo de código vira texto
});

test('física — CPF e data de nascimento: só texto, no máximo 11 números, dia que existe; vazio e 0 nos campos de escolha viram "não informado"; id errado é aviso; id que não existe mais é 409', async () => {
  const recusa = async (extra, regex) => {
    const c = await api().post('/api/pessoas/fisicas').send(fisica(extra));
    assert.equal(c.status, 400, `${JSON.stringify(extra).slice(0, 80)} → ${c.status} ${JSON.stringify(c.body)}`); assert.match(msg(c), regex, JSON.stringify(extra).slice(0, 80));
  };
  await recusa({ cpf: 12345678901 }, /O CPF inválido/);                               // número perderia o zero da frente
  await recusa({ cpf: ['1'] }, /O CPF inválido/);
  await recusa({ cpf: '1'.repeat(30) }, /O CPF deve ter no máximo 11 números/);
  await recusa({ data_nascimento: '2026-13-45' }, /A data de nascimento inválida/);
  await recusa({ data_nascimento: '2026-02-30' }, /A data de nascimento inválida/);
  await recusa({ data_nascimento: 'abc' }, /A data de nascimento inválida/);
  await recusa({ data_nascimento: 123 }, /A data de nascimento inválida/);
  await recusa({ data_nascimento: '1990-05-17 lixo' }, /A data de nascimento inválida/);
  for (const [campo, rotulo] of [['profissao_id', 'profissão'], ['estado_civil_id', 'estado civil'], ['genero_id', 'gênero'], ['nacionalidade_id', 'nacionalidade'], ['parentesco_id', 'parentesco']]) {
    for (const ruim of ['abc', { a: 1 }, ['1'], -1, 1.5, true]) {
      const r = await api().post('/api/pessoas/fisicas').send(fisica({ [campo]: ruim }));
      assert.equal(r.status, 400, `${campo}=${JSON.stringify(ruim)} → ${r.status}`);
    }
    // vazio, 0 e "0" = não informado
    for (const vazio of ['', 0, '0', null]) assert.equal((await api().post('/api/pessoas/fisicas').send(fisica({ [campo]: vazio }))).status, 201, `${campo}=${JSON.stringify(vazio)} (${rotulo})`);
    // número válido mas que não existe: aviso de "recarregue", nunca erro interno
    if (campo !== 'parentesco_id') {
      const inexistente = await api().post('/api/pessoas/fisicas').send(fisica({ [campo]: 999999 }));
      assert.equal(inexistente.status, 409, `${campo}=999999 → ${inexistente.status}`); assert.match(msg(inexistente), /não existe mais/);
    }
  }
  const resp = await api().post('/api/pessoas/fisicas').send(fisica({ responsavel_id: { a: 1 }, parentesco_id: F.parentesco }));
  assert.equal(resp.status, 400); assert.match(msg(resp), /O responsável legal inválido/);
  // data: o dia certo, e a hora que a tela às vezes manda é descartada
  const cpfMascarado = cpfComMascara();
  const ok = await api().post('/api/pessoas/fisicas').send(fisica({ data_nascimento: '1972-03-27T03:00:00.000Z', cpf: cpfMascarado }));
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  const linha = await um('SELECT cpf, data_nascimento FROM pessoas_fisicas WHERE id = ?', [ok.body.dados.id]);
  assert.equal(linha.cpf, cpfMascarado.replace(/\D/g, '')); assert.equal(String(linha.data_nascimento).slice(0, 10), '1972-03-27');
});

test('telefones, e-mails e contas bancárias: têm que ser lista; telefone até 20, tipo até 100, e-mail até 150; número vira texto; linha vazia é ignorada (física e jurídica)', async () => {
  for (const [rota, base] of [['fisicas', fisica], ['juridicas', juridica]]) {
    const recusa = async (extra, regex) => {
      const r = await api().post(`/api/pessoas/${rota}`).send(base(extra));
      assert.equal(r.status, 400, `${rota} ${JSON.stringify(extra).slice(0, 90)} → ${r.status} ${JSON.stringify(r.body)}`); assert.match(msg(r), regex);
    };
    await recusa({ telefones: { a: 1 } }, /A lista de telefones é inválida/);
    await recusa({ telefones: 'abc' }, /A lista de telefones é inválida/);
    await recusa({ telefones: [5] }, /A lista de telefones é inválida/);
    await recusa({ telefones: [null] }, /A lista de telefones é inválida/);
    await recusa({ telefones: [{ numero: '1'.repeat(21) }] }, /O telefone muito longo \(máximo 20 caracteres\)/);
    await recusa({ telefones: [{ numero: ['1'] }] }, /O telefone inválido/);
    await recusa({ telefones: [{ numero: '1999', tipo: grande(101) }] }, /O tipo do telefone muito longo \(máximo 100 caracteres\)/);
    await recusa({ emails: { a: 1 } }, /A lista de e-mails é inválida/);
    await recusa({ emails: [{ email: grande(145) + '@x.com' }] }, /O e-mail muito longo \(máximo 150 caracteres\)/);
    await recusa({ emails: [{ email: 123 }] }, /O e-mail inválido/);
    await recusa({ contasBancarias: { a: 1 } }, /A lista de contas bancárias é inválida/);
    const ok = await api().post(`/api/pessoas/${rota}`).send(base({
      telefones: [{ numero: 19988887777 }, { numero: '' }, { numero: '  ' }, { numero: '1'.repeat(20), tipo: grande(100) }], emails: [{ email: '' }, { email: grande(138) + '@x.com' }],
    }));
    assert.equal(ok.status, 201, `${rota}: ${JSON.stringify(ok.body)}`);
    const tabelaTel = rota === 'fisicas' ? 'telefones_pf' : 'telefones_pj'; const tabelaEm = rota === 'fisicas' ? 'emails_pf' : 'emails_pj';
    assert.deepEqual((await sql(`SELECT numero FROM ${tabelaTel} WHERE pessoa_id = ? ORDER BY id`, [ok.body.dados.id])).map(t => t.numero), ['19988887777', '1'.repeat(20)]);
    assert.equal(await total(`SELECT COUNT(*) AS n FROM ${tabelaEm} WHERE pessoa_id = ?`, [ok.body.dados.id]), 1);
  }
});

test('contas bancárias: cada campo no limite da coluna (agência 20, número 30, chave PIX 150, titular 200, documento até 18 números, observação), id e banco que não são número = 422', async () => {
  const b = await banco();
  const base = { instituicao_financeira_id: b, tipo: 'corrente', agencia: '1234', numero: '5678', digito: '9' };
  const tenta = (conta, corpo = fisica({ cpf: cpfComMascara() })) => api().post('/api/pessoas/fisicas').send({ ...corpo, contasBancarias: [{ ...base, ...conta }] });
  const recusa = async (conta, regex) => {
    const r = await tenta(conta, fisica({ cpf: cpfComMascara() }));
    assert.equal(r.status, 422, `${JSON.stringify(conta).slice(0, 80)} → ${r.status} ${JSON.stringify(r.body)}`); assert.match(msg(r), regex);
  };
  await recusa({ agencia: grande(21) }, /A agência muito longa \(máximo 20 caracteres\)/);
  await recusa({ numero: grande(31) }, /O número da conta muito longo \(máximo 30 caracteres\)/);
  await recusa({ chave_pix: grande(151) }, /A chave PIX muito longa \(máximo 150 caracteres\)/);
  await recusa({ observacao: grande(5001) }, /A observação da conta muito longa/);
  await recusa({ agencia: ['1'] }, /A agência inválida/);
  await recusa({ instituicao_financeira_id: 'abc' }, /Instituição financeira inválida/);
  await recusa({ instituicao_financeira_id: { a: 1 } }, /Instituição financeira inválida/);
  await recusa({ id: 'abc' }, /Conta inválida/);
  await recusa({ conta_terceiro: true, titular: grande(201), documento_titular: '39053344705' }, /O titular muito longo \(máximo 200 caracteres\)/);
  await recusa({ conta_terceiro: true, titular: 'Terceiro', documento_titular: '1'.repeat(19) }, /O documento do titular deve ter no máximo 18 números/);
  await recusa({ conta_terceiro: true, titular: 'Terceiro', documento_titular: 39053344705 }, /O documento do titular é inválido/);
  // no limite, passa
  const ok = await tenta({ agencia: grande(20), numero: grande(30), chave_pix: grande(150), observacao: grande(5000) });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  const conta = await um('SELECT agencia, numero, chave_pix FROM contas_bancarias_pf WHERE pessoa_id = ?', [ok.body.dados.id]);
  assert.deepEqual([conta.agencia.length, conta.numero.length, conta.chave_pix.length], [20, 30, 150]);
  const terceiro = await api().post('/api/pessoas/fisicas').send({ ...fisica({ cpf: cpfComMascara() }), contasBancarias: [{ ...base, conta_terceiro: true, titular: grande(200), documento_titular: '1'.repeat(18) }] });
  assert.equal(terceiro.status, 201, JSON.stringify(terceiro.body));
});

test('jurídica — campos do cadastro: no limite passa; 1 acima (razão 200, fantasia 200, inscrição 30, CEP 9, logradouro 200, número 10, complemento 100, bairro/cidade 100, UF 2) e CNPJ longo ou que não é texto dão aviso 400', async () => {
  const limites = { nome_fantasia: 200, inscricao_estadual: 30, cep: 9, logradouro: 200, numero: 10, complemento: 100, bairro: 100, cidade: 100, estado: 2, observacoes: 5000 };
  const noLimite = {}; for (const [campo, max] of Object.entries(limites)) noLimite[campo] = campo === 'estado' ? 'SP' : (campo === 'cep' ? '123456789' : grande(max));
  assert.equal((await api().post('/api/pessoas/juridicas').send(juridica(noLimite))).status, 201);
  const id = await criarPJ();
  const antes = await total('SELECT COUNT(*) AS n FROM pessoas_juridicas');
  for (const [campo, max] of Object.entries(limites)) {
    const valor = campo === 'estado' ? 'SPX' : grande(max + 1);
    const c = await api().post('/api/pessoas/juridicas').send(juridica({ [campo]: valor }));
    assert.equal(c.status, 400, `criar ${campo}(${max}) → ${c.status} ${JSON.stringify(c.body)}`); assert.match(msg(c), /muito long[oa]/, campo);
    if (campo === 'inscricao_estadual') continue;                      // na edição da empresa a inscrição estadual não é gravada (não há campo na tela)
    const e = await api().put(`/api/pessoas/juridicas/${id}`).send({ razao_social: 'Editada B Ltda', [campo]: valor });
    assert.equal(e.status, 400, `editar ${campo}(${max}) → ${e.status}`); assert.match(msg(e), /muito long[oa]/, campo);
  }
  assert.equal(await total('SELECT COUNT(*) AS n FROM pessoas_juridicas'), antes);
  for (const [rot, extra, regex] of [['cnpj 30', { cnpj: '1'.repeat(30) }, /O CNPJ deve ter no máximo 14 números/], ['cnpj número', { cnpj: 11222333000181 }, /O CNPJ inválido/], ['cnpj lista', { cnpj: ['1'] }, /O CNPJ inválido/]]) {
    for (const [metodo, caminho] of [['post', '/api/pessoas/juridicas'], ['put', `/api/pessoas/juridicas/${id}`]]) {
      const r = await api()[metodo](caminho).send(juridica(extra)); assert.equal(r.status, 400, `${metodo} ${rot} → ${r.status}`); assert.match(msg(r), regex);
    }
  }
  assert.equal((await um('SELECT razao_social FROM pessoas_juridicas WHERE id = ?', [id])).razao_social.startsWith('Empresa Teste'), true);   // nada mudou
});

test('auxiliares (gênero, estado civil, nacionalidade, parentesco, profissão, banco) e profissões do Controle: nome de texto e no limite da coluna (50 / 100); acima é aviso 400', async () => {
  const grupos = [['generos', 50], ['estados_civis', 50], ['nacionalidades', 50], ['parentescos', 50], ['profissoes', 100], ['instituicoes_financeiras', 100]];
  for (const [tipo, max] of grupos) {
    const rota = `/api/pessoas/auxiliares/${tipo}`;
    const longo = await api().post(rota).send({ nome: grande(max + 1) });
    assert.equal(longo.status, 400, `${tipo} ${max + 1} → ${longo.status}`); assert.match(msg(longo), new RegExp(`O nome muito longo \\(máximo ${max} caracteres\\)`));
    for (const ruim of tiposErrados) { const r = await api().post(rota).send({ nome: ruim }); assert.equal(r.status, 400, `${tipo} nome=${JSON.stringify(ruim)} → ${r.status}`); assert.match(msg(r), /O nome é obrigatório/); }
    const ok = await api().post(rota).send({ nome: `x${grande(max - 1)}${tipo.slice(0, 1)}`.slice(0, max) + (tipo === 'generos' ? '' : '') });
    assert.equal(ok.status, 201, `${tipo} no limite (${max}) → ${ok.status} ${JSON.stringify(ok.body)}`);
  }
  // profissões da tela de Controle
  const lista = '/api/controle/auxiliares/profissoes';
  assert.equal((await api().post(lista).send({ nome: grande(101) })).status, 400);
  for (const ruim of tiposErrados) assert.equal((await api().post(lista).send({ nome: ruim })).status, 400, `Controle nome=${JSON.stringify(ruim)}`);
  const id = (await api().post(lista).send({ nome: 'Profissao para editar B' })).body.dados.id;
  for (const ruim of [grande(101), ...tiposErrados]) { const r = await api().put(`${lista}/${id}`).send({ nome: ruim }); assert.equal(r.status, 400, `editar ${String(JSON.stringify(ruim)).slice(0, 20)} → ${r.status}`); }
  assert.equal((await um('SELECT nome FROM profissao WHERE id = ?', [id])).nome, 'Profissao para editar b');
  assert.equal((await api().put(`${lista}/${id}`).send({ nome: grande(100) })).status, 200);
});

test('ida e volta da ficha: o que a tela recebe ao abrir a pessoa (GET) volta no salvar (PUT) sem erro e sem perder nada — física e jurídica, com contatos, conta bancária, avisos, responsável e datas', async () => {
  const b = await banco();
  const resp = await criarPF({ cpf: '' });
  const pf = await api().post('/api/pessoas/fisicas').send(fisica({
    cpf: cpfComMascara(), nome: 'Ficha Ida e Volta', data_nascimento: '1990-05-17', profissao_id: F.advogado, responsavel_id: resp, parentesco_id: F.parentesco,
    rg: '12.345.678-9', cep: '13010-000', numero: '100', estado: 'SP', observacoes: 'obs',
    telefones: [{ numero: '(19) 99999-0000', principal: true }, { numero: '(19) 3333-4444', tipo: 'comercial' }], emails: [{ email: 'ida@volta.com', principal: true }],
    contasBancarias: [{ instituicao_financeira_id: b, tipo: 'corrente', agencia: '1234', numero: '5678', digito: '9', chave_pix: 'ida@volta.com', principal: true }],
    avisos_idade: [18, 21],
  }));
  assert.equal(pf.status, 201, JSON.stringify(pf.body));
  const antes = (await api().get(`/api/pessoas/fisicas/${pf.body.dados.id}`)).body.dados;
  assert.equal(antes.telefones.length, 2); assert.equal(antes.contas_bancarias.length, 1); assert.equal(antes.avisos_idade.length, 2);
  // a tela guarda o objeto recebido e o devolve ao salvar (as contas voltam em "contasBancarias")
  const volta = await api().put(`/api/pessoas/fisicas/${antes.id}`).send({ ...antes, contasBancarias: antes.contas_bancarias });
  assert.equal(volta.status, 200, JSON.stringify(volta.body));
  const depois = (await api().get(`/api/pessoas/fisicas/${antes.id}`)).body.dados;
  for (const campo of ['nome', 'cpf', 'rg', 'cep', 'numero', 'estado', 'observacoes', 'profissao_id', 'responsavel_id', 'parentesco_id']) assert.equal(depois[campo], antes[campo], campo);
  assert.equal(String(depois.data_nascimento).slice(0, 10), String(antes.data_nascimento).slice(0, 10));
  assert.deepEqual(depois.telefones.map(t => [t.numero, t.tipo, Number(t.principal)]), antes.telefones.map(t => [t.numero, t.tipo, Number(t.principal)]));
  assert.deepEqual(depois.emails.map(e => e.email), antes.emails.map(e => e.email));
  assert.deepEqual(depois.contas_bancarias.map(c => c.id), antes.contas_bancarias.map(c => c.id));                          // a conta mantém o mesmo id
  assert.deepEqual(depois.avisos_idade.map(a => a.idade), [18, 21]);
  // jurídica
  const pj = await api().post('/api/pessoas/juridicas').send(juridica({
    razao_social: 'Empresa Ida e Volta Ltda', nome_fantasia: 'Ida e Volta', em_recuperacao_judicial: true, cep: '13010-000', estado: 'SP',
    telefones: [{ numero: '(19) 3333-0000', principal: true }], emails: [{ email: 'contato@idavolta.com' }],
    contasBancarias: [{ instituicao_financeira_id: b, tipo: 'corrente', agencia: '1', numero: '2', digito: '3', principal: true }],
  }));
  assert.equal(pj.status, 201, JSON.stringify(pj.body));
  const pjAntes = (await api().get(`/api/pessoas/juridicas/${pj.body.dados.id}`)).body.dados;
  const pjVolta = await api().put(`/api/pessoas/juridicas/${pjAntes.id}`).send({ ...pjAntes, contasBancarias: pjAntes.contas_bancarias });
  assert.equal(pjVolta.status, 200, JSON.stringify(pjVolta.body));
  const pjDepois = (await api().get(`/api/pessoas/juridicas/${pjAntes.id}`)).body.dados;
  for (const campo of ['razao_social', 'nome_fantasia', 'cnpj', 'cep', 'estado']) assert.equal(pjDepois[campo], pjAntes[campo], campo);
  assert.equal(Number(pjDepois.em_recuperacao_judicial), 1);
  assert.deepEqual(pjDepois.contas_bancarias.map(c => c.id), pjAntes.contas_bancarias.map(c => c.id));
  assert.equal(pjDepois.telefones.length, 1); assert.equal(pjDepois.emails.length, 1);
});

// ------------------------------------------------------------------ listas e buscas (pacote C)
test('listas: página e limite negativos, zero ou lixo viram o padrão (200, nunca erro); limite acima de 100 é cortado em 100; física e jurídica', async () => {
  for (const rota of ['fisicas', 'juridicas']) {
    for (const qs of ['pagina=-1&limite=-5', 'pagina=0&limite=0', 'pagina=abc&limite=abc', 'pagina=99999999999&limite=100', 'limite=-1', 'pagina=1.5&limite=2.7', 'pagina[]=1&limite[]=2', 'pagina=1e3&limite=1e2']) {
      const r = await api().get(`/api/pessoas/${rota}?${qs}`);
      assert.equal(r.status, 200, `${rota}?${qs} → ${r.status} ${JSON.stringify(r.body).slice(0, 100)}`);
      assert.ok(Array.isArray(r.body.dados.registros) && r.body.dados.registros.length <= 100, `${rota}?${qs}`);
    }
  }
  const fisicas = (await api().get('/api/pessoas/fisicas?pagina=-3&limite=-9')).body.dados;
  assert.equal(fisicas.pagina, 1); assert.equal(fisicas.limite, 20); assert.ok(fisicas.registros.length <= 20);           // padrão: página 1, 20 por página
  assert.equal((await api().get('/api/pessoas/fisicas?limite=100000')).body.dados.limite, 100);
  assert.equal((await api().get('/api/pessoas/fisicas?pagina=2&limite=3')).body.dados.pagina, 2);
});

test('busca: precisa ser texto (lista ou objeto na URL = aviso 400), até 200 caracteres, espaços das pontas não contam; vale nas listas, no "escolher pessoa" e nas duas exportações', async () => {
  const falhas = [];
  for (const caminho of ['/api/pessoas/fisicas?busca[]=a&busca[]=b', '/api/pessoas/juridicas?busca[]=a', '/api/pessoas/fisicas?busca[x]=a', '/api/pessoas/juridicas?busca[x]=a&selecao=1',
    '/api/pessoas/fisicas/exportar?busca[]=a', '/api/pessoas/juridicas/exportar?busca[x]=a', `/api/pessoas/fisicas?busca=${'a'.repeat(201)}`, `/api/pessoas/juridicas/exportar?busca=${'a'.repeat(201)}`]) {
    const r = await api().get(caminho);
    if (r.status !== 400) falhas.push(`${caminho.slice(0, 70)} → ${r.status}`);
  }
  assert.deepEqual(falhas, []);
  const nome = `Espaco${Date.now() % 100000}`;
  await criarPF({ nome });
  assert.deepEqual((await api().get(`/api/pessoas/fisicas?busca=%20%20${nome}%20%20`)).body.dados.registros.map(r => r.nome), [nome]);
  assert.equal((await api().get(`/api/pessoas/fisicas?busca=${'a'.repeat(200)}`)).status, 200);                           // 200 passa
  assert.equal((await api().get('/api/pessoas/fisicas?busca=')).status, 200);                                              // vazio = sem busca
});

test('busca: "%" e "_" são procurados como texto, não como "qualquer coisa" (física, jurídica, escolher pessoa e exportação)', async () => {
  const unico = `Curinga${Date.now() % 100000}`;
  await criarPF({ nome: `${unico} Alfa` }); await criarPF({ nome: `${unico} Beta`, cidade: '100% Campinas' });
  await criarPJ({ razao_social: `${unico} Gama Ltda` }); await criarPJ({ razao_social: `${unico} Delta Ltda`, cidade: 'Mil_Rios' });
  const n = async (rota, q, extra = '') => (await api().get(`/api/pessoas/${rota}?busca=${encodeURIComponent(q)}${extra}`)).body.dados.total;
  assert.equal(await n('fisicas', '%'), 1, 'busca "%" deve achar só quem tem % no texto');
  assert.equal(await n('fisicas', '_'), 0, 'busca "_" não deve achar todo mundo');
  assert.equal(await n('fisicas', `${unico} A_fa`), 0);
  assert.equal(await n('fisicas', `${unico} A%`), 0);
  assert.equal(await n('fisicas', '% Camp'), 1);                                                                        // o "%" é procurado no meio do texto (cidade "100% Campinas")
  assert.equal(await n('fisicas', '%', '&selecao=1'), 0);                                                                  // escolher pessoa: nome/CPF, nenhum tem %
  assert.equal(await n('juridicas', '_'), 1);                                                                              // só quem tem "_" mesmo (Mil_Rios)
  assert.equal(await n('juridicas', 'Mil_R'), 1); assert.equal(await n('juridicas', 'Mil.R'), 0); assert.equal(await n('juridicas', 'Mil%'), 0);
  assert.equal(await n('juridicas', '%', '&selecao=1'), 0);
  const xlsx = async (caminho) => { const r = await api().get(caminho).buffer(true).parse(binario); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(r.body); return wb.worksheets[0].rowCount - 1; };
  assert.equal(await xlsx(`/api/pessoas/fisicas/exportar?busca=${encodeURIComponent('%')}`), 1);
  assert.equal(await xlsx(`/api/pessoas/juridicas/exportar?busca=${encodeURIComponent('_')}`), 1);
});

test('busca COM OU SEM MÁSCARA: telefone, CPF, CNPJ, RG e PIS são achados digitados de qualquer jeito (física, jurídica, escolher pessoa e exportação)', async () => {
  const u = String(Date.now()).slice(-8);                                          // 8 dígitos únicos desta rodada
  const fone = `(41) 9${u.slice(0, 4)}-${u.slice(4)}`;                              // gravado COM máscara
  const foneSem = `4291${u}`;                                                      // gravado SEM máscara
  const cpfMasc = cpfComMascara(); const cpfDigitos = cpfMasc.replace(/\D/g, '');
  const v = u.split('').reverse().join('');                                        // outros 8 dígitos, para RG e PIS (não repetir os do telefone)
  const rg = `${v.slice(0, 2)}.${v.slice(2, 5)}.${v.slice(5)}-X`; const pisDigitos = `7${v}88`; const pis = `${pisDigitos.slice(0, 3)}.${pisDigitos.slice(3, 8)}.${pisDigitos.slice(8, 10)}-${pisDigitos.slice(10)}`;
  const a = await criarPF({ nome: `Mascara A ${u}`, cpf: cpfMasc, rg, pis, telefones: [{ numero: fone }] });
  const b = await criarPF({ nome: `Mascara B ${u}`, telefones: [{ numero: foneSem }] });
  const cnpjMasc = (() => { const d = cnpjDe(++seq); return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`; })();
  const pj = await criarPJ({ razao_social: `Mascara PJ ${u} Ltda`, cnpj: cnpjMasc, telefones: [{ numero: `(11) 3${u.slice(0, 3)}-${u.slice(3, 7)}` }] });
  const ids = async (rota, q, extra = '') => (await api().get(`/api/pessoas/${rota}?busca=${encodeURIComponent(q)}${extra}`)).body.dados.registros.map(r => r.id);
  const so = async (rota, q, esperado, extra = '') => assert.deepEqual((await ids(rota, q, extra)).sort((x, y) => x - y), [].concat(esperado).sort((x, y) => x - y), `${rota}?busca=${q}${extra}`);
  // telefone gravado COM máscara: acha com máscara completa, só com números, com pedaço e com a máscara parcial
  await so('fisicas', fone, a);
  await so('fisicas', `419${u}`, a);
  await so('fisicas', `9${u.slice(0, 4)}-${u.slice(4)}`, a);
  await so('fisicas', `9${u}`, a);
  await so('fisicas', u, [a, b]);                                                                                          // os 8 números do meio: aparecem nos dois telefones (com e sem máscara)
  await so('fisicas', `(41) 9${u.slice(0, 4)}`, a);
  // telefone gravado SEM máscara: acha digitado COM máscara
  await so('fisicas', foneSem, b);
  await so('fisicas', `(42) 91${u.slice(0, 4)}-${u.slice(4)}`, b);
  await so('fisicas', `42 91${u.slice(0, 4)} ${u.slice(4)}`, b);
  // CPF: com e sem pontuação, na tela e no "escolher pessoa"
  await so('fisicas', cpfMasc, a); await so('fisicas', cpfDigitos, a);
  await so('fisicas', cpfMasc, a, '&selecao=1'); await so('fisicas', cpfDigitos, a, '&selecao=1');
  // RG e PIS gravados com máscara: acha só com números (o RG também com a máscara completa)
  await so('fisicas', v, a);                                                                                              // RG sem máscara (e o PIS também contém esses números: é a mesma pessoa)
  await so('fisicas', rg, a);
  await so('fisicas', pis, a);
  await so('fisicas', pisDigitos, a);
  // jurídica: CNPJ com e sem pontuação, telefone com e sem máscara
  await so('juridicas', cnpjMasc, pj); await so('juridicas', cnpjMasc.replace(/\D/g, ''), pj);
  await so('juridicas', cnpjMasc, pj, '&selecao=1'); await so('juridicas', cnpjMasc.replace(/\D/g, ''), pj, '&selecao=1');
  await so('juridicas', `(11) 3${u.slice(0, 3)}-${u.slice(3, 7)}`, pj); await so('juridicas', `113${u.slice(0, 7)}`, pj);
  // nome com número no meio NÃO é tratado como telefone (senão "Maria 2" acharia todo telefone com 2)
  assert.deepEqual(await ids('fisicas', `Mascara A ${u}`), [a]);
  // exportar usa a mesma busca: com e sem máscara
  const nomes = async (caminho) => { const r = await api().get(caminho).buffer(true).parse(binario); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(r.body); const ws = wb.worksheets[0]; const v = []; ws.eachRow((row, i) => { if (i > 1) v.push(row.getCell(1).value); }); return v; };
  assert.deepEqual(await nomes(`/api/pessoas/fisicas/exportar?busca=${encodeURIComponent(`419${u}`)}`), [`Mascara A ${u}`]);
  assert.deepEqual(await nomes(`/api/pessoas/fisicas/exportar?busca=${encodeURIComponent(cpfMasc)}`), [`Mascara A ${u}`]);
  assert.deepEqual(await nomes(`/api/pessoas/juridicas/exportar?busca=${encodeURIComponent(cnpjMasc.replace(/\D/g, ''))}`), [`Mascara PJ ${u} Ltda`]);
});

test('outras rotas de Pessoas: valores que não são texto em unificar, WhatsApp, SMS, e-mail avulso, parabéns e aniversariantes dão aviso, nunca erro interno', async () => {
  const falhas = [];
  const pf = await criarPF();
  for (const rota of ['fisicas', 'juridicas']) for (const corpo of [{ principal_id: 'abc', duplicados_ids: [1] }, { principal_id: 1, duplicados_ids: 'abc' }, { principal_id: 1, duplicados_ids: [{}] }, { principal_id: { a: 1 }, duplicados_ids: [2] }]) {
    const r = await api().post(`/api/pessoas/${rota}/unificar`).send(corpo); if (r.status >= 500) falhas.push(`unificar ${rota} ${JSON.stringify(corpo)} → ${r.status}`);
  }
  for (const [rot, metodo, caminho, corpo] of [
    ['zap telefone objeto', 'post', '/api/pessoas/registrar-zap', { telefone: { a: 1 } }], ['zap telefone lista', 'post', '/api/pessoas/registrar-zap', { telefone: ['1'] }],
    ['sms número objeto', 'post', '/api/pessoas/enviar-sms', { numero: { a: 1 }, mensagem: 'x' }], ['email para lista', 'post', '/api/pessoas/enviar-email', { para: ['a@b.com'], assunto: 'a', mensagem: 'b' }],
    ['parabéns canal objeto', 'post', `/api/pessoas/${pf}/parabens`, { canal: { a: 1 } }], ['parabéns id abc', 'post', '/api/pessoas/abc/parabens', { canal: 'whatsapp' }], ['parabéns id abc GET', 'get', '/api/pessoas/abc/parabens', undefined],
    ['aniversariantes mês lixo', 'get', '/api/pessoas/aniversariantes?filtro=mes&mes=abc', undefined], ['aniversariantes filtro lista', 'get', '/api/pessoas/aniversariantes?filtro[]=x', undefined]]) {
    const r = await api()[metodo](caminho).send(corpo); if (r.status >= 500) falhas.push(`${rot} → ${r.status}`);
  }
  assert.deepEqual(falhas, []);
});

// AUDITORIA 25/10/2026 (item 3b): as conferências de vínculo da unificação NÃO podem ser puladas quando o banco falha — antes o erro era só
// registrado e a unificação seguia, apagando um duplicado que podia estar em uso. A falha é simulada tirando a tabela do lugar por um instante.
async function comTabelaIndisponivel(tabela, fn) {
  const provisorio = `${tabela}_fora_do_lugar`;
  await sql(`RENAME TABLE ${tabela} TO ${provisorio}`);
  try { await fn(); } finally { await sql(`RENAME TABLE ${provisorio} TO ${tabela}`); }
}

test('unificar: se uma conferência de vínculo falhar no banco, a unificação NÃO segue (nada é apagado)', async () => {
  const casos = [
    ['fisicas', 'pessoas_fisicas', criarPF, 'pericia_local_reu'],
    ['fisicas', 'pessoas_fisicas', criarPF, 'pendencia_documento'],
    ['fisicas', 'pessoas_fisicas', criarPF, 'pessoas_avisos_idade'],
    ['juridicas', 'pessoas_juridicas', criarPJ, 'pericia_local_reu'],
    ['juridicas', 'pessoas_juridicas', criarPJ, 'pendencia_documento'],
  ];
  const falhas = [];
  for (const [rota, tabelaPessoa, criar, tabela] of casos) {
    const principal = await criar({ cpf: '', cnpj: '' }); const duplicado = await criar({ cpf: '', cnpj: '' });
    await comTabelaIndisponivel(tabela, async () => {
      const r = await api().post(`/api/pessoas/${rota}/unificar`).send({ principal_id: principal, duplicados_ids: [duplicado] });
      if (r.status < 500) falhas.push(`${rota} sem ${tabela} → ${r.status} (unificou)`);
    });
    if (await total(`SELECT COUNT(*) AS n FROM ${tabelaPessoa} WHERE id IN (?, ?)`, [principal, duplicado]) !== 2) falhas.push(`${rota} sem ${tabela}: um cadastro foi apagado`);
  }
  assert.deepEqual(falhas, []);
});
