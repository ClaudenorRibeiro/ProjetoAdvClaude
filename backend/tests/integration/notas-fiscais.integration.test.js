// Nota Fiscal (NFS-e): configuração (ativar/desativar, certificado, alíquota/retenção
// fixo-ou-perguntar) e emissão a partir de uma parcela/multa recebida.
//
// IMPORTANTE: o passo que realmente FALA com o governo (`enviarNfse`) não pode ser
// confirmado aqui nem na bateria completa do usuário — exige um certificado e-CNPJ real
// e acesso à rede do Emissor Nacional. Os testes abaixo usam um certificado AUTOASSINADO
// (gerado na hora, só para testar o MECANISMO) e aceitam que a emissão real termine em
// 'erro' (rede/validação) — o que importa aqui é que o sistema nunca quebra e sempre
// grava o que aconteceu (nunca fica "pendente" ou "enviando" para sempre, nem perde o erro).
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const forge = require('node-forge');

const { carregarAmbienteTeste } = require('../support/testEnvironment');
const { recriarBancoTeste, conectarBancoTeste } = require('../support/testDatabase');

carregarAmbienteTeste();
process.env.NFSE_CRYPTO_KEY = process.env.NFSE_CRYPTO_KEY || 'chave_de_teste_bem_longa_32_caracteres_ou_mais';
const { criarApp } = require('../../src/app');
const { pool } = require('../../src/config/database');

let app; let admin;
const F = {};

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

function certificadoTesteBase64(senha = 'senha123') {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey; cert.serialNumber = '01';
  cert.validity.notBefore = new Date(); cert.validity.notAfter = new Date(Date.now() + 365 * 864e5);
  const attrs = [{ name: 'commonName', value: 'ESCRITORIO TESTE:26307127000141' }];
  cert.setSubject(attrs); cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, cert, senha);
  return Buffer.from(forge.asn1.toDer(p12Asn1).getBytes(), 'binary').toString('base64');
}

async function novoAcordoPago({ valor = 1000 } = {}) {
  const r = await api().post('/api/financeiro/processo/1/acordo').send({
    tipo: 'avulso', descricao: 'Honorários combinados à parte', valor_total: valor, qtd_parcelas: 1, data_primeira: '2027-06-05',
    parcelas: [{ numero: 1, vencimento: '2027-06-05', valor_bruto: valor, honor_tipo: 'percent', honor_percentual: 30, multa_percentual: 10 }],
    beneficiario_cliente_tipo: 'fisica', beneficiario_cliente_id: F.clienteId, beneficiario_cliente_conta_id: F.contaClienteId,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const parcelaId = (await um('SELECT id FROM acordo_parcela WHERE acordo_id = ? ORDER BY numero LIMIT 1', [r.body.dados.id])).id;
  const pago = await api().put(`/api/financeiro/parcela/${parcelaId}/pagar`)
    .send({ recebido_em: '2027-06-06', recebimento_forma_id: F.formaAmbos, recebimento_conta_financeira_id: F.contaBanco, recebimento_identificacao: 'PIX-NF' });
  assert.equal(pago.status, 200, JSON.stringify(pago.body));
  return { acordoId: r.body.dados.id, parcelaId };
}

test.before(async () => {
  await recriarBancoTeste();
  F.banco = (await sql("INSERT INTO instituicao_financeira (nome, ativo) VALUES ('Banco de Teste', 1)")).insertId;
  F.contaBanco = (await sql("INSERT INTO conta_financeira (instituicao_financeira_id, nome, tipo, ativo, principal) VALUES (?, 'Conta principal', 'bancaria', 1, 1)", [F.banco])).insertId;
  F.formaAmbos = 1;
  F.clienteId = (await sql("INSERT INTO pessoas_fisicas (nome, cpf) VALUES ('Cliente Beneficiário NF', '52998224725')")).insertId;
  await sql("INSERT INTO tbltituloprocautor (proc_id, tipo_pessoa, pessoa_id) VALUES (1, 'fisica', ?)", [F.clienteId]);
  app = criarApp();
  admin = token(1, 1, 'sessao-admin');
  const c1 = await api().post(`/api/financeiro/beneficiario/fisica/${F.clienteId}/conta`).send({ instituicao_financeira_id: F.banco, agencia: '0001', numero: '12345', digito: '6', principal: true });
  F.contaClienteId = c1.body.dados.id;
});
test.after(async () => pool.end());

test('situacao-ativa: começa desligada (sem configuração nenhuma)', async () => {
  const r = await api().get('/api/financeiro/notas-fiscais/situacao-ativa');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.dados.ativo, false);
});

test('configuração: não deixa ativar sem os dados fiscais obrigatórios nem sem certificado', async () => {
  const semNada = await api().put('/api/configuracoes/integracoes/nfse').send({ ativo: true });
  assert.equal(semNada.status, 400);
  assert.match(semNada.body.mensagem, /dados fiscais obrigatórios/i);

  const semCertificado = await api().put('/api/configuracoes/integracoes/nfse').send({
    ativo: true, cnpj: '26307127000141', inscricaoMunicipal: '000000055797326',
    codigoMunicipio: '3550308', codigoTributacaoNacional: '1714001',
  });
  assert.equal(semCertificado.status, 400);
  assert.match(semCertificado.body.mensagem, /certificado/i);
});

test('configuração: certificado com senha errada é recusado; com senha certa, salva e nunca devolve o segredo', async () => {
  const certificadoBase64 = certificadoTesteBase64('senha-certa');

  const senhaErrada = await api().put('/api/configuracoes/integracoes/nfse').send({
    ativo: false, certificadoBase64, certificadoSenha: 'senha-errada',
  });
  assert.equal(senhaErrada.status, 400);

  const ok = await api().put('/api/configuracoes/integracoes/nfse').send({
    ativo: true, cnpj: '26307127000141', inscricaoMunicipal: '000000055797326',
    codigoMunicipio: '3550308', codigoTributacaoNacional: '1714001', codigoTributacaoMunicipal: '1714001001',
    aliquotaSimplesModo: 'fixa', aliquotaSimplesValor: 8.79, retencaoIssModo: 'fixa', retencaoIssFixo: false,
    certificadoBase64, certificadoSenha: 'senha-certa',
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));

  const busca = await api().get('/api/configuracoes/integracoes');
  assert.equal(busca.status, 200);
  const nfse = busca.body.dados.nfse;
  assert.equal(nfse.ativo, true);
  assert.equal(nfse.certificadoDefinido, true);
  assert.ok(nfse.certificadoValidade);
  assert.equal(nfse.certificadoCifrado, undefined);
  assert.equal(nfse.certificadoSenhaCifrada, undefined);
  assert.equal(nfse.certificadoSenha, undefined);
});

test('configuração: salvar outro campo sem reenviar o certificado NÃO apaga o certificado já salvo', async () => {
  const antes = (await api().get('/api/configuracoes/integracoes')).body.dados.nfse;
  assert.equal(antes.certificadoDefinido, true);

  const r = await api().put('/api/configuracoes/integracoes/nfse').send({
    ativo: true, cnpj: '26307127000141', inscricaoMunicipal: '000000055797326',
    codigoMunicipio: '3550308', codigoTributacaoNacional: '1714001',
    aliquotaSimplesModo: 'fixa', aliquotaSimplesValor: 9.00, retencaoIssModo: 'fixa', retencaoIssFixo: false,
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));

  const depois = (await api().get('/api/configuracoes/integracoes')).body.dados.nfse;
  assert.equal(depois.certificadoDefinido, true);
  assert.equal(depois.aliquotaSimplesValor, 9);
});

test('configuração: próximo número de DPS — mudar exige senha do administrador; manter o mesmo valor não exige', async () => {
  // Inclui alíquota/retenção (igual ao teste anterior) — salvar aqui reescreve a configuração
  // inteira, e os testes de emissão mais abaixo precisam dessa alíquota continuar configurada.
  const base = { ativo: true, cnpj: '26307127000141', inscricaoMunicipal: '000000055797326', codigoMunicipio: '3550308', codigoTributacaoNacional: '1714001',
    aliquotaSimplesModo: 'fixa', aliquotaSimplesValor: 9.00, retencaoIssModo: 'fixa', retencaoIssFixo: false };
  const atual = () => api().get('/api/configuracoes/integracoes').then(r => r.body.dados.nfse.proximoNumeroDps);

  assert.equal(await atual(), 1);  // ninguém mexeu ainda: continua no padrão

  // Sem senha = recusado, e o número não muda.
  const semSenha = await api().put('/api/configuracoes/integracoes/nfse').send({ ...base, proximoNumeroDps: 500 });
  assert.equal(semSenha.status, 400);
  assert.match(semSenha.body.mensagem, /confirme sua senha/i);
  assert.equal(await atual(), 1);

  // Senha errada = recusado (403), e o número não muda.
  const senhaErrada = await api().put('/api/configuracoes/integracoes/nfse').send({ ...base, proximoNumeroDps: 500, senhaConfirmacao: 'Errada@123' });
  assert.equal(senhaErrada.status, 403);
  assert.match(senhaErrada.body.mensagem, /senha incorreta/i);
  assert.equal(await atual(), 1);

  // Senha certa = aceito, o número muda e fica gravado.
  const senhaCerta = await api().put('/api/configuracoes/integracoes/nfse').send({ ...base, proximoNumeroDps: 500, senhaConfirmacao: 'TesteSeguro123!' });
  assert.equal(senhaCerta.status, 200, JSON.stringify(senhaCerta.body));
  assert.equal(await atual(), 500);

  // Salvar de novo com o MESMO número (500): não é mudança, não pede senha.
  const mesmoNumero = await api().put('/api/configuracoes/integracoes/nfse').send({ ...base, proximoNumeroDps: 500 });
  assert.equal(mesmoNumero.status, 200, JSON.stringify(mesmoNumero.body));
  assert.equal(await atual(), 500);

  // Salvar sem mandar o campo (tela não mexeu nele): mantém o valor gravado, sem senha.
  const semCampo = await api().put('/api/configuracoes/integracoes/nfse').send(base);
  assert.equal(semCampo.status, 200, JSON.stringify(semCampo.body));
  assert.equal(await atual(), 500);
});

test('configuração: próximo número de DPS — só inteiro positivo até 15 dígitos; valor inválido não grava nem precisa de senha', async () => {
  const base = { ativo: true, cnpj: '26307127000141', inscricaoMunicipal: '000000055797326', codigoMunicipio: '3550308', codigoTributacaoNacional: '1714001',
    aliquotaSimplesModo: 'fixa', aliquotaSimplesValor: 9.00, retencaoIssModo: 'fixa', retencaoIssFixo: false };
  for (const invalido of [0, -5, 1.5, 'abc', 1000000000000000, [1, 2], { a: 1 }]) {
    const r = await api().put('/api/configuracoes/integracoes/nfse').send({ ...base, proximoNumeroDps: invalido, senhaConfirmacao: 'TesteSeguro123!' });
    assert.equal(r.status, 400, `valor ${JSON.stringify(invalido)} deveria ser recusado`);
  }
  assert.equal((await api().get('/api/configuracoes/integracoes')).body.dados.nfse.proximoNumeroDps, 500);  // nada mudou
});

test('situacao-ativa: agora reflete ativada, com os modos de alíquota/retenção', async () => {
  const r = await api().get('/api/financeiro/notas-fiscais/situacao-ativa');
  assert.equal(r.body.dados.ativo, true);
  assert.equal(r.body.dados.aliquotaSimplesModo, 'fixa');
  assert.equal(r.body.dados.retencaoIssModo, 'fixa');
});

test('emitir: recusa parcela ainda não recebida', async () => {
  const r = await api().post('/api/financeiro/processo/1/acordo').send({
    tipo: 'avulso', descricao: 'X', valor_total: 500, qtd_parcelas: 1, data_primeira: '2027-07-05',
    parcelas: [{ numero: 1, vencimento: '2027-07-05', valor_bruto: 500, honor_tipo: 'percent', honor_percentual: 30, multa_percentual: 10 }],
    beneficiario_cliente_tipo: 'fisica', beneficiario_cliente_id: F.clienteId, beneficiario_cliente_conta_id: F.contaClienteId,
  });
  const parcelaId = (await um('SELECT id FROM acordo_parcela WHERE acordo_id = ? LIMIT 1', [r.body.dados.id])).id;

  const emissao = await api().post('/api/financeiro/notas-fiscais').send({
    origemTipo: 'parcela', origemId: parcelaId, valor: 150, descricao: 'Honorários',
    tomadorTipo: 'fisica', tomadorPessoaId: F.clienteId,
  });
  assert.equal(emissao.status, 400);
  assert.match(emissao.body.mensagem, /depois de receber/i);
});

test('emitir: parcela paga gera a nota (reserva o número de DPS) e nunca deixa "enviando" parado — termina emitida ou com erro registrado', async () => {
  const { parcelaId } = await novoAcordoPago({ valor: 1000 });

  const emissao = await api().post('/api/financeiro/notas-fiscais').send({
    origemTipo: 'parcela', origemId: parcelaId, valor: 300, descricao: 'HONORÁRIOS ADVOCATÍCIOS NO IMPORTE DE 30% REFERENTE X NO PROCESSO Y',
    tomadorTipo: 'fisica', tomadorPessoaId: F.clienteId,
  });
  assert.equal(emissao.status, 200, JSON.stringify(emissao.body));
  assert.ok(['emitida', 'erro'].includes(emissao.body.dados.status), `status inesperado: ${emissao.body.dados.status}`);

  const linha = await um('SELECT * FROM nota_fiscal WHERE origem_tipo = ? AND origem_id = ?', ['parcela', parcelaId]);
  assert.ok(linha, 'a nota deveria ter sido gravada no banco');
  assert.ok(['emitida', 'erro'].includes(linha.status));
  assert.ok(linha.numero_dps > 0);
  if (linha.status === 'erro') assert.ok(linha.mensagem_erro, 'erro sem mensagem gravada');
});

test('emitir: quando o governo recusa, a mensagem gravada traz a RESPOSTA INTEIRA (não um campo adivinhado que pode nunca bater)', async () => {
  const nfseService = require('../../src/services/nfseService');
  const original = nfseService.enviarNfse;
  try {
    // corpo como OBJETO (ex.: { codigo: 'E0237', mensagem: 'tpRetISSQN inválido' }) — nomes de campo
    // nunca confirmados contra a documentação oficial do governo (ver nfseService.js)
    nfseService.enviarNfse = async () => ({ statusCode: 400, corpo: { codigo: 'E0237', mensagem: 'tpRetISSQN inválido' } });
    const { parcelaId: p1 } = await novoAcordoPago({ valor: 200 });
    const r1 = await api().post('/api/financeiro/notas-fiscais').send({
      origemTipo: 'parcela', origemId: p1, valor: 60, descricao: 'Honorários objeto',
      tomadorTipo: 'fisica', tomadorPessoaId: F.clienteId,
    });
    assert.equal(r1.status, 200, JSON.stringify(r1.body));
    assert.equal(r1.body.dados.status, 'erro');
    const linha1 = await um('SELECT mensagem_erro FROM nota_fiscal WHERE origem_tipo = ? AND origem_id = ?', ['parcela', p1]);
    assert.match(linha1.mensagem_erro, /HTTP 400/);
    assert.match(linha1.mensagem_erro, /E0237/);
    assert.match(linha1.mensagem_erro, /tpRetISSQN inválido/);

    // corpo como TEXTO puro (governo pode devolver texto simples, não JSON)
    nfseService.enviarNfse = async () => ({ statusCode: 422, corpo: 'Certificado não autorizado para este CNPJ' });
    const { parcelaId: p2 } = await novoAcordoPago({ valor: 200 });
    const r2 = await api().post('/api/financeiro/notas-fiscais').send({
      origemTipo: 'parcela', origemId: p2, valor: 60, descricao: 'Honorários texto',
      tomadorTipo: 'fisica', tomadorPessoaId: F.clienteId,
    });
    assert.equal(r2.body.dados.status, 'erro');
    const linha2 = await um('SELECT mensagem_erro FROM nota_fiscal WHERE origem_tipo = ? AND origem_id = ?', ['parcela', p2]);
    assert.match(linha2.mensagem_erro, /HTTP 422/);
    assert.match(linha2.mensagem_erro, /Certificado não autorizado para este CNPJ/);

    // sucesso continua funcionando com o mesmo mecanismo mockado (não quebrou o caminho feliz)
    nfseService.enviarNfse = async () => ({
      statusCode: 200,
      corpo: { chaveAcesso: 'CHAVE-TESTE-123', nfseXmlGZipB64: nfseService.compactarBase64('<NFSe><infNFSe><nNFSe>000777</nNFSe></infNFSe></NFSe>') },
    });
    const { parcelaId: p3 } = await novoAcordoPago({ valor: 200 });
    const r3 = await api().post('/api/financeiro/notas-fiscais').send({
      origemTipo: 'parcela', origemId: p3, valor: 60, descricao: 'Honorários sucesso mockado',
      tomadorTipo: 'fisica', tomadorPessoaId: F.clienteId,
    });
    assert.equal(r3.body.dados.status, 'emitida', JSON.stringify(r3.body));
    const linha3 = await um('SELECT numero_nfse, chave_acesso, mensagem_erro FROM nota_fiscal WHERE origem_tipo = ? AND origem_id = ?', ['parcela', p3]);
    assert.deepEqual({ numero: linha3.numero_nfse, chave: linha3.chave_acesso, erro: linha3.mensagem_erro }, { numero: '777', chave: 'CHAVE-TESTE-123', erro: null });
  } finally {
    nfseService.enviarNfse = original;
  }
});

test('emitir: recusa criar uma segunda nota para a mesma parcela (evita duplicar/gastar número de DPS à toa)', async () => {
  const { parcelaId } = await novoAcordoPago({ valor: 500 });
  const primeira = await api().post('/api/financeiro/notas-fiscais').send({
    origemTipo: 'parcela', origemId: parcelaId, valor: 150, descricao: 'Honorários',
    tomadorTipo: 'fisica', tomadorPessoaId: F.clienteId,
  });
  assert.equal(primeira.status, 200, JSON.stringify(primeira.body));

  const segunda = await api().post('/api/financeiro/notas-fiscais').send({
    origemTipo: 'parcela', origemId: parcelaId, valor: 150, descricao: 'Honorários de novo',
    tomadorTipo: 'fisica', tomadorPessoaId: F.clienteId,
  });
  assert.equal(segunda.status, 400);
  assert.match(segunda.body.mensagem, /já existe uma nota fiscal/i);
});

test('emitir: uma nota CANCELADA não bloqueia gerar outra pra mesma parcela (emitida/erro continuam bloqueando)', async () => {
  const nfseService = require('../../src/services/nfseService');
  const originalEnviarNfse = nfseService.enviarNfse;
  const originalEnviarEvento = nfseService.enviarEventoCancelamento;
  try {
    nfseService.enviarNfse = async () => ({
      statusCode: 200,
      corpo: { chaveAcesso: 'CHAVE-REGERAR-TESTE', nfseXmlGZipB64: nfseService.compactarBase64('<NFSe><infNFSe><nNFSe>001002</nNFSe></infNFSe></NFSe>') },
    });
    const { parcelaId } = await novoAcordoPago({ valor: 200 });
    await api().post('/api/financeiro/notas-fiscais').send({
      origemTipo: 'parcela', origemId: parcelaId, valor: 60, descricao: 'Primeira nota, vai ser cancelada',
      tomadorTipo: 'fisica', tomadorPessoaId: F.clienteId,
    });
    const notaId = (await um('SELECT id FROM nota_fiscal WHERE origem_tipo = ? AND origem_id = ?', ['parcela', parcelaId])).id;

    // ainda emitida: continua bloqueando uma segunda
    const bloqueada = await api().post('/api/financeiro/notas-fiscais').send({
      origemTipo: 'parcela', origemId: parcelaId, valor: 60, descricao: 'Tentando de novo antes de cancelar',
      tomadorTipo: 'fisica', tomadorPessoaId: F.clienteId,
    });
    assert.equal(bloqueada.status, 400);
    assert.match(bloqueada.body.mensagem, /já existe uma nota fiscal/i);

    nfseService.enviarEventoCancelamento = async () => ({ statusCode: 200, corpo: { status: 'aceito' } });
    const cancelada = await api().post(`/api/financeiro/notas-fiscais/${notaId}/cancelar`).send({ codMotivo: 1, motivo: 'Erro no valor lançado na nota' });
    assert.equal(cancelada.status, 200, JSON.stringify(cancelada.body));

    // agora cancelada: libera gerar outra nota pra mesma parcela
    const nova = await api().post('/api/financeiro/notas-fiscais').send({
      origemTipo: 'parcela', origemId: parcelaId, valor: 60, descricao: 'Nota nova depois do cancelamento',
      tomadorTipo: 'fisica', tomadorPessoaId: F.clienteId,
    });
    assert.equal(nova.status, 200, JSON.stringify(nova.body));
    const notas = await pool.execute('SELECT status FROM nota_fiscal WHERE origem_tipo = ? AND origem_id = ? ORDER BY id', ['parcela', parcelaId]);
    const statusList = notas[0].map(r => r.status);
    assert.deepEqual(statusList, ['cancelada', 'emitida']);
  } finally {
    nfseService.enviarNfse = originalEnviarNfse;
    nfseService.enviarEventoCancelamento = originalEnviarEvento;
  }
});

// GET /financeiro/acordo/:id é o que a tela usa pra montar o menu "Gerar nota fiscal" /
// "Nota Fiscal" de cada parcela — `parcelas[].notaFiscal` precisa refletir só a nota ATIVA
// (nunca uma cancelada), senão o menu da tela mostraria "Gerar nota fiscal" pra sempre ou
// esconderia pra sempre depois de cancelar (item 42 do histórico).
test('buscar acordo (GET /financeiro/acordo/:id): parcelas[].notaFiscal reflete só a nota ATIVA (null sem nota ou com a única cancelada)', async () => {
  const nfseService = require('../../src/services/nfseService');
  const originalEnviarNfse = nfseService.enviarNfse;
  const originalEnviarEvento = nfseService.enviarEventoCancelamento;
  try {
    const { acordoId, parcelaId } = await novoAcordoPago({ valor: 90 });

    // sem nenhuma nota: notaFiscal é null
    const semNota = await api().get(`/api/financeiro/acordo/${acordoId}`);
    assert.equal(semNota.status, 200, JSON.stringify(semNota.body));
    assert.equal(semNota.body.dados.parcelas.find(p => p.id === parcelaId).notaFiscal, null);

    // com nota emitida: notaFiscal traz id e status
    nfseService.enviarNfse = async () => ({
      statusCode: 200,
      corpo: { chaveAcesso: 'CHAVE-BUSCAR-ACORDO', nfseXmlGZipB64: nfseService.compactarBase64('<NFSe><infNFSe><nNFSe>001003</nNFSe></infNFSe></NFSe>') },
    });
    await api().post('/api/financeiro/notas-fiscais').send({
      origemTipo: 'parcela', origemId: parcelaId, valor: 30, descricao: 'Nota pra aparecer no GET do acordo',
      tomadorTipo: 'fisica', tomadorPessoaId: F.clienteId,
    });
    const notaId = (await um('SELECT id FROM nota_fiscal WHERE origem_tipo = ? AND origem_id = ?', ['parcela', parcelaId])).id;
    const comNota = await api().get(`/api/financeiro/acordo/${acordoId}`);
    assert.deepEqual(comNota.body.dados.parcelas.find(p => p.id === parcelaId).notaFiscal, { id: notaId, status: 'emitida', numero_nfse: '1003' });

    // cancelada: volta a null (libera "Gerar nota fiscal" de novo na tela)
    nfseService.enviarEventoCancelamento = async () => ({ statusCode: 200, corpo: { status: 'aceito' } });
    await api().post(`/api/financeiro/notas-fiscais/${notaId}/cancelar`).send({ codMotivo: 1, motivo: 'Erro no valor lançado na nota' });
    const cancelada = await api().get(`/api/financeiro/acordo/${acordoId}`);
    assert.equal(cancelada.body.dados.parcelas.find(p => p.id === parcelaId).notaFiscal, null);
  } finally {
    nfseService.enviarNfse = originalEnviarNfse;
    nfseService.enviarEventoCancelamento = originalEnviarEvento;
  }
});

test('listar e exportar: não quebram mesmo com notas em erro/emitida misturadas', async () => {
  const lista = await api().get('/api/financeiro/notas-fiscais');
  assert.equal(lista.status, 200, JSON.stringify(lista.body));
  assert.ok(Array.isArray(lista.body.dados));

  const excel = await api().get('/api/financeiro/notas-fiscais/exportar');
  assert.equal(excel.status, 200);
  assert.match(excel.headers['content-type'], /spreadsheetml/);
});

test('baixar XML: recusa quando a nota ainda não foi emitida de verdade', async () => {
  // 'cancelada' também tem XML pra baixar (a nota existiu de verdade) — só as que NUNCA chegaram
  // a ser aceitas (pendente/enviando/erro/cancelamento_pendente) devem recusar aqui.
  const idQualquer = (await um("SELECT id FROM nota_fiscal WHERE status NOT IN ('emitida', 'cancelada') LIMIT 1"))?.id;
  if (!idQualquer) return; // ambiente conseguiu emitir/cancelar todas de verdade — nada a conferir aqui
  const r = await api().get(`/api/financeiro/notas-fiscais/${idQualquer}/xml`);
  assert.equal(r.status, 400);
});

test('baixar XML / tentar novamente: 404 para id inexistente', async () => {
  const r1 = await api().get('/api/financeiro/notas-fiscais/999999/xml');
  assert.equal(r1.status, 404);
  const r2 = await api().post('/api/financeiro/notas-fiscais/999999/tentar-novamente');
  assert.equal(r2.status, 404);
});

test('excluir: só quando a nota está com erro (nunca chegou a ser autorizada); emitida e inexistente são recusadas', async () => {
  const nfseService = require('../../src/services/nfseService');
  const original = nfseService.enviarNfse;
  try {
    nfseService.enviarNfse = async () => ({ statusCode: 400, corpo: { mensagem: 'forçando erro para o teste' } });
    const { parcelaId } = await novoAcordoPago({ valor: 120 });
    const r = await api().post('/api/financeiro/notas-fiscais').send({
      origemTipo: 'parcela', origemId: parcelaId, valor: 36, descricao: 'Nota que vai dar erro',
      tomadorTipo: 'fisica', tomadorPessoaId: F.clienteId,
    });
    assert.equal(r.body.dados.status, 'erro', JSON.stringify(r.body));
    const notaErroId = (await um('SELECT id FROM nota_fiscal WHERE origem_tipo = ? AND origem_id = ?', ['parcela', parcelaId])).id;

    // emitida (mockada) não pode ser excluída
    nfseService.enviarNfse = async () => ({
      statusCode: 200,
      corpo: { chaveAcesso: 'CHAVE-EXCLUIR-TESTE', nfseXmlGZipB64: nfseService.compactarBase64('<NFSe><infNFSe><nNFSe>000888</nNFSe></infNFSe></NFSe>') },
    });
    const { parcelaId: p2 } = await novoAcordoPago({ valor: 120 });
    await api().post('/api/financeiro/notas-fiscais').send({
      origemTipo: 'parcela', origemId: p2, valor: 36, descricao: 'Nota emitida',
      tomadorTipo: 'fisica', tomadorPessoaId: F.clienteId,
    });
    const notaEmitidaId = (await um('SELECT id FROM nota_fiscal WHERE origem_tipo = ? AND origem_id = ?', ['parcela', p2])).id;

    const recusaEmitida = await api().delete(`/api/financeiro/notas-fiscais/${notaEmitidaId}`);
    assert.equal(recusaEmitida.status, 400);
    assert.match(recusaEmitida.body.mensagem, /cancelada, não excluída/i);
    assert.ok(await um('SELECT id FROM nota_fiscal WHERE id = ?', [notaEmitidaId]), 'a nota emitida não podia ter sido apagada');

    assert.equal((await api().delete('/api/financeiro/notas-fiscais/999999')).status, 404);

    const ok = await api().delete(`/api/financeiro/notas-fiscais/${notaErroId}`);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(await um('SELECT id FROM nota_fiscal WHERE id = ?', [notaErroId]), undefined, 'a nota com erro deveria ter sumido');
  } finally {
    nfseService.enviarNfse = original;
  }
});

test('cancelar: pede o motivo (domínio e tamanho do texto), registra o cancelamento oficial quando o governo aceita, e devolve a nota a "emitida" quando o governo recusa', async () => {
  const nfseService = require('../../src/services/nfseService');
  const originalEnviarNfse = nfseService.enviarNfse;
  const originalEnviarEvento = nfseService.enviarEventoCancelamento;
  try {
    nfseService.enviarNfse = async () => ({
      statusCode: 200,
      corpo: { chaveAcesso: 'CHAVE-CANCELAR-TESTE', nfseXmlGZipB64: nfseService.compactarBase64('<NFSe><infNFSe><nNFSe>000999</nNFSe></infNFSe></NFSe>') },
    });
    const { parcelaId } = await novoAcordoPago({ valor: 400 });
    await api().post('/api/financeiro/notas-fiscais').send({
      origemTipo: 'parcela', origemId: parcelaId, valor: 120, descricao: 'Nota a cancelar',
      tomadorTipo: 'fisica', tomadorPessoaId: F.clienteId,
    });
    const notaId = (await um('SELECT id FROM nota_fiscal WHERE origem_tipo = ? AND origem_id = ?', ['parcela', parcelaId])).id;

    // validações: motivo inválido, texto curto/longo demais — nada muda
    assert.equal((await api().post(`/api/financeiro/notas-fiscais/${notaId}/cancelar`).send({ codMotivo: 3, motivo: 'Motivo com mais de quinze caracteres' })).status, 400);
    assert.equal((await api().post(`/api/financeiro/notas-fiscais/${notaId}/cancelar`).send({ codMotivo: 1, motivo: 'curto' })).status, 400);
    assert.equal((await api().post(`/api/financeiro/notas-fiscais/${notaId}/cancelar`).send({ codMotivo: 1, motivo: 'X'.repeat(256) })).status, 400);
    assert.equal((await um('SELECT status FROM nota_fiscal WHERE id = ?', [notaId])).status, 'emitida');

    // governo recusa o cancelamento: a nota volta a 'emitida' e grava o erro — nada fica "pendurado"
    nfseService.enviarEventoCancelamento = async () => ({ statusCode: 422, corpo: { mensagem: 'prazo de cancelamento expirado' } });
    const recusado = await api().post(`/api/financeiro/notas-fiscais/${notaId}/cancelar`).send({ codMotivo: 1, motivo: 'Erro no valor lançado na nota fiscal' });
    assert.equal(recusado.status, 400, JSON.stringify(recusado.body));
    assert.match(recusado.body.mensagem, /prazo de cancelamento expirado/i);
    const depoisDaRecusa = await um('SELECT status, mensagem_erro FROM nota_fiscal WHERE id = ?', [notaId]);
    assert.equal(depoisDaRecusa.status, 'emitida');
    assert.match(depoisDaRecusa.mensagem_erro, /prazo de cancelamento expirado/i);

    // governo aceita: vira 'cancelada' e grava motivo/data/quem cancelou/XML de resposta
    nfseService.enviarEventoCancelamento = async () => ({ statusCode: 200, corpo: { status: 'aceito' } });
    const aceito = await api().post(`/api/financeiro/notas-fiscais/${notaId}/cancelar`).send({ codMotivo: 2, motivo: 'Serviço combinado não foi prestado ao cliente' });
    assert.equal(aceito.status, 200, JSON.stringify(aceito.body));
    assert.equal(aceito.body.dados.status, 'cancelada');
    const linha = await um('SELECT status, cod_motivo_cancelamento, motivo_cancelamento, cancelado_em, cancelado_por, xml_evento_cancelamento FROM nota_fiscal WHERE id = ?', [notaId]);
    assert.equal(linha.status, 'cancelada');
    assert.equal(linha.cod_motivo_cancelamento, 2);
    assert.equal(linha.motivo_cancelamento, 'Serviço combinado não foi prestado ao cliente');
    assert.ok(linha.cancelado_em);
    assert.equal(linha.cancelado_por, 1);
    assert.match(linha.xml_evento_cancelamento, /aceito/);

    // já cancelada: não pode cancelar de novo; id inexistente = 404
    assert.equal((await api().post(`/api/financeiro/notas-fiscais/${notaId}/cancelar`).send({ codMotivo: 1, motivo: 'Tentando cancelar de novo' })).status, 400);
    assert.equal((await api().post('/api/financeiro/notas-fiscais/999999/cancelar').send({ codMotivo: 1, motivo: 'Qualquer coisa aqui' })).status, 404);
  } finally {
    nfseService.enviarNfse = originalEnviarNfse;
    nfseService.enviarEventoCancelamento = originalEnviarEvento;
  }
});

test('baixar XML/PDF de uma nota CANCELADA continuam funcionando (o documento fiscal existiu de verdade)', async () => {
  const nfseService = require('../../src/services/nfseService');
  const originalEnviarNfse = nfseService.enviarNfse;
  const originalEnviarEvento = nfseService.enviarEventoCancelamento;
  try {
    nfseService.enviarNfse = async () => ({
      statusCode: 200,
      corpo: { chaveAcesso: 'CHAVE-BAIXAR-CANCELADA', nfseXmlGZipB64: nfseService.compactarBase64('<NFSe><infNFSe><nNFSe>001000</nNFSe></infNFSe></NFSe>') },
    });
    const { parcelaId } = await novoAcordoPago({ valor: 300 });
    await api().post('/api/financeiro/notas-fiscais').send({
      origemTipo: 'parcela', origemId: parcelaId, valor: 90, descricao: 'Nota pra cancelar e baixar depois',
      tomadorTipo: 'fisica', tomadorPessoaId: F.clienteId,
    });
    const notaId = (await um('SELECT id FROM nota_fiscal WHERE origem_tipo = ? AND origem_id = ?', ['parcela', parcelaId])).id;

    nfseService.enviarEventoCancelamento = async () => ({ statusCode: 200, corpo: { status: 'aceito' } });
    await api().post(`/api/financeiro/notas-fiscais/${notaId}/cancelar`).send({ codMotivo: 1, motivo: 'Erro na emissão, valor lançado errado' });

    const xml = await api().get(`/api/financeiro/notas-fiscais/${notaId}/xml`);
    assert.equal(xml.status, 200, JSON.stringify(xml.text || xml.body));
  } finally {
    nfseService.enviarNfse = originalEnviarNfse;
    nfseService.enviarEventoCancelamento = originalEnviarEvento;
  }
});

test('baixar PDF (DANFSe): 404 do governo (ADN ainda não compartilhou o XML) ganha a dica de tentar mais tarde; outro erro não ganha', async () => {
  const nfseService = require('../../src/services/nfseService');
  const originalEnviarNfse = nfseService.enviarNfse;
  const originalBaixarDanfse = nfseService.baixarDanfse;
  try {
    nfseService.enviarNfse = async () => ({
      statusCode: 200,
      corpo: { chaveAcesso: 'CHAVE-DANFSE-TESTE', nfseXmlGZipB64: nfseService.compactarBase64('<NFSe><infNFSe><nNFSe>001001</nNFSe></infNFSe></NFSe>') },
    });
    const { parcelaId } = await novoAcordoPago({ valor: 150 });
    await api().post('/api/financeiro/notas-fiscais').send({
      origemTipo: 'parcela', origemId: parcelaId, valor: 45, descricao: 'Nota pra testar o PDF',
      tomadorTipo: 'fisica', tomadorPessoaId: F.clienteId,
    });
    const notaId = (await um('SELECT id FROM nota_fiscal WHERE origem_tipo = ? AND origem_id = ?', ['parcela', parcelaId])).id;

    nfseService.baixarDanfse = async () => ({ statusCode: 404, corpo: Buffer.from('') });
    const r404 = await api().get(`/api/financeiro/notas-fiscais/${notaId}/pdf`);
    assert.equal(r404.status, 400);
    assert.match(r404.body.mensagem, /HTTP 404/);
    assert.match(r404.body.mensagem, /governo pode levar um tempo para liberar o PDF.*tente novamente mais tarde/i);

    nfseService.baixarDanfse = async () => ({ statusCode: 500, corpo: Buffer.from('erro interno do ADN') });
    const r500 = await api().get(`/api/financeiro/notas-fiscais/${notaId}/pdf`);
    assert.equal(r500.status, 400);
    assert.match(r500.body.mensagem, /HTTP 500/);
    assert.doesNotMatch(r500.body.mensagem, /tente novamente mais tarde/i);

    nfseService.baixarDanfse = async () => ({ statusCode: 200, corpo: Buffer.from('%PDF-1.4 conteúdo falso de teste') });
    const rOk = await api().get(`/api/financeiro/notas-fiscais/${notaId}/pdf`);
    assert.equal(rOk.status, 200);
    assert.match(rOk.headers['content-type'], /application\/pdf/);
  } finally {
    nfseService.enviarNfse = originalEnviarNfse;
    nfseService.baixarDanfse = originalBaixarDanfse;
  }
});
