// Testes do mecanismo da Nota Fiscal (NFS-e) que NÃO dependem de rede nem de banco:
// extração do certificado, montagem e assinatura do XML da DPS, classificação de erro.
// NÃO testam (e não podem testar aqui) se o governo de verdade aceita o XML — isso só
// um teste real contra a Homologação, com certificado e-CNPJ real, confirma (ver aviso
// no topo de src/services/nfseService.js).
const { test } = require('node:test');
const assert = require('node:assert');
const forge = require('node-forge');
const { DOMParser } = require('@xmldom/xmldom');
const xpath = require('xpath');
const { SignedXml } = require('xml-crypto');

const nfseService = require('../../src/services/nfseService');

// Gera um certificado AUTOASSINADO só para testar o MECANISMO (não é um e-CNPJ real).
function gerarCertificadoTeste(senha = 'senha123') {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const attrs = [{ name: 'commonName', value: 'ESCRITORIO TESTE:26307127000141' }];
  cert.setSubject(attrs); cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, cert, senha);
  const pfxBuffer = Buffer.from(forge.asn1.toDer(p12Asn1).getBytes(), 'binary');
  return { pfxBuffer, certPem: forge.pki.certificateToPem(cert), keyPem: forge.pki.privateKeyToPem(keys.privateKey) };
}

test('extrairCertificado: lê certificado, chave e validade de um .pfx válido', () => {
  const { pfxBuffer } = gerarCertificadoTeste('senha123');
  const { certPem, keyPem, validade, cnpjCertificado } = nfseService.extrairCertificado(pfxBuffer, 'senha123');
  assert.match(certPem, /BEGIN CERTIFICATE/);
  assert.match(keyPem, /BEGIN (RSA )?PRIVATE KEY/);
  assert.ok(validade instanceof Date);
  assert.equal(cnpjCertificado, '26307127000141');
});

test('extrairCertificado: senha errada é recusada com mensagem clara', () => {
  const { pfxBuffer } = gerarCertificadoTeste('senha-certa');
  assert.throws(() => nfseService.extrairCertificado(pfxBuffer, 'senha-errada'), /senha incorreta/i);
});

test('extrairCertificado: arquivo que não é um .pfx é recusado', () => {
  assert.throws(() => nfseService.extrairCertificado(Buffer.from('não é um certificado'), 'qualquer'), /inválido/i);
});

test('montarXmlDps: monta o Id da DPS com município + tipo de inscrição + CNPJ + série + número', () => {
  const { xml, idInfDps } = nfseService.montarXmlDps({
    ambiente: 'homologacao', cnpj: '26307127000141', inscricaoMunicipal: '000000055797326',
    codigoMunicipio: '3550308', codigoTributacaoNacional: '1714001', serie: '1', numeroDps: '42',
    tomador: { tipo: 'fisica', documento: '12345678909', nome: 'Fulano de Tal' },
    valor: 2500, descricao: 'HONORARIOS ADVOCATICIOS', aliquotaSimples: 8.79, retencaoIss: false,
  });
  assert.equal(idInfDps, 'DPS355030822630712700014100001000000000000042');
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/); // governo recusa sem isso (erro real E1229, 19/12/2026)
  assert.match(xml, /<DPS xmlns="http:\/\/www\.sped\.fazenda\.gov\.br\/nfse" versao="1\.02">/); // governo recusou "1.00" (erro real E1235, 19/12/2026): TVerNFSe exige a versão atual da planilha oficial, 1.02
  assert.match(xml, new RegExp(`Id="${idInfDps}"`));
  assert.match(xml, /<tpAmb>2<\/tpAmb>/); // homologação = 2
  assert.match(xml, /<CPF>12345678909<\/CPF>/);
  assert.match(xml, /<xNome>Fulano de Tal<\/xNome>/);
  assert.match(xml, /<vServ>2500\.00<\/vServ>/);
  // As tags <serie>/<nDPS> são numéricas de verdade — sem zero à esquerda,
  // mesmo com o Id (acima) usando a versão de largura fixa (governo recusou
  // com zero à esquerda: erro real E1235/TSNumDPS, 19/12/2026).
  assert.match(xml, /<serie>1<\/serie>/);
  assert.match(xml, /<nDPS>42<\/nDPS>/);
  // <finNFSe> é obrigatório (OCOR "1-1") e precisa vir entre <tpEmit> e
  // <cLocEmi>, nessa ordem exata — faltava inteiro, governo recusou (erro
  // real E1235, 19/12/2026: "invalid child element 'cLocEmi'... expected
  // cMotivoEmisTI, finNFSe"). 0 = NFS-e regular (nosso caso).
  assert.match(xml, /<tpEmit>1<\/tpEmit><finNFSe>0<\/finNFSe><cLocEmi>/);
  // <indDest> (obrigatório, direto em infDPS, logo após </toma>) e <locPrest>
  // (obrigatório, dentro de <serv>, antes de <cServ>) — achados ao conferir a
  // estrutura inteira contra a planilha oficial depois dos erros reais acima
  // (19/12/2026), antes do governo reclamar deles também.
  assert.match(xml, /<\/toma><indDest>0<\/indDest><serv>/);
  assert.match(xml, /<serv><locPrest><cLocPrestacao>3550308<\/cLocPrestacao><\/locPrest><cServ>/);
});

test('montarXmlDps: tira pontos de cTribNac/cTribMun/cNBS — governo recusa qualquer coisa que não seja número (erro real E1235/TSCodTribNac e TSCodNBS, 19/12/2026)', () => {
  const { xml } = nfseService.montarXmlDps({
    ambiente: 'homologacao', cnpj: '26307127000141', codigoMunicipio: '3550308',
    codigoTributacaoNacional: '17.14.01', codigoTributacaoMunicipal: '001', itemNbs: '1.1301.20.00',
    serie: '1', numeroDps: '1',
    tomador: { tipo: 'fisica', documento: '12345678909', nome: 'Fulano' },
    valor: 100, descricao: 'teste',
  });
  assert.match(xml, /<cTribNac>171401<\/cTribNac>/);
  assert.match(xml, /<cTribMun>001<\/cTribMun>/);
  assert.match(xml, /<cNBS>113012000<\/cNBS>/);
});

test('montarXmlDps: opSimpNac=3 (Optante ME/EPP) — "1" (Não Optante) estava errado e o governo recusava (erro real E0160, 19/12/2026)', () => {
  const { xml } = nfseService.montarXmlDps({
    ambiente: 'homologacao', cnpj: '26307127000141', codigoMunicipio: '3550308',
    codigoTributacaoNacional: '1714001', serie: '1', numeroDps: '1',
    tomador: { tipo: 'fisica', documento: '12345678909', nome: 'Fulano' },
    valor: 100, descricao: 'teste',
  });
  assert.match(xml, /<opSimpNac>3<\/opSimpNac>/);
  // <regApTribSN> é obrigatório para opSimpNac=3 (ME/EPP) — faltava inteiro,
  // governo recusou (erro real E0166, 19/12/2026). 1 = regime de apuração dos
  // tributos federais e municipal pelo Simples Nacional (confirmado no PDF
  // de uma nota real já emitida).
  assert.match(xml, /<opSimpNac>3<\/opSimpNac><regApTribSN>1<\/regApTribSN><regEspTrib>/);
});

test('montarXmlDps: tpRetISSQN — 1=Não Retido, 2=Retido (estava invertido: governo recusava achando que era retido quando configuramos "não retido", erro real E0237, 19/12/2026)', () => {
  const base = {
    ambiente: 'homologacao', cnpj: '26307127000141', codigoMunicipio: '3550308',
    codigoTributacaoNacional: '1714001', serie: '1', numeroDps: '1',
    tomador: { tipo: 'fisica', documento: '12345678909', nome: 'Fulano' },
    valor: 100, descricao: 'teste',
  };
  assert.match(nfseService.montarXmlDps({ ...base, retencaoIss: false }).xml, /<tpRetISSQN>1<\/tpRetISSQN>/);
  assert.match(nfseService.montarXmlDps({ ...base, retencaoIss: true }).xml, /<tpRetISSQN>2<\/tpRetISSQN>/);
});

test('montarXmlDps: pTotTribSN fica direto dentro de <totTrib>, sem <vTotTrib> (regra oficial E0712 do governo, ME/EPP Simples Nacional)', () => {
  const { xml } = nfseService.montarXmlDps({
    ambiente: 'homologacao', cnpj: '26307127000141', codigoMunicipio: '3550308',
    codigoTributacaoNacional: '1714001', serie: '1', numeroDps: '1',
    tomador: { tipo: 'fisica', documento: '12345678909', nome: 'Fulano' },
    valor: 2500, descricao: 'X', aliquotaSimples: 8.79, retencaoIss: false,
  });
  assert.match(xml, /<totTrib><pTotTribSN>8\.79<\/pTotTribSN><\/totTrib>/);
  assert.doesNotMatch(xml, /<vTotTrib>/);
  assert.doesNotMatch(xml, /<indTotTrib>/);
});

test('montarXmlDps: ambiente de produção vira tpAmb=1; tomador jurídica usa <CNPJ>', () => {
  const { xml } = nfseService.montarXmlDps({
    ambiente: 'producao', cnpj: '26307127000141', codigoMunicipio: '3550308',
    codigoTributacaoNacional: '1714001', serie: '1', numeroDps: '1',
    tomador: { tipo: 'juridica', documento: '11222333000181', nome: 'Empresa Teste Ltda' },
    valor: 100, descricao: 'X',
  });
  assert.match(xml, /<tpAmb>1<\/tpAmb>/);
  assert.match(xml, /<CNPJ>11222333000181<\/CNPJ>/);
});

test('montarXmlDps: escapa caracteres especiais na descrição (nunca quebra o XML)', () => {
  const { xml } = nfseService.montarXmlDps({
    ambiente: 'homologacao', cnpj: '26307127000141', codigoMunicipio: '3550308',
    codigoTributacaoNacional: '1714001', serie: '1', numeroDps: '1',
    tomador: { tipo: 'fisica', documento: '12345678909', nome: 'A & B <teste> "aspas"' },
    valor: 10, descricao: 'Serviço de "acordo" & referência <especial>',
  });
  assert.doesNotMatch(xml, /<xDescServ>Serviço de "acordo"/); // não deve ir cru
  assert.match(xml, /&amp;/);
  assert.match(xml, /&lt;especial&gt;/);
});

test('assinarXml: produz uma assinatura válida, com <Signature> IRMÃO de <infDPS> (não aninhado)', () => {
  const { certPem, keyPem } = gerarCertificadoTeste();
  const { xml, idInfDps } = nfseService.montarXmlDps({
    ambiente: 'homologacao', cnpj: '26307127000141', codigoMunicipio: '3550308',
    codigoTributacaoNacional: '1714001', serie: '1', numeroDps: '1',
    tomador: { tipo: 'fisica', documento: '12345678909', nome: 'Fulano' },
    valor: 10, descricao: 'teste',
  });
  const assinado = nfseService.assinarXml(xml, certPem, keyPem, idInfDps);

  assert.match(assinado, /^<\?xml version="1\.0" encoding="UTF-8"\?>/); // a declaração sobrevive à assinatura
  assert.match(assinado, /<\/infDPS>\s*<Signature/); // Signature logo após infDPS fechar, dentro de DPS

  const doc = new DOMParser().parseFromString(assinado, 'text/xml');
  const sigNode = xpath.select("//*[local-name(.)='Signature']", doc)[0];
  const verificador = new SignedXml({ publicCert: certPem });
  verificador.loadSignature(sigNode);
  assert.equal(verificador.checkSignature(assinado), true);
});

test('assinarXml: qualquer alteração no conteúdo invalida a assinatura', () => {
  const { certPem, keyPem } = gerarCertificadoTeste();
  const { xml, idInfDps } = nfseService.montarXmlDps({
    ambiente: 'homologacao', cnpj: '26307127000141', codigoMunicipio: '3550308',
    codigoTributacaoNacional: '1714001', serie: '1', numeroDps: '1',
    tomador: { tipo: 'fisica', documento: '12345678909', nome: 'Fulano' },
    valor: 10, descricao: 'teste',
  });
  const assinado = nfseService.assinarXml(xml, certPem, keyPem, idInfDps);
  const adulterado = assinado.replace('<vServ>10.00</vServ>', '<vServ>99999.00</vServ>');

  const doc = new DOMParser().parseFromString(adulterado, 'text/xml');
  const sigNode = xpath.select("//*[local-name(.)='Signature']", doc)[0];
  const verificador = new SignedXml({ publicCert: certPem });
  verificador.loadSignature(sigNode);
  assert.equal(verificador.checkSignature(adulterado), false);
});

test('compactarBase64: gera uma string base64 não vazia e reversível (gunzip volta ao XML original)', () => {
  const zlib = require('zlib');
  const xmlOriginal = '<DPS>teste</DPS>';
  const b64 = nfseService.compactarBase64(xmlOriginal);
  assert.ok(b64.length > 0);
  const devolta = zlib.gunzipSync(Buffer.from(b64, 'base64')).toString('utf8');
  assert.equal(devolta, xmlOriginal);
});

test('descompactarBase64: é o inverso de compactarBase64', () => {
  const xmlOriginal = '<NFSe><infNFSe><nNFSe>0000000000008</nNFSe></infNFSe></NFSe>';
  const b64 = nfseService.compactarBase64(xmlOriginal);
  assert.equal(nfseService.descompactarBase64(b64), xmlOriginal);
});

test('extrairNumeroNfse: lê o número de dentro do XML e tira os zeros à esquerda (resposta do governo não tem esse número separado — confirmado numa emissão real em Homologação, 19/12/2026)', () => {
  const xml = '<NFSe><infNFSe><nNFSe>0000000000008</nNFSe></infNFSe></NFSe>';
  assert.equal(nfseService.extrairNumeroNfse(xml), '8');
  assert.equal(nfseService.extrairNumeroNfse('<NFSe></NFSe>'), null);
});

test('urlDanfse: Homologação usa o prefixo /municipios/ (só serve v1.01); Produção vai direto na raiz do /v2 (v1.02, confirmado na tabela oficial)', () => {
  assert.equal(
    nfseService.urlDanfse('homologacao', 'CHAVE123'),
    'https://adn.producaorestrita.nfse.gov.br/municipios/danfse/CHAVE123'
  );
  assert.equal(
    nfseService.urlDanfse('producao', 'CHAVE123'),
    'https://adn.nfse.gov.br/v2/danfse/CHAVE123'
  );
  // qualquer coisa diferente de 'producao' (undefined, vazio, erro de digitação) vai para Homologação — nunca Produção por engano
  assert.equal(nfseService.urlDanfse(undefined, 'X'), 'https://adn.producaorestrita.nfse.gov.br/municipios/danfse/X');
  // a chave de acesso é escapada na URL (nunca aceita caractere especial solto)
  assert.equal(nfseService.urlDanfse('producao', 'chave com espaço/barra'), 'https://adn.nfse.gov.br/v2/danfse/chave%20com%20espa%C3%A7o%2Fbarra');
});

test('classificarErro: erro de rede é temporário; recusa do governo é definitivo', () => {
  assert.equal(nfseService.classificarErro({ code: 'ETIMEDOUT' }), 'temporario');
  assert.equal(nfseService.classificarErro({ code: 'ECONNREFUSED' }), 'temporario');
  assert.equal(nfseService.classificarErro(new Error('Tempo esgotado ao falar com o Emissor Nacional')), 'temporario');
  assert.equal(nfseService.classificarErro({ statusCode: 503 }), 'temporario');
  assert.equal(nfseService.classificarErro({ statusCode: 400 }), 'definitivo');
  assert.equal(nfseService.classificarErro(new Error('CNPJ inválido')), 'definitivo');
});

test('formatarDataHoraLocalSp: sempre termina com -03:00 (nunca "Z"/UTC puro)', () => {
  const dh = nfseService.formatarDataHoraLocalSp(new Date());
  assert.match(dh, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/);
});

test('formatarDataHoraLocalSp: converte certo (UTC - 3h), não importa o fuso da máquina (nunca usar getTimezoneOffset — governo recusou com isso, 3h adiantado: erro real E0008, 19/12/2026)', () => {
  // 2026-06-15T12:00:00Z (instante absoluto, independente de fuso) deve virar
  // 09:00 em São Paulo/Brasília (UTC-3), sempre — rodando o teste em
  // qualquer fuso de máquina.
  const instanteUtc = new Date(Date.UTC(2026, 5, 15, 12, 0, 0));
  const dh = nfseService.formatarDataHoraLocalSp(instanteUtc);
  assert.equal(dh, '2026-06-15T09:00:00-03:00');
});

test('montarXmlEventoCancelamento: Id = "PRE" + chave de acesso + código do evento (101101 = "Cancelamento de NFS-e"); motivo e código entram certos', () => {
  const { xml, idPedReg } = nfseService.montarXmlEventoCancelamento({
    ambiente: 'homologacao', chaveAcesso: 'CHAVE-TESTE-ABC123', cnpj: '26.307.127/0001-41',
    codMotivo: 1, motivo: 'Erro no valor lançado na nota',
  });
  assert.equal(idPedReg, 'PRECHAVE-TESTE-ABC123101101'); // "PRE" + chave de acesso + "101101" (código do evento)
  // "versao" tem que ser "1.02" — testado contra o governo de verdade em 24/12/2026,
  // o "1.00" era copiado por analogia e o governo recusou com o erro E1235 (TVerNFSe)
  assert.match(xml, /<pedRegEvento xmlns="http:\/\/www\.sped\.fazenda\.gov\.br\/nfse" versao="1\.02">/);
  assert.match(xml, new RegExp(`<infPedReg Id="PRECHAVE-TESTE-ABC123101101">`));
  assert.match(xml, /<tpAmb>2<\/tpAmb>/); // homologação
  assert.match(xml, /<CNPJAutor>26307127000141<\/CNPJAutor>/); // só dígitos, sem pontuação
  assert.match(xml, /<chNFSe>CHAVE-TESTE-ABC123<\/chNFSe>/);
  assert.match(xml, /<cMotivo>1<\/cMotivo>/);
  assert.match(xml, /<xMotivo>Erro no valor lançado na nota<\/xMotivo>/);
});

test('montarXmlEventoCancelamento: ambiente de produção vira tpAmb=1; texto do motivo é escapado (nunca quebra o XML)', () => {
  const { xml } = nfseService.montarXmlEventoCancelamento({
    ambiente: 'producao', chaveAcesso: 'CHAVE1', cnpj: '26307127000141', codMotivo: 9,
    motivo: 'Motivo com <tag> & "aspas" & \'apóstrofo\'',
  });
  assert.match(xml, /<tpAmb>1<\/tpAmb>/);
  assert.match(xml, /<xMotivo>Motivo com &lt;tag&gt; &amp; &quot;aspas&quot; &amp; &apos;apóstrofo&apos;<\/xMotivo>/);
});

test('montarXmlEventoCancelamento + assinarXml: a assinatura do evento de cancelamento é válida (mesma mecânica já confirmada na DPS)', () => {
  const { certPem, keyPem } = gerarCertificadoTeste();
  const { xml, idPedReg } = nfseService.montarXmlEventoCancelamento({
    ambiente: 'homologacao', chaveAcesso: 'CHAVEXYZ', cnpj: '26307127000141', codMotivo: 2,
    motivo: 'Serviço combinado não foi prestado ao cliente',
  });
  const assinado = nfseService.assinarXml(xml, certPem, keyPem, idPedReg, 'infPedReg');
  assert.match(assinado, /<\/infPedReg>\s*<Signature/);

  const doc = new DOMParser().parseFromString(assinado, 'text/xml');
  const sigNode = xpath.select("//*[local-name(.)='Signature']", doc)[0];
  const verificador = new SignedXml({ publicCert: certPem });
  verificador.loadSignature(sigNode);
  assert.equal(verificador.checkSignature(assinado), true);
});
