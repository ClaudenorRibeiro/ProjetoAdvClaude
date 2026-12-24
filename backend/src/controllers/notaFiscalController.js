// ============================================================
// NOTA FISCAL (NFS-e) — emissão a partir de uma parcela/multa recebida,
// listagem, exportação em Excel, e download do XML e do PDF (DANFSe) de uma
// nota.
//
// A feature inteira só funciona se o escritório tiver configurado e ATIVADO
// a Nota Fiscal em Configurações (tabela `configuracoes_integracoes`, módulo
// 'nfse') — ver configuracaoController.js (buscarIntegracoes/salvarIntegracao).
//
// Ver o topo de `services/nfseService.js`: a estrutura do XML da DPS foi
// parcialmente conferida contra a documentação oficial (19/12/2026) — ainda
// assim, só um teste real em Homologação (certificado e-CNPJ real) confirma
// tudo. O download do PDF usa o ADN do governo (confirmado no manual oficial,
// mas a URL de Produção foi inferida — ver comentário em nfseService.js).
// ============================================================

const { pool } = require('../config/database');
const { sucesso, erro, naoEncontrado, erroInterno } = require('../utils/response');
const auditoria = require('../middleware/auditoria');
const nfseService = require('../services/nfseService');
const { descriptografar } = require('../utils/criptografiaSegredo');
const { comIdNumerico } = require('../utils/rotasSeguras');

const LIMITE_DESCRICAO = 500;
// Cancelamento oficial de NFS-e (evento "Cancelamento de NFS-e"): domínio oficial do motivo e
// tamanho do texto explicativo — ver nfseService.js (montarXmlEventoCancelamento).
const CODIGOS_MOTIVO_CANCELAMENTO = [1, 2, 9];
const LIMITE_MOTIVO_CANCELAMENTO_MIN = 15;
const LIMITE_MOTIVO_CANCELAMENTO_MAX = 255;
const tabelaPessoa     = (tipo) => tipo === 'juridica' ? 'pessoas_juridicas' : 'pessoas_fisicas';
const campoNomePessoa  = (tipo) => tipo === 'juridica' ? 'razao_social'     : 'nome';

// ------------------------------------------------------------
// Carrega a configuração fiscal da instância (modulo 'nfse'), já com o
// certificado/senha DESCRIPTOGRAFADOS em memória — nunca persistidos assim,
// só usados na hora de montar/assinar a nota. `conn` opcional: passe a
// conexão de uma transação já aberta para travar a linha (FOR UPDATE), usado
// ao reservar o próximo número de DPS.
// ------------------------------------------------------------
async function carregarConfiguracaoNfse(conn, paraTravar) {
  const executor = conn || pool;
  const [rows] = await executor.execute(
    `SELECT ativo, configuracoes FROM configuracoes_integracoes WHERE modulo = 'nfse' LIMIT 1${paraTravar ? ' FOR UPDATE' : ''}`
  );
  if (!rows.length) return { ativo: false };
  const cfg = rows[0].configuracoes
    ? (typeof rows[0].configuracoes === 'string' ? JSON.parse(rows[0].configuracoes) : rows[0].configuracoes)
    : {};
  return { ativo: !!rows[0].ativo, ...cfg };
}

function certificadoDecifrado(cfg) {
  if (!cfg.certificadoCifrado || !cfg.certificadoSenhaCifrada) return null;
  const base64 = descriptografar(cfg.certificadoCifrado);
  const senha  = descriptografar(cfg.certificadoSenhaCifrada);
  return { base64, senha };
}

// ------------------------------------------------------------
// Busca os dados da origem (parcela ou multa) necessários para emitir:
// acordo, processo (número), e o tomador padrão (cliente do acordo).
// ------------------------------------------------------------
async function carregarOrigem(origemTipo, origemId) {
  if (origemTipo === 'parcela') {
    const [rows] = await pool.execute(
      `SELECT ap.id, ap.status, ap.honor_valor, ap.honor_percentual,
              a.descricao AS acordo_descricao, a.beneficiario_cliente_tipo, a.beneficiario_cliente_id,
              p.numProc
         FROM acordo_parcela ap
         JOIN acordo a ON ap.acordo_id = a.id
         JOIN tblproc p ON a.processo_id = p.id
        WHERE ap.id = ?`,
      [origemId]
    );
    return rows[0] || null;
  }
  if (origemTipo === 'multa') {
    const [rows] = await pool.execute(
      `SELECT apm.id, apm.status, apm.honor_valor, apm.honor_percentual,
              a.descricao AS acordo_descricao, a.beneficiario_cliente_tipo, a.beneficiario_cliente_id,
              p.numProc
         FROM acordo_parcela_multa apm
         JOIN acordo_parcela ap ON apm.parcela_id = ap.id
         JOIN acordo a ON ap.acordo_id = a.id
         JOIN tblproc p ON a.processo_id = p.id
        WHERE apm.id = ?`,
      [origemId]
    );
    return rows[0] || null;
  }
  return null;
}

async function nomeTomador(tipo, id) {
  if (!tipo || !id) return null;
  const [rows] = await pool.execute(
    `SELECT ${campoNomePessoa(tipo)} AS nome, ${tipo === 'juridica' ? 'cnpj' : 'cpf'} AS documento
       FROM ${tabelaPessoa(tipo)} WHERE id = ?`,
    [id]
  );
  return rows[0] || null;
}

// GET /api/financeiro/notas-fiscais/configuracao-ativa — usado pelo front para
// decidir se mostra "Gerar nota fiscal" no menu da parcela/multa.
async function situacao(req, res) {
  try {
    const cfg = await carregarConfiguracaoNfse();
    // Só o que a tela de emissão precisa saber para decidir quais campos pedir — nunca
    // o certificado/senha, nem os demais dados fiscais (isso é só em Configurações, admin-only).
    return sucesso(res, {
      ativo: !!cfg.ativo,
      aliquotaSimplesModo: cfg.aliquotaSimplesModo || 'fixa',
      aliquotaSimplesValor: cfg.aliquotaSimplesValor ?? null,
      retencaoIssModo: cfg.retencaoIssModo || 'fixa',
      retencaoIssFixo: !!cfg.retencaoIssFixo,
    });
  } catch (err) {
    return erroInterno(res, err);
  }
}

// POST /api/financeiro/notas-fiscais — cria a nota e já tenta emitir na hora.
async function emitir(req, res) {
  try {
    const { origemTipo, origemId, valor, descricao, tomadorTipo, tomadorPessoaId, aliquotaSimples, retencaoIss } = req.body || {};

    if (!['parcela', 'multa'].includes(origemTipo)) return erro(res, 'Origem inválida.');
    const idOrigem = parseInt(origemId, 10);
    if (!idOrigem) return erro(res, 'Origem inválida.');
    const valorNum = Number(valor);
    if (!(valorNum > 0)) return erro(res, 'Informe um valor válido.');
    const desc = String(descricao || '').trim();
    if (!desc) return erro(res, 'Informe a descrição do serviço.');
    if (desc.length > LIMITE_DESCRICAO) return erro(res, `Descrição não pode passar de ${LIMITE_DESCRICAO} caracteres.`);
    if (!['fisica', 'juridica'].includes(tomadorTipo) || !parseInt(tomadorPessoaId, 10)) {
      return erro(res, 'Informe o tomador (cliente) da nota.');
    }

    const origem = await carregarOrigem(origemTipo, idOrigem);
    if (!origem) return naoEncontrado(res, 'Parcela/multa não encontrada.');
    if (origem.status !== 'pago') {
      return erro(res, 'Só é possível gerar nota fiscal depois de receber a parcela/multa.');
    }

    // Uma nota CANCELADA não bloqueia mais uma nova (o cancelamento oficial já resolveu a
    // anterior junto ao governo) — só bloqueia enquanto existir uma emitida ou em processo.
    const [jaExiste] = await pool.execute(
      "SELECT id, status FROM nota_fiscal WHERE origem_tipo = ? AND origem_id = ? AND status NOT IN ('cancelada')",
      [origemTipo, idOrigem]
    );
    if (jaExiste.length) {
      return erro(res, 'Já existe uma nota fiscal para esta parcela/multa. Use "Tentar novamente" nela, em vez de criar outra.');
    }

    const conn = await pool.getConnection();
    let notaId;
    try {
      await conn.beginTransaction();
      const cfg = await carregarConfiguracaoNfse(conn, true); // FOR UPDATE: trava a linha até reservar o número
      if (!cfg.ativo) { await conn.rollback(); return erro(res, 'A Nota Fiscal não está ativada para este escritório.'); }

      const aliquotaUsada = cfg.aliquotaSimplesModo === 'perguntar'
        ? Number(aliquotaSimples)
        : Number(cfg.aliquotaSimplesValor);
      if (!(aliquotaUsada >= 0)) { await conn.rollback(); return erro(res, 'Informe a alíquota do Simples Nacional.'); }

      const retencaoUsada = cfg.retencaoIssModo === 'perguntar'
        ? !!retencaoIss
        : !!cfg.retencaoIssFixo;

      const numeroDps = parseInt(cfg.proximoNumeroDps, 10) || 1;
      const serieDps  = String(cfg.serieDps || '1');

      const [ins] = await conn.execute(
        `INSERT INTO nota_fiscal
           (origem_tipo, origem_id, tomador_tipo, tomador_pessoa_id, valor, descricao,
            aliquota_simples_usada, retencao_iss_usada, ambiente, serie_dps, numero_dps,
            status, tentativas, usuario_id, criado_em)
         VALUES (?,?,?,?,?,?,?,?,?,?,?, 'pendente', 0, ?, NOW())`,
        [origemTipo, idOrigem, tomadorTipo, parseInt(tomadorPessoaId, 10), valorNum, desc,
         aliquotaUsada, retencaoUsada ? 1 : 0, cfg.ambiente || 'homologacao', serieDps, numeroDps,
         req.usuario.id]
      );
      notaId = ins.insertId;

      // Reserva o número — nunca é reaproveitado depois daqui, mesmo que esta
      // tentativa falhe (ela mesma será tentada de novo, com o MESMO número).
      await conn.execute(
        `UPDATE configuracoes_integracoes
            SET configuracoes = JSON_SET(configuracoes, '$.proximoNumeroDps', ?)
          WHERE modulo = 'nfse'`,
        [numeroDps + 1]
      );
      await auditoria.registrar(req.usuario.id, 'nota_fiscal', 'criar', notaId, null, { origemTipo, origemId: idOrigem }, conn);
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }

    const resultado = await tentarEmitir(notaId);
    return sucesso(res, resultado, 'Emissão iniciada.');
  } catch (err) {
    return erroInterno(res, err);
  }
}

// Monta, assina e envia a nota ao governo; grava o resultado. Pode ser chamada
// tanto na hora de criar quanto pela fila de retentativas / "tentar novamente".
async function tentarEmitir(notaId) {
  const [trava] = await pool.execute(
    `UPDATE nota_fiscal SET status = 'enviando', atualizado_em = NOW() WHERE id = ? AND status IN ('pendente','erro')`,
    [notaId]
  );
  if (!trava.affectedRows) return { id: notaId, status: 'ja_em_andamento' };

  const [rows] = await pool.execute('SELECT * FROM nota_fiscal WHERE id = ?', [notaId]);
  const nota = rows[0];
  if (!nota) return { id: notaId, status: 'nao_encontrada' };

  try {
    const cfg = await carregarConfiguracaoNfse();
    if (!cfg.ativo) throw Object.assign(new Error('Nota Fiscal desativada para este escritório.'), { definitivo: true });
    const certificado = certificadoDecifrado(cfg);
    if (!certificado) throw Object.assign(new Error('Certificado digital não configurado.'), { definitivo: true });

    const { certPem, keyPem } = nfseService.extrairCertificado(Buffer.from(certificado.base64, 'base64'), certificado.senha);
    const tomador = await nomeTomador(nota.tomador_tipo, nota.tomador_pessoa_id);

    const { xml, idInfDps } = nfseService.montarXmlDps({
      ambiente: nota.ambiente,
      cnpj: cfg.cnpj,
      inscricaoMunicipal: cfg.inscricaoMunicipal,
      codigoMunicipio: cfg.codigoMunicipio,
      codigoTributacaoNacional: cfg.codigoTributacaoNacional,
      codigoTributacaoMunicipal: cfg.codigoTributacaoMunicipal,
      itemNbs: cfg.itemNbs,
      serie: nota.serie_dps,
      numeroDps: nota.numero_dps,
      tomador: { tipo: nota.tomador_tipo, documento: tomador?.documento, nome: tomador?.nome },
      valor: nota.valor,
      descricao: nota.descricao,
      aliquotaSimples: nota.aliquota_simples_usada,
      retencaoIss: !!nota.retencao_iss_usada,
    });
    const assinado = nfseService.assinarXml(xml, certPem, keyPem, idInfDps);
    const dpsXmlGZipB64 = nfseService.compactarBase64(assinado);

    const resposta = await nfseService.enviarNfse({ ambiente: nota.ambiente, certPem, keyPem, dpsXmlGZipB64 });

    if (resposta.statusCode >= 200 && resposta.statusCode < 300) {
      // Confirmado com uma emissão real em Homologação (19/12/2026): a
      // resposta de sucesso vem com `chaveAcesso` (direto) e o XML de verdade
      // compactado em `nfseXmlGZipB64` — o número da NFS-e não vem separado,
      // só dentro desse XML (tag <nNFSe>).
      const corpo = resposta.corpo || {};
      const chaveAcesso = corpo.chaveAcesso || null;
      const xmlNfse = corpo.nfseXmlGZipB64 ? nfseService.descompactarBase64(corpo.nfseXmlGZipB64) : JSON.stringify(corpo);
      const numeroNfse = nfseService.extrairNumeroNfse(xmlNfse);
      await pool.execute(
        `UPDATE nota_fiscal SET status='emitida', numero_nfse=?, chave_acesso=?, xml_nfse=?, mensagem_erro=NULL, atualizado_em=NOW() WHERE id=?`,
        [numeroNfse, chaveAcesso, xmlNfse, notaId]
      );
      return { id: notaId, status: 'emitida', numeroNfse, chaveAcesso };
    }

    // Guarda a resposta do governo INTEIRA (nunca só um campo adivinhado) — o
    // nome exato do campo de erro na resposta do governo não está confirmado
    // (ver aviso no topo de nfseService.js), então tentar só "mensagem"/"erro"/
    // "message" pode nunca bater e esconder a causa real da recusa.
    const corpoTexto = typeof resposta.corpo === 'string' ? resposta.corpo : JSON.stringify(resposta.corpo);
    const mensagem = `O governo recusou a nota (HTTP ${resposta.statusCode}): ${corpoTexto}`;
    throw Object.assign(new Error(mensagem), { statusCode: resposta.statusCode });
  } catch (errEmissao) {
    const tipo = errEmissao.definitivo ? 'definitivo' : nfseService.classificarErro(errEmissao);
    const novasTentativas = (nota.tentativas || 0) + 1;
    const minutos = Math.min(60, Math.pow(2, novasTentativas)); // espera crescente, até 60 min
    const proxima = tipo === 'temporario'
      ? new Date(Date.now() + minutos * 60000)
      : null; // definitivo: não tenta de novo sozinho, só manual
    await pool.execute(
      `UPDATE nota_fiscal SET status='erro', mensagem_erro=?, tentativas=?, proxima_tentativa_em=?, atualizado_em=NOW() WHERE id=?`,
      [String(errEmissao.message || 'Erro desconhecido ao emitir.'), novasTentativas, proxima, notaId]
    );
    return { id: notaId, status: 'erro', mensagemErro: errEmissao.message };
  }
}

// POST /api/financeiro/notas-fiscais/:id/tentar-novamente
async function tentarNovamente(req, res) {
  try {
    const { id } = req.params;
    const [rows] = await pool.execute('SELECT status FROM nota_fiscal WHERE id = ?', [id]);
    if (!rows.length) return naoEncontrado(res, 'Nota não encontrada.');
    if (rows[0].status !== 'erro') return erro(res, 'Só é possível tentar de novo uma nota com erro.');
    const resultado = await tentarEmitir(parseInt(id, 10));
    return sucesso(res, resultado);
  } catch (err) {
    return erroInterno(res, err);
  }
}

// DELETE /api/financeiro/notas-fiscais/:id — só quando a nota ficou com status "erro" (nunca
// chegou a ser autorizada pelo governo: não existe risco fiscal em apagá-la). Uma nota já
// EMITIDA nunca é excluída — precisa ser cancelada junto ao governo (ver `cancelar` abaixo).
async function excluirComErro(req, res) {
  try {
    const { id } = req.params;
    const [rows] = await pool.execute('SELECT status FROM nota_fiscal WHERE id = ?', [id]);
    if (!rows.length) return naoEncontrado(res, 'Nota não encontrada.');
    if (rows[0].status !== 'erro') {
      return erro(res, 'Só é possível excluir uma nota com erro (nunca chegou a ser emitida). Uma nota já emitida precisa ser cancelada, não excluída.');
    }
    await pool.execute('DELETE FROM nota_fiscal WHERE id = ?', [id]);
    await auditoria.registrar(req.usuario.id, 'nota_fiscal', 'excluir', parseInt(id, 10), { status: 'erro' }, null);
    return sucesso(res, null, 'Nota excluída.');
  } catch (err) {
    return erroInterno(res, err);
  }
}

// POST /api/financeiro/notas-fiscais/:id/cancelar — pede o CANCELAMENTO OFICIAL de uma nota já
// emitida, junto ao governo (evento "Cancelamento de NFS-e"). Diferente de "Tentar novamente"
// (que é sobre uma nota que nunca chegou a ser aceita): aqui a nota JÁ FOI autorizada, então o
// cancelamento também precisa ser autorizado pelo governo — se o prazo de cancelamento do
// município já passou, o governo recusa e a nota continua emitida (nada muda por aqui).
// ⚠️ Ver aviso em nfseService.js: este fluxo ainda não foi confirmado contra o governo de
// verdade (diferente da emissão, já confirmada com uma nota real em Homologação).
async function cancelar(req, res) {
  try {
    const { id } = req.params;
    const { codMotivo, motivo } = req.body || {};
    const codigo = parseInt(codMotivo, 10);
    if (!CODIGOS_MOTIVO_CANCELAMENTO.includes(codigo)) {
      return erro(res, 'Escolha um motivo válido para o cancelamento.');
    }
    const motivoTexto = String(motivo || '').trim();
    if (motivoTexto.length < LIMITE_MOTIVO_CANCELAMENTO_MIN || motivoTexto.length > LIMITE_MOTIVO_CANCELAMENTO_MAX) {
      return erro(res, `Descreva o motivo com ${LIMITE_MOTIVO_CANCELAMENTO_MIN} a ${LIMITE_MOTIVO_CANCELAMENTO_MAX} caracteres.`);
    }

    // Trava: só sai de 'emitida' pra 'cancelamento_pendente' uma vez (evita duas pessoas
    // pedindo cancelamento ao mesmo tempo, ou clicar duas vezes).
    const [trava] = await pool.execute(
      `UPDATE nota_fiscal SET status = 'cancelamento_pendente', atualizado_em = NOW() WHERE id = ? AND status = 'emitida'`,
      [id]
    );
    if (!trava.affectedRows) {
      const [existe] = await pool.execute('SELECT id FROM nota_fiscal WHERE id = ?', [id]);
      if (!existe.length) return naoEncontrado(res, 'Nota não encontrada.');
      return erro(res, 'Só é possível cancelar uma nota que já foi emitida.');
    }

    const [rows] = await pool.execute('SELECT * FROM nota_fiscal WHERE id = ?', [id]);
    const nota = rows[0];

    try {
      const cfg = await carregarConfiguracaoNfse();
      if (!cfg.ativo) throw new Error('Nota Fiscal desativada para este escritório.');
      const certificado = certificadoDecifrado(cfg);
      if (!certificado) throw new Error('Certificado digital não configurado.');
      const { certPem, keyPem } = nfseService.extrairCertificado(Buffer.from(certificado.base64, 'base64'), certificado.senha);

      const { xml, idPedReg } = nfseService.montarXmlEventoCancelamento({
        ambiente: nota.ambiente,
        chaveAcesso: nota.chave_acesso,
        cnpj: cfg.cnpj,
        codMotivo: codigo,
        motivo: motivoTexto,
      });
      const assinado = nfseService.assinarXml(xml, certPem, keyPem, idPedReg, 'infPedReg');
      const pedidoRegistroEventoXmlGZipB64 = nfseService.compactarBase64(assinado);

      const resposta = await nfseService.enviarEventoCancelamento({
        ambiente: nota.ambiente, certPem, keyPem, chaveAcesso: nota.chave_acesso, pedidoRegistroEventoXmlGZipB64,
      });

      if (resposta.statusCode >= 200 && resposta.statusCode < 300) {
        const corpo = resposta.corpo || {};
        const xmlResposta = typeof corpo === 'string' ? corpo : JSON.stringify(corpo);
        await pool.execute(
          `UPDATE nota_fiscal
              SET status='cancelada', cod_motivo_cancelamento=?, motivo_cancelamento=?,
                  cancelado_em=NOW(), cancelado_por=?, xml_evento_cancelamento=?, mensagem_erro=NULL, atualizado_em=NOW()
            WHERE id=?`,
          [codigo, motivoTexto, req.usuario.id, xmlResposta, id]
        );
        await auditoria.registrar(req.usuario.id, 'nota_fiscal', 'cancelar', parseInt(id, 10), { status: 'emitida' }, { status: 'cancelada', motivo: motivoTexto });
        return sucesso(res, { id: parseInt(id, 10), status: 'cancelada' }, 'Nota fiscal cancelada junto ao governo.');
      }

      const corpoTexto = typeof resposta.corpo === 'string' ? resposta.corpo : JSON.stringify(resposta.corpo);
      throw new Error(`O governo recusou o cancelamento (HTTP ${resposta.statusCode}): ${corpoTexto}`);
    } catch (errCancelamento) {
      // Cancelamento não é automático nem tem fila de retentativa (ação manual, de uma vez só):
      // se o governo recusar, a nota VOLTA a 'emitida' (continua valendo) e o erro é devolvido
      // na hora para quem pediu — não fica "pendente" pendurado.
      await pool.execute(
        `UPDATE nota_fiscal SET status='emitida', mensagem_erro=?, atualizado_em=NOW() WHERE id=?`,
        [String(errCancelamento.message || 'Erro desconhecido ao cancelar.'), id]
      );
      return erro(res, errCancelamento.message || 'Erro ao cancelar a nota fiscal.');
    }
  } catch (err) {
    return erroInterno(res, err);
  }
}

// GET /api/financeiro/notas-fiscais?de=&ate=&status=
async function listar(req, res) {
  try {
    const { de, ate, status } = req.query;
    const cond = ['1=1'];
    const params = [];
    if (de)  { cond.push('DATE(nf.criado_em) >= ?'); params.push(de); }
    if (ate) { cond.push('DATE(nf.criado_em) <= ?'); params.push(ate); }
    if (status) { cond.push('nf.status = ?'); params.push(status); }

    const [rows] = await pool.execute(
      `SELECT nf.id, nf.origem_tipo, nf.origem_id, nf.valor, nf.descricao, nf.status,
              nf.numero_nfse, nf.chave_acesso, nf.mensagem_erro, nf.criado_em, nf.atualizado_em,
              COALESCE(pf.nome, pj.razao_social) AS tomador_nome
         FROM nota_fiscal nf
         LEFT JOIN pessoas_fisicas   pf ON nf.tomador_tipo='fisica'   AND pf.id=nf.tomador_pessoa_id
         LEFT JOIN pessoas_juridicas pj ON nf.tomador_tipo='juridica' AND pj.id=nf.tomador_pessoa_id
        WHERE ${cond.join(' AND ')}
        ORDER BY nf.criado_em DESC`,
      params
    );
    return sucesso(res, rows);
  } catch (err) {
    return erroInterno(res, err);
  }
}

// GET /api/financeiro/notas-fiscais/:id/xml — baixa o XML oficial (só depois de emitida).
async function baixarXml(req, res) {
  try {
    const { id } = req.params;
    const [rows] = await pool.execute('SELECT xml_nfse, numero_nfse, status FROM nota_fiscal WHERE id = ?', [id]);
    if (!rows.length) return naoEncontrado(res, 'Nota não encontrada.');
    if (!['emitida', 'cancelada'].includes(rows[0].status) || !rows[0].xml_nfse) {
      return erro(res, 'Esta nota ainda não foi emitida — não há XML para baixar.');
    }
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="nfse-${rows[0].numero_nfse || id}.xml"`);
    return res.send(rows[0].xml_nfse);
  } catch (err) {
    return erroInterno(res, err);
  }
}

// GET /api/financeiro/notas-fiscais/:id/pdf — baixa o PDF (DANFSe) de uma
// nota já emitida, pedindo na hora ao ADN do governo (não fica guardado no
// banco, diferente do XML — é buscado sob demanda a cada download).
async function baixarPdf(req, res) {
  try {
    const { id } = req.params;
    const [rows] = await pool.execute('SELECT numero_nfse, chave_acesso, ambiente, status FROM nota_fiscal WHERE id = ?', [id]);
    if (!rows.length) return naoEncontrado(res, 'Nota não encontrada.');
    if (!['emitida', 'cancelada'].includes(rows[0].status) || !rows[0].chave_acesso) {
      return erro(res, 'Esta nota ainda não foi emitida — não há PDF para baixar.');
    }

    const cfg = await carregarConfiguracaoNfse();
    const certificado = certificadoDecifrado(cfg);
    if (!certificado) return erro(res, 'Certificado digital não configurado.');
    const { certPem, keyPem } = nfseService.extrairCertificado(Buffer.from(certificado.base64, 'base64'), certificado.senha);

    const resposta = await nfseService.baixarDanfse({
      ambiente: rows[0].ambiente, certPem, keyPem, chaveAcesso: rows[0].chave_acesso,
    });
    if (resposta.statusCode < 200 || resposta.statusCode >= 300) {
      const corpoTexto = Buffer.isBuffer(resposta.corpo) ? resposta.corpo.toString('utf8') : String(resposta.corpo || '');
      console.error(`Baixar PDF (DANFSe) recusado pelo ADN — HTTP ${resposta.statusCode}:`, corpoTexto);
      // 404 logo após a emissão é esperado: o manual oficial do ADN (município, v3.0) diz que o PDF
      // só fica disponível depois que o XML da nota é "compartilhado com o ADN" — não é instantâneo.
      const dica = resposta.statusCode === 404
        ? ' O governo pode levar um tempo para liberar o PDF — tente novamente mais tarde.'
        : '';
      return erro(res, `O governo não devolveu o PDF desta nota (HTTP ${resposta.statusCode}): ${corpoTexto}${dica}`);
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="nfse-${rows[0].numero_nfse || id}.pdf"`);
    return res.send(resposta.corpo);
  } catch (err) {
    return erroInterno(res, err);
  }
}

// GET /api/financeiro/notas-fiscais/exportar?de=&ate=
async function exportarExcel(req, res) {
  try {
    const ExcelJS = require('exceljs'); // require lazy — mesmo padrão do financeiroController
    const { de, ate } = req.query;
    const cond = ['1=1'];
    const params = [];
    if (de)  { cond.push('DATE(nf.criado_em) >= ?'); params.push(de); }
    if (ate) { cond.push('DATE(nf.criado_em) <= ?'); params.push(ate); }

    const [rows] = await pool.execute(
      `SELECT nf.criado_em, COALESCE(pf.nome, pj.razao_social) AS tomador_nome, nf.valor,
              nf.numero_nfse, nf.status, nf.chave_acesso
         FROM nota_fiscal nf
         LEFT JOIN pessoas_fisicas   pf ON nf.tomador_tipo='fisica'   AND pf.id=nf.tomador_pessoa_id
         LEFT JOIN pessoas_juridicas pj ON nf.tomador_tipo='juridica' AND pj.id=nf.tomador_pessoa_id
        WHERE ${cond.join(' AND ')}
        ORDER BY nf.criado_em DESC`,
      params
    );

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Notas Fiscais');
    ws.columns = [
      { header: 'Data', key: 'data', width: 18 },
      { header: 'Cliente', key: 'cliente', width: 30 },
      { header: 'Valor', key: 'valor', width: 15 },
      { header: 'Número NFS-e', key: 'numero', width: 16 },
      { header: 'Status', key: 'status', width: 14 },
      { header: 'Chave de acesso', key: 'chave', width: 34 },
    ];
    rows.forEach(r => ws.addRow({
      data: r.criado_em, cliente: r.tomador_nome || '—', valor: Number(r.valor),
      numero: r.numero_nfse || '—', status: r.status, chave: r.chave_acesso || '—',
    }));

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="notas-fiscais.xlsx"');
    await wb.xlsx.write(res);
    res.end();
  } catch (err) {
    return erroInterno(res, err);
  }
}

module.exports = {
  situacao, emitir, tentarEmitir, listar, exportarExcel,
  tentarNovamente: comIdNumerico(tentarNovamente, 'Nota fiscal não encontrada'),
  baixarXml: comIdNumerico(baixarXml, 'Nota fiscal não encontrada'),
  baixarPdf: comIdNumerico(baixarPdf, 'Nota fiscal não encontrada'),
  cancelar: comIdNumerico(cancelar, 'Nota fiscal não encontrada'),
  excluirComErro: comIdNumerico(excluirComErro, 'Nota fiscal não encontrada'),
  carregarConfiguracaoNfse, certificadoDecifrado,
};
