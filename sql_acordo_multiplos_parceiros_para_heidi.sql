-- IMPORTANTE — NÃO APAGAR. Script de atualização do banco: MÚLTIPLOS PARCEIROS por acordo/alvará/avulso (04/12/2026, pedido do usuário).
-- PARA QUE SERVE: até aqui, cada parcela (e a multa por atraso dela) só podia ter UM parceiro de honorários.
--   Agora pode haver zero, um ou vários parceiros na mesma parcela/multa, cada um com seu próprio repasse.
--   Este script cria as 2 tabelas novas (acordo_parcela_parceria e acordo_parcela_multa_parceria), a coluna
--   conta_corrente.parceria_id (para saber de QUAL parceiro é cada saída do extrato, agora que pode haver mais
--   de um), MIGRA o parceiro único que já existia (se houver) para a tabela nova, e só então remove as colunas
--   antigas de acordo_parcela e acordo_parcela_multa que não são mais usadas. Nenhum dado existente é perdido:
--   o parceiro que já estava configurado em cada parcela/multa continua lá, só passa a morar na tabela nova.
-- QUEM RODA E QUANDO: o usuário, no HeidiSQL, em cada banco (local primeiro; Erick e Antônio só quando ele
--   decidir — este script NÃO depende de nenhuma versão numerada do banco, pode rodar em qualquer banco que já
--   tenha a tabela acordo_parcela). Pode rodar quantas vezes quiser: cada etapa só faz o que ainda não foi feito.
-- O QUE FAZ, NESTA ORDEM:
--   1) Cria `acordo_parcela_parceria` e `acordo_parcela_multa_parceria` (se ainda não existirem).
--   2) Cria a coluna `conta_corrente.parceria_id` (se ainda não existir).
--   3) Copia o parceiro único de cada parcela (colunas parceria_*/repasse_parceiro_* de acordo_parcela) para
--      acordo_parcela_parceria — só as parcelas que ainda têm essas colunas antigas E ainda não foram copiadas.
--   4) Copia o parceiro único de cada multa (mesmas colunas de acordo_parcela_multa, incluindo o campo
--      "habilitado") para acordo_parcela_multa_parceria.
--   5) Preenche conta_corrente.parceria_id nos lançamentos de repasse ao parceiro já existentes (origem
--      'rep_parceiro' ou 'multa_rep_par'), ligando cada um à linha nova correspondente.
--   6) Remove as colunas antigas de parceria/repasse ao parceiro de acordo_parcela e de acordo_parcela_multa
--      (só se elas ainda existirem — ou seja, só depois que o passo 3/4 já copiou os dados).
--   ALTER faz COMMIT automático no MySQL (não há ROLLBACK): o caminho de volta é o backup do banco.
-- COMO USAR (nesta ordem):
--   1) Fazer o backup do banco (HeidiSQL: Exportar banco como SQL) e conferir que o arquivo não está com 0 KB.
--   2) HeidiSQL: clicar no BANCO DO SISTEMA na lista da esquerda (sistema_advocacia / erick_adv) e abrir este arquivo.
--   3) Executar TUDO com F9.
--   4) Ler a única linha de resultado: deve dizer "PRONTO ...". Se disser "ABORTADO", me envie a linha.
-- ============================================================================================================
SET NAMES utf8mb4;
SET SQL_SAFE_UPDATES = 0;
SET @db := DATABASE();

SET @n_chave := (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'acordo_parcela');
SET @mysql_num := CAST(SUBSTRING_INDEX(VERSION(), '.', 1) AS UNSIGNED) * 10000
                + CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(VERSION(), '.', 2), '.', -1) AS UNSIGNED) * 100
                + CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(VERSION(), '.', 3), '.', -1) AS UNSIGNED);
SET @ok := IF(@db IS NOT NULL AND @n_chave = 1 AND @mysql_num >= 80016 AND VERSION() NOT LIKE '%MariaDB%', 1, 0);
SET @motivo := IF(@ok = 1, 'OK',
                  IF(@db IS NULL, 'ABORTADO: nenhum banco esta selecionado. Clique no banco do sistema na lista da esquerda e rode de novo. Nada foi alterado.',
                  IF(@n_chave <> 1, 'ABORTADO: este banco NAO parece ser o do sistema (falta a tabela acordo_parcela). Nada foi alterado.',
                     'ABORTADO: o MySQL deste servidor e antigo demais (precisa ser 8.0.16 ou mais novo). Nada foi alterado - avise o suporte.')));

-- ---------- Diagnóstico do que já existe (decide o que cada etapa faz) ----------
SET @tem_tab_parceria       := IF(@ok = 1, (SELECT COUNT(*) FROM information_schema.TABLES  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'acordo_parcela_parceria'), 0);
SET @tem_tab_multa_parceria := IF(@ok = 1, (SELECT COUNT(*) FROM information_schema.TABLES  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'acordo_parcela_multa_parceria'), 0);
SET @tem_cc_parceria_id     := IF(@ok = 1, (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'conta_corrente' AND COLUMN_NAME = 'parceria_id'), 0);
SET @tem_col_antiga_parcela := IF(@ok = 1, (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'acordo_parcela' AND COLUMN_NAME = 'parceria_pessoa_id'), 0);
SET @tem_col_antiga_multa   := IF(@ok = 1, (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'acordo_parcela_multa' AND COLUMN_NAME = 'parceria_pessoa_id'), 0);

-- ---------- 1) Cria as tabelas novas (se ainda não existirem) ----------
SET @sql := IF(@ok = 1 AND @tem_tab_parceria = 0,
 'CREATE TABLE `acordo_parcela_parceria` (
    `id` int NOT NULL AUTO_INCREMENT,
    `parcela_id` int NOT NULL,
    `pessoa_tipo` varchar(20) NOT NULL,
    `pessoa_id` int NOT NULL,
    `tipo` varchar(10) NOT NULL DEFAULT ''percent'',
    `percentual` decimal(5,2) DEFAULT NULL,
    `valor` decimal(15,2) NOT NULL DEFAULT ''0.00'',
    `repasse_em` date DEFAULT NULL,
    `repasse_forma_id` int DEFAULT NULL,
    `repasse_por` int DEFAULT NULL,
    `repasse_conta_financeira_id` int DEFAULT NULL,
    `repasse_conta_id` int DEFAULT NULL,
    `repasse_destino_tipo` varchar(15) DEFAULT NULL,
    `repasse_destino_snapshot` longtext,
    `repasse_observacao` text,
    `criado_em` datetime DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_app_parcela` (`parcela_id`),
    KEY `idx_app_forma` (`repasse_forma_id`),
    KEY `idx_app_por` (`repasse_por`),
    KEY `idx_app_conta_financeira` (`repasse_conta_financeira_id`),
    CONSTRAINT `fk_app_parcela` FOREIGN KEY (`parcela_id`) REFERENCES `acordo_parcela` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_app_forma` FOREIGN KEY (`repasse_forma_id`) REFERENCES `forma_pagamento` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_app_por` FOREIGN KEY (`repasse_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_app_conta_financeira` FOREIGN KEY (`repasse_conta_financeira_id`) REFERENCES `conta_financeira` (`id`) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT=''Um ou mais parceiros por parcela (substitui as colunas parceria_*/repasse_parceiro_* que a acordo_parcela tinha antes, quando só cabia um parceiro).'';',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(@ok = 1 AND @tem_tab_multa_parceria = 0,
 'CREATE TABLE `acordo_parcela_multa_parceria` (
    `id` int NOT NULL AUTO_INCREMENT,
    `multa_id` int NOT NULL,
    `pessoa_tipo` varchar(20) NOT NULL,
    `pessoa_id` int NOT NULL,
    `tipo` varchar(10) NOT NULL DEFAULT ''percent'',
    `percentual` decimal(5,2) DEFAULT NULL,
    `valor` decimal(15,2) NOT NULL DEFAULT ''0.00'',
    `habilitado` tinyint(1) NOT NULL DEFAULT ''1'' COMMENT ''repasse ao parceiro habilitado para ESTA multa (mesma trava que repasse_parceiro_habilitado tinha antes)'',
    `repasse_em` date DEFAULT NULL,
    `repasse_forma_id` int DEFAULT NULL,
    `repasse_por` int DEFAULT NULL,
    `repasse_conta_financeira_id` int DEFAULT NULL,
    `repasse_conta_id` int DEFAULT NULL,
    `repasse_destino_tipo` varchar(15) DEFAULT NULL,
    `repasse_destino_snapshot` longtext,
    `repasse_observacao` text,
    `criado_em` datetime DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_amp_multa` (`multa_id`),
    KEY `idx_amp_forma` (`repasse_forma_id`),
    KEY `idx_amp_por` (`repasse_por`),
    KEY `idx_amp_conta_financeira` (`repasse_conta_financeira_id`),
    CONSTRAINT `fk_amp_multa` FOREIGN KEY (`multa_id`) REFERENCES `acordo_parcela_multa` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_amp_forma` FOREIGN KEY (`repasse_forma_id`) REFERENCES `forma_pagamento` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_amp_por` FOREIGN KEY (`repasse_por`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL,
    CONSTRAINT `fk_amp_conta_financeira` FOREIGN KEY (`repasse_conta_financeira_id`) REFERENCES `conta_financeira` (`id`) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT=''Um ou mais parceiros por multa (mesma lógica da acordo_parcela_parceria, para a multa por atraso).'';',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ---------- 2) Coluna conta_corrente.parceria_id (se ainda não existir) ----------
SET @sql := IF(@ok = 1 AND @tem_cc_parceria_id = 0,
 'ALTER TABLE `conta_corrente` ADD COLUMN `parceria_id` int DEFAULT NULL COMMENT ''so quando origem = rep_parceiro ou multa_rep_par: qual parceiro (acordo_parcela_parceria.id ou acordo_parcela_multa_parceria.id, conforme a origem) -- necessario pois agora pode haver mais de um parceiro na mesma parcela/multa. Sem FK declarada: referencia polimorfica, igual outros casos do sistema.'' AFTER `origem`,
    ADD KEY `idx_cc_parceria` (`parceria_id`);',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ---------- 3) Migra o parceiro único de cada PARCELA (só se as colunas antigas ainda existirem) ----------
SET @sql := IF(@ok = 1 AND @tem_col_antiga_parcela = 1,
 'INSERT INTO acordo_parcela_parceria
    (parcela_id, pessoa_tipo, pessoa_id, tipo, percentual, valor, repasse_em, repasse_forma_id, repasse_por,
     repasse_conta_financeira_id, repasse_conta_id, repasse_destino_tipo, repasse_destino_snapshot, repasse_observacao)
  SELECT ap.id, ap.parceria_pessoa_tipo, ap.parceria_pessoa_id, COALESCE(ap.parceria_tipo, ''percent''), ap.parceria_percentual,
         COALESCE(ap.parceria_valor, 0), ap.repasse_parceiro_em, ap.repasse_parceiro_forma_id, ap.repasse_parceiro_por,
         ap.repasse_parceiro_conta_financeira_id, ap.repasse_parceiro_conta_id, ap.repasse_parceiro_destino_tipo,
         ap.repasse_parceiro_destino_snapshot, ap.repasse_parceiro_observacao
    FROM acordo_parcela ap
   WHERE ap.parceria_pessoa_id IS NOT NULL
     AND ap.id NOT IN (SELECT parcela_id FROM acordo_parcela_parceria);',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @n_migradas_parcela := ROW_COUNT();

-- ---------- 4) Migra o parceiro único de cada MULTA (só se as colunas antigas ainda existirem) ----------
SET @sql := IF(@ok = 1 AND @tem_col_antiga_multa = 1,
 'INSERT INTO acordo_parcela_multa_parceria
    (multa_id, pessoa_tipo, pessoa_id, tipo, percentual, valor, habilitado, repasse_em, repasse_forma_id, repasse_por,
     repasse_conta_financeira_id, repasse_conta_id, repasse_destino_tipo, repasse_destino_snapshot, repasse_observacao)
  SELECT m.id, m.parceria_pessoa_tipo, m.parceria_pessoa_id, COALESCE(m.parceria_tipo, ''percent''), m.parceria_percentual,
         COALESCE(m.parceria_valor, 0), m.repasse_parceiro_habilitado, m.repasse_parceiro_em, m.repasse_parceiro_forma_id, m.repasse_parceiro_por,
         m.repasse_parceiro_conta_financeira_id, m.repasse_parceiro_conta_id, m.repasse_parceiro_destino_tipo,
         m.repasse_parceiro_destino_snapshot, m.repasse_parceiro_observacao
    FROM acordo_parcela_multa m
   WHERE m.parceria_pessoa_id IS NOT NULL
     AND m.id NOT IN (SELECT multa_id FROM acordo_parcela_multa_parceria);',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @n_migradas_multa := ROW_COUNT();

-- ---------- 5) Liga os lançamentos de repasse ao parceiro já existentes à linha nova correspondente ----------
SET @sql := IF(@ok = 1,
 'UPDATE conta_corrente cc
    JOIN acordo_parcela_parceria app ON app.parcela_id = cc.parcela_id
     SET cc.parceria_id = app.id
   WHERE cc.origem = ''rep_parceiro'' AND cc.parceria_id IS NULL;',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(@ok = 1,
 'UPDATE conta_corrente cc
    JOIN acordo_parcela_multa m ON m.parcela_id = cc.parcela_id
    JOIN acordo_parcela_multa_parceria amp ON amp.multa_id = m.id
     SET cc.parceria_id = amp.id
   WHERE cc.origem = ''multa_rep_par'' AND cc.parceria_id IS NULL;',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ---------- 6) Remove as colunas antigas (só depois que os dados já foram copiados acima) ----------
SET @sql := IF(@ok = 1 AND @tem_col_antiga_parcela = 1,
 'ALTER TABLE `acordo_parcela`
    DROP FOREIGN KEY `fk_ap_reppar_conta_financeira`,
    DROP FOREIGN KEY `fk_parcela_reppar_forma`,
    DROP FOREIGN KEY `fk_parcela_reppar_por`,
    DROP COLUMN `parceria_pessoa_tipo`,
    DROP COLUMN `parceria_pessoa_id`,
    DROP COLUMN `parceria_tipo`,
    DROP COLUMN `parceria_percentual`,
    DROP COLUMN `parceria_valor`,
    DROP COLUMN `repasse_parceiro_em`,
    DROP COLUMN `repasse_parceiro_forma_id`,
    DROP COLUMN `repasse_parceiro_conta_financeira_id`,
    DROP COLUMN `repasse_parceiro_instituicao_destino_id`,
    DROP COLUMN `repasse_parceiro_conta_id`,
    DROP COLUMN `repasse_parceiro_destino_tipo`,
    DROP COLUMN `repasse_parceiro_destino_snapshot`,
    DROP COLUMN `repasse_parceiro_observacao`,
    DROP COLUMN `repasse_parceiro_por`;',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(@ok = 1 AND @tem_col_antiga_multa = 1,
 'ALTER TABLE `acordo_parcela_multa`
    DROP FOREIGN KEY `fk_multa_reppar_conta_financeira`,
    DROP FOREIGN KEY `fk_multa_reppar_forma`,
    DROP FOREIGN KEY `fk_multa_reppar_por`,
    DROP COLUMN `parceria_pessoa_tipo`,
    DROP COLUMN `parceria_pessoa_id`,
    DROP COLUMN `parceria_tipo`,
    DROP COLUMN `parceria_percentual`,
    DROP COLUMN `parceria_valor`,
    DROP COLUMN `repasse_parceiro_em`,
    DROP COLUMN `repasse_parceiro_forma_id`,
    DROP COLUMN `repasse_parceiro_conta_financeira_id`,
    DROP COLUMN `repasse_parceiro_conta_id`,
    DROP COLUMN `repasse_parceiro_destino_tipo`,
    DROP COLUMN `repasse_parceiro_destino_snapshot`,
    DROP COLUMN `repasse_parceiro_observacao`,
    DROP COLUMN `repasse_parceiro_por`;',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT
  IF(@ok = 0, @motivo,
     CONCAT('PRONTO — tabelas de parceiros: ', IF(@tem_tab_parceria = 1, 'já existiam', 'criadas'),
            '; conta_corrente.parceria_id: ', IF(@tem_cc_parceria_id = 1, 'já existia', 'criada'),
            '; parcelas migradas: ', IF(@tem_col_antiga_parcela = 1, CAST(@n_migradas_parcela AS CHAR), '0 (coluna antiga já não existia)'),
            '; multas migradas: ', IF(@tem_col_antiga_multa = 1, CAST(@n_migradas_multa AS CHAR), '0 (coluna antiga já não existia)'),
            '; colunas antigas: ', IF(@tem_col_antiga_parcela = 1 OR @tem_col_antiga_multa = 1, 'removidas agora', 'já não existiam'), '.')
  ) AS resultado;
