// ============================================================
// CONTROLLER DE PASTAS E PROCESSOS — Novo modelo
// Estrutura: tblpasta → tblproc → tbltituloprocautor + tbltituloprocreu
// Tabelas auxiliares: tblforum, tblvara, tbltipoproc, tblstatusproc, tblinstanciaproc
// ============================================================

const { pool } = require('../config/database');
const { sucesso, erro, naoEncontrado, erroInterno } = require('../utils/response');
const auditoria = require('../middleware/auditoria');
const { parseMoeda, pastaFormatadaSql, escaparLike, paginacao, numeroPastaValido } = require('../utils/helpers');
const { texto, lerTextos, lerProtocolo } = require('../utils/camposTexto');
const { comIdNumerico } = require('../utils/rotasSeguras');
const { motivoDeNaoArquivar } = require('../utils/pendenciasProcesso');
const apenso = require('../utils/apensoProcesso');
const { ehStatusAcordo, MENSAGEM_STATUS_ACORDO } = require('../utils/statusAcordo');
const apensoIgual = require('../utils/apensoCompartilhado');

// Confere que TODA parte (autor/réu/perito) enviada aponta para uma pessoa que
// existe e está ativa. tbltituloproc* e processo_perito são polimórficos SEM
// chave estrangeira em pessoa_id — sem esta checagem, um formulário aberto antes
// de a pessoa ser excluída gravaria um vínculo inválido. Devolve mensagem de erro
// ou null se estiver tudo certo.
async function validarPartesExistem(conn, ...listas) {
  const fis = new Set(), jur = new Set();
  for (const lista of listas) {
    for (const p of (lista || [])) {
      const pid = Number(p && p.pessoa_id);
      if (!pid) return 'Há uma parte (autor, réu ou perito) sem pessoa selecionada.';
      (p.tipo_pessoa === 'juridica' ? jur : fis).add(pid);
    }
  }
  for (const [tabela, ids] of [['pessoas_fisicas', fis], ['pessoas_juridicas', jur]]) {
    if (!ids.size) continue;
    const arr = [...ids];
    const [rows] = await conn.execute(
      `SELECT id FROM ${tabela} WHERE ativo = 1 AND id IN (${arr.map(() => '?').join(',')})`, arr
    );
    if (rows.length !== arr.length) {
      return 'Uma das pessoas selecionadas (autor, réu ou perito) não existe mais ou foi desativada. Recarregue a tela.';
    }
  }
  return null;
}

// Confere que toda OAB enviada aponta para um usuário (ativo) ou advogado
// avulso que existe de verdade — mesma ideia de validarPartesExistem, mas
// para processo_oabs (tabela liga a usuarios OU advogados_freela).
async function validarOabsExistem(conn, oabs) {
  const usuarioIds = new Set(), freelaIds = new Set();
  for (const o of (oabs || [])) {
    const tipo = o && o.tipo;
    const id = Number(o && o.id);
    if (!id || !['usuario', 'freela'].includes(tipo)) {
      return 'Há uma OAB sem pessoa selecionada.';
    }
    (tipo === 'freela' ? freelaIds : usuarioIds).add(id);
  }
  if (usuarioIds.size) {
    const arr = [...usuarioIds];
    const [rows] = await conn.execute(
      `SELECT id FROM usuarios WHERE ativo = 1 AND id IN (${arr.map(() => '?').join(',')})`, arr
    );
    if (rows.length !== arr.length) {
      return 'Um dos usuários selecionados na lista de OABs não existe mais ou foi desativado. Recarregue a tela.';
    }
  }
  if (freelaIds.size) {
    const arr = [...freelaIds];
    const [rows] = await conn.execute(
      `SELECT id FROM advogados_freela WHERE id IN (${arr.map(() => '?').join(',')})`, arr
    );
    if (rows.length !== arr.length) {
      return 'Um dos advogados avulsos selecionados na lista de OABs não existe mais. Recarregue a tela.';
    }
  }
  return null;
}

// ============================================================
// PASTAS
// ============================================================

// GET /api/processos/sugerir-pasta
// Retorna o MENOR numPasta livre (1, ou o primeiro buraco da sequência).
// Pastas vazias (sem processos ativos) são tratadas como disponíveis —
// ao cadastrar um novo processo com esse número, a pasta existente é reaproveitada.
async function sugerirNumeroPasta(req, res) {
  try {
    const [rows] = await pool.execute(`
      -- O menor número livre é o 1 ou o "número seguinte" de alguma pasta ocupada (com processos ativos),
      -- desde que ele mesmo não seja de uma pasta ocupada.
      SELECT MIN(cand.n) AS proximo
        FROM (
          SELECT 1 AS n
          UNION ALL
          SELECT t1.numPasta + 1
            FROM tblpasta t1
           WHERE EXISTS (SELECT 1 FROM tblproc p WHERE p.pasta_id = t1.id AND p.ativo = 1)
        ) cand
       WHERE NOT EXISTS (
         SELECT 1 FROM tblpasta t2
          WHERE t2.numPasta = cand.n
            AND EXISTS (SELECT 1 FROM tblproc p WHERE p.pasta_id = t2.id AND p.ativo = 1)
       )
    `);
    return sucesso(res, { proximo: rows[0].proximo });
  } catch (err) {
    return erroInterno(res, err);
  }
}

// GET /api/processos/pastas — Lista pastas com resumo do processo mais recente
async function listarPastas(req, res) {
  try {
    const { etiqueta, etiquetaEscritorio, assuntos } = req.query;
    const buscaLida = texto(req.query.busca, { rotulo: 'A busca', max: 200, feminino: true });   // precisa ser texto (?busca[]=a dava erro 500)
    if (buscaLida.erro) return erro(res, buscaLida.erro);
    const busca = buscaLida.valor;
    const { limite: limitInt, offset: offsetInt } = paginacao(req.query);
    const params = [];
    let where = 'WHERE 1=1';

    // Cabeçalho clicável da tela (Pasta, Título, Processos). "titulo_proc" e "total_processos" são
    // apelidos do SELECT principal lá embaixo — o MySQL aceita ORDER BY por apelido da consulta.
    const ordenacoesPasta = { pasta: 'pa.numPasta', titulo: 'titulo_proc', processos: 'total_processos' };
    const { ordenar, direcao } = req.query;
    const ordemPasta = (ordenacoesPasta[ordenar] && (direcao === 'ASC' || direcao === 'DESC'))
      ? `${ordenacoesPasta[ordenar]} ${direcao}`
      : 'pa.numPasta DESC';

    // Exibe apenas pastas que têm pelo menos um processo ativo
    where += ` AND EXISTS (SELECT 1 FROM tblproc p WHERE p.pasta_id = pa.id AND p.ativo = 1)`;

    if (busca) {
      // Versão somente dígitos para comparar CPF, CNPJ, telefone e nº de processo armazenados sem
      // formatação — só entra em jogo quando o texto digitado é TODO numérico/pontuação (nunca
      // misturado com letra): sem essa trava, uma busca de título com algum dígito no meio (ex.:
      // "LISTA E2E 02") podia sobrar um trecho curto de dígitos (aqui: "202", do "2" de "E2E" +
      // "02") que por acaso é substring do ANO de todo processo (".2026." vira "...2026..." sem
      // pontuação, que contém "202") — trazendo a lista inteira em vez de filtrar. Mesma trava já
      // usada em pessoasController.js e buscaFrase.js (achado real, 21/12/2026).
      const buscaSoNumerica = /^[\d\s().\-/+]+$/.test(busca);
      const buscaDigitos = busca.replace(/\D/g, '');
      const bL = `%${escaparLike(busca)}%`;
      const bD = (buscaSoNumerica && buscaDigitos.length >= 3) ? `%${buscaDigitos}%` : bL;
      // Busca por VALOR em dinheiro (ex.: "1.000,00") — só reconhece quando há vírgula no
      // texto, pra não confundir com número de pasta/CNJ. Casamento EXATO (a decimal(15,2)
      // vira string com 2 casas pra comparar sem erro de ponto flutuante). Quando não é uma
      // busca por valor, fica null e as comparações abaixo nunca dão match (nunca acontece
      // "= NULL" em SQL).
      const valorMoeda = parseMoeda(busca);
      const valorBuscaStr = valorMoeda !== null ? valorMoeda.toFixed(2) : null;

      // Busca em: nº pasta, título, nº CNJ, protocolo, TODOS os polos (autores e réus, físicos
      // e jurídicos) e, quando o texto for um valor em dinheiro, parcela (acordo/alvará) ou
      // lançamento (entrada/saída) do processo com esse valor exato.
      where += ` AND (
        ${pastaFormatadaSql('pa')} LIKE ?
        OR EXISTS (
          SELECT 1 FROM tblproc p WHERE p.pasta_id = pa.id AND p.ativo = 1
          AND (
            p.NomeTituloProc LIKE ? OR p.numProc LIKE ? OR REPLACE(REPLACE(p.numProc, '-', ''), '.', '') LIKE ? OR p.protocolo LIKE ?
            -- Autores físicos: nome, CPF, telefone
            OR EXISTS (
              SELECT 1 FROM tbltituloprocautor ta
              JOIN pessoas_fisicas pf ON pf.id = ta.pessoa_id AND ta.tipo_pessoa = 'fisica'
              WHERE ta.proc_id = p.id
              AND (pf.nome LIKE ? OR pf.cpf LIKE ?
                   OR EXISTS (SELECT 1 FROM telefones_pf t WHERE t.pessoa_id = pf.id AND t.numero LIKE ?))
            )
            -- Autores jurídicos: razão social, nome fantasia, CNPJ, telefone
            OR EXISTS (
              SELECT 1 FROM tbltituloprocautor ta
              JOIN pessoas_juridicas pj ON pj.id = ta.pessoa_id AND ta.tipo_pessoa = 'juridica'
              WHERE ta.proc_id = p.id
              AND (pj.razao_social LIKE ? OR pj.nome_fantasia LIKE ? OR pj.cnpj LIKE ?
                   OR EXISTS (SELECT 1 FROM telefones_pj t WHERE t.pessoa_id = pj.id AND t.numero LIKE ?))
            )
            -- Réus físicos: nome, CPF, telefone
            OR EXISTS (
              SELECT 1 FROM tbltituloprocreu tr
              JOIN pessoas_fisicas pf ON pf.id = tr.pessoa_id AND tr.tipo_pessoa = 'fisica'
              WHERE tr.proc_id = p.id
              AND (pf.nome LIKE ? OR pf.cpf LIKE ?
                   OR EXISTS (SELECT 1 FROM telefones_pf t WHERE t.pessoa_id = pf.id AND t.numero LIKE ?))
            )
            -- Réus jurídicos: razão social, nome fantasia, CNPJ, telefone
            OR EXISTS (
              SELECT 1 FROM tbltituloprocreu tr
              JOIN pessoas_juridicas pj ON pj.id = tr.pessoa_id AND tr.tipo_pessoa = 'juridica'
              WHERE tr.proc_id = p.id
              AND (pj.razao_social LIKE ? OR pj.nome_fantasia LIKE ? OR pj.cnpj LIKE ?
                   OR EXISTS (SELECT 1 FROM telefones_pj t WHERE t.pessoa_id = pj.id AND t.numero LIKE ?))
            )
            -- Valor exato em parcela de acordo/alvará (mesma tabela, "tipo" que distingue)
            OR EXISTS (
              SELECT 1 FROM acordo ac2
              JOIN acordo_parcela apc2 ON apc2.acordo_id = ac2.id
              WHERE ac2.processo_id = p.id AND apc2.valor_bruto = ?
            )
            -- Valor exato em lançamento (entrada/saída) da conta corrente
            OR EXISTS (
              SELECT 1 FROM conta_corrente cc2
              WHERE cc2.processo_id = p.id AND cc2.valor = ?
            )
          )
        )
      )`;
      params.push(
        bL,              // nº pasta
        bL, bL, bD, bL,  // NomeTituloProc, numProc (com pontuação), numProc (só dígitos), protocolo
        bL, bD, bD,      // autor físico:   nome, cpf, telefone
        bL, bL, bD, bD,  // autor jurídico: razao_social, nome_fantasia, cnpj, telefone
        bL, bD, bD,      // réu físico:     nome, cpf, telefone
        bL, bL, bD, bD,  // réu jurídico:   razao_social, nome_fantasia, cnpj, telefone
        valorBuscaStr,   // valor exato — parcela (acordo/alvará)
        valorBuscaStr    // valor exato — lançamento (conta corrente)
      );
    }

    // Filtro exclusivo do Financeiro: só pastas com pelo menos um processo que já teve
    // alguma movimentação (lançamento na conta corrente OU acordo/alvará criado). As outras
    // telas que reaproveitam esta mesma busca (Perícias, Prazos, Processos, Relatórios,
    // Tarefas) nunca mandam este parâmetro, então continuam vendo todas as pastas, sem
    // nenhuma mudança de comportamento pra elas.
    if (['1', 'true', 'sim'].includes(String(req.query.apenasComFinanceiro || '').toLowerCase())) {
      where += ` AND EXISTS (
        SELECT 1 FROM tblproc p4 WHERE p4.pasta_id = pa.id AND p4.ativo = 1
        AND (
          EXISTS (SELECT 1 FROM conta_corrente cc4 WHERE cc4.processo_id = p4.id)
          OR EXISTS (SELECT 1 FROM acordo ac4 WHERE ac4.processo_id = p4.id)
        )
      )`;
    }

    const assuntoIds = String(assuntos || '')
      .split(',')
      .map(v => parseInt(v, 10))
      .filter(v => Number.isInteger(v) && v > 0);
    if (assuntoIds.length > 0) {
      where += ` AND EXISTS (
        SELECT 1
        FROM tblproc p_ass
        JOIN processo_assunto pas ON pas.processo_id = p_ass.id
        JOIN tblassuntoproc ap ON ap.id = pas.assunto_id AND ap.ativo = 1
        WHERE p_ass.pasta_id = pa.id
          AND p_ass.ativo = 1
          AND pas.assunto_id IN (${assuntoIds.map(() => '?').join(',')})
      )`;
      params.push(...assuntoIds);
    }

    // Filtro por etiqueta PESSOAL do usuário logado (só pastas que ELE marcou com aquela cor).
    const etiquetaSlot = parseInt(etiqueta);
    if (etiquetaSlot >= 1 && etiquetaSlot <= 5) {
      where += ` AND EXISTS (SELECT 1 FROM pastas_etiquetas pe
                             WHERE pe.pasta_id = pa.id AND pe.usuario_id = ? AND pe.slot = ?)`;
      params.push(req.usuario?.id || 0, etiquetaSlot);
    }

    // Filtro pela etiqueta DO ESCRITÓRIO DERIVADA (só pastas onde TODOS os processos ativos têm a mesma).
    const etqEscSlot = parseInt(etiquetaEscritorio);
    if (etqEscSlot >= 1 && etqEscSlot <= 5) {
      where += ` AND (SELECT CASE WHEN COUNT(*) > 0 AND COUNT(*) = COUNT(pee.slot) AND COUNT(DISTINCT pee.slot) = 1
                              THEN MIN(pee.slot) ELSE NULL END
                       FROM tblproc pr2 LEFT JOIN processos_etiquetas_escritorio pee ON pee.processo_id = pr2.id
                       WHERE pr2.pasta_id = pa.id AND pr2.ativo = 1 AND pr2.apenso_de_id IS NULL) = ?`;
      params.push(etqEscSlot);
    }

    const [rows] = await pool.execute(
      `SELECT
         pa.id,
         pa.numPasta,
         pa.criado_em,
         (SELECT pr.NomeTituloProc
          FROM tblproc pr WHERE pr.pasta_id = pa.id AND pr.ativo = 1 AND pr.apenso_de_id IS NULL
          ORDER BY pr.id DESC LIMIT 1) AS titulo_proc,
         (SELECT pr.numProc
          FROM tblproc pr WHERE pr.pasta_id = pa.id AND pr.ativo = 1 AND pr.apenso_de_id IS NULL
          ORDER BY pr.id DESC LIMIT 1) AS num_proc,
         (SELECT pr.protocolo
          FROM tblproc pr WHERE pr.pasta_id = pa.id AND pr.ativo = 1 AND pr.apenso_de_id IS NULL
          ORDER BY pr.id DESC LIMIT 1) AS protocolo,
         -- Tipo: exibe o nome somente se TODOS os processos da pasta têm o mesmo tipo
         CASE
           WHEN (SELECT COUNT(DISTINCT pr.tipo_id)
                 FROM tblproc pr WHERE pr.pasta_id = pa.id AND pr.ativo = 1 AND pr.apenso_de_id IS NULL
                 AND pr.tipo_id IS NOT NULL) = 1
           THEN (SELECT tp.nome FROM tblproc pr
                 JOIN tbltipoproc tp ON tp.id = pr.tipo_id
                 WHERE pr.pasta_id = pa.id AND pr.ativo = 1 AND pr.apenso_de_id IS NULL
                 AND pr.tipo_id IS NOT NULL LIMIT 1)
           ELSE NULL
         END AS tipo_nome,
         -- Status: exibe o nome somente se TODOS os processos da pasta têm o mesmo status
         CASE
           WHEN (SELECT COUNT(DISTINCT pr.status_id)
                 FROM tblproc pr WHERE pr.pasta_id = pa.id AND pr.ativo = 1 AND pr.apenso_de_id IS NULL
                 AND pr.status_id IS NOT NULL) = 1
           THEN (SELECT sp.nome FROM tblproc pr
                 JOIN tblstatusproc sp ON sp.id = pr.status_id
                 WHERE pr.pasta_id = pa.id AND pr.ativo = 1 AND pr.apenso_de_id IS NULL
                 AND pr.status_id IS NOT NULL LIMIT 1)
           ELSE NULL
         END AS status_nome,
         (SELECT COUNT(*) FROM tblproc pr WHERE pr.pasta_id = pa.id AND pr.ativo = 1 AND pr.apenso_de_id IS NULL) AS total_processos,
         (SELECT COUNT(*) FROM tblproc pr WHERE pr.pasta_id = pa.id AND pr.ativo = 1 AND pr.apenso_de_id IS NOT NULL) AS total_apensos,
         -- Etiqueta PESSOAL do usuário logado nesta pasta (só ele vê a dele)
         (SELECT pe.slot FROM pastas_etiquetas pe
          WHERE pe.pasta_id = pa.id AND pe.usuario_id = ?) AS etiqueta_pessoal,
         -- Etiqueta DO ESCRITÓRIO derivada: só quando TODOS os processos ativos da pasta
         -- têm a MESMA etiqueta do escritório (ex.: todos "Arquivado" → pasta "Arquivada").
         (SELECT CASE
                   WHEN COUNT(*) > 0
                    AND COUNT(*) = COUNT(pee.slot)
                    AND COUNT(DISTINCT pee.slot) = 1
                   THEN MIN(pee.slot) ELSE NULL END
          FROM tblproc pr2
          LEFT JOIN processos_etiquetas_escritorio pee ON pee.processo_id = pr2.id
          WHERE pr2.pasta_id = pa.id AND pr2.ativo = 1 AND pr2.apenso_de_id IS NULL) AS etiqueta_escritorio,
         -- Etiqueta automática "Acordo": algum processo ativo da pasta (apenso inclusive) está com o STATUS "Acordo"
         -- (pelo nome, sem diferenciar maiúscula/acento; acordo lançado no Financeiro não conta)
         EXISTS (SELECT 1 FROM tblproc pr3 JOIN tblstatusproc sp3 ON sp3.id = pr3.status_id
                  WHERE pr3.pasta_id = pa.id AND pr3.ativo = 1 AND TRIM(sp3.nome) = 'Acordo') AS status_acordo
       FROM tblpasta pa
       ${where}
       ORDER BY ${ordemPasta}
       LIMIT ${limitInt} OFFSET ${offsetInt}`,
      [req.usuario?.id || 0, ...params]
    );

    const [totalRows] = await pool.execute(
      `SELECT COUNT(*) AS total FROM tblpasta pa ${where}`,
      params
    );

    return sucesso(res, { registros: rows, total: totalRows[0].total });
  } catch (err) {
    return erroInterno(res, err);
  }
}

// PUT /api/processos/pastas/:id/renumerar — Altera o numPasta de uma pasta.
// O número escolhido precisa estar LIVRE. Se pertencer a outra pasta:
//  - com processo ativo → recusa ("já pertence a outra pasta");
//  - TOTALMENTE VAZIA (sem nenhum processo, sem tarefa ligada e sem área do direito) → o número é reaproveitado: essa pasta vazia é
//    removida (as etiquetas pessoais dela saem junto, por cascata) e a troca segue, tudo na mesma transação;
//  - vazia de processos ativos mas com algo preso a ela (processo inativado, tarefa ou área do direito) → recusa dizendo o que prende,
//    porque apagá-la perderia informação (ou o banco não deixaria).
// (O banco tem UNIQUE em numPasta — duas pastas jamais dividem um número.)
async function renumerarPasta(req, res) {
  const { id } = req.params;
  const num = numeroPastaValido(req.body.numPasta);
  if (!num) return erro(res, 'Número de pasta inválido');

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [pasta] = await conn.execute('SELECT id, numPasta FROM tblpasta WHERE id = ?', [id]);
    if (!pasta.length) { await conn.rollback(); return naoEncontrado(res, 'Pasta não encontrada'); }
    if (pasta[0].numPasta === num) { await conn.rollback(); return erro(res, 'A pasta já possui este número'); }

    const numTxt = String(num).padStart(4, '0');
    const jaPertence = () => erro(res,
      `O número ${numTxt} já pertence a outra pasta. ` +
      `Escolha um número que não esteja em uso.`
    );
    const preso = (motivo) => erro(res, `O número ${numTxt} pertence a uma pasta sem processos ativos, mas ${motivo}. Escolha outro número.`);

    // FOR UPDATE: quem cria um processo nesse número ao mesmo tempo espera esta transação (e vice-versa).
    const [existente] = await conn.execute(
      'SELECT id FROM tblpasta WHERE numPasta = ? AND id != ? FOR UPDATE', [num, id]
    );
    if (existente.length) {
      const outra = existente[0];
      // FOR SHARE: a contagem lê a situação REAL (inclusive um processo que acabou de ser cadastrado nessa pasta), não a "foto" do início da transação.
      const [[{ ativos, todos }]] = await conn.execute(
        'SELECT COALESCE(SUM(ativo = 1), 0) AS ativos, COUNT(*) AS todos FROM tblproc WHERE pasta_id = ? FOR SHARE', [outra.id]
      );
      if (Number(ativos) > 0) { await conn.rollback(); return jaPertence(); }
      if (Number(todos) > 0) { await conn.rollback(); return preso(`ela ainda guarda ${todos} processo(s) inativado(s)`); }
      const [[{ tarefas }]] = await conn.execute('SELECT COUNT(*) AS tarefas FROM tarefas WHERE pasta_id = ? FOR SHARE', [outra.id]);
      if (Number(tarefas) > 0) { await conn.rollback(); return preso(`ela tem ${tarefas} tarefa(s) ligada(s)`); }
      // Totalmente vazia: libera o número removendo a pasta vazia (etiquetas pessoais saem em cascata) — com auditoria.
      try {
        await conn.execute('DELETE FROM tblpasta WHERE id = ?', [outra.id]);
      } catch (e) {
        // Rede de segurança: se mesmo assim algo passou a prender a pasta, o aviso certo é "número em uso" (nada foi apagado).
        if (e && (e.code === 'ER_ROW_IS_REFERENCED_2' || e.errno === 1451)) { await conn.rollback(); return jaPertence(); }
        throw e;
      }
      await auditoria.registrar(req.usuario.id, 'tblpasta', 'excluir', outra.id, { numPasta: num, motivo: 'pasta vazia reaproveitada na renumeração' }, null, conn,
        `Pasta vazia ${numTxt} removida (número reaproveitado na renumeração)`);
    }

    // Renumera a pasta. Se outra pessoa pegou o MESMO número no mesmo instante, o banco (UNIQUE em numPasta)
    // deixa só uma vencer: quem perdeu recebe o mesmo aviso de "número em uso", não um erro interno.
    try {
      await conn.execute('UPDATE tblpasta SET numPasta = ? WHERE id = ?', [num, id]);
    } catch (e) {
      if (e && (e.code === 'ER_DUP_ENTRY' || e.code === 'ER_LOCK_DEADLOCK')) { await conn.rollback(); return jaPertence(); }
      throw e;
    }

    // Auditoria na MESMA transação (tudo ou nada): antes do commit, com conn
    await auditoria.registrar(req.usuario.id, 'tblpasta', 'renumerar', id, null, null, conn);
    await conn.commit();
    return sucesso(res, { numPasta: num }, 'Número da pasta atualizado com sucesso');
  } catch (err) {
    await conn.rollback();
    return erroInterno(res, err);
  } finally {
    conn.release();
  }
}

// GET /api/processos/pastas/:id — Pasta completa com todos os processos, autores e réus
async function buscarPasta(req, res) {
  try {
    const { id } = req.params;

    const [pastas] = await pool.execute('SELECT * FROM tblpasta WHERE id = ?', [id]);
    if (!pastas.length) return naoEncontrado(res, 'Pasta não encontrada');

    // Busca todos os processos da pasta com informações completas
    const [processos] = await pool.execute(
      `SELECT
         pr.*,
         v.nome AS vara_nome, v.abrev_nome AS vara_abrev_nome,
         v.codVaraNoProc, v.compl_end AS vara_compl_end,
         v.tel AS vara_tel, v.email AS vara_email,
         f.nome AS forum_nome, f.abrev_nome AS forum_abrev_nome,
         f.id AS forum_id, f.cidade AS forum_cidade, f.uf AS forum_uf,
         tp.nome AS tipo_nome,
         sp.nome AS status_nome,
         inst.nome AS instancia_nome,
         resp.nome AS responsavel_nome,
         resp.oab AS responsavel_oab,
         (SELECT pee.slot FROM processos_etiquetas_escritorio pee
          WHERE pee.processo_id = pr.id) AS etiqueta_escritorio
       FROM tblproc pr
       LEFT JOIN tblvara v         ON pr.vara_id     = v.id
       LEFT JOIN tblforum f        ON v.forum_id     = f.id
       LEFT JOIN tbltipoproc tp    ON pr.tipo_id     = tp.id
       LEFT JOIN tblstatusproc sp  ON pr.status_id   = sp.id
       LEFT JOIN tblinstanciaproc inst ON pr.instancia_id = inst.id
       LEFT JOIN usuarios resp     ON pr.responsavel_id = resp.id
       WHERE pr.pasta_id = ? AND pr.ativo = 1
       ORDER BY pr.id DESC`,
      [id]
    );

    // Para cada processo, busca autores e réus em paralelo
    for (const proc of processos) {
      const [autores, reus, peritos, assuntos, oabs] = await Promise.all([
        pool.execute(
          `SELECT ta.id, ta.tipo_pessoa, ta.pessoa_id,
                  CASE ta.tipo_pessoa
                    WHEN 'fisica'   THEN (SELECT pf.nome FROM pessoas_fisicas pf WHERE pf.id = ta.pessoa_id)
                    WHEN 'juridica' THEN (SELECT pj.razao_social FROM pessoas_juridicas pj WHERE pj.id = ta.pessoa_id)
                  END AS nome,
                  CASE WHEN ta.tipo_pessoa = 'fisica' THEN
                    (SELECT resp.nome FROM pessoas_fisicas pfr
                       JOIN pessoas_fisicas resp ON pfr.responsavel_id = resp.id
                      WHERE pfr.id = ta.pessoa_id) END AS responsavel_nome,
                  CASE WHEN ta.tipo_pessoa = 'fisica' THEN
                    (SELECT pc.nome FROM pessoas_fisicas pfp
                       JOIN parentesco pc ON pfp.parentesco_id = pc.id
                      WHERE pfp.id = ta.pessoa_id) END AS parentesco_nome,
                  CASE WHEN ta.tipo_pessoa = 'juridica' THEN
                    (SELECT pjr.em_recuperacao_judicial FROM pessoas_juridicas pjr
                      WHERE pjr.id = ta.pessoa_id) END AS em_recuperacao_judicial
           FROM tbltituloprocautor ta WHERE ta.proc_id = ?`,
          [proc.id]
        ),
        pool.execute(
          `SELECT tr.id, tr.tipo_pessoa, tr.pessoa_id,
                  CASE tr.tipo_pessoa
                    WHEN 'fisica'   THEN (SELECT pf.nome FROM pessoas_fisicas pf WHERE pf.id = tr.pessoa_id)
                    WHEN 'juridica' THEN (SELECT pj.razao_social FROM pessoas_juridicas pj WHERE pj.id = tr.pessoa_id)
                  END AS nome,
                  CASE WHEN tr.tipo_pessoa = 'fisica' THEN
                    (SELECT resp.nome FROM pessoas_fisicas pfr
                       JOIN pessoas_fisicas resp ON pfr.responsavel_id = resp.id
                      WHERE pfr.id = tr.pessoa_id) END AS responsavel_nome,
                  CASE WHEN tr.tipo_pessoa = 'fisica' THEN
                    (SELECT pc.nome FROM pessoas_fisicas pfp
                       JOIN parentesco pc ON pfp.parentesco_id = pc.id
                      WHERE pfp.id = tr.pessoa_id) END AS parentesco_nome,
                  CASE WHEN tr.tipo_pessoa = 'juridica' THEN
                    (SELECT pjr.em_recuperacao_judicial FROM pessoas_juridicas pjr
                      WHERE pjr.id = tr.pessoa_id) END AS em_recuperacao_judicial
           FROM tbltituloprocreu tr WHERE tr.proc_id = ?`,
          [proc.id]
        ),
        pool.execute(
          `SELECT pp.id, pp.tipo_pessoa, pp.pessoa_id,
                  CASE pp.tipo_pessoa
                    WHEN 'fisica'   THEN (SELECT pf.nome FROM pessoas_fisicas pf WHERE pf.id = pp.pessoa_id)
                    WHEN 'juridica' THEN (SELECT pj.razao_social FROM pessoas_juridicas pj WHERE pj.id = pp.pessoa_id)
                  END AS nome
           FROM processo_perito pp WHERE pp.proc_id = ?`,
          [proc.id]
        ),
        pool.execute(
          `SELECT pas.id, pas.assunto_id, ap.nome
           FROM processo_assunto pas
           JOIN tblassuntoproc ap ON ap.id = pas.assunto_id
           WHERE pas.processo_id = ? AND ap.ativo = 1
           ORDER BY ap.nome`,
          [proc.id]
        ),
        pool.execute(
          `SELECT po.id,
                  CASE WHEN po.usuario_id IS NOT NULL THEN 'usuario' ELSE 'freela' END AS tipo,
                  COALESCE(po.usuario_id, po.freela_id) AS pessoa_id,
                  CASE WHEN po.usuario_id IS NOT NULL
                    THEN (SELECT u.nome FROM usuarios u WHERE u.id = po.usuario_id)
                    ELSE (SELECT f.nome FROM advogados_freela f WHERE f.id = po.freela_id) END AS nome,
                  CASE WHEN po.usuario_id IS NOT NULL
                    THEN (SELECT u.oab FROM usuarios u WHERE u.id = po.usuario_id)
                    ELSE (SELECT f.oab FROM advogados_freela f WHERE f.id = po.freela_id) END AS oab
           FROM processo_oabs po WHERE po.processo_id = ?`,
          [proc.id]
        ),
      ]);
      proc.autores = autores[0];
      proc.reus    = reus[0];
      proc.peritos = peritos[0];
      proc.assuntos = assuntos[0];
      proc.oabs    = oabs[0];
    }

    return sucesso(res, { ...pastas[0], processos });
  } catch (err) {
    return erroInterno(res, err);
  }
}

// GET /api/processos/pastas/checar?numPasta=42
// Checagem SOMENTE LEITURA (sem transação): informa se a pasta já existe e
// quantos processos ATIVOS possui. Usada no cadastro de processo para avisar
// antes de anexar um novo processo a uma pasta que já está em uso.
async function checarPasta(req, res) {
  try {
    const num = parseInt(req.query.numPasta);
    if (!num || num < 1) return sucesso(res, { emUso: false });

    const [pastas] = await pool.execute(
      'SELECT id FROM tblpasta WHERE numPasta = ?',
      [num]
    );
    if (!pastas.length) return sucesso(res, { emUso: false });

    const pastaId = pastas[0].id;
    const [contagem] = await pool.execute(
      'SELECT COUNT(*) AS total FROM tblproc WHERE pasta_id = ? AND ativo = 1',
      [pastaId]
    );
    const total = contagem[0].total;
    // Pasta existe mas sem processo ativo (pasta "vazia") = reaproveitável sem aviso
    if (total === 0) return sucesso(res, { emUso: false });

    // Título do processo mais recente da pasta — deixa o aviso informativo
    const [titulo] = await pool.execute(
      'SELECT NomeTituloProc FROM tblproc WHERE pasta_id = ? AND ativo = 1 ORDER BY id DESC LIMIT 1',
      [pastaId]
    );
    return sucesso(res, {
      emUso: true,
      totalProcessos: total,
      titulo: titulo.length ? titulo[0].NomeTituloProc : null,
    });
  } catch (err) {
    return erroInterno(res, err);
  }
}

// ============================================================
// PROCESSOS
// ============================================================

// POST /api/processos — Cria processo (e pasta se não houver pasta_id)
// Body: { pasta_id?, numPasta?, numProc, NomeTituloProc,
//         vara_id, tipo_id, status_id, instancia_id,
//         data_distribuicao, observacoes,
//         autores: [{tipo_pessoa, pessoa_id}],
//         reus:    [{tipo_pessoa, pessoa_id}] }
async function criarProcesso(req, res) {
  const {
    pasta_id,
    numPasta,
    numProc,
    protocolo,
    NomeTituloProc,
    vara_id, tipo_id, status_id, instancia_id,
    data_distribuicao,
    observacoes,
    autores = [],
    reus    = [],
    peritos = [],          // peritos vinculados ao processo (opcional)
    assuntos = [],         // assuntos vinculados ao processo (opcional)
    cliente_polo,          // 'autor' ou 'reu' — qual polo é o cliente do escritório
    responsavel_id,
    oabs = [],             // OABs vinculadas ao processo: [{ tipo: 'usuario'|'freela', id }]
    pasta_existente_confirmada = false,   // true só quando o usuário confirmou, na tela, incluir mais um processo numa pasta que já existe
    apenso_de_id,          // APENSO: id do processo comum (da mesma pasta) ao qual este processo é apensado
    confirmar_outras_pastas,   // true = o usuário já viu o aviso de que o mesmo apenso, em outras pastas, também será alterado
  } = req.body;
  const ehApenso = apenso_de_id !== undefined && apenso_de_id !== null && apenso_de_id !== '';

  if (!NomeTituloProc) return erro(res, 'Título do processo é obrigatório');
  if (autores.length === 0) return erro(res, 'Inclua ao menos um autor no polo ativo');
  if (reus.length === 0)    return erro(res, 'Inclua ao menos um réu no polo passivo');
  if (ehApenso && !(typeof numProc === 'string' && numProc.trim())) return erro(res, 'O número do processo do apenso é obrigatório');
  if (!ehApenso && !pasta_id && !numPasta) return erro(res, 'Número da pasta é obrigatório');
  // cliente_polo é opcional, mas se vier precisa ser 'autor' ou 'reu'
  if (cliente_polo && !['autor', 'reu'].includes(cliente_polo)) {
    return erro(res, 'Polo do cliente inválido (use "autor" ou "reu")');
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    let pastaId = pasta_id ? parseInt(pasta_id) : null;

    // APENSO: nasce SEMPRE na pasta do processo principal (nunca cria nem escolhe outra pasta). Trava a linha da pasta para dois
    // apensos de mesmo número, cadastrados ao mesmo tempo, não passarem juntos pela conferência de repetidos.
    let principalId = null;
    if (ehApenso) {
      const lido = await apenso.lerPrincipalDoApenso(conn, apenso_de_id);
      if (lido.aviso) { await conn.rollback(); return erro(res, lido.aviso.mensagem, lido.aviso.status); }
      principalId = lido.principal.id;
      const [[daPasta]] = await conn.execute('SELECT id, numPasta FROM tblpasta WHERE id = ? FOR UPDATE', [lido.principal.pasta_id]);
      const outraPasta = (pastaId && pastaId !== daPasta.id) || (numPasta && numeroPastaValido(numPasta) !== daPasta.numPasta);
      if (outraPasta) { await conn.rollback(); return erro(res, 'O apenso fica sempre na pasta do processo principal'); }
      pastaId = daPasta.id;
    }

    // Se não tem pasta_id, cria ou reutiliza pasta pelo numPasta
    if (!pastaId) {
      const num = numeroPastaValido(numPasta);
      if (!num) {
        await conn.rollback();
        return erro(res, 'Número da pasta deve ser um inteiro positivo');
      }
      // SELECT FOR UPDATE garante que nenhuma outra requisição simultânea use o mesmo número
      const [existente] = await conn.execute(
        'SELECT id FROM tblpasta WHERE numPasta = ? FOR UPDATE',
        [num]
      );
      // Pasta que já tem processo ativo só recebe outro (carta precatória, recurso...) se o usuário CONFIRMOU isso na
      // tela. Sem a confirmação, quem chegou depois de outra pessoa não pode cair na pasta dela em silêncio:
      // recebe o aviso e escolhe outro número. Pasta vazia (sem processo ativo) continua livre para qualquer um.
      const pastaEmUso = () => {
        const mensagem = `A pasta nº ${String(num).padStart(4, '0')} já está em uso. Escolha outro número de pasta.`;
        return res.status(409).json({ ok: false, mensagem });
      };
      if (existente.length) {
        pastaId = existente[0].id;
        if (pasta_existente_confirmada !== true) {
          const [[{ total }]] = await conn.execute(
            'SELECT COUNT(*) AS total FROM tblproc WHERE pasta_id = ? AND ativo = 1', [pastaId]
          );
          if (total > 0) { await conn.rollback(); return pastaEmUso(); }
        }
      } else {
        // Duas pessoas criando o mesmo número ao mesmo tempo: o banco (UNIQUE em numPasta) deixa só uma vencer;
        // quem perdeu recebe o mesmo aviso de "pasta em uso", não um erro interno.
        try {
          const [pastaResult] = await conn.execute(
            'INSERT INTO tblpasta (numPasta, criado_por) VALUES (?, ?)',
            [num, req.usuario.id]
          );
          pastaId = pastaResult.insertId;
        } catch (e) {
          if (e && (e.code === 'ER_DUP_ENTRY' || e.code === 'ER_LOCK_DEADLOCK')) { await conn.rollback(); return pastaEmUso(); }
          throw e;
        }
      }
    }

    // Verifica duplicidade de numProc e de protocolo (ignora null/vazio). Processo comum: não repete entre os comuns e não pode ser
    // número de apenso; apenso: só não repete dentro da própria pasta (o mesmo número vale em várias pastas) — ver utils/apensoProcesso.js
    const numProcLimpo = numProc?.trim() || null;
    const protocoloLido = lerProtocolo(protocolo);
    if (protocoloLido.erro) { await conn.rollback(); return erro(res, protocoloLido.erro); }
    const protocoloLimpo = protocoloLido.valor;
    const repetido = await apenso.conferirRepetidos(conn, numProcLimpo, protocoloLimpo, {
      ficha: 'novo', apensoNaPasta: ehApenso ? pastaId : null,
    });
    if (repetido) { await conn.rollback(); return erro(res, repetido); }

    const responsavelId = responsavel_id ? parseInt(responsavel_id, 10) : null;
    if (responsavelId) {
      const [responsavel] = await conn.execute(
        'SELECT id FROM usuarios WHERE id = ? AND ativo = 1 AND nivel > 0 LIMIT 1',
        [responsavelId]
      );
      if (!responsavel.length) {
        await conn.rollback();
        return erro(res, 'Responsável pelo processo não encontrado ou inativo');
      }
    }

    // APENSO que já existe em outra pasta: vara, tipo, instância, assuntos, data de distribuição e protocolo são os mesmos em todas.
    // Se o cadastro novo muda algum deles em relação ao que já existe, pede confirmação (409) e, confirmado, iguala as outras pastas.
    let igualarOutras = null;
    if (ehApenso && numProcLimpo) {
      igualarOutras = await apensoIgual.prepararPropagacao(conn, {
        numProc: numProcLimpo, novos: { vara_id, tipo_id, instancia_id, data_distribuicao, protocolo: protocoloLimpo, assuntos },
      });
      if (igualarOutras && confirmar_outras_pastas !== true) {
        await conn.rollback();
        const aviso = apensoIgual.avisoDaPropagacao(igualarOutras);
        return erro(res, aviso.mensagem, aviso.status, aviso.detalhes);
      }
    }

    // Cria o processo
    const [procResult] = await conn.execute(
      `INSERT INTO tblproc
         (pasta_id, apenso_de_id, numProc, protocolo, NomeTituloProc, cliente_polo, vara_id, tipo_id, status_id, instancia_id,
          data_distribuicao, observacoes, responsavel_id, criado_por)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [pastaId,
       principalId,
       numProcLimpo,
       protocoloLimpo,
       NomeTituloProc,
       cliente_polo     || null,
       vara_id          || null,
       tipo_id          || null,
       status_id        || null,
       instancia_id     || null,
       data_distribuicao || null,
       observacoes      || null,
       responsavelId,
       req.usuario.id]
    );
    const procId = procResult.insertId;

    const erroPartes = await validarPartesExistem(conn, autores, reus, peritos);
    if (erroPartes) { await conn.rollback(); return erro(res, erroPartes); }
    const erroOabs = await validarOabsExistem(conn, oabs);
    if (erroOabs) { await conn.rollback(); return erro(res, erroOabs); }

    // Insere autores (polo ativo)
    for (const autor of autores) {
      await conn.execute(
        'INSERT INTO tbltituloprocautor (proc_id, tipo_pessoa, pessoa_id, criado_por) VALUES (?, ?, ?, ?)',
        [procId, autor.tipo_pessoa, autor.pessoa_id, req.usuario.id]
      );
    }

    // Insere réus (polo passivo)
    for (const reu of reus) {
      await conn.execute(
        'INSERT INTO tbltituloprocreu (proc_id, tipo_pessoa, pessoa_id, criado_por) VALUES (?, ?, ?, ?)',
        [procId, reu.tipo_pessoa, reu.pessoa_id, req.usuario.id]
      );
    }

    // Insere peritos vinculados ao processo (opcional)
    for (const perito of peritos) {
      await conn.execute(
        'INSERT INTO processo_perito (proc_id, tipo_pessoa, pessoa_id, criado_por) VALUES (?, ?, ?, ?)',
        [procId, perito.tipo_pessoa, perito.pessoa_id, req.usuario.id]
      );
    }

    // Insere assuntos vinculados ao processo (opcional)
    for (const assuntoId of assuntos) {
      await conn.execute(
        'INSERT INTO processo_assunto (processo_id, assunto_id, criado_por) VALUES (?, ?, ?)',
        [procId, assuntoId, req.usuario.id]
      );
    }

    // Insere as OABs vinculadas ao processo (opcional)
    for (const o of oabs) {
      await conn.execute(
        `INSERT INTO processo_oabs (processo_id, usuario_id, freela_id, criado_por)
         VALUES (?, ?, ?, ?)`,
        [procId, o.tipo === 'usuario' ? o.id : null, o.tipo === 'freela' ? o.id : null, req.usuario.id]
      );
    }

    if (igualarOutras) {
      const r = await apensoIgual.aplicarPropagacao(conn, igualarOutras, req.usuario.id);
      if (r.erro) { await conn.rollback(); return erro(res, r.erro); }
    }

    // Auditoria na MESMA transação (tudo ou nada): antes do commit, com conn
    await auditoria.registrar(req.usuario.id, 'tblproc', 'criar', procId, null, null, conn);
    await conn.commit();
    return sucesso(res, { id: procId, pasta_id: pastaId }, 'Processo criado com sucesso', 201);
  } catch (err) {
    await conn.rollback();
    return erroInterno(res, err);
  } finally {
    conn.release(); // SEMPRE devolve ao pool
  }
}

// GET /api/processos/apenso-por-numero?numero=... — o que já se sabe de um apenso que existe em outra(s) pasta(s): vara, fórum, tipo,
// instância, assuntos, data de distribuição, protocolo, autores (para sugerir) e as pastas onde ele está. `encontrado: false` se não existe.
async function apensoPorNumero(req, res) {
  try {
    const numero = typeof req.query.numero === 'string' ? req.query.numero.trim() : '';
    if (!numero || numero.length > 45) return sucesso(res, { encontrado: false });
    const conn = await pool.getConnection();
    try {
      const dados = await apensoIgual.dadosDoApensoPorNumero(conn, numero);
      return sucesso(res, dados ? { encontrado: true, ...dados } : { encontrado: false });
    } finally { conn.release(); }
  } catch (err) { return erroInterno(res, err); }
}

// DELETE /api/processos/:id — Exclusão DEFINITIVA do processo (apaga do banco).
// Só exclui a "casca vazia": qualquer trabalho ou dinheiro pendurado no processo
// (as 8 verificações abaixo) bloqueia a exclusão com mensagem explicativa. Um caso
// real — arquivado, com acordo, audiências etc. — nunca passa por aqui.
// Passando na trava, saem junto APENAS os vínculos de autor/réu/perito: essas tabelas
// guardam pessoa_id sem FK para pessoas, então as PESSOAS continuam intactas no
// cadastro, com os demais processos delas.
// A pasta não é apagada — fica totalmente vazia e seu número volta a ser sugerido
// pelo sugerirNumeroPasta. O único rastro é o log de auditoria.
async function excluirProcesso(req, res) {
  const { id } = req.params;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.execute(
      'SELECT id, numProc, NomeTituloProc FROM tblproc WHERE id = ? AND ativo = 1', [id]
    );
    if (!rows.length) { await conn.rollback(); return naoEncontrado(res, 'Processo não encontrado'); }
    const proc = rows[0];

    // Verifica dados dependentes que impedem a exclusão (lista única em utils/apensoProcesso.js: andamentos, audiências, perícias,
    // prazos, tarefas, acordos/alvarás, conta corrente e comunicações).
    const bloqueios = await apenso.dependenciasDoProcesso(conn, id);

    if (bloqueios.length > 0) {
      await conn.rollback();
      return erro(res,
        `Não é possível excluir este processo — ele possui: ${bloqueios.join(', ')}. ` +
        `Remova esses registros antes de excluir o processo.`
      );
    }

    // PROCESSO PRINCIPAL com apensos: os apensos saem junto, só se nenhum tiver ligação com outros cadastros e depois de o
    // usuário confirmar (?confirmar_apensos=1). Apenso (ou processo sem apenso) segue o caminho de sempre.
    const emCadeia = await apenso.conferirExclusaoComApensos(conn, id, req.query.confirmar_apensos === '1');
    if (emCadeia.aviso) { await conn.rollback(); return erro(res, emCadeia.aviso.mensagem, emCadeia.aviso.status, emCadeia.aviso.detalhes); }

    // Casca vazia — apaga de verdade (apensos primeiro, depois o principal). Os vínculos saem explicitamente (não dependemos
    // do ON DELETE CASCADE do banco). A auditoria guarda o NÚMERO do processo: depois da exclusão o id não aponta mais para nada.
    for (const a of emCadeia.apensos) await apenso.apagarProcessoEFilhos(conn, a.id, req.usuario.id, a);
    await apenso.apagarProcessoEFilhos(conn, id, req.usuario.id, proc);

    await conn.commit();
    return sucesso(res, null, 'Processo excluído com sucesso');
  } catch (err) {
    await conn.rollback();
    return erroInterno(res, err);
  } finally {
    conn.release();
  }
}

// GET /api/processos/:id/historico — Histórico de ações deste processo (quem fez, quando, o quê)
async function historicoProcesso(req, res) {
  const { id } = req.params;
  try {
    const [rows] = await pool.execute(
      `SELECT l.id, l.acao, l.descricao, l.criado_em,
              CASE WHEN l.acao = 'status' THEN l.dados_novos END AS dados_novos,
              COALESCE(u.nome, 'Usuário removido') AS usuario_nome
         FROM logs_auditoria l
         LEFT JOIN usuarios u ON u.id = l.usuario_id
        WHERE l.tabela = 'tblproc' AND l.registro_id = ?
        ORDER BY l.criado_em DESC
        LIMIT 500`,
      [id]
    );
    // dados_novos só vem nas linhas de mudança de status (status anterior/novo e motivo); garante objeto, não texto
    for (const r of rows) {
      if (typeof r.dados_novos === 'string') { try { r.dados_novos = JSON.parse(r.dados_novos); } catch { r.dados_novos = null; } }
    }
    return sucesso(res, rows);
  } catch (err) {
    return erroInterno(res, err);
  }
}

// PUT /api/processos/:id — Atualiza processo
async function atualizarProcesso(req, res) {
  const { id } = req.params;
  const {
    numProc, protocolo, NomeTituloProc,
    vara_id, tipo_id, status_id, instancia_id,
    data_distribuicao, observacoes,
    autores, reus, peritos, assuntos, cliente_polo,
    responsavel_id, oabs,   // OABs vinculadas: [{ tipo: 'usuario'|'freela', id }]
    motivo_status,
    apenso_de_id,           // o vínculo de apenso NÃO muda depois de criado (só é aceito o mesmo valor)
    confirmar_apensos,      // true = o usuário já viu o aviso de que os apensos também serão arquivados
    confirmar_outras_pastas,   // true = o usuário já viu o aviso de que o mesmo apenso, em outras pastas, também será alterado
  } = req.body;

  // cliente_polo é opcional; se vier preenchido precisa ser 'autor' ou 'reu'
  if (cliente_polo && !['autor', 'reu'].includes(cliente_polo)) {
    return erro(res, 'Polo do cliente inválido (use "autor" ou "reu")');
  }
  // Se autores/reus vierem no body (substituição das partes), processo precisa ficar com ao menos 1 de cada lado
  if (autores !== undefined && autores.length === 0) return erro(res, 'Inclua ao menos um autor no polo ativo');
  if (reus !== undefined && reus.length === 0)       return erro(res, 'Inclua ao menos um réu no polo passivo');

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [antes] = await conn.execute('SELECT * FROM tblproc WHERE id = ? AND ativo = 1', [id]);
    if (!antes.length) {
      await conn.rollback();
      return naoEncontrado(res, 'Processo não encontrado');
    }
    const statusAnteriorId = antes[0].status_id ? Number(antes[0].status_id) : null;
    const statusNovoId = status_id ? Number(status_id) : null;
    const statusMudou = statusAnteriorId !== statusNovoId;
    const eraApenso = antes[0].apenso_de_id !== null;
    const numProcLimpo = numProc?.trim() || null;
    const protocoloLido = lerProtocolo(protocolo);
    if (protocoloLido.erro) { await conn.rollback(); return erro(res, protocoloLido.erro); }
    const protocoloLimpo = protocoloLido.valor;

    // O vínculo de apenso não muda depois de criado (nem vira apenso um processo comum, nem o contrário).
    const vinculoEnviado = apenso_de_id === undefined || apenso_de_id === '' ? null : apenso_de_id;
    if (apenso_de_id !== undefined && String(vinculoEnviado ?? '') !== String(antes[0].apenso_de_id ?? '')) {
      await conn.rollback();
      return erro(res, 'O vínculo de apenso não pode ser alterado. Exclua e cadastre de novo.');
    }
    if (eraApenso && !numProcLimpo) {
      await conn.rollback();
      return erro(res, 'O número do processo do apenso é obrigatório');
    }

    // Arquivar (status que encerra o processo) só com tudo resolvido: acordo, repasses, prazos, tarefas, audiências, perícias
    const naoArquiva = await motivoDeNaoArquivar(conn, id, statusAnteriorId, statusNovoId);
    if (naoArquiva) {
      await conn.rollback();
      return erro(res, naoArquiva, 422);
    }
    // Arquivar o PRINCIPAL arquiva os apensos abertos junto: pendência de apenso bloqueia; sem confirmação, avisa (409)
    const avisoApensos = await apenso.conferirArquivamentoComApensos(conn, id, statusAnteriorId, statusNovoId, confirmar_apensos);
    if (avisoApensos) {
      await conn.rollback();
      return erro(res, avisoApensos.mensagem, avisoApensos.status, avisoApensos.detalhes);
    }

    // Verifica duplicidade de numProc e de protocolo (exclui o próprio processo). Apenso: só vale dentro da própria pasta.
    const repetido = await apenso.conferirRepetidos(conn, numProcLimpo, protocoloLimpo, {
      ignorarId: Number(id), ficha: 'edicao', apensoNaPasta: eraApenso ? antes[0].pasta_id : null,
    });
    if (repetido) { await conn.rollback(); return erro(res, repetido); }

    const responsavelId = responsavel_id ? parseInt(responsavel_id, 10) : null;
    if (responsavelId) {
      const [responsavel] = await conn.execute(
        'SELECT id FROM usuarios WHERE id = ? AND ativo = 1 AND nivel > 0 LIMIT 1',
        [responsavelId]
      );
      if (!responsavel.length) {
        await conn.rollback();
        return erro(res, 'Responsável pelo processo não encontrado ou inativo');
      }
    }

    // APENSO que também está em outras pastas: o que a pessoa MUDOU entre vara, tipo, instância, assuntos, data de distribuição e
    // protocolo vale para todas (com confirmação). Assuntos só entram na conta se vieram no corpo. Dados antigos diferentes não são mexidos.
    let igualarOutras = null;
    if (eraApenso && numProcLimpo) {
      const antigos = numProcLimpo === antes[0].numProc ? await apensoIgual.lerCompartilhados(conn, id) : null;
      igualarOutras = await apensoIgual.prepararPropagacao(conn, {
        numProc: numProcLimpo, ignorarId: Number(id), antigos,
        novos: { vara_id, tipo_id, instancia_id, data_distribuicao, protocolo: protocoloLimpo, assuntos },
      });
      if (igualarOutras && confirmar_outras_pastas !== true) {
        await conn.rollback();
        const aviso = apensoIgual.avisoDaPropagacao(igualarOutras);
        return erro(res, aviso.mensagem, aviso.status, aviso.detalhes);
      }
    }

    await conn.execute(
      `UPDATE tblproc SET
         numProc=?, protocolo=?, NomeTituloProc=?, cliente_polo=?,
         vara_id=?, tipo_id=?, status_id=?, instancia_id=?,
         data_distribuicao=?, observacoes=?, responsavel_id=?,
         alterado_por=?, alterado_em=NOW()
       WHERE id = ?`,
      [numProcLimpo,
       protocoloLimpo,
       NomeTituloProc   || antes[0].NomeTituloProc,
       // se não veio no body, preserva o valor atual; se veio vazio, grava NULL
       cliente_polo !== undefined ? (cliente_polo || null) : antes[0].cliente_polo,
       vara_id          || null,
       tipo_id          || null,
       status_id        || null,
       instancia_id     || null,
       data_distribuicao || null,
       observacoes      || null,
       responsavelId,
       req.usuario.id,
       id]
    );

    // Antes de substituir qualquer parte, confere que as pessoas enviadas existem.
    const erroPartes = await validarPartesExistem(conn, autores, reus, peritos);
    if (erroPartes) { await conn.rollback(); return erro(res, erroPartes); }
    if (oabs !== undefined) {
      const erroOabs = await validarOabsExistem(conn, oabs);
      if (erroOabs) { await conn.rollback(); return erro(res, erroOabs); }
    }

    // Substitui partes se enviadas
    if (autores !== undefined) {
      await conn.execute('DELETE FROM tbltituloprocautor WHERE proc_id = ?', [id]);
      for (const autor of autores) {
        await conn.execute(
          'INSERT INTO tbltituloprocautor (proc_id, tipo_pessoa, pessoa_id, criado_por) VALUES (?, ?, ?, ?)',
          [id, autor.tipo_pessoa, autor.pessoa_id, req.usuario.id]
        );
      }
    }
    if (reus !== undefined) {
      await conn.execute('DELETE FROM tbltituloprocreu WHERE proc_id = ?', [id]);
      for (const reu of reus) {
        await conn.execute(
          'INSERT INTO tbltituloprocreu (proc_id, tipo_pessoa, pessoa_id, criado_por) VALUES (?, ?, ?, ?)',
          [id, reu.tipo_pessoa, reu.pessoa_id, req.usuario.id]
        );
      }
    }
    // Substitui os peritos do processo se enviados
    if (peritos !== undefined) {
      await conn.execute('DELETE FROM processo_perito WHERE proc_id = ?', [id]);
      for (const perito of peritos) {
        await conn.execute(
          'INSERT INTO processo_perito (proc_id, tipo_pessoa, pessoa_id, criado_por) VALUES (?, ?, ?, ?)',
          [id, perito.tipo_pessoa, perito.pessoa_id, req.usuario.id]
        );
      }
    }

    // Substitui os assuntos do processo se enviados
    if (assuntos !== undefined) {
      await conn.execute('DELETE FROM processo_assunto WHERE processo_id = ?', [id]);
      for (const assuntoId of assuntos) {
        await conn.execute(
          'INSERT INTO processo_assunto (processo_id, assunto_id, criado_por) VALUES (?, ?, ?)',
          [id, assuntoId, req.usuario.id]
        );
      }
    }

    // Substitui as OABs do processo se enviadas
    if (oabs !== undefined) {
      await conn.execute('DELETE FROM processo_oabs WHERE processo_id = ?', [id]);
      for (const o of oabs) {
        await conn.execute(
          `INSERT INTO processo_oabs (processo_id, usuario_id, freela_id, criado_por)
           VALUES (?, ?, ?, ?)`,
          [id, o.tipo === 'usuario' ? o.id : null, o.tipo === 'freela' ? o.id : null, req.usuario.id]
        );
      }
    }

    // Auditoria na MESMA transação (tudo ou nada): antes do commit, com conn
    if (statusMudou) {
      const idsStatus = [statusAnteriorId, statusNovoId].filter(Boolean);
      let nomesStatus = {};
      if (idsStatus.length) {
        const placeholders = idsStatus.map(() => '?').join(',');
        const [statusRows] = await conn.execute(
          `SELECT id, nome FROM tblstatusproc WHERE id IN (${placeholders})`,
          idsStatus
        );
        nomesStatus = Object.fromEntries(statusRows.map(s => [Number(s.id), s.nome]));
      }
      await auditoria.registrar(req.usuario.id, 'tblproc', 'status', id, null, {
        campo: 'status_id',
        status_anterior_id: statusAnteriorId,
        status_anterior: statusAnteriorId ? (nomesStatus[statusAnteriorId] || null) : null,
        status_novo_id: statusNovoId,
        status_novo: statusNovoId ? (nomesStatus[statusNovoId] || null) : null,
        motivo: motivo_status?.trim() || null,
      }, conn);
    }
    if (statusMudou) {
      await apenso.arquivarApensosJunto(conn, Number(id), statusAnteriorId, statusNovoId, req.usuario.id, motivo_status);
    }
    if (igualarOutras) {
      const r = await apensoIgual.aplicarPropagacao(conn, igualarOutras, req.usuario.id);
      if (r.erro) { await conn.rollback(); return erro(res, r.erro); }
    }
    await auditoria.registrar(req.usuario.id, 'tblproc', 'editar', id, antes[0], null, conn);
    await conn.commit();
    return sucesso(res, null, 'Processo atualizado com sucesso');
  } catch (err) {
    await conn.rollback();
    return erroInterno(res, err);
  } finally {
    conn.release();
  }
}

// ============================================================
// AUXILIARES
// ============================================================

// GET /api/processos/auxiliares — Dados para selects do formulário
async function buscarAuxiliares(req, res) {
  try {
    const [foruns, varas, tipos, status, instancias, usuarios, assuntos, escritorio, advogadosFreela] = await Promise.all([
      pool.execute('SELECT * FROM tblforum WHERE ativo=1 ORDER BY nome'),
      pool.execute(`SELECT v.*,
                           f.nome AS forum_nome, f.abrev_nome AS forum_abrev_nome,
                           f.logradouro AS forum_logradouro, f.num_end AS forum_num_end,
                           f.bairro AS forum_bairro, f.cidade AS forum_cidade,
                           f.uf AS forum_uf, f.cep AS forum_cep
                    FROM tblvara v JOIN tblforum f ON v.forum_id = f.id
                    WHERE v.ativo=1 ORDER BY f.nome, v.nome`),
      pool.execute('SELECT * FROM tbltipoproc WHERE ativo=1 ORDER BY nome'),
      pool.execute('SELECT * FROM tblstatusproc WHERE ativo=1 ORDER BY nome'),
      pool.execute('SELECT * FROM tblinstanciaproc WHERE ativo=1 ORDER BY nome'),
      pool.execute("SELECT id, nome, tipo, oab FROM usuarios WHERE ativo=1 AND nivel > 0 ORDER BY tipo = 'advogado' DESC, nome"),
      pool.execute('SELECT * FROM tblassuntoproc WHERE ativo=1 ORDER BY nome'),
      // Padrão do escritório para pré-preencher o "Responsável pelo processo" (e, na
      // tela, a lista de OABs) no Novo Processo. Vem por AQUI (rota de auxiliares,
      // aberta a qualquer usuário logado) e NÃO pela rota /configuracoes/escritorio,
      // que é só admin.
      pool.execute('SELECT advogado_principal_id FROM configuracoes_escritorio LIMIT 1'),
      // Advogados avulsos (sem login) — mesma lista já usada em Audiências/Perícias —
      // para poder aparecer como opção na lista de OABs do processo.
      pool.execute('SELECT id, nome, oab FROM advogados_freela ORDER BY nome'),
    ]);

    const cfg = escritorio[0][0] || {};
    return sucesso(res, {
      foruns:    foruns[0],
      varas:     varas[0],
      tipos:     tipos[0],
      status:    status[0],
      instancias: instancias[0],
      usuarios:  usuarios[0],
      assuntos:  assuntos[0],
      advogados_freela: advogadosFreela[0],
      advogado_principal_id: cfg.advogado_principal_id || null,
    });
  } catch (err) {
    return erroInterno(res, err);
  }
}

// ============================================================
// AUXILIARES — CRUD COMPLETO
// Helpers internos para evitar repetição nas tabelas simples
// ============================================================

// Nome repetido entre os registros ATIVOS (o banco compara sem diferenciar maiúscula/acento). Só para tipo, instância e
// status, que não têm índice único; o assunto tem UNIQUE no banco e trata o caso à parte.
const _ROTULO_AUX = { tbltipoproc: ['um', 'tipo'], tblinstanciaproc: ['uma', 'instância'], tblstatusproc: ['um', 'status'] };
async function _nomeJaExiste(executor, tabela, nome, ignorarId = null) {
  const [r] = await executor.execute(
    `SELECT id FROM ${tabela} WHERE ativo = 1 AND nome = ?${ignorarId ? ' AND id <> ?' : ''} LIMIT 1`,
    ignorarId ? [nome, ignorarId] : [nome]
  );
  return r.length > 0;
}
const _mensagemNomeRepetido = (tabela) => `Já existe ${_ROTULO_AUX[tabela][0]} ${_ROTULO_AUX[tabela][1]} com este nome`;

// Resposta padrão quando a tela escolheu um fórum que não existe mais (ou foi excluído).
const _forumInexistente = (res) => res.status(409).json({
  ok: false,
  mensagem: 'O fórum escolhido não existe mais (foi removido ou desativado). Recarregue a tela e tente novamente.',
});
const _forumAtivo = async (executor, forumId) => {
  const [f] = await executor.execute('SELECT id FROM tblforum WHERE id = ? AND ativo = 1', [forumId]);
  return f.length > 0;
};

// Campos de texto do fórum e da vara (com os limites das colunas do banco).
const _CAMPOS_FORUM = {
  abrev_nome: { rotulo: 'Abreviação', max: 50 }, nome: { rotulo: 'Nome', max: 150, obrigatorio: true },
  logradouro: { rotulo: 'Logradouro', max: 300 }, num_end: { rotulo: 'Número', max: 11, aceitaNumero: true },
  compl_end: { rotulo: 'Complemento', max: 50 }, bairro: { rotulo: 'Bairro', max: 100 }, cidade: { rotulo: 'Cidade', max: 100 },
};
const _CAMPOS_VARA = {
  abrev_nome: { rotulo: 'Abreviação', max: 50 }, nome: { rotulo: 'Nome', max: 150, obrigatorio: true },
  codVaraNoProc: { rotulo: 'Código da vara', max: 15, aceitaNumero: true }, compl_end: { rotulo: 'Complemento', max: 100 },
  tel: { rotulo: 'Telefone', max: 50, aceitaNumero: true }, email: { rotulo: 'E-mail', max: 100 },
};
// CEP (só dígitos, até 8) e UF (2 letras maiúsculas) do fórum.
function _lerCepUf(corpo) {
  const cep = texto(corpo.cep, { rotulo: 'CEP', max: 30, aceitaNumero: true });
  if (cep.erro) return { erro: cep.erro };
  const digitos = cep.valor ? cep.valor.replace(/\D/g, '') : '';
  if (digitos.length > 8) return { erro: 'CEP inválido (máximo 8 números)' };
  const uf = texto(corpo.uf, { rotulo: 'UF', max: 30 });
  if (uf.erro) return { erro: uf.erro };
  return { cep: digitos || null, uf: uf.valor ? uf.valor.toUpperCase().slice(0, 2) : null };
}
// Código do fórum escolhido para a vara: inteiro positivo (ou null).
const _lerForumId = (v) => (/^\d+$/.test(String(v ?? '')) && Number(v) > 0 ? Number(v) : null);

// Atualiza uma tabela auxiliar simples (só nome)
async function _atualizarAuxSimples(req, res, tabela, max) {
  const { id } = req.params;
  const nomeLido = texto(req.body.nome, { rotulo: 'Nome', max, obrigatorio: true });
  if (nomeLido.erro) return erro(res, nomeLido.erro);
  const nome = nomeLido.valor;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    if (_ROTULO_AUX[tabela] && await _nomeJaExiste(conn, tabela, nome, id)) {
      await conn.rollback();
      return erro(res, _mensagemNomeRepetido(tabela));
    }
    const [r] = await conn.execute(
      `UPDATE ${tabela} SET nome=?, alterado_por=?, alterado_em=NOW() WHERE id=? AND ativo=1`,
      [nome, req.usuario.id, id]
    );
    if (!r.affectedRows) { await conn.rollback(); return naoEncontrado(res, 'Registro não encontrado'); }
    await conn.commit();
    return sucesso(res, { id: parseInt(id), nome }, 'Atualizado com sucesso');
  } catch (err) { await conn.rollback(); return erroInterno(res, err); }
  finally { conn.release(); }
}

// Exclui (soft) uma tabela auxiliar — bloqueia se estiver em uso; id que não existe (ou já excluído) dá 404 e nada é gravado
async function _excluirAuxSimples(req, res, tabela, colunaUso) {
  const { id } = req.params;
  try {
    const [uso] = await pool.execute(
      `SELECT COUNT(*) AS total FROM tblproc WHERE ${colunaUso}=? AND ativo=1`, [id]
    );
    if (uso[0].total > 0)
      return erro(res, `Não é possível excluir — este registro está vinculado a ${uso[0].total} processo(s) ativo(s)`);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [r] = await conn.execute(
        `UPDATE ${tabela} SET ativo=0, alterado_por=?, alterado_em=NOW() WHERE id=? AND ativo=1`,
        [req.usuario.id, id]
      );
      if (!r.affectedRows) { await conn.rollback(); return naoEncontrado(res, 'Registro não encontrado'); }
      await auditoria.registrar(req.usuario.id, tabela, 'excluir', id, null, null, conn);
      await conn.commit();
    } catch (err) { await conn.rollback(); throw err; }
    finally { conn.release(); }
    return sucesso(res, null, 'Excluído com sucesso');
  } catch (err) { return erroInterno(res, err); }
}

// Criação das tabelas auxiliares de só-nome (tipo, instância): nome obrigatório, limitado e sem repetir entre os ativos
async function _criarAuxSimples(req, res, tabela, max, textoSucesso) {
  try {
    const nomeLido = texto(req.body.nome, { rotulo: 'Nome', max, obrigatorio: true });
    if (nomeLido.erro) return erro(res, nomeLido.erro);
    const nome = nomeLido.valor;
    const conn = await pool.getConnection();
    let r;
    try {
      await conn.beginTransaction();
      if (await _nomeJaExiste(conn, tabela, nome)) { await conn.rollback(); return erro(res, _mensagemNomeRepetido(tabela)); }
      [r] = await conn.execute(`INSERT INTO ${tabela} (nome, criado_por) VALUES (?, ?)`, [nome, req.usuario.id]);
      await conn.commit();
    } catch (err) { await conn.rollback(); throw err; }
    finally { conn.release(); }
    return sucesso(res, { id: r.insertId, nome }, textoSucesso, 201);
  } catch (err) {
    return erroInterno(res, err);
  }
}

// POST /api/processos/auxiliares/foruns
async function criarForum(req, res) {
  try {
    const lido = lerTextos(req.body, _CAMPOS_FORUM);
    if (lido.erro) return erro(res, lido.erro);
    const cepUf = _lerCepUf(req.body);
    if (cepUf.erro) return erro(res, cepUf.erro);
    const d = lido.dados;
    const conn = await pool.getConnection();
    let r;
    try {
      await conn.beginTransaction();
      [r] = await conn.execute(
        `INSERT INTO tblforum
           (abrev_nome, nome, cep, logradouro, num_end, compl_end, bairro, cidade, uf, criado_por)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [d.abrev_nome, d.nome, cepUf.cep, d.logradouro, d.num_end, d.compl_end, d.bairro, d.cidade, cepUf.uf, req.usuario.id]
      );
      await conn.commit();
    } catch (err) { await conn.rollback(); throw err; }
    finally { conn.release(); }
    return sucesso(res, { id: r.insertId, nome: d.nome, abrev_nome: d.abrev_nome }, 'Fórum criado com sucesso', 201);
  } catch (err) {
    return erroInterno(res, err);
  }
}

// POST /api/processos/auxiliares/varas
async function criarVara(req, res) {
  try {
    const forumId = _lerForumId(req.body.forum_id);
    const lido = lerTextos(req.body, _CAMPOS_VARA);
    if (!forumId || (lido.erro && /^Nome é obrigatório$/.test(lido.erro))) return erro(res, 'Nome e fórum são obrigatórios');
    if (lido.erro) return erro(res, lido.erro);
    const d = lido.dados;
    const conn = await pool.getConnection();
    let r;
    try {
      await conn.beginTransaction();
      if (!(await _forumAtivo(conn, forumId))) { await conn.rollback(); return _forumInexistente(res); }
      [r] = await conn.execute(
        `INSERT INTO tblvara
           (abrev_nome, nome, forum_id, codVaraNoProc, compl_end, tel, email, criado_por)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [d.abrev_nome, d.nome, forumId, d.codVaraNoProc, d.compl_end, d.tel, d.email, req.usuario.id]
      );
      await conn.commit();
    } catch (err) { await conn.rollback(); throw err; }
    finally { conn.release(); }
    return sucesso(res, { id: r.insertId, nome: d.nome, abrev_nome: d.abrev_nome }, 'Vara criada com sucesso', 201);
  } catch (err) {
    return erroInterno(res, err);
  }
}

// POST /api/processos/auxiliares/tipos (admin)
async function criarTipo(req, res) { return _criarAuxSimples(req, res, 'tbltipoproc', 100, 'Tipo criado com sucesso'); }

// POST /api/processos/auxiliares/status (admin)
async function criarStatusProc(req, res) {
  try {
    const nomeLido = texto(req.body.nome, { rotulo: 'Nome', max: 100, obrigatorio: true });
    if (nomeLido.erro) return erro(res, nomeLido.erro);
    const nome = nomeLido.valor;
    const encerra = ehStatusAcordo(nome) ? 0 : (_paraFlag(req.body.encerra_processo) ?? 0);   // "Acordo" nunca encerra o processo
    const conn = await pool.getConnection();
    let r;
    try {
      await conn.beginTransaction();
      if (await _nomeJaExiste(conn, 'tblstatusproc', nome)) { await conn.rollback(); return erro(res, _mensagemNomeRepetido('tblstatusproc')); }
      [r] = await conn.execute(
        'INSERT INTO tblstatusproc (nome, encerra_processo, criado_por) VALUES (?, ?, ?)',
        [nome, encerra, req.usuario.id]
      );
      await conn.commit();
    } catch (err) { await conn.rollback(); throw err; }
    finally { conn.release(); }
    return sucesso(res, { id: r.insertId, nome, encerra_processo: encerra }, 'Status criado com sucesso', 201);
  } catch (err) {
    return erroInterno(res, err);
  }
}

// POST /api/processos/auxiliares/instancias (admin)
async function criarInstancia(req, res) { return _criarAuxSimples(req, res, 'tblinstanciaproc', 100, 'Instância criada com sucesso'); }

// POST /api/processos/auxiliares/assuntos
// O nome tem índice ÚNICO no banco (vale também para os excluídos). Se já existe um assunto EXCLUÍDO com este nome, ele é
// reativado (um assunto excluído nunca tem vínculo com processo, então não carrega nada do passado).
async function criarAssuntoProc(req, res) {
  try {
    const nomeLido = texto(req.body.nome, { rotulo: 'Nome', max: 150, obrigatorio: true });
    if (nomeLido.erro) return erro(res, nomeLido.erro);
    const nome = nomeLido.valor;
    const conn = await pool.getConnection();
    let id;
    try {
      await conn.beginTransaction();
      const [existente] = await conn.execute('SELECT id, ativo FROM tblassuntoproc WHERE nome = ? LIMIT 1 FOR UPDATE', [nome]);
      if (existente.length && existente[0].ativo) { await conn.rollback(); return erro(res, 'Já existe um assunto cadastrado com este nome'); }
      if (existente.length) {
        id = existente[0].id;
        await conn.execute('UPDATE tblassuntoproc SET nome=?, ativo=1, alterado_por=?, alterado_em=NOW() WHERE id=?', [nome, req.usuario.id, id]);
        await auditoria.registrar(req.usuario.id, 'tblassuntoproc', 'reativar', id, null, null, conn);
      } else {
        const [r] = await conn.execute('INSERT INTO tblassuntoproc (nome, criado_por) VALUES (?, ?)', [nome, req.usuario.id]);
        id = r.insertId;
      }
      await conn.commit();
    } catch (err) { await conn.rollback(); throw err; }
    finally { conn.release(); }
    return sucesso(res, { id, nome }, 'Assunto criado com sucesso', 201);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return erro(res, 'Já existe um assunto cadastrado com este nome');
    return erroInterno(res, err);
  }
}

// PUT/DELETE auxiliares — Fórum
async function atualizarForum(req, res) {
  const { id } = req.params;
  const lido = lerTextos(req.body, _CAMPOS_FORUM);
  if (lido.erro) return erro(res, lido.erro);
  const cepUf = _lerCepUf(req.body);
  if (cepUf.erro) return erro(res, cepUf.erro);
  const d = lido.dados;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [r] = await conn.execute(
      `UPDATE tblforum SET
         abrev_nome=?, nome=?, cep=?, logradouro=?, num_end=?,
         compl_end=?, bairro=?, cidade=?, uf=?,
         alterado_por=?, alterado_em=NOW()
       WHERE id=? AND ativo=1`,
      [d.abrev_nome, d.nome, cepUf.cep, d.logradouro, d.num_end, d.compl_end, d.bairro, d.cidade, cepUf.uf, req.usuario.id, id]
    );
    if (!r.affectedRows) { await conn.rollback(); return naoEncontrado(res, 'Fórum não encontrado'); }
    await conn.commit();
    return sucesso(res, { id: parseInt(id), nome: d.nome, abrev_nome: d.abrev_nome }, 'Fórum atualizado');
  } catch (err) { await conn.rollback(); return erroInterno(res, err); }
  finally { conn.release(); }
}
async function excluirForum(req, res) {
  const { id } = req.params;
  try {
    const [varas] = await pool.execute(
      'SELECT nome FROM tblvara WHERE forum_id=? AND ativo=1 ORDER BY nome',
      [id]
    );
    if (varas.length > 0) {
      return erro(
        res,
        `Não é possível excluir este fórum — ele possui ${varas.length} vara(s) vinculada(s). Exclua as varas primeiro.`,
        400,
        { varas: varas.map(v => v.nome) }
      );
    }
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [r] = await conn.execute('UPDATE tblforum SET ativo=0, alterado_por=?, alterado_em=NOW() WHERE id=? AND ativo=1', [req.usuario.id, id]);
      if (!r.affectedRows) { await conn.rollback(); return naoEncontrado(res, 'Fórum não encontrado'); }
      await auditoria.registrar(req.usuario.id, 'tblforum', 'excluir', id, null, null, conn);
      await conn.commit();
    } catch (err) { await conn.rollback(); throw err; }
    finally { conn.release(); }
    return sucesso(res, null, 'Fórum excluído');
  } catch (err) { return erroInterno(res, err); }
}

// PUT/DELETE auxiliares — Vara
async function atualizarVara(req, res) {
  const { id } = req.params;
  const forumId = _lerForumId(req.body.forum_id);
  const lido = lerTextos(req.body, _CAMPOS_VARA);
  if (!forumId || (lido.erro && /^Nome é obrigatório$/.test(lido.erro))) return erro(res, 'Nome e fórum são obrigatórios');
  if (lido.erro) return erro(res, lido.erro);
  const d = lido.dados;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    if (!(await _forumAtivo(conn, forumId))) { await conn.rollback(); return _forumInexistente(res); }
    const [r] = await conn.execute(
      `UPDATE tblvara SET
         abrev_nome=?, nome=?, forum_id=?, codVaraNoProc=?,
         compl_end=?, tel=?, email=?,
         alterado_por=?, alterado_em=NOW()
       WHERE id=? AND ativo=1`,
      [d.abrev_nome, d.nome, forumId, d.codVaraNoProc, d.compl_end, d.tel, d.email, req.usuario.id, id]
    );
    if (!r.affectedRows) { await conn.rollback(); return naoEncontrado(res, 'Vara não encontrada'); }
    await conn.commit();
    return sucesso(res, { id: parseInt(id), nome: d.nome, abrev_nome: d.abrev_nome }, 'Vara atualizada');
  } catch (err) { await conn.rollback(); return erroInterno(res, err); }
  finally { conn.release(); }
}
async function excluirVara(req, res) {
  const { id } = req.params;
  try {
    const [processos] = await pool.execute(
      `SELECT numProc, NomeTituloProc FROM tblproc WHERE vara_id=? AND ativo=1 ORDER BY numProc`,
      [id]
    );
    if (processos.length > 0) {
      return erro(
        res,
        `Não é possível excluir esta vara — ela possui ${processos.length} processo(s) vinculado(s). Desvincule os processos antes de excluir a vara.`,
        400,
        { processos: processos.map(p => p.numProc || p.NomeTituloProc || `Processo #${p.id}`) }
      );
    }
    // Audiências também referenciam a vara (audiencia.vara_id) — sem esta checagem, excluir
    // a vara deixava audiências apontando pra uma vara que já não existe mais (auditoria
    // 02/09, item 10).
    const [audienciasVara] = await pool.execute(
      `SELECT COUNT(*) AS total FROM audiencia WHERE vara_id = ?`, [id]
    );
    if (audienciasVara[0].total > 0) {
      return erro(
        res,
        `Não é possível excluir esta vara — ela está vinculada a ${audienciasVara[0].total} audiência(s). Altere a vara dessas audiências antes de excluir.`
      );
    }
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [r] = await conn.execute(
        'UPDATE tblvara SET ativo=0, alterado_por=?, alterado_em=NOW() WHERE id=? AND ativo=1',
        [req.usuario.id, id]
      );
      if (!r.affectedRows) { await conn.rollback(); return naoEncontrado(res, 'Vara não encontrada'); }
      await auditoria.registrar(req.usuario.id, 'tblvara', 'excluir', id, null, null, conn);
      await conn.commit();
    } catch (err) { await conn.rollback(); throw err; }
    finally { conn.release(); }
    return sucesso(res, null, 'Vara excluída com sucesso');
  } catch (err) { return erroInterno(res, err); }
}

// GET /api/processos/auxiliares/varas/:id/detalhes — telefone, e-mail e endereço completo
// (vara + fórum), para o "ℹ️" que aparece em qualquer tela que mostre a vara, sem precisar
// abrir Controle > Varas. Só leitura; qualquer usuário autenticado pode ver (igual aos
// demais auxiliares desta rota).
async function detalheVara(req, res) {
  try {
    const { id } = req.params;
    const [rows] = await pool.execute(
      `SELECT v.nome, v.abrev_nome, v.compl_end, v.tel, v.email,
              f.nome AS forum_nome, f.abrev_nome AS forum_abrev_nome,
              f.logradouro AS forum_logradouro, f.num_end AS forum_num_end,
              f.compl_end AS forum_compl_end, f.bairro AS forum_bairro,
              f.cidade AS forum_cidade, f.uf AS forum_uf, f.cep AS forum_cep
         FROM tblvara v JOIN tblforum f ON v.forum_id = f.id
        WHERE v.id = ?`, [id]
    );
    if (!rows.length) return naoEncontrado(res, 'Vara não encontrada');
    return sucesso(res, rows[0]);
  } catch (err) { return erroInterno(res, err); }
}

// PUT/DELETE auxiliares — Tipo, Status, Instância (só nome)
async function atualizarTipo(req, res)       { return _atualizarAuxSimples(req, res, 'tbltipoproc', 100); }
async function excluirTipo(req, res)         { return _excluirAuxSimples(req, res, 'tbltipoproc', 'tipo_id'); }
// Uso de um status: processos ATIVOS que o usam + etiquetas do escritório ligadas a ele.
async function _usoDoStatus(id) {
  const [[proc]] = await pool.execute('SELECT COUNT(*) AS total FROM tblproc WHERE status_id = ? AND ativo = 1', [id]);
  const [[etq]]  = await pool.execute('SELECT COUNT(*) AS total FROM etiquetas_escritorio_catalogo WHERE status_id = ?', [id]);
  return { processos: proc.total, etiquetas: etq.total };
}

function _mensagemUsoStatus(acao, uso) {
  const partes = [];
  if (uso.processos) partes.push(`${uso.processos} processo(s) ativo(s)`);
  if (uso.etiquetas) partes.push(`${uso.etiquetas} etiqueta(s) do escritório`);
  return `Não é possível ${acao} — este status está em uso por ${partes.join(' e ')}`;
}

// true/1/'1'/'true' -> 1 ; false/0/'0'/'false' -> 0 ; ausente (undefined/null/'') -> null (não mexe).
function _paraFlag(v) {
  if (v === undefined || v === null || v === '') return null;
  return (v === true || v === 1 || v === '1' || v === 'true') ? 1 : 0;
}

// PUT /api/processos/auxiliares/status/:id
//  - NOME: só renomeia status que NÃO está em uso (processo ativo ou etiqueta do escritório) e que não repete outro.
//  - "Encerra o processo": pode ser alterado a qualquer momento (é a configuração da regra de
//    estatísticas do escritório). Sem nenhuma mudança real, nada é gravado.
async function atualizarStatusProc(req, res) {
  let conn;
  try {
    const { id } = req.params;
    const nomeLido = texto(req.body.nome, { rotulo: 'Nome', max: 100, obrigatorio: true });
    if (nomeLido.erro) return erro(res, nomeLido.erro);
    const nome = nomeLido.valor;
    const encerraEnviado = _paraFlag(req.body.encerra_processo);

    const [atual] = await pool.execute('SELECT nome, encerra_processo FROM tblstatusproc WHERE id = ? AND ativo = 1', [id]);
    if (!atual.length) return naoEncontrado(res, 'Registro não encontrado');

    const mudouNome = atual[0].nome !== nome;
    // "Acordo" é status do sistema: nome e "encerra o processo" ficam como estão (nada é gravado)
    if (ehStatusAcordo(atual[0].nome) && (mudouNome || (encerraEnviado ?? 0) !== 0)) return erro(res, MENSAGEM_STATUS_ACORDO);
    const encerraFinal = ehStatusAcordo(nome) ? 0 : (encerraEnviado ?? (atual[0].encerra_processo ? 1 : 0));
    const mudouFlag = encerraFinal !== (atual[0].encerra_processo ? 1 : 0);
    if (!mudouNome && !mudouFlag) return sucesso(res, { id: parseInt(id), nome, encerra_processo: encerraFinal }, 'Atualizado com sucesso');

    if (mudouNome) {
      const uso = await _usoDoStatus(id);
      if (uso.processos || uso.etiquetas) return erro(res, _mensagemUsoStatus('renomear', uso));
      if (await _nomeJaExiste(pool, 'tblstatusproc', nome, id)) return erro(res, _mensagemNomeRepetido('tblstatusproc'));
    }

    conn = await pool.getConnection();
    await conn.beginTransaction();
    await conn.execute(
      'UPDATE tblstatusproc SET nome = ?, encerra_processo = ?, alterado_por = ?, alterado_em = NOW() WHERE id = ? AND ativo = 1',
      [nome, encerraFinal, req.usuario.id, id]
    );
    await auditoria.registrar(
      req.usuario.id, 'tblstatusproc', 'alterar', id,
      { nome: atual[0].nome, encerra_processo: atual[0].encerra_processo ? 1 : 0 },
      { nome, encerra_processo: encerraFinal }, conn
    );
    await conn.commit();
    return sucesso(res, { id: parseInt(id), nome, encerra_processo: encerraFinal }, 'Atualizado com sucesso');
  } catch (err) {
    if (conn) await conn.rollback();
    return erroInterno(res, err);
  } finally { if (conn) conn.release(); }
}

// DELETE /api/processos/auxiliares/status/:id — bloqueia se houver processo ativo OU etiqueta ligada
async function excluirStatusProc(req, res) {
  try {
    const [alvo] = await pool.execute('SELECT nome FROM tblstatusproc WHERE id = ? AND ativo = 1', [req.params.id]);
    if (alvo.length && ehStatusAcordo(alvo[0].nome)) return erro(res, MENSAGEM_STATUS_ACORDO);
    const uso = await _usoDoStatus(req.params.id);
    if (uso.processos || uso.etiquetas) return erro(res, _mensagemUsoStatus('excluir', uso));
    return _excluirAuxSimples(req, res, 'tblstatusproc', 'status_id');
  } catch (err) { return erroInterno(res, err); }
}
async function atualizarInstancia(req, res)  { return _atualizarAuxSimples(req, res, 'tblinstanciaproc', 100); }
async function excluirInstancia(req, res)    { return _excluirAuxSimples(req, res, 'tblinstanciaproc', 'instancia_id'); }

async function atualizarAssuntoProc(req, res) {
  const { id } = req.params;
  const nomeLido = texto(req.body.nome, { rotulo: 'Nome', max: 150, obrigatorio: true });
  if (nomeLido.erro) return erro(res, nomeLido.erro);
  const nome = nomeLido.valor;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // O nome é único no banco, inclusive entre os excluídos: explica quando o nome é de um assunto já excluído.
    const [igual] = await conn.execute('SELECT id, ativo FROM tblassuntoproc WHERE nome = ? AND id <> ? LIMIT 1', [nome, id]);
    if (igual.length) {
      await conn.rollback();
      return erro(res, igual[0].ativo
        ? 'Já existe um assunto cadastrado com este nome'
        : 'Já existe um assunto EXCLUÍDO com este nome. Cadastre-o de novo para reativá-lo, ou escolha outro nome.');
    }
    const [r] = await conn.execute(
      'UPDATE tblassuntoproc SET nome=?, alterado_por=?, alterado_em=NOW() WHERE id=? AND ativo=1',
      [nome, req.usuario.id, id]
    );
    if (!r.affectedRows) { await conn.rollback(); return naoEncontrado(res, 'Assunto não encontrado'); }
    await conn.commit();
    return sucesso(res, { id: parseInt(id), nome }, 'Assunto atualizado');
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') return erro(res, 'Já existe um assunto cadastrado com este nome');
    return erroInterno(res, err);
  } finally { conn.release(); }
}

async function excluirAssuntoProc(req, res) {
  const { id } = req.params;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [uso] = await conn.execute(
      'SELECT COUNT(*) AS total FROM processo_assunto WHERE assunto_id=?',
      [id]
    );
    if (uso[0].total > 0) {
      await conn.rollback();
      return erro(res, `Não é possível excluir — este assunto está vinculado a ${uso[0].total} processo(s)`);
    }

    const [r] = await conn.execute(
      'UPDATE tblassuntoproc SET ativo=0, alterado_por=?, alterado_em=NOW() WHERE id=? AND ativo=1',
      [req.usuario.id, id]
    );
    if (!r.affectedRows) { await conn.rollback(); return naoEncontrado(res, 'Assunto não encontrado'); }
    await auditoria.registrar(req.usuario.id, 'tblassuntoproc', 'excluir', id, null, null, conn);
    await conn.commit();
    return sucesso(res, null, 'Assunto excluído com sucesso');
  } catch (err) {
    await conn.rollback();
    return erroInterno(res, err);
  } finally {
    conn.release();
  }
}

// GET /api/processos/:id/basico — MESMO formato de buscarProcessosPorNumero, mas pelo ID exato.
// Usado quando o processo já é CONHECIDO (ex.: publicação já vinculada a um processo_id) —
// evita repetir a busca por texto e arriscar casar com o processo errado (ver auditoria de
// 02/09, item 7: a busca textual aceitava o único resultado mesmo sem o número bater).
async function buscarProcessoPorId(req, res) {
  try {
    const { id } = req.params;
    const [rows] = await pool.execute(
      `SELECT p.id, p.numProc, p.NomeTituloProc, p.vara_id, p.apenso_de_id, pa.numPasta
       FROM tblproc p
       JOIN tblpasta pa ON pa.id = p.pasta_id
       WHERE p.id = ? AND p.ativo = 1`,
      [id]
    );
    if (!rows.length) return naoEncontrado(res, 'Processo não encontrado');
    return sucesso(res, rows[0]);
  } catch (err) {
    return erroInterno(res, err);
  }
}

// GET /api/processos/buscar?q=termo — Busca processos por numProc ou NomeTituloProc
// Retorna lista de processos com numPasta para autocomplete
async function buscarProcessosPorNumero(req, res) {
  try {
    const { q } = req.query;
    if (!q || q.length < 2) return sucesso(res, []);

    const termo = `%${escaparLike(q)}%`;
    const [rows] = await pool.execute(
      `SELECT p.id, p.numProc, p.NomeTituloProc, p.vara_id, p.apenso_de_id, pa.numPasta
       FROM tblproc p
       JOIN tblpasta pa ON pa.id = p.pasta_id
       WHERE p.ativo = 1
         AND (p.numProc LIKE ? OR p.NomeTituloProc LIKE ?)
       ORDER BY p.numProc
       LIMIT 10`,
      [termo, termo]
    );
    return sucesso(res, rows);
  } catch (err) {
    return erroInterno(res, err);
  }
}

// ============================================================
// PROCESSOS PARADOS (risco de prescrição)
// "Última ação" = a data mais recente entre QUALQUER módulo ligado ao processo
// (Andamento, Prazos, Tarefas, Audiências, Perícias, Financeiro/acordos). Uma
// simples consulta NÃO conta, pois não gera registro em nenhuma dessas tabelas.
// Se o processo nunca teve ação, cai para a data de cadastro do próprio processo.
//
// Performance: cada módulo entra com um MAX agrupado por processo_id (subconsulta
// única, não correlacionada), usando os índices `processo_id` que já existem em
// todas essas tabelas. Fragmento reutilizado pelo Dashboard (contagem) e pelo
// Relatório (lista) — sem duplicar a lógica.
// ============================================================
const JOIN_ULTIMA_ACAO = `
  LEFT JOIN (
    SELECT processo_id, MAX(dt) AS ultima FROM (
      -- Andamento: a data REAL do movimento (coluna 'data'), não quando foi digitado
      -- no sistema. Importar hoje um andamento antigo NÃO "reanima" o processo.
      SELECT processo_id, \`data\` AS dt FROM andamento_processual
      UNION ALL
      -- O dia do último movimento do DataJud fica guardado no processo e SOBREVIVE à limpeza dos 6 meses (que apaga os andamentos antigos)
      SELECT id, datajud_ultima_movimentacao FROM tblproc WHERE datajud_ultima_movimentacao IS NOT NULL
      UNION ALL
      SELECT processo_id, GREATEST(criado_em, COALESCE(status_alterado_em, criado_em), COALESCE(concluido_em, criado_em)) FROM prazos_processo
      UNION ALL
      SELECT processo_id, GREATEST(criado_em, COALESCE(concluida_em, criado_em)) FROM tarefas WHERE processo_id IS NOT NULL
      UNION ALL
      SELECT processo_id, GREATEST(criado_em, COALESCE(alterado_em, criado_em)) FROM audiencia
      UNION ALL
      SELECT processo_id, GREATEST(criado_em, COALESCE(alterado_em, criado_em)) FROM pericia
      UNION ALL
      SELECT processo_id, GREATEST(criado_em, COALESCE(alterado_em, criado_em)) FROM acordo
      UNION ALL
      -- Lançamentos na conta corrente do processo (recebimentos, repasses, lançamentos manuais)
      SELECT processo_id, \`data\` FROM conta_corrente WHERE processo_id IS NOT NULL
    ) acoes
    GROUP BY processo_id
  ) ult ON ult.processo_id = pr.id`;

// Processo ativo cujo STATUS está marcado como "encerra o processo" (tblstatusproc.encerra_processo = 1;
// ex.: Arquivado) NÃO entra nas estatísticas de processos parados (cartão, quadro do Dashboard e
// relatório). Cada escritório escolhe, no cadastro de status, quais status encerram o processo —
// o nome não importa. Processo sem status continua contando.
// Regra em UM lugar só: quem monta a lista de "parados" concatena este fragmento (alias `pr`).
const FILTRO_NAO_ENCERRADO = `
  AND NOT EXISTS (SELECT 1 FROM tblstatusproc sp_enc
                   WHERE sp_enc.id = pr.status_id AND sp_enc.encerra_processo = 1)`;

// Contagem usada no cartão do Dashboard. Usa o limite configurado (padrão 365).
// Blindado: se por acaso a coluna `dias_processo_parado` ainda não existir (SQL não
// rodado), NÃO derruba o Dashboard — apenas devolve 0. O cartão volta ao normal
// assim que o ALTER for aplicado.
async function contarProcessosParados() {
  try {
    const [r] = await pool.execute(
      `SELECT COUNT(*) AS total
         FROM tblproc pr
         ${JOIN_ULTIMA_ACAO}
        WHERE pr.ativo = 1
          ${FILTRO_NAO_ENCERRADO}
          AND DATEDIFF(CURDATE(), DATE(COALESCE(ult.ultima, pr.criado_em)))
              >= (SELECT COALESCE(dias_processo_parado, 365) FROM configuracoes_escritorio LIMIT 1)`
    );
    return r[0]?.total || 0;
  } catch (err) {
    return 0;
  }
}

// GET /api/processos/parados?dias=NNN — Relatório de processos parados.
// Sem ?dias, usa o valor configurado (padrão 365).
async function listarProcessosParados(req, res) {
  try {
    let dias = parseInt(req.query.dias, 10);
    if (!Number.isFinite(dias) || dias < 0) {
      const [cfg] = await pool.execute(
        'SELECT COALESCE(dias_processo_parado, 365) AS d FROM configuracoes_escritorio LIMIT 1'
      );
      dias = cfg[0]?.d ?? 365;
    }
    const [rows] = await pool.execute(
      `SELECT pr.id AS processo_id, pr.numProc AS numero, pr.NomeTituloProc AS pasta_titulo,
              pa.id AS pasta_id, ${pastaFormatadaSql('pa')} AS pasta_numero_fmt,
              DATE(COALESCE(ult.ultima, pr.criado_em)) AS ultima_acao,
              DATEDIFF(CURDATE(), DATE(COALESCE(ult.ultima, pr.criado_em))) AS dias_parado
         FROM tblproc pr
         JOIN tblpasta pa ON pr.pasta_id = pa.id
         ${JOIN_ULTIMA_ACAO}
        WHERE pr.ativo = 1
          ${FILTRO_NAO_ENCERRADO}
          AND DATEDIFF(CURDATE(), DATE(COALESCE(ult.ultima, pr.criado_em))) >= ?
        ORDER BY dias_parado DESC`,
      [dias]
    );
    return sucesso(res, { dias, processos: rows });
  } catch (err) {
    return erroInterno(res, err);
  }
}

module.exports = {
  apensoPorNumero,
  buscarProcessosPorNumero,
  buscarProcessoPorId,
  sugerirNumeroPasta,
  listarPastas,
  renumerarPasta,
  buscarPasta,
  checarPasta,
  criarProcesso,
  atualizarProcesso,
  excluirProcesso,
  historicoProcesso,
  buscarAuxiliares,
  // Fórum
  criarForum,
  atualizarForum: comIdNumerico(atualizarForum, 'Fórum não encontrado'),
  excluirForum: comIdNumerico(excluirForum, 'Fórum não encontrado'),
  // Vara
  criarVara,
  atualizarVara: comIdNumerico(atualizarVara, 'Vara não encontrada'),
  excluirVara: comIdNumerico(excluirVara, 'Vara não encontrada'),
  detalheVara: comIdNumerico(detalheVara, 'Vara não encontrada'),
  // Tipo
  criarTipo,
  atualizarTipo: comIdNumerico(atualizarTipo, 'Registro não encontrado'),
  excluirTipo: comIdNumerico(excluirTipo, 'Registro não encontrado'),
  // Status
  criarStatusProc,
  atualizarStatusProc: comIdNumerico(atualizarStatusProc, 'Registro não encontrado'),
  excluirStatusProc: comIdNumerico(excluirStatusProc, 'Registro não encontrado'),
  // Instância
  criarInstancia,
  atualizarInstancia: comIdNumerico(atualizarInstancia, 'Registro não encontrado'),
  excluirInstancia: comIdNumerico(excluirInstancia, 'Registro não encontrado'),
  // Assunto
  criarAssuntoProc,
  atualizarAssuntoProc: comIdNumerico(atualizarAssuntoProc, 'Assunto não encontrado'),
  excluirAssuntoProc: comIdNumerico(excluirAssuntoProc, 'Assunto não encontrado'),
  // Processos parados (risco de prescrição)
  contarProcessosParados, listarProcessosParados,
  // Fragmento SQL da "última ação" — o Dashboard reusa no quadro
  // "Processos sem movimentação" para não duplicar a regra.
  JOIN_ULTIMA_ACAO, FILTRO_NAO_ENCERRADO,
};
