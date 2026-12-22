// ============================================================
// NOTA FISCAL (NFS-e) — Sistema Nacional / "Emissor Nacional" do governo.
//
// ATUALIZAÇÃO (19/12/2026): a estrutura abaixo foi CONFERIDA contra a planilha
// oficial do governo (gov.br/nfse > Biblioteca > Documentação Técnica >
// Homologação/testes > Nota Técnica SE/CGNFS-e nº 009 > "Anexo I SEFIN ADN DPS
// NFSe SNNFSe Produção Restrita v1.02", abas "LEIAUTE DPS_NFS-e 1.02" e "RN
// DPS_NFS-e 1.02", o usuário baixou e enviou o arquivo real). Confirmado:
// - `tribFed` (PIS/COFINS/IRRF/CSLL) é um grupo OPCIONAL (ocorrência "0-1") —
//   para "não informado" o certo é simplesmente OMITIR o bloco inteiro, que é
//   o que este código já faz. Nada a mudar aqui.
// - `totTrib`: para quem é Simples Nacional ME/EPP (este escritório), a regra
//   oficial E0712 proíbe usar `indTotTrib`, e a alíquota aproximada vai em
//   `pTotTribSN` DIRETO dentro de `<totTrib>` — sem o grupo `<vTotTrib>`
//   (esse é só para quem NÃO é Simples Nacional). Um erro de aninhamento
//   (`pTotTribSN` preso dentro de `<vTotTrib>`) foi encontrado e corrigido
//   nesta data a partir dessa conferência.
// ATUALIZAÇÃO 2 (19/12/2026) — 1ª emissão real de teste em Homologação, com o
// certificado e-CNPJ do Antônio. O governo recusou várias vezes seguidas,
// cada vez com um erro real e específico, todos corrigidos nesta data:
// - E1229 "Xml não está utilizando codificação UTF-8" → faltava a declaração
//   `<?xml version="1.0" encoding="UTF-8"?>` no início (confirmado: sobrevive
//   à assinatura, `xml-crypto` reconstrói o doc mas preserva a declaração).
// - E1235 em `versao` (TVerNFSe) → o XML declarava `versao="1.00"` (leiaute
//   antigo); corrigido para `"1.02"`, a versão da planilha oficial usada aqui.
// - E1235 em `nDPS` (TSNumDPS) → `<serie>`/`<nDPS>` são campos NUMÉRICOS de
//   verdade (TIPO "N" no leiaute) e não aceitam zero à esquerda — só o `Id` da
//   DPS precisa da versão de largura fixa. Corrigido (duas variáveis: uma fixa
//   só para o `Id`, uma numérica pura para as tags).
// - E1235 em `cLocEmi` (ordem/schema) → faltava a tag obrigatória `<finNFSe>`
//   inteira, entre `<tpEmit>` e `<cLocEmi>`. Corrigido.
// Depois disso, foi conferida a estrutura INTEIRA de `infDPS` (não só os
// pontos que já tinham dado erro) contra a planilha oficial, e foram achadas
// (antes do governo reclamar) mais 2 tags obrigatórias faltando por inteiro:
// `<indDest>` (logo após `</toma>`) e `<locPrest>` (dentro de `<serv>`, antes
// de `<cServ>`) — ambas já corrigidas e travadas em teste.
// Depois disso, mais 3 erros reais corrigidos: `cTribNac`/`cNBS` recusados
// por ter pontuação (`soDigitos()` tira tudo que não é número antes de
// montar); `dhEmi` vindo 3h adiantado por um bug de fuso em
// `formatarDataHoraLocalSp` (somava o fuso do SISTEMA OPERACIONAL por cima,
// sem precisar — corrigido pra só `getTime() - 3h`); `opSimpNac`/
// `regApTribSN`/`tpRetISSQN` com valores errados ou faltando (a situação
// perante o Simples Nacional dizia "Não Optante" quando é "Optante ME/EPP";
// faltava o regime de apuração, obrigatório pra ME/EPP; a retenção do ISSQN
// estava com o mapeamento 1/2 invertido).
// 🎉 RESULTADO (19/12/2026): com todas essas correções, uma nota de teste foi
// EMITIDA de verdade em Homologação — primeira confirmação de ponta a ponta
// de que este XML é aceito pelo Sistema Nacional NFS-e. A resposta de
// sucesso tem `chaveAcesso` direto e o XML real compactado em
// `nfseXmlGZipB64` (sem número da nota separado — só dentro desse XML,
// `descompactarBase64`/`extrairNumeroNfse` cuidam disso).
// Ainda assim, isso NÃO é garantia de que toda nota sempre vai passar: os
// grupos `prest`/`toma`/`serv` têm muitos campos OPCIONAIS que não enviamos
// (conferidos como realmente opcionais na planilha), e um caso diferente do
// testado aqui (outro tipo de serviço, tomador PJ, etc.) pode expor mais
// alguma coisa. Antes de qualquer emissão em Produção, reconfirme o leiaute
// atual em: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/
// ============================================================

const forge = require('node-forge');
const { SignedXml } = require('xml-crypto');
const zlib = require('zlib');
const https = require('https');

// CONFIRMADO em 20/12/2026 contra a tabela oficial do governo (gov.br/nfse >
// Biblioteca > Documentação Técnica > "APIs - Produção e Produção Restrita"):
// existem DOIS leiautes rodando em paralelo em Produção — "Ambiente 1" (v1.01,
// caminho antigo) e "Ambiente 2" (v1.02, caminho "/v2" — é o que este sistema
// usa, já que o XML da DPS declara versao="1.02"). Essa tabela mostrou que
// **"Ambiente 2"/v1.02 só existe em Produção — em Homologação (Produção
// Restrita) só existe a v1.01** (a coluna de Produção Restrita mostra "—" na
// linha do Ambiente 2, tanto pro SEFIN quanto pro ADN). Isso explica por que
// o PDF (DANFSe) nunca funcionou em Homologação: não é bug, é que a v1.02 do
// ADN simplesmente não existe ali — só em Produção. Testar o PDF de verdade
// só é possível em Produção (não dá pra confirmar 100% até lá).
const BASE_HOMOLOGACAO = 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional'; // confirmado funcionando (emissão real em 19/12/2026)
const BASE_PRODUCAO    = 'https://sefin.nfse.gov.br/v2'; // Ambiente 2 · v1.02, confirmado na tabela oficial (era "/SefinNacional", errado p/ v1.02)

// ADN (Ambiente de Dados Nacional) — sistema separado do SEFIN, usado aqui só
// para baixar o PDF (DANFSe) de uma nota já emitida (GET /danfse/{chaveAcesso}).
const BASE_ADN_HOMOLOGACAO = 'https://adn.producaorestrita.nfse.gov.br'; // só tem v1.01 — nossa nota (v1.02) nunca vai aparecer aqui, confirmado
const BASE_ADN_PRODUCAO    = 'https://adn.nfse.gov.br/v2'; // Ambiente 2 · v1.02, confirmado na tabela oficial (era sem "/v2")

// ------------------------------------------------------------
// Extrai o certificado + chave privada de um arquivo .pfx (PKCS#12), e a
// data de validade — usado tanto para validar o arquivo/senha na hora do
// upload (Configurações) quanto para assinar a nota na hora de emitir.
// Lança erro com mensagem amigável se o arquivo ou a senha estiverem errados.
// ------------------------------------------------------------
function extrairCertificado(pfxBuffer, senha) {
  let p12Asn1;
  try {
    p12Asn1 = forge.asn1.fromDer(pfxBuffer.toString('binary'));
  } catch {
    throw new Error('Arquivo de certificado inválido — não parece ser um .pfx/.p12 válido.');
  }
  let p12;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, senha);
  } catch {
    throw new Error('Não foi possível abrir o certificado — senha incorreta ou arquivo corrompido.');
  }

  const bagsChave = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });
  const bagsCert  = p12.getBags({ bagType: forge.pki.oids.certBag });
  const chaveBag  = (bagsChave[forge.pki.oids.pkcs8ShroudedKeyBag] || [])[0];
  const certBag   = (bagsCert[forge.pki.oids.certBag] || [])[0];
  if (!chaveBag || !certBag) {
    throw new Error('O certificado não tem par de chave/certificado válido dentro do arquivo .pfx.');
  }

  const certPem = forge.pki.certificateToPem(certBag.cert);
  const keyPem  = forge.pki.privateKeyToPem(chaveBag.key);
  const validade = certBag.cert.validity.notAfter; // Date
  const cnpjCertificado = extrairCnpjDoCertificado(certBag.cert);

  return { certPem, keyPem, validade, cnpjCertificado };
}

// O e-CNPJ costuma trazer o CNPJ dentro do campo "Subject" (OID 2.16.76.1.3.3,
// padrão ICP-Brasil) — tentamos extrair só para conferência/aviso; se não
// achar, não bloqueia (nem todo certificado segue exatamente o mesmo padrão).
function extrairCnpjDoCertificado(cert) {
  try {
    const attrs = cert.subject.attributes || [];
    for (const a of attrs) {
      const valor = String(a.value || '');
      const digitos = valor.replace(/\D/g, '');
      if (digitos.length >= 14) {
        const m = digitos.match(/\d{14}/);
        if (m) return m[0];
      }
    }
  } catch { /* não bloqueia — é só informativo */ }
  return null;
}

// Tira tudo que não é dígito — usado nos códigos numéricos que o usuário pode
// ter digitado/colado com pontuação (ex.: "17.14.01", "1.1301.20.00"), já que
// o governo recusa esses campos com qualquer caractere que não seja número
// (erro real E1235/TSCodTribNac e TSCodNBS, 19/12/2026).
function soDigitos(valor) {
  return String(valor || '').replace(/\D/g, '');
}

// ------------------------------------------------------------
// Monta o XML da DPS (Declaração de Prestação de Serviços).
// `dados` = { ambiente, cnpj, inscricaoMunicipal, codigoMunicipio,
//   codigoTributacaoNacional, codigoTributacaoMunicipal, itemNbs,
//   regimeTributario, serie, numeroDps, tomador: { tipo, documento, nome },
//   valor, descricao, aliquotaSimples, retencaoIss }
// ------------------------------------------------------------
function montarXmlDps(dados) {
  const agora = new Date();
  // Margem de segurança de ~2h, subtraída do horário local, para absorver
  // atraso de processamento do lado do governo (gotcha conhecido: dhEmi
  // "no futuro" do ponto de vista do servidor deles gera erro de validação).
  const comMargem = new Date(agora.getTime() - 2 * 60 * 60 * 1000);
  const dhEmi = formatarDataHoraLocalSp(comMargem);
  const dCompet = formatarDataLocalSp(comMargem);

  const tipoInscricaoFederal = '2'; // CNPJ=2, CPF=1 (convenção confirmada do leiaute da NFS-e nacional)
  const cnpjSoDigitos = String(dados.cnpj || '').replace(/\D/g, '').padStart(14, '0');
  const codigoMunicipio = String(dados.codigoMunicipio || '').padStart(7, '0');
  // No "Id" da DPS (abaixo), série e número entram com largura FIXA (zeros à
  // esquerda) — é assim que o leiaute define esse identificador. Mas dentro do
  // próprio XML, as tags <serie> e <nDPS> são NUMÉRICAS de verdade (TIPO "N" no
  // leiaute oficial) — o governo recusa (erro real E1235/TSNumDPS, 19/12/2026)
  // se vierem com zero à esquerda. Por isso duas versões de cada uma aqui.
  const serieFixa = String(dados.serie || '1').padStart(5, '0');
  const numeroDpsFixo = String(dados.numeroDps || '1').padStart(15, '0');
  const serie = String(Number(dados.serie || 1));
  const numeroDps = String(Number(dados.numeroDps || 1));
  const idInfDps = `DPS${codigoMunicipio}${tipoInscricaoFederal}${cnpjSoDigitos}${serieFixa}${numeroDpsFixo}`;

  const tomadorTipoTag = dados.tomador?.tipo === 'juridica' ? 'CNPJ' : 'CPF';
  const tomadorDocumento = String(dados.tomador?.documento || '').replace(/\D/g, '');

  // Domínio oficial do leiaute (tpRetISSQN): 1=Não Retido, 2=Retido pelo
  // tomador, 3=Retido pelo Intermediário. Estava invertido (1=retido,
  // 2=não retido) — como configuramos "Não Retido" fixo, o governo recebia
  // "2" (Retido) e exigia endereço do tomador por causa disso (erro real
  // E0237, 19/12/2026).
  const retISSQN = dados.retencaoIss ? '2' : '1';
  // Situação perante o Simples Nacional (domínio oficial do leiaute):
  // 1=Não Optante; 2=Optante MEI; 3=Optante ME/EPP (nosso caso — confirmado
  // no PDF de uma nota real já emitida: "Optante - Microempresa ou Empresa
  // de Pequeno Porte"). Valor "1" estava errado (dizia o oposto: Não
  // Optante) — governo recusou (erro real E0160, 19/12/2026: "a opção de
  // situação perante o Simples Nacional... não está de acordo com o
  // cadastro").
  const regimeEspecialSn = '3';

  const valor = Number(dados.valor || 0).toFixed(2);
  const aliquota = Number(dados.aliquotaSimples || 0).toFixed(2);

  // Escapa texto livre (descrição) para não quebrar o XML.
  const descEsc = escaparXml(String(dados.descricao || ''));
  const nomeTomadorEsc = escaparXml(String(dados.tomador?.nome || ''));

  const itemNbsTag = dados.itemNbs ? `<cNBS>${soDigitos(dados.itemNbs)}</cNBS>` : '';

  const xml =
`<?xml version="1.0" encoding="UTF-8"?>` +
`<DPS xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.02">` +
`<infDPS Id="${idInfDps}">` +
`<tpAmb>${dados.ambiente === 'producao' ? '1' : '2'}</tpAmb>` +
`<dhEmi>${dhEmi}</dhEmi>` +
`<verAplic>1.0.0</verAplic>` +
`<serie>${serie}</serie>` +
`<nDPS>${numeroDps}</nDPS>` +
`<dCompet>${dCompet}</dCompet>` +
`<tpEmit>1</tpEmit>` +
`<finNFSe>0</finNFSe>` +
`<cLocEmi>${codigoMunicipio}</cLocEmi>` +
`<prest>` +
  `<CNPJ>${cnpjSoDigitos}</CNPJ>` +
  `<IM>${escaparXml(String(dados.inscricaoMunicipal || ''))}</IM>` +
  `<regTrib>` +
    `<opSimpNac>${regimeEspecialSn}</opSimpNac>` +
    // Obrigatório para quem é optante ME/EPP (opSimpNac=3) — confirmado no
    // PDF de uma nota real já emitida ("Regime de apuração dos tributos
    // federais e municipal pelo Simples Nacional" = opção 1). Faltava
    // inteiro, governo recusou (erro real E0166, 19/12/2026).
    `<regApTribSN>1</regApTribSN>` +
    `<regEspTrib>0</regEspTrib>` +
  `</regTrib>` +
`</prest>` +
`<toma>` +
  `<${tomadorTipoTag}>${tomadorDocumento}</${tomadorTipoTag}>` +
  `<xNome>${nomeTomadorEsc}</xNome>` +
`</toma>` +
`<indDest>0</indDest>` +
`<serv>` +
  `<locPrest>` +
    `<cLocPrestacao>${codigoMunicipio}</cLocPrestacao>` +
  `</locPrest>` +
  `<cServ>` +
    `<cTribNac>${soDigitos(dados.codigoTributacaoNacional)}</cTribNac>` +
    (dados.codigoTributacaoMunicipal ? `<cTribMun>${soDigitos(dados.codigoTributacaoMunicipal)}</cTribMun>` : '') +
    itemNbsTag +
    `<xDescServ>${descEsc}</xDescServ>` +
  `</cServ>` +
`</serv>` +
`<valores>` +
  `<vServPrest>` +
    `<vServ>${valor}</vServ>` +
  `</vServPrest>` +
  `<trib>` +
    `<tribMun>` +
      `<tribISSQN>1</tribISSQN>` +
      `<tpRetISSQN>${retISSQN}</tpRetISSQN>` +
    `</tribMun>` +
    `<totTrib>` +
      `<pTotTribSN>${aliquota}</pTotTribSN>` +
    `</totTrib>` +
  `</trib>` +
`</valores>` +
`</infDPS>` +
`</DPS>`;

  return { xml, idInfDps };
}

// ------------------------------------------------------------
// CANCELAMENTO DE NFS-e — "evento" oficial (22/12/2026), montado a partir da
// planilha do governo (gov.br/nfse > Documentação Técnica > Anexo II -
// Leiautes e RN de Eventos SNNFSe, aba "LEIAUTE EVENTO_PED.REG.EVENTO"):
// - O que se ENVIA é só o `pedRegEvento` (pedido), assinado — igual à DPS: a
//   gente manda o PEDIDO, o governo é quem gera o documento "evento" oficial
//   de resposta (por isso a tag raiz aqui é <pedRegEvento>, não <evento>).
// - Código do evento "Cancelamento de NFS-e" = "1 01 1 01" → concatenado
//   "101101" (confirmado na planilha).
// - `Id` do pedido = "PRE" + chave de acesso (50) + código do evento (6) = 59
//   caracteres (confirmado: a planilha descreve exatamente essa fórmula).
// - `cMotivo`: domínio oficial 1=Erro na Emissão, 2=Serviço não Prestado,
//   9=Outros. `xMotivo`: texto livre, 15 a 255 caracteres, obrigatório.
// ⚠️ DIFERENTE da DPS (que já foi confirmada com uma emissão REAL em
// Homologação): este fluxo de cancelamento AINDA NÃO FOI TESTADO contra o
// governo de verdade (não há como testar sem o certificado real do usuário).
// A versão do leiaute (`versao="1.00"`) e o nome exato do campo JSON do
// corpo da chamada (`enviarEventoCancelamento` abaixo) seguem o MESMO padrão
// já confirmado da DPS (`dpsXmlGZipB64` → aqui, por analogia,
// `pedidoRegistroEventoXmlGZipB64`) — mas isso não está confirmado contra uma
// chamada real. Esperado: assim como a DPS, pode precisar de 1+ ajustes reais
// depois do primeiro teste em Homologação (o governo sempre diz exatamente o
// que rejeitou — ver `mensagem_erro`/`xml_evento_cancelamento` da nota).
// ------------------------------------------------------------
const CODIGO_EVENTO_CANCELAMENTO = '101101'; // "Cancelamento de NFS-e" — tabela oficial de eventos

function montarXmlEventoCancelamento({ ambiente, chaveAcesso, cnpj, codMotivo, motivo }) {
  const agora = new Date();
  const comMargem = new Date(agora.getTime() - 2 * 60 * 60 * 1000); // mesma margem de segurança da DPS
  const dhEvento = formatarDataHoraLocalSp(comMargem);
  const cnpjSoDigitos = String(cnpj || '').replace(/\D/g, '').padStart(14, '0');
  const idPedReg = `PRE${chaveAcesso}${CODIGO_EVENTO_CANCELAMENTO}`;
  const motivoEsc = escaparXml(String(motivo || ''));

  const xml =
`<?xml version="1.0" encoding="UTF-8"?>` +
`<pedRegEvento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.00">` +
`<infPedReg Id="${idPedReg}">` +
  `<tpAmb>${ambiente === 'producao' ? '1' : '2'}</tpAmb>` +
  `<verAplic>1.0.0</verAplic>` +
  `<dhEvento>${dhEvento}</dhEvento>` +
  `<CNPJAutor>${cnpjSoDigitos}</CNPJAutor>` +
  `<chNFSe>${chaveAcesso}</chNFSe>` +
  `<e101101>` +
    `<xDesc>Cancelamento de NFS-e</xDesc>` +
    `<cMotivo>${codMotivo}</cMotivo>` +
    `<xMotivo>${motivoEsc}</xMotivo>` +
  `</e101101>` +
`</infPedReg>` +
`</pedRegEvento>`;

  return { xml, idPedReg };
}

function escaparXml(texto) {
  return String(texto)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

// Horário de Brasília/São Paulo (-03:00), sem depender do fuso do servidor —
// mesma lógica de "hora de Brasília" já usada no resto do sistema
// (backend/src/config/database.js).
function formatarDataHoraLocalSp(data) {
  // data.getTime() já é um instante absoluto (epoch UTC) — não depende do
  // fuso do sistema operacional, então não precisa (e não pode) somar
  // data.getTimezoneOffset(): isso somaria o fuso da MÁQUINA onde o Node
  // está rodando por cima, o que só dava certo em servidor configurado em
  // UTC. Num PC/servidor já em horário de Brasília, isso adiantava o
  // horário em 3h — e foi exatamente esse bug real que o governo recusou em
  // Homologação (erro E0008, 19/12/2026: "a emissão não pode ser depois do
  // processamento"). Fuso de São Paulo/Brasília não observa horário de
  // verão atualmente, por isso -3h é sempre fixo.
  const offsetMs = -3 * 60 * 60 * 1000;
  const spMs = data.getTime() + offsetMs;
  const sp = new Date(spMs);
  const pad = (n) => String(n).padStart(2, '0');
  return `${sp.getUTCFullYear()}-${pad(sp.getUTCMonth() + 1)}-${pad(sp.getUTCDate())}T${pad(sp.getUTCHours())}:${pad(sp.getUTCMinutes())}:${pad(sp.getUTCSeconds())}-03:00`;
}
function formatarDataLocalSp(data) {
  return formatarDataHoraLocalSp(data).slice(0, 10);
}

// ------------------------------------------------------------
// Assina o XML (XML-DSig, RSA-SHA256, canonicalização C14N), inserindo
// <Signature> como IRMÃO de <infDPS> dentro de <DPS> (não aninhado dentro
// de infDPS) — detalhe confirmado como necessário pelo relatório de
// referência desta integração (erro comum ao seguir só a planilha oficial).
// ------------------------------------------------------------
// `elementoAncorado` (nome da tag local, sem prefixo) é onde a <Signature> entra LOGO
// DEPOIS, como irmã — 'infDPS' para a DPS (padrão, compatível com quem já chama sem
// esse parâmetro) e 'infPedReg' para o pedido de registro de evento (cancelamento).
function assinarXml(xml, certPem, keyPem, idAssinado, elementoAncorado = 'infDPS') {
  const sig = new SignedXml({
    privateKey: keyPem,
    publicCert: certPem,
    canonicalizationAlgorithm: 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
    signatureAlgorithm: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256',
  });
  sig.addReference({
    xpath: `//*[@Id='${idAssinado}']`,
    transforms: [
      'http://www.w3.org/2000/09/xmldsig#enveloped-signature',
      'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
    ],
    digestAlgorithm: 'http://www.w3.org/2001/04/xmlenc#sha256',
  });
  sig.computeSignature(xml, {
    location: { reference: `//*[local-name(.)='${elementoAncorado}']`, action: 'after' },
  });
  return sig.getSignedXml();
}

// Compacta (gzip) e converte para base64 — formato exigido pelo governo
// no corpo da chamada (`dpsXmlGZipB64`).
function compactarBase64(xmlAssinado) {
  return zlib.gzipSync(Buffer.from(xmlAssinado, 'utf8')).toString('base64');
}

// Inverso de compactarBase64 — usado para ler o XML de verdade que o governo
// devolve dentro da resposta de sucesso (campo `nfseXmlGZipB64`), confirmado
// com uma emissão real em Homologação (19/12/2026).
function descompactarBase64(b64) {
  return zlib.gunzipSync(Buffer.from(b64, 'base64')).toString('utf8');
}

// Lê o número da NFS-e de dentro do XML de verdade (a resposta do governo não
// tem esse número separado, só dentro do XML — confirmado numa emissão real
// em Homologação, 19/12/2026). Vem sempre com 13 dígitos (zeros à esquerda,
// confirmado no leiaute oficial); tira os zeros pra exibir igual ao DANFSe
// real ("Número da NFS-e: 8", não "0000000000008").
function extrairNumeroNfse(xmlNfse) {
  const m = /<nNFSe>(\d+)<\/nNFSe>/.exec(String(xmlNfse || ''));
  return m ? String(Number(m[1])) : null;
}

// ------------------------------------------------------------
// POST com corpo JSON autenticado por certificado (mTLS) — usado tanto para
// emitir a DPS quanto para registrar o evento de cancelamento (mesmo
// protocolo do Emissor Nacional, só muda a URL e o corpo).
// ------------------------------------------------------------
async function postJsonMTLS(url, certPem, keyPem, corpoObjeto, mensagemTimeout) {
  const corpo = JSON.stringify(corpoObjeto);

  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: 'POST',
        cert: certPem,
        key: keyPem,
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(corpo) },
        timeout: 30000,
      },
      (res) => {
        let dadosResposta = '';
        res.on('data', (c) => { dadosResposta += c; });
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(dadosResposta); } catch { /* resposta não-JSON tratada abaixo */ }
          resolve({ statusCode: res.statusCode, corpo: json || dadosResposta });
        });
      }
    );
    req.on('timeout', () => { req.destroy(new Error(mensagemTimeout)); });
    req.on('error', reject);
    req.write(corpo);
    req.end();
  });
}

// ------------------------------------------------------------
// Envia a DPS já assinada/compactada para o Emissor Nacional, autenticando
// com o certificado (mTLS). `ambiente` escolhe a URL base (Homologação por
// padrão — nunca é possível emitir em Produção sem o admin ter trocado
// explicitamente em Configurações).
// ------------------------------------------------------------
async function enviarNfse({ ambiente, certPem, keyPem, dpsXmlGZipB64 }) {
  const base = ambiente === 'producao' ? BASE_PRODUCAO : BASE_HOMOLOGACAO;
  return postJsonMTLS(`${base}/nfse`, certPem, keyPem, { dpsXmlGZipB64 },
    'Tempo esgotado ao falar com o Emissor Nacional (NFS-e).');
}

// Envia o pedido de registro de evento (cancelamento) já assinado/compactado,
// vinculado à NFS-e pela chave de acesso — confirmado no manual oficial:
// POST /nfse/{chaveAcesso}/eventos. Nome do campo do corpo
// (`pedidoRegistroEventoXmlGZipB64`) por ANALOGIA ao da DPS (`dpsXmlGZipB64`)
// — ver aviso de incerteza no topo de `montarXmlEventoCancelamento`.
async function enviarEventoCancelamento({ ambiente, certPem, keyPem, chaveAcesso, pedidoRegistroEventoXmlGZipB64 }) {
  const base = ambiente === 'producao' ? BASE_PRODUCAO : BASE_HOMOLOGACAO;
  return postJsonMTLS(`${base}/nfse/${encodeURIComponent(chaveAcesso)}/eventos`, certPem, keyPem,
    { pedidoRegistroEventoXmlGZipB64 },
    'Tempo esgotado ao falar com o Emissor Nacional (NFS-e) para o cancelamento.');
}

// Baixa o PDF (DANFSe) já pronto de uma nota já emitida, via ADN do governo
// (GET /danfse/{chaveAcesso}, confirmado no manual oficial — ver comentário
// de BASE_ADN_* acima). Usa o mesmo certificado/mTLS já usado para emitir.
// Monta a URL do DANFSe (separado só para poder ser testado sem precisar de rede/certificado real).
function urlDanfse(ambiente, chaveAcesso) {
  const producao = ambiente === 'producao';
  const base = producao ? BASE_ADN_PRODUCAO : BASE_ADN_HOMOLOGACAO;
  // Homologação (v1.01) tem o agrupamento "/municipios" separado (confirmado
  // na tabela oficial — mas só serve v1.01; nossa nota v1.02 nunca vai
  // aparecer ali, testado e confirmado 404 mesmo com o caminho certo). Em
  // Produção (v1.02/"Ambiente 2"), a tabela oficial só mostra UM swagger
  // (".../v2/docs/index", sem ".../municipios/" separado) — por isso aqui o
  // caminho vai direto na raiz, sem esse prefixo. NÃO TESTADO AINDA de
  // verdade (só é possível testar em Produção) — reconfirme se der 404.
  const caminho = producao ? '/danfse' : '/municipios/danfse';
  return `${base}${caminho}/${encodeURIComponent(chaveAcesso)}`;
}

async function baixarDanfse({ ambiente, certPem, keyPem, chaveAcesso }) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      urlDanfse(ambiente, chaveAcesso),
      { method: 'GET', cert: certPem, key: keyPem, timeout: 30000 },
      (res) => {
        const pedacos = [];
        res.on('data', (c) => pedacos.push(c));
        res.on('end', () => resolve({ statusCode: res.statusCode, corpo: Buffer.concat(pedacos) }));
      }
    );
    req.on('timeout', () => { req.destroy(new Error('Tempo esgotado ao buscar o PDF (DANFSe) no ADN.')); });
    req.on('error', reject);
    req.end();
  });
}

// Classifica o erro: 'temporario' (rede/governo fora do ar — fila tenta de
// novo sozinha) ou 'definitivo' (dado errado/rejeição de validação — para e
// avisa, sem insistir sozinho). Nunca deixa um erro sem categoria: na dúvida,
// trata como definitivo (mais seguro não insistir sozinho do que gastar
// números de DPS à toa).
function classificarErro(erro) {
  const codigosTemporarios = ['ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'];
  if (erro && codigosTemporarios.includes(erro.code)) return 'temporario';
  if (erro && /tempo esgotado/i.test(String(erro.message || ''))) return 'temporario';
  if (erro && erro.statusCode >= 500) return 'temporario';
  return 'definitivo';
}

module.exports = {
  extrairCertificado,
  montarXmlDps,
  montarXmlEventoCancelamento,
  assinarXml,
  compactarBase64,
  descompactarBase64,
  extrairNumeroNfse,
  enviarNfse,
  enviarEventoCancelamento,
  baixarDanfse,
  urlDanfse,
  classificarErro,
  formatarDataHoraLocalSp,
};
