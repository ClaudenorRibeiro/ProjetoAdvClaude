// Cabeçalho clicável da tela de Pendências de Documentos (Cliente, Aberta há, Avisar em, Situação).
// Contra MySQL real isolado. Esta rota não tem paginação (devolve a lista inteira em "dados").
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
const api = (token = admin) => ({ get: p => request(app).get(p).set('Authorization', `Bearer ${token}`) });
async function sql(q, params = []) {
  const conn = await conectarBancoTeste();
  try { return (await conn.execute(q, params))[0]; } finally { await conn.end(); }
}

test.before(async () => {
  await recriarBancoTeste();
  app = criarApp();
  admin = jwt.sign({ id: 1, nome: 'Teste 1', nivel: 1, tipo: 'advogado', sessao: 'sessao-admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
});
test.after(async () => pool.end());

async function novaPendencia({ nome, diasAberta, dataAviso }) {
  const pessoaId = (await sql('INSERT INTO pessoas_fisicas (nome, cpf) VALUES (?, NULL)', [nome])).insertId;
  const pendId = (await sql(
    "INSERT INTO pendencia_documento (tipo_pessoa, pessoa_id, status, criado_em, criado_por) VALUES ('fisica', ?, 'aberta', DATE_SUB(NOW(), INTERVAL ? DAY), 1)",
    [pessoaId, diasAberta])).insertId;
  if (dataAviso) {
    await sql(
      'INSERT INTO pendencia_documento_responsavel (pendencia_id, usuario_id, data_aviso) VALUES (?, 1, ?)',
      [pendId, dataAviso]);
  }
  return pendId;
}

test('cabeçalho clicável (ordenar=cliente/aberta_ha/avisar_em/situacao): ordena crescente e decrescente; campo/direção inválidos mantêm o padrão', async () => {
  const marca = `Pend${Date.now() % 100000}`;
  const zebra = await novaPendencia({ nome: `${marca} Zebra`, diasAberta: 1, dataAviso: '2099-03-10' });
  const abelha = await novaPendencia({ nome: `${marca} Abelha`, diasAberta: 10, dataAviso: '2099-03-01' });
  const mamba = await novaPendencia({ nome: `${marca} Mamba`, diasAberta: 5, dataAviso: '2099-03-20' });
  const nomes = async (q) => (await api().get(`/api/pendencias-documento?status=aberta&busca=${marca}&${q}`)).body.dados.map(x => x.cliente_nome);

  assert.deepEqual(await nomes('ordenar=cliente&direcao=ASC'), [`${marca} Abelha`, `${marca} Mamba`, `${marca} Zebra`]);
  assert.deepEqual(await nomes('ordenar=cliente&direcao=DESC'), [`${marca} Zebra`, `${marca} Mamba`, `${marca} Abelha`]);
  // aberta há: zebra(1) < mamba(5) < abelha(10)
  assert.deepEqual(await nomes('ordenar=aberta_ha&direcao=ASC'), [`${marca} Zebra`, `${marca} Mamba`, `${marca} Abelha`]);
  assert.deepEqual(await nomes('ordenar=aberta_ha&direcao=DESC'), [`${marca} Abelha`, `${marca} Mamba`, `${marca} Zebra`]);
  // avisar em: abelha (03-01) < zebra (03-10) < mamba (03-20)
  assert.deepEqual(await nomes('ordenar=avisar_em&direcao=ASC'), [`${marca} Abelha`, `${marca} Zebra`, `${marca} Mamba`]);
  assert.deepEqual(await nomes('ordenar=avisar_em&direcao=DESC'), [`${marca} Mamba`, `${marca} Zebra`, `${marca} Abelha`]);
  // campo fora do mapa, ou direção inválida: cai no padrão (por avisar_em, sem data por último)
  const padrao = await nomes('');
  assert.deepEqual(await nomes('ordenar=coisa_inventada&direcao=ASC'), padrao);
  assert.deepEqual(await nomes('ordenar=cliente&direcao=lixo'), padrao);

  // situação: a coluna é um ENUM('aberta','resolvida','cancelada') — o MySQL ordena pela ORDEM DECLARADA
  // do enum, não alfabética. zebra fica aberta, mamba vira resolvida, abelha vira cancelada.
  await sql("UPDATE pendencia_documento SET status = 'resolvida' WHERE id = ?", [mamba]);
  await sql("UPDATE pendencia_documento SET status = 'cancelada' WHERE id = ?", [abelha]);
  const nomesTodas = async (q) => (await api().get(`/api/pendencias-documento?status=todas&busca=${marca}&${q}`)).body.dados.map(x => x.cliente_nome);
  assert.deepEqual(await nomesTodas('ordenar=situacao&direcao=ASC'), [`${marca} Zebra`, `${marca} Mamba`, `${marca} Abelha`]);
  assert.deepEqual(await nomesTodas('ordenar=situacao&direcao=DESC'), [`${marca} Abelha`, `${marca} Mamba`, `${marca} Zebra`]);
  assert.ok(zebra && abelha && mamba);
});
