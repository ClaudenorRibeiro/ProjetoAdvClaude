-- IMPORTANTE — NÃO APAGAR. Script de atualização do banco: CONTA DE RECEBIMENTO do acordo/alvará/avulso (03/12/2026, pedido do usuário).
-- PARA QUE SERVE: o escritório tem várias contas bancárias (bancos diferentes). Até aqui, a conta usada para o réu pagar só era
--   escolhida DEPOIS, na hora de lançar o recebimento de cada parcela — não dava pra registrar de antemão, no cadastro do acordo/
--   alvará/recebimento avulso, qual conta o réu deve usar. Este script só cria a coluna onde essa conta fica guardada (é opcional:
--   quem não preencher continua funcionando exatamente como hoje).
-- QUEM RODA E QUANDO: o usuário, no HeidiSQL, em cada banco (local primeiro; Erick e Antônio só quando ele decidir — este script NÃO
--   depende de nenhuma versão numerada do banco, pode rodar em qualquer banco que já tenha as tabelas acordo e conta_financeira).
--   Pode rodar quantas vezes quiser: só cria a coluna que ainda não existe.
-- O QUE FAZ: acrescenta a coluna `conta_financeira_id` (INT, pode ficar vazia) em `acordo`, com chave estrangeira para
--   `conta_financeira` (RESTRICT — não deixa apagar uma conta do escritório que já esteja em uso num acordo). Não apaga nem altera
--   nenhum dado existente. ALTER faz COMMIT automático no MySQL (não há ROLLBACK): o caminho de volta é o backup do banco.
-- COMO USAR (nesta ordem):
--   1) Fazer o backup do banco (HeidiSQL: Exportar banco como SQL) e conferir que o arquivo não está com 0 KB.
--   2) HeidiSQL: clicar no BANCO DO SISTEMA na lista da esquerda (sistema_advocacia / erick_adv) e abrir este arquivo.
--   3) Executar TUDO com F9.
--   4) Ler a única linha de resultado: deve dizer "PRONTO ...". Se disser "ABORTADO", me envie a linha.
-- ============================================================================================================
SET NAMES utf8mb4;
SET SQL_SAFE_UPDATES = 0;
SET @db := DATABASE();

SET @n_chave := (SELECT COUNT(DISTINCT TABLE_NAME) FROM information_schema.TABLES
                  WHERE TABLE_SCHEMA = @db AND TABLE_NAME IN ('acordo', 'conta_financeira'));
SET @mysql_num := CAST(SUBSTRING_INDEX(VERSION(), '.', 1) AS UNSIGNED) * 10000
                + CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(VERSION(), '.', 2), '.', -1) AS UNSIGNED) * 100
                + CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(VERSION(), '.', 3), '.', -1) AS UNSIGNED);
SET @ok := IF(@db IS NOT NULL AND @n_chave = 2 AND @mysql_num >= 80016 AND VERSION() NOT LIKE '%MariaDB%', 1, 0);
SET @motivo := IF(@ok = 1, 'OK',
                  IF(@db IS NULL, 'ABORTADO: nenhum banco esta selecionado. Clique no banco do sistema na lista da esquerda e rode de novo. Nada foi alterado.',
                  IF(@n_chave <> 2, 'ABORTADO: este banco NAO parece ser o do sistema (faltam as tabelas acordo/conta_financeira). Nada foi alterado.',
                     'ABORTADO: o MySQL deste servidor e antigo demais (precisa ser 8.0.16 ou mais novo). Nada foi alterado - avise o suporte.')));

SET @tem_coluna := IF(@ok = 1, (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'acordo' AND COLUMN_NAME = 'conta_financeira_id'), 0);

SET @sql := IF(@ok = 1 AND @tem_coluna = 0,
 'ALTER TABLE `acordo`
    ADD COLUMN `conta_financeira_id` int DEFAULT NULL COMMENT ''conta do escritorio onde o reu deve pagar/depositar (informativo; pre-preenche a conta ao lancar o recebimento de cada parcela)'' AFTER `beneficiario_cliente_conta_id`,
    ADD KEY `idx_acordo_conta_financeira` (`conta_financeira_id`),
    ADD CONSTRAINT `fk_acordo_conta_financeira` FOREIGN KEY (`conta_financeira_id`) REFERENCES `conta_financeira` (`id`) ON DELETE RESTRICT;',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT
  IF(@ok = 0, @motivo,
     CONCAT('PRONTO — coluna conta_financeira_id em acordo: ', IF(@tem_coluna = 1, 'já existia', 'criada'), '.')) AS resultado;
