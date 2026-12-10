// ============================================================
// Criptografia reversível de segredos (AES-256-GCM) — usada pela Nota Fiscal
// (NFS-e) para guardar a senha e o arquivo do certificado digital de um jeito
// que o próprio sistema consegue "ler de volta" na hora de assinar a nota
// (diferente da senha do usuário, que só usa hash de mão única e nunca
// precisa ser lida de novo).
//
// A chave mestra mora só no servidor, na variável de ambiente NFSE_CRYPTO_KEY
// (.env) — nunca no banco, nunca no Git. Cada instância (local, Antônio,
// Erick) tem a sua própria chave.
// ============================================================

const crypto = require('crypto');

const ALGORITMO = 'aes-256-gcm';

function chaveMestra() {
  const chave = process.env.NFSE_CRYPTO_KEY;
  if (!chave || chave.length < 32) {
    throw new Error(
      'NFSE_CRYPTO_KEY não configurada (ou curta demais) no .env — necessária para guardar a senha ' +
      'do certificado da Nota Fiscal com segurança. Use uma string aleatória de pelo menos 32 caracteres.'
    );
  }
  // Deriva uma chave de 32 bytes (256 bits) de qualquer string configurada, de tamanho fixo.
  return crypto.createHash('sha256').update(chave, 'utf8').digest();
}

// Criptografa um texto (senha, ou o conteúdo base64 do .pfx) e devolve uma única string,
// pronta para guardar no banco: "iv:tag:dados", tudo em base64.
function criptografar(textoClaro) {
  const iv = crypto.randomBytes(12); // tamanho recomendado para GCM
  const cipher = crypto.createCipheriv(ALGORITMO, chaveMestra(), iv);
  const cifrado = Buffer.concat([cipher.update(String(textoClaro), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${tag.toString('base64')}:${cifrado.toString('base64')}`;
}

// Faz o caminho inverso. Lança erro se o valor foi alterado/corrompido (tag inválida)
// ou se a chave mestra mudou — nesses casos é mais seguro falhar do que devolver lixo.
function descriptografar(valorCriptografado) {
  const partes = String(valorCriptografado || '').split(':');
  if (partes.length !== 3) throw new Error('Valor criptografado em formato inválido.');
  const [ivB64, tagB64, dadosB64] = partes;
  const decipher = crypto.createDecipheriv(ALGORITMO, chaveMestra(), Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const texto = Buffer.concat([decipher.update(Buffer.from(dadosB64, 'base64')), decipher.final()]);
  return texto.toString('utf8');
}

module.exports = { criptografar, descriptografar };
