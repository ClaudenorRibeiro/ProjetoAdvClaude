-- TEMPORÁRIO — pode apagar depois de rodar (24/12/2026, pedido do usuário; ajustado no mesmo
-- dia porque a 1ª versão não achou a nota — ver linha "O QUE MUDOU" abaixo).
-- PARA QUE SERVE: corrige UMA nota fiscal específica (Nº NFS-e 9, cliente Claudenor de Lima
--   Ribeiro, R$ 1,00) que o GOVERNO JÁ CANCELOU DE VERDADE (confirmado pelo erro E0840 do
--   governo numa 2ª tentativa: "evento de Cancelamento de NFS-e já está vinculado à NFS-e"),
--   mas que ficou com status "emitida" aqui no sistema porque a gravação local falhou com
--   "Unknown column 'cod_motivo_cancelamento'" (a coluna só existia no código, ainda não no
--   banco — resolvido rodando sql_nota_fiscal_cancelamento_para_heidi.sql ANTES deste aqui).
-- O QUE MUDOU: a 1ª versão procurava pelo texto do erro "Unknown column..." na coluna
--   mensagem_erro — mas a 2ª tentativa de cancelar (que deu o erro do governo, E0840)
--   sobrescreveu essa coluna com a mensagem do governo. Esta versão não depende mais desse
--   texto: usa numero_nfse + valor + tomador (nome do cliente) pra achar a nota certa.
-- QUEM RODA E QUANDO: o usuário, no HeidiSQL, DEPOIS de já ter rodado
--   sql_nota_fiscal_cancelamento_para_heidi.sql no mesmo banco. Só no banco local (esta nota
--   é de teste, não existe em Erick/Antônio).
-- IMPORTANTE: não sabemos o XML de resposta que o governo mandou na 1ª tentativa (o sistema
--   não chegou a salvar), então a coluna `xml_evento_cancelamento` fica vazia mesmo depois
--   deste script — é só um registro informativo, sem efeito em nada do sistema.
-- COMO USAR (nesta ordem):
--   1) Rodar sql_nota_fiscal_cancelamento_para_heidi.sql primeiro, se ainda não rodou.
--   2) HeidiSQL: clicar no banco do sistema (sistema_advocacia) e abrir este arquivo.
--   3) Executar TUDO com F9.
--   4) Ler a única linha de resultado:
--      - "PRONTO — nota corrigida para cancelada." = certo, pode seguir.
--      - "NADA FEITO — encontrei 0 nota(s) com esses dados, confira a tela de Notas Fiscais
--        de novo e me avise." = não achou a nota (por segurança, nada foi alterado).
--      - "ABORTADO — encontrei mais de uma nota com esses dados, preciso conferir com você
--        antes." = tem mais de uma nota parecida; não mexi em nada, me avise.
-- ============================================================================================================
SET NAMES utf8mb4;
SET SQL_SAFE_UPDATES = 0;

SET @qtd := (
  SELECT COUNT(*) FROM nota_fiscal nf
  JOIN pessoas_fisicas pf ON nf.tomador_tipo = 'fisica' AND pf.id = nf.tomador_pessoa_id
   WHERE nf.numero_nfse = '9'
     AND nf.status = 'emitida'
     AND nf.ambiente = 'producao'
     AND nf.valor = 1.00
     AND pf.nome = 'Claudenor de Lima Ribeiro'
);

SET @sql := IF(@qtd = 1,
 'UPDATE nota_fiscal nf
  JOIN pessoas_fisicas pf ON nf.tomador_tipo = ''fisica'' AND pf.id = nf.tomador_pessoa_id
     SET nf.status = ''cancelada'',
         nf.cod_motivo_cancelamento = 9,
         nf.motivo_cancelamento = ''era uma nota fiscal apenas para teste do aplicativo'',
         nf.cancelado_em = NOW(),
         nf.cancelado_por = NULL,
         nf.mensagem_erro = NULL,
         nf.atualizado_em = NOW()
   WHERE nf.numero_nfse = ''9''
     AND nf.status = ''emitida''
     AND nf.ambiente = ''producao''
     AND nf.valor = 1.00
     AND pf.nome = ''Claudenor de Lima Ribeiro''',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT
  IF(@qtd = 1, 'PRONTO — nota corrigida para cancelada.',
     IF(@qtd = 0, 'NADA FEITO — encontrei 0 nota(s) com esses dados, confira a tela de Notas Fiscais de novo e me avise.',
        'ABORTADO — encontrei mais de uma nota com esses dados, preciso conferir com você antes.')) AS resultado;
