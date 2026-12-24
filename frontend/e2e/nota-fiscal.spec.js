import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import {
  abrirMenuAcoes, aguardarTelaPronta, bloquearRedeExterna, criarUsuarioComPermissoes,
  loginPelaTela, prepararFinanceiro, violacoesGraves,
} from './helpers';

// Nota Fiscal (NFS-e): tela de Configurações (ativar exige dados fiscais + certificado válido,
// mensagens de erro do servidor aparecem de verdade), permissão do módulo, aba "Notas Fiscais" e
// "Gerar nota fiscal" na parcela paga. A emissão de verdade (fala com o governo) NUNCA é testada
// aqui — usamos um certificado de teste (autoassinado), então o governo recusa a conexão (TLS) e a
// nota termina como "Erro"; isso é o esperado e suficiente: confirma que a tela/servidor registram o
// resultado sem travar, sem arriscar nenhuma chamada real (ver nfseService.js e
// notas-fiscais.integration.test.js, que cobrem o mecanismo de assinatura/emissão em si).
const requer = createRequire(import.meta.url);
const { conectarBancoTeste } = requer('../../backend/tests/support/testDatabase');
const forge = requer('../../backend/node_modules/node-forge');
// Mesma chave-padrão que o servidor de teste usa (ver testEnvironment.js) — precisamos dela aqui
// também, pois este arquivo criptografa o certificado de teste diretamente para inserir no banco.
process.env.NFSE_CRYPTO_KEY = process.env.NFSE_CRYPTO_KEY || 'chave_de_teste_bem_longa_32_caracteres_ou_mais';
const { criptografar } = requer('../../backend/src/utils/criptografiaSegredo');

async function noBanco(sql, params = []) {
  const conn = await conectarBancoTeste();
  try { return (await conn.execute(sql, params))[0]; } finally { await conn.end(); }
}
async function semViolacoes(page, rotulo) {
  await page.mouse.move(0, 0);
  await expect(page.locator('.Toastify__toast')).toHaveCount(0, { timeout: 10000 });
  const v = await violacoesGraves(page);
  expect.soft(v, `acessibilidade — ${rotulo}: ${JSON.stringify(v, null, 1)}`).toEqual([]);
}
const aviso = (page, texto, opts) => expect(page.getByText(texto).first()).toBeVisible(opts);
const janela = (page, titulo) => page.locator('.modal-box').filter({ has: page.getByRole('heading', { name: titulo }) }).last();

// Certificado AUTOASSINADO só para exercitar o mecanismo (upload, validação de senha, criptografia) —
// não é um e-CNPJ real e NUNCA conseguiria autenticar de verdade com o governo (de propósito).
function gerarCertificadoTeste(senha) {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const attrs = [{ name: 'commonName', value: 'ESCRITORIO TESTE E2E:11222333000181' }];
  cert.setSubject(attrs); cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, cert, senha);
  return Buffer.from(forge.asn1.toDer(p12Asn1).getBytes(), 'binary');
}
const SENHA_CERT = 'senha-certificado-123';
const certificadoValido = gerarCertificadoTeste(SENHA_CERT);
const arquivoCertificado = { name: 'certificado-teste.pfx', mimeType: 'application/x-pkcs12', buffer: certificadoValido };

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async () => {
  // "processos" visualizar é exigido por trás da busca de pasta em Financeiro (GET /processos/pastas) —
  // sem ela, o campo "Buscar pasta pelo título ou número..." nunca traz sugestão nenhuma.
  await criarUsuarioComPermissoes('nfse_autorizado', [['notas_fiscais', null, 'visualizar'], ['notas_fiscais', null, 'cadastrar'], ['notas_fiscais', null, 'excluir'], ['financeiro', null, 'visualizar'], ['processos', null, 'visualizar']]);
  await criarUsuarioComPermissoes('nfse_sem_acesso', [['financeiro', null, 'visualizar'], ['processos', null, 'visualizar']]);
});
test.afterAll(async () => {
  await noBanco("DELETE FROM configuracoes_integracoes WHERE modulo = 'nfse'");
});
test.beforeEach(async ({ page }) => { await bloquearRedeExterna(page); });

test('@critical Configurações > Nota Fiscal: recusa ativar sem dados fiscais nem certificado, mostra a mensagem real do servidor (senha errada) e salva com certificado válido', async ({ page }) => {
  await loginPelaTela(page);
  await page.goto('/configuracoes');
  await page.getByRole('button', { name: 'Integrações', exact: true }).click();
  await aguardarTelaPronta(page);
  await page.getByText('Nota Fiscal (NFS-e)').scrollIntoViewIfNeeded();
  await semViolacoes(page, 'Configurações > Integrações (Nota Fiscal, antes de preencher)');

  // 1) Ativar sem nada preenchido -> recusa com a mensagem exata do servidor
  await page.locator('label').filter({ hasText: 'Ativada' }).locator('input[type="checkbox"]').check();
  await page.getByRole('button', { name: 'Salvar configurações de Nota Fiscal' }).click();
  await aviso(page, 'Preencha todos os dados fiscais obrigatórios antes de ativar a Nota Fiscal.');

  // 2) Dados fiscais preenchidos, mas sem certificado -> recusa com outra mensagem exata
  await page.getByLabel('CNPJ do escritório').fill('11222333000181');
  await page.getByLabel('Inscrição municipal').fill('000000012345678');
  await page.getByLabel('Código do município').fill('3550308');
  await page.getByLabel('Código de Tributação Nacional').fill('171401');
  await page.getByRole('button', { name: 'Salvar configurações de Nota Fiscal' }).click();
  await aviso(page, 'Envie o certificado digital (.pfx) e a senha antes de ativar a Nota Fiscal.');

  // 3) Certificado certo, senha ERRADA -> recusa com a mensagem exata do nfseService
  await page.getByLabel('Arquivo do certificado').setInputFiles(arquivoCertificado);
  await page.getByLabel('Senha do certificado').fill('senha-errada');
  await page.getByRole('button', { name: 'Salvar configurações de Nota Fiscal' }).click();
  await aviso(page, 'Não foi possível abrir o certificado — senha incorreta ou arquivo corrompido.');

  // 4) Senha certa -> salva, ativa, e a validade do certificado fica visível depois de recarregar
  await page.getByLabel('Arquivo do certificado').setInputFiles(arquivoCertificado);
  await page.getByLabel('Senha do certificado').fill(SENHA_CERT);
  await page.getByRole('button', { name: 'Salvar configurações de Nota Fiscal' }).click();
  await aviso(page, 'Configurações de nfse salvas!');
  const cfg = (await noBanco("SELECT ativo, configuracoes FROM configuracoes_integracoes WHERE modulo = 'nfse'"))[0];
  expect(cfg.ativo).toBe(1);
  const salvo = typeof cfg.configuracoes === 'string' ? JSON.parse(cfg.configuracoes) : cfg.configuracoes;
  expect(salvo.certificadoCifrado).toBeTruthy();
  expect(salvo.certificadoValidade).toBeTruthy();

  await page.reload(); await aguardarTelaPronta(page);
  await page.getByRole('button', { name: 'Integrações', exact: true }).click();
  await aguardarTelaPronta(page);
  await page.getByText('Nota Fiscal (NFS-e)').scrollIntoViewIfNeeded();
  await expect(page.getByText(/Já existe um certificado salvo/)).toBeVisible();
  await semViolacoes(page, 'Configurações > Integrações (Nota Fiscal, já configurada)');
});

test('@critical Permissão e emissão: só quem tem "Notas Fiscais" vê a aba/o botão; "Gerar nota fiscal" só na parcela paga; a nota aparece na lista mesmo quando a emissão falha', async ({ page, request }) => {
  // Teste pesado (2 logins, 2 buscas, pagamento de parcela, vários menus e uma tentativa real de emissão
  // que pode levar até 35s) — os 150s do describe.configure não bastam numa bateria carregada; mesmo
  // padrão já usado em financeiro-controles.spec.js para o teste mais pesado de lá.
  test.setTimeout(420_000);
  // F não pode vir do beforeAll: o fixture "request" de lá não pode ser reusado dentro de um teste
  // (regra do Playwright) — prepararFinanceiro() é idempotente, então reaproveita o que já existe.
  const F = await prepararFinanceiro(request);
  // pré-condição: feature ativada com um certificado de teste válido (o teste anterior já faz isso, mas
  // este teste não pode depender da ordem — garante o estado por conta própria).
  await noBanco(`INSERT INTO configuracoes_integracoes (modulo, ativo, configuracoes) VALUES ('nfse', 1, ?)
                 ON DUPLICATE KEY UPDATE ativo = 1, configuracoes = VALUES(configuracoes)`, [JSON.stringify({
    ambiente: 'homologacao', cnpj: '11222333000181', inscricaoMunicipal: '000000012345678',
    codigoMunicipio: '3550308', codigoTributacaoNacional: '171401',
    aliquotaSimplesModo: 'fixa', aliquotaSimplesValor: 8.79, retencaoIssModo: 'fixa', retencaoIssFixo: false,
    certificadoCifrado: criptografar(certificadoValido.toString('base64')),
    certificadoSenhaCifrada: criptografar(SENHA_CERT),
    serieDps: '1', proximoNumeroDps: 1,
  })]);

  const acordoId = await F.novoAcordo('Acordo Nota Fiscal E2E');
  const parcelas = await F.parcelas(acordoId); // 2 parcelas: vencimentos 05/01/2026 e 05/02/2026
  await F.api('put', `/financeiro/parcela/${parcelas[0].id}/pagar`, {
    recebido_em: '2026-01-10', recebimento_forma_id: F.formaDinheiro, recebimento_conta_financeira_id: F.caixa,
  });

  const abrirParcelasDoAcordo = async (page) => {
    const bloco = page.locator('div').filter({ hasText: 'Acordo Nota Fiscal E2E' })
      .filter({ has: page.getByRole('button', { name: /Parcelas/ }) }).last();
    const fechado = bloco.getByRole('button', { name: /▶ Parcelas/ });
    if (await fechado.count()) await fechado.click();
    await aguardarTelaPronta(page);
  };
  const tabelaParcelas = (page) => page.getByRole('region', { name: 'Parcelas do acordo' }).last();
  const linhaPorVencimento = (page, dataBr) => tabelaParcelas(page).locator('tbody tr').filter({ hasText: dataBr }).first();

  // --- sem permissão: nem a aba, nem o botão na parcela aparecem ---
  await loginPelaTela(page, 'nfse_sem_acesso');
  await abrirPorProcesso(page);
  await expect(page.getByRole('button', { name: 'Notas Fiscais', exact: true })).toHaveCount(0);
  await abrirParcelasDoAcordo(page);
  await abrirMenuAcoes(page, linhaPorVencimento(page, '05/01/2026'));
  await expect(page.getByRole('button', { name: 'Gerar nota fiscal', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // --- com permissão: aparece só na parcela paga, não na pendente ---
  // Causa real do travamento anterior (confirmada lendo App.js: RotaPublica redireciona pra /dashboard
  // quando já há usuário logado): só navegar para /login NÃO desloga — o token antigo continua no
  // localStorage, então /login redireciona de volta pro dashboard e "Seu login" nunca aparece, travando
  // loginPelaTela até estourar o tempo. Precisa limpar o storage antes (mesmo padrão já usado em
  // aviso-andamentos.spec.js para trocar de usuário na mesma aba).
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await loginPelaTela(page, 'nfse_autorizado');
  await abrirPorProcesso(page);
  await expect(page.getByRole('button', { name: 'Notas Fiscais', exact: true })).toBeVisible();
  await abrirParcelasDoAcordo(page);

  await abrirMenuAcoes(page, linhaPorVencimento(page, '05/02/2026')); // pendente
  await expect(page.getByRole('button', { name: 'Gerar nota fiscal', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await abrirMenuAcoes(page, linhaPorVencimento(page, '05/01/2026')); // paga
  await page.getByRole('button', { name: 'Gerar nota fiscal', exact: true }).click();
  const j = janela(page, 'Gerar nota fiscal');
  await expect(j.getByLabel('Valor')).not.toHaveValue('');
  await expect(j.getByLabel('Descrição do serviço')).not.toHaveValue('');
  await semViolacoes(page, 'modal Gerar nota fiscal');
  await j.getByLabel('Tomador (cliente)').selectOption({ index: 1 });
  await j.getByRole('button', { name: 'Emitir' }).click();
  // a emissão fala de verdade com o governo antes de responder (timeout de rede próprio, até 30 s) —
  // folga maior aqui para não confundir lentidão de rede com falha do teste.
  await aviso(page, 'Emissão da nota fiscal iniciada', { timeout: 35000 });

  // --- aba Notas Fiscais: a nota aparece, e termina em "Erro" (certificado de teste não autentica
  // de verdade com o governo) — sem nunca arriscar uma chamada real nem travar a tela.
  await page.getByRole('button', { name: 'Notas Fiscais', exact: true }).click();
  await aguardarTelaPronta(page);
  const linhaNota = page.locator('tbody tr').first();
  await expect(linhaNota).toBeVisible();
  await expect(linhaNota.getByText('Erro')).toBeVisible();
  await semViolacoes(page, 'aba Notas Fiscais');

  // Nota com erro: só "Tentar novamente" aparece — "Baixar XML"/"Baixar PDF" ficam
  // escondidos (só aparecem quando o status é "Emitida", nunca há XML pra baixar aqui).
  await abrirMenuAcoes(page, linhaNota);
  await expect(page.getByRole('button', { name: 'Tentar novamente', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Baixar XML', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Baixar PDF', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Voltando à aba "Por processo": a parcela já tem nota (com erro) — o menu não oferece mais
  // "Gerar nota fiscal", e sim "Nota Fiscal" com o submenu certo pro status "erro" (igual à aba
  // Notas Fiscais: só "Tentar novamente" e "Excluir", nunca Baixar XML/PDF nem Cancelar).
  await page.getByRole('button', { name: 'Por processo', exact: true }).click();
  await abrirParcelasDoAcordo(page);
  await abrirMenuAcoes(page, linhaPorVencimento(page, '05/01/2026'));
  await expect(page.getByRole('button', { name: 'Gerar nota fiscal', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Nota Fiscal', exact: true }).hover();
  await expect(page.getByRole('button', { name: 'Tentar novamente', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Excluir', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Baixar XML', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Baixar PDF', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cancelar nota fiscal', exact: true })).toHaveCount(0);

  // "Excluir" (sem consequência fiscal — a nota nunca chegou a ser autorizada) libera
  // "Gerar nota fiscal" de novo pra mesma parcela.
  await page.getByRole('button', { name: 'Excluir', exact: true }).click();
  await janela(page, 'Excluir nota fiscal').getByRole('button', { name: 'Excluir', exact: true }).click();
  await aviso(page, 'Nota excluída.');
  await abrirParcelasDoAcordo(page);
  await abrirMenuAcoes(page, linhaPorVencimento(page, '05/01/2026'));
  await expect(page.getByRole('button', { name: 'Gerar nota fiscal', exact: true })).toBeVisible();
});

async function abrirPorProcesso(page) {
  await page.goto('/financeiro'); await aguardarTelaPronta(page);
  if (!(await page.getByLabel('Processo', { exact: true }).count())) {
    await page.getByPlaceholder('Buscar pasta pelo título ou número...').pressSequentially('PROCESSO', { delay: 50 });
    await page.locator('div[style*="cursor: pointer"]').first().dispatchEvent('mousedown');
  }
  await page.getByLabel('Processo', { exact: true }).selectOption({ index: 1 });
  await aguardarTelaPronta(page);
}
