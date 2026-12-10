const { test } = require('node:test');
const assert = require('node:assert');

process.env.NFSE_CRYPTO_KEY = 'chave_de_teste_bem_longa_32_caracteres_ou_mais';
const { criptografar, descriptografar } = require('../../src/utils/criptografiaSegredo');

test('criptografa e descriptografa de volta o mesmo texto', () => {
  const original = 'senha-do-certificado-123';
  const cifrado = criptografar(original);
  assert.notEqual(cifrado, original);
  assert.equal(descriptografar(cifrado), original);
});

test('cada criptografia gera um resultado diferente (IV aleatório), mesmo para o mesmo texto', () => {
  const a = criptografar('mesmo-texto');
  const b = criptografar('mesmo-texto');
  assert.notEqual(a, b);
  assert.equal(descriptografar(a), 'mesmo-texto');
  assert.equal(descriptografar(b), 'mesmo-texto');
});

test('rejeita um valor cifrado adulterado (tag de autenticação não bate)', () => {
  const cifrado = criptografar('texto-sensivel');
  const partes = cifrado.split(':');
  // Troca 1 caractere dos dados cifrados — deve falhar na hora de descriptografar.
  const dadosAdulterados = partes[2].slice(0, -2) + (partes[2].slice(-2) === 'AA' ? 'BB' : 'AA');
  const adulterado = [partes[0], partes[1], dadosAdulterados].join(':');
  assert.throws(() => descriptografar(adulterado));
});

test('sem NFSE_CRYPTO_KEY configurada (ou curta demais), recusa com mensagem clara', () => {
  const anterior = process.env.NFSE_CRYPTO_KEY;
  delete process.env.NFSE_CRYPTO_KEY;
  try {
    assert.throws(() => criptografar('x'), /NFSE_CRYPTO_KEY/);
  } finally {
    process.env.NFSE_CRYPTO_KEY = anterior;
  }
});
