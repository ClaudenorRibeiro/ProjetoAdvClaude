// Dois pontos sem nenhum teste até a varredura de cobertura de 22/12/2026:
// GET /public/info (dados do escritório exibidos na tela de login — nome, logo, título da aba)
// e GET /configuracoes/servidor-hora (relógio com fuso do servidor, em Configurações > admin).
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const request = require('supertest');

const { carregarAmbienteTeste } = require('../support/testEnvironment');
const { recriarBancoTeste, conectarBancoTeste } = require('../support/testDatabase');

carregarAmbienteTeste();
const { criarApp } = require('../../src/app');
const { pool } = require('../../src/config/database');

let app;
const token = (id, nivel, sessao) => jwt.sign({ id, nome: `Teste ${id}`, nivel, tipo: 'advogado', sessao }, process.env.JWT_SECRET, { expiresIn: '1h' });
async function sql(q, params = []) {
  const conn = await conectarBancoTeste();
  try { return (await conn.execute(q, params))[0]; } finally { await conn.end(); }
}
const um = async (q, p) => (await sql(q, p))[0];

test.before(async () => {
  await recriarBancoTeste();
  app = criarApp();
});
test.after(async () => pool.end());

test('GET /public/info: devolve nome/logo/título do ÚNICO escritório, sem exigir login; traz só esses 3 campos (nada sensível)', async () => {
  const r = await request(app).get('/api/public/info');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.dados, { nome: 'Escritório Automatizado', logo_base64: null, titulo_aba: null });

  await sql("UPDATE configuracoes_escritorio SET logo_base64 = 'data:image/png;base64,AAAA', titulo_aba = 'Meu Escritório' WHERE id = 1");
  const depois = await request(app).get('/api/public/info');
  assert.deepEqual(depois.body.dados, { nome: 'Escritório Automatizado', logo_base64: 'data:image/png;base64,AAAA', titulo_aba: 'Meu Escritório' });
  // nunca vaza outros dados do escritório (endereço, e-mail de alerta, chaves de integração, etc.)
  assert.deepEqual(Object.keys(depois.body.dados).sort(), ['logo_base64', 'nome', 'titulo_aba']);
});

test('GET /public/info: sem NENHUM registro em configuracoes_escritorio, devolve o padrão (nunca erro)', async () => {
  await sql('DELETE FROM configuracoes_escritorio WHERE id = 1');
  const r = await request(app).get('/api/public/info');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.dados, { nome: 'Sistema de Advocacia', logo_base64: null, titulo_aba: null });
  // devolve o registro de configuração pro resto dos testes do arquivo
  await sql("INSERT INTO configuracoes_escritorio (id, nome, setup_concluido) VALUES (1, 'Escritório Automatizado', 1)");
});

test('GET /configuracoes/servidor-hora: só administrador; devolve ISO, fuso IANA e a sigla abreviada', async () => {
  const admin = token(1, 1, 'sessao-admin');
  const comum = token(2, 2, 'sessao-usuario');

  assert.equal((await request(app).get('/api/configuracoes/servidor-hora')).status, 401, 'sem login');
  assert.equal((await request(app).get('/api/configuracoes/servidor-hora').set('Authorization', `Bearer ${comum}`)).status, 403, 'usuário comum não é admin');

  const r = await request(app).get('/api/configuracoes/servidor-hora').set('Authorization', `Bearer ${admin}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(Object.keys(r.body.dados).sort(), ['fuso_abrev', 'fuso_horario', 'iso']);
  assert.match(r.body.dados.iso, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/, 'formato ISO 8601 em UTC');
  assert.equal(typeof r.body.dados.fuso_horario, 'string');
  assert.ok(r.body.dados.fuso_horario.length > 0);
  // a hora devolvida bate com "agora" (margem de alguns segundos pro tempo da chamada)
  assert.ok(Math.abs(new Date(r.body.dados.iso).getTime() - Date.now()) < 5000, 'hora do servidor não pode estar muito longe de agora');
});
