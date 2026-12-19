// ============================================================
// TEMPORÁRIO — pode apagar depois de descobrir o caminho certo do DANFSe.
// ------------------------------------------------------------
// Testa, um por um, os caminhos mais prováveis para baixar o PDF (DANFSe)
// no ADN do governo, usando o certificado já configurado e uma chave de
// acesso de uma nota já emitida — sem precisar instalar certificado em
// nenhum navegador. Para cada caminho, mostra o código HTTP que o governo
// devolveu (200 = achou o certo; 404 = não é esse).
//
// COMO RODAR (no PC, dentro da pasta backend):
//   node src/scripts/descobrirEndpointDanfse.js <chaveAcesso>
// Exemplo (usando a chave da nota nº 2 já emitida em Homologação):
//   node src/scripts/descobrirEndpointDanfse.js 355030822263071270001410000000000001261200001FTHK9
// ============================================================

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env'), override: true });

const https = require('https');
const { pool } = require('../config/database');
const { descriptografar } = require('../utils/criptografiaSegredo');
const nfseService = require('../services/nfseService');

// Testa em dois hosts — ADN (onde deveria estar o DANFSe) e SEFIN (onde a
// nota foi emitida) — porque todos os caminhos de DANFSe deram 404 na
// primeira rodada: pode ser atraso de sincronização entre os dois, não só
// caminho errado. Por isso testa primeiro a CONSULTA simples da nota (não é
// PDF, só confirma se o documento já está visível ali) em cada host.
const ALVOS = [
  { base: 'https://adn.producaorestrita.nfse.gov.br',                 caminho: '/nfse/{chave}' },
  { base: 'https://adn.producaorestrita.nfse.gov.br',                 caminho: '/municipios/nfse/{chave}' },
  { base: 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional', caminho: '/nfse/{chave}' },
  { base: 'https://adn.producaorestrita.nfse.gov.br',                 caminho: '/danfse/{chave}' },
  { base: 'https://adn.producaorestrita.nfse.gov.br',                 caminho: '/municipios/danfse/{chave}' },
  { base: 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional', caminho: '/danfse/{chave}' },
  { base: 'https://adn.producaorestrita.nfse.gov.br',                 caminho: '/nfse/{chave}/danfse' },
  { base: 'https://adn.producaorestrita.nfse.gov.br',                 caminho: '/municipios/nfse/{chave}/danfse' },
  { base: 'https://adn.producaorestrita.nfse.gov.br',                 caminho: '/danfse/{chave}/pdf' },
  { base: 'https://adn.producaorestrita.nfse.gov.br',                 caminho: '/v1/danfse/{chave}' },
  { base: 'https://adn.producaorestrita.nfse.gov.br',                 caminho: '/v2/danfse/{chave}' },
  { base: 'https://adn.producaorestrita.nfse.gov.br',                 caminho: '/adn/danfse/{chave}' },
];

function testarCaminho(url, certPem, keyPem) {
  return new Promise((resolve) => {
    const req = https.request(url, { method: 'GET', cert: certPem, key: keyPem, timeout: 15000 }, (res) => {
      let tamanho = 0;
      res.on('data', (c) => { tamanho += c.length; });
      res.on('end', () => resolve({ statusCode: res.statusCode, tamanho }));
    });
    req.on('timeout', () => { req.destroy(); resolve({ statusCode: 'TIMEOUT', tamanho: 0 }); });
    req.on('error', (err) => resolve({ statusCode: 'ERRO: ' + err.message, tamanho: 0 }));
    req.end();
  });
}

async function main() {
  const chave = process.argv[2];
  if (!chave) {
    console.error('Uso: node src/scripts/descobrirEndpointDanfse.js <chaveAcesso>');
    process.exit(1);
  }

  const [rows] = await pool.execute(
    `SELECT configuracoes FROM configuracoes_integracoes WHERE modulo = 'nfse' LIMIT 1`
  );
  if (!rows.length) { console.error('Nota Fiscal não configurada.'); process.exit(1); }
  const cfg = typeof rows[0].configuracoes === 'string' ? JSON.parse(rows[0].configuracoes) : rows[0].configuracoes;
  const certificadoBase64 = descriptografar(cfg.certificadoCifrado);
  const senha = descriptografar(cfg.certificadoSenhaCifrada);
  const { certPem, keyPem } = nfseService.extrairCertificado(Buffer.from(certificadoBase64, 'base64'), senha);

  console.log(`Testando ${ALVOS.length} combinações com a chave ${chave}...\n`);
  for (const alvo of ALVOS) {
    const caminho = alvo.caminho.replace('{chave}', encodeURIComponent(chave));
    const resultado = await testarCaminho(alvo.base + caminho, certPem, keyPem);
    console.log(`${alvo.base}${caminho}  →  HTTP ${resultado.statusCode}  (${resultado.tamanho} bytes)`);
  }
  console.log('\nProcure acima o único que NÃO deu 404 — nas 3 primeiras linhas (consulta simples da nota,');
  console.log('sem ser PDF): se TODAS derem 404, o problema é a nota não estar visível ali ainda (sync),');
  console.log('não o caminho do PDF. Nas linhas de baixo (danfse): idealmente 200, com bytes > 0 = o PDF.');
  process.exit(0);
}

main().catch((err) => { console.error('Erro inesperado:', err); process.exit(1); });
