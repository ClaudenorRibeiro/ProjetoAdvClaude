-- IMPORTANTE — NÃO APAGAR. Script de atualização do banco: CANCELAMENTO DE NOTA FISCAL (NFS-e) — 22/12/2026, pedido do usuário.
-- PARA QUE SERVE: acrescenta em `nota_fiscal` as colunas para guardar o cancelamento oficial de uma nota já
--   emitida (motivo, texto do motivo, quando e quem cancelou, e o XML de resposta do governo ao pedido de
--   cancelamento). Não mexe em nenhuma nota já existente — todas continuam com essas colunas vazias até alguém
--   cancelar uma.
-- QUEM RODA E QUANDO: o usuário, no HeidiSQL, em cada banco (local primeiro; Erick e Antônio só quando ele
--   decidir). Pode rodar quantas vezes quiser: só cria as colunas que ainda não existem.
-- COMO USAR (nesta ordem):
--   1) Fazer o backup do banco (HeidiSQL: Exportar banco como SQL) e conferir que o arquivo não está com 0 KB.
--   2) HeidiSQL: clicar no BANCO DO SISTEMA na lista da esquerda (sistema_advocacia / erick_adv) e abrir este arquivo.
--   3) Executar TUDO com F9.
--   4) Ler a única linha de resultado: deve dizer "PRONTO ...". Se disser "ABORTADO", me envie a linha.
-- ============================================================================================================
SET NAMES utf8mb4;
SET SQL_SAFE_UPDATES = 0;
SET @db := DATABASE();

SET @n_chave := (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'nota_fiscal');
SET @mysql_num := CAST(SUBSTRING_INDEX(VERSION(), '.', 1) AS UNSIGNED) * 10000
                + CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(VERSION(), '.', 2), '.', -1) AS UNSIGNED) * 100
                + CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(VERSION(), '.', 3), '.', -1) AS UNSIGNED);
SET @ok := IF(@db IS NOT NULL AND @n_chave = 1 AND @mysql_num >= 80016 AND VERSION() NOT LIKE '%MariaDB%', 1, 0);
SET @motivo := IF(@ok = 1, 'OK',
                  IF(@db IS NULL, 'ABORTADO: nenhum banco esta selecionado. Clique no banco do sistema na lista da esquerda e rode de novo. Nada foi alterado.',
                  IF(@n_chave <> 1, 'ABORTADO: este banco NAO parece ser o do sistema (falta a tabela nota_fiscal — rode primeiro sql_nota_fiscal_para_heidi.sql). Nada foi alterado.',
                     'ABORTADO: o MySQL deste servidor e antigo demais (precisa ser 8.0.16 ou mais novo). Nada foi alterado - avise o suporte.')));

SET @tem_cod_motivo := IF(@ok = 1, (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'nota_fiscal' AND COLUMN_NAME = 'cod_motivo_cancelamento'), 0);
SET @tem_motivo := IF(@ok = 1, (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'nota_fiscal' AND COLUMN_NAME = 'motivo_cancelamento'), 0);
SET @tem_cancelado_em := IF(@ok = 1, (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'nota_fiscal' AND COLUMN_NAME = 'cancelado_em'), 0);
SET @tem_cancelado_por := IF(@ok = 1, (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'nota_fiscal' AND COLUMN_NAME = 'cancelado_por'), 0);
SET @tem_xml_evento := IF(@ok = 1, (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'nota_fiscal' AND COLUMN_NAME = 'xml_evento_cancelamento'), 0);

SET @sql := IF(@ok = 1 AND @tem_cod_motivo = 0,
 'ALTER TABLE `nota_fiscal` ADD COLUMN `cod_motivo_cancelamento` tinyint DEFAULT NULL COMMENT ''1=Erro na Emissao 2=Servico nao Prestado 9=Outros (dominio oficial do evento de cancelamento NFS-e)'' AFTER `mensagem_erro`;',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(@ok = 1 AND @tem_motivo = 0,
 'ALTER TABLE `nota_fiscal` ADD COLUMN `motivo_cancelamento` varchar(255) DEFAULT NULL COMMENT ''Texto explicando o motivo do cancelamento (15 a 255 caracteres, exigido pelo governo)'' AFTER `cod_motivo_cancelamento`;',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(@ok = 1 AND @tem_cancelado_em = 0,
 'ALTER TABLE `nota_fiscal` ADD COLUMN `cancelado_em` datetime DEFAULT NULL AFTER `motivo_cancelamento`;',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(@ok = 1 AND @tem_cancelado_por = 0,
 'ALTER TABLE `nota_fiscal` ADD COLUMN `cancelado_por` int DEFAULT NULL AFTER `cancelado_em`;',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(@ok = 1 AND @tem_xml_evento = 0,
 'ALTER TABLE `nota_fiscal` ADD COLUMN `xml_evento_cancelamento` longtext COMMENT ''Resposta do governo ao pedido de cancelamento (evento de NFS-e), para download/auditoria'' AFTER `cancelado_por`;',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT
  IF(@ok = 0, @motivo,
     CONCAT('PRONTO — colunas de cancelamento em nota_fiscal: cod_motivo_cancelamento ', IF(@tem_cod_motivo = 1, 'já existia', 'criada'),
            '; motivo_cancelamento ', IF(@tem_motivo = 1, 'já existia', 'criada'),
            '; cancelado_em ', IF(@tem_cancelado_em = 1, 'já existia', 'criada'),
            '; cancelado_por ', IF(@tem_cancelado_por = 1, 'já existia', 'criada'),
            '; xml_evento_cancelamento ', IF(@tem_xml_evento = 1, 'já existia', 'criada'), '.')) AS resultado;
