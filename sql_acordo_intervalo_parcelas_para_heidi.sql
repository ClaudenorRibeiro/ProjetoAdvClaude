-- IMPORTANTE — NÃO APAGAR. Script de atualização do banco: INTERVALO DAS PARCELAS do acordo/alvará/avulso (04/12/2026, pedido do usuário).
-- PARA QUE SERVE: até aqui, gerar as parcelas sempre somava 1 mês de calendário entre uma e outra, sem opção de
--   quinzenal ou semanal, e editar a data de uma parcela na mão não ajustava as seguintes. Este script só cria as
--   colunas onde o intervalo escolhido (mensal/quinzenal/semanal) e o dia da semana (quando semanal) ficam
--   guardados. É opcional por padrão: todo acordo já existente nasce como "mensal" — comportamento idêntico ao
--   que já existia antes deste script, ninguém é afetado sem querer.
-- QUEM RODA E QUANDO: o usuário, no HeidiSQL, em cada banco (local primeiro; Erick e Antônio só quando ele decidir
--   — este script NÃO depende de nenhuma versão numerada do banco, pode rodar em qualquer banco que já tenha a
--   tabela acordo). Pode rodar quantas vezes quiser: só cria as colunas que ainda não existem.
-- O QUE FAZ: acrescenta `intervalo_tipo` (varchar, padrão 'mensal') e `intervalo_dia_semana` (tinyint, pode ficar
--   vazio) em `acordo`. Não apaga nem altera nenhum dado existente. ALTER faz COMMIT automático no MySQL (não há
--   ROLLBACK): o caminho de volta é o backup do banco.
-- COMO USAR (nesta ordem):
--   1) Fazer o backup do banco (HeidiSQL: Exportar banco como SQL) e conferir que o arquivo não está com 0 KB.
--   2) HeidiSQL: clicar no BANCO DO SISTEMA na lista da esquerda (sistema_advocacia / erick_adv) e abrir este arquivo.
--   3) Executar TUDO com F9.
--   4) Ler a única linha de resultado: deve dizer "PRONTO ...". Se disser "ABORTADO", me envie a linha.
-- ============================================================================================================
SET NAMES utf8mb4;
SET SQL_SAFE_UPDATES = 0;
SET @db := DATABASE();

SET @n_chave := (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'acordo');
SET @mysql_num := CAST(SUBSTRING_INDEX(VERSION(), '.', 1) AS UNSIGNED) * 10000
                + CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(VERSION(), '.', 2), '.', -1) AS UNSIGNED) * 100
                + CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(VERSION(), '.', 3), '.', -1) AS UNSIGNED);
SET @ok := IF(@db IS NOT NULL AND @n_chave = 1 AND @mysql_num >= 80016 AND VERSION() NOT LIKE '%MariaDB%', 1, 0);
SET @motivo := IF(@ok = 1, 'OK',
                  IF(@db IS NULL, 'ABORTADO: nenhum banco esta selecionado. Clique no banco do sistema na lista da esquerda e rode de novo. Nada foi alterado.',
                  IF(@n_chave <> 1, 'ABORTADO: este banco NAO parece ser o do sistema (falta a tabela acordo). Nada foi alterado.',
                     'ABORTADO: o MySQL deste servidor e antigo demais (precisa ser 8.0.16 ou mais novo). Nada foi alterado - avise o suporte.')));

SET @tem_tipo := IF(@ok = 1, (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'acordo' AND COLUMN_NAME = 'intervalo_tipo'), 0);
SET @tem_dia := IF(@ok = 1, (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'acordo' AND COLUMN_NAME = 'intervalo_dia_semana'), 0);

SET @sql := IF(@ok = 1 AND @tem_tipo = 0,
 'ALTER TABLE `acordo` ADD COLUMN `intervalo_tipo` varchar(10) NOT NULL DEFAULT ''mensal'' COMMENT ''mensal | quinzenal | semanal -- usado ao gerar as parcelas e ao ajustar as proximas quando uma data e editada na mao'' AFTER `conta_financeira_id`;',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(@ok = 1 AND @tem_dia = 0,
 'ALTER TABLE `acordo` ADD COLUMN `intervalo_dia_semana` tinyint DEFAULT NULL COMMENT ''1=segunda ... 5=sexta; preenchido só quando intervalo_tipo=semanal'' AFTER `intervalo_tipo`;',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT
  IF(@ok = 0, @motivo,
     CONCAT('PRONTO — colunas de intervalo em acordo: intervalo_tipo ', IF(@tem_tipo = 1, 'já existia', 'criada'),
            '; intervalo_dia_semana ', IF(@tem_dia = 1, 'já existia', 'criada'), '.')) AS resultado;
