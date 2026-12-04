-- IMPORTANTE — NÃO APAGAR. Script de atualização do banco: RÉUS DO ACORDO (04/12/2026, pedido do usuário).
-- PARA QUE SERVE: quando o processo tem mais de um réu, às vezes o acordo/alvará/recebimento avulso é só com
--   alguns deles (os que saem do processo), enquanto os outros continuam normalmente. Até aqui não dava pra
--   registrar isso — o acordo só se ligava ao processo inteiro. Este script cria a tabela onde os réus marcados
--   em cada acordo ficam guardados. É só informativo: não trava nada, nem muda nenhum acordo que já existe.
-- QUEM RODA E QUANDO: o usuário, no HeidiSQL, em cada banco (local primeiro; Erick e Antônio só quando ele decidir
--   — este script NÃO depende de nenhuma versão numerada do banco, pode rodar em qualquer banco que já tenha a
--   tabela acordo). Pode rodar quantas vezes quiser: só cria a tabela se ainda não existir.
-- O QUE FAZ: cria a tabela `acordo_reu` (acordo_id, tipo_pessoa, pessoa_id), com chave estrangeira para `acordo`
--   (ON DELETE CASCADE — some junto se o acordo for excluído). Não apaga nem altera nenhum dado existente.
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

SET @tem_tabela := IF(@ok = 1, (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'acordo_reu'), 0);

SET @sql := IF(@ok = 1 AND @tem_tabela = 0,
 'CREATE TABLE `acordo_reu` (
    `id` int NOT NULL AUTO_INCREMENT,
    `acordo_id` int NOT NULL,
    `tipo_pessoa` varchar(10) NOT NULL COMMENT ''fisica | juridica'',
    `pessoa_id` int NOT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_acordo_reu` (`acordo_id`,`tipo_pessoa`,`pessoa_id`),
    CONSTRAINT `fk_acordo_reu_acordo` FOREIGN KEY (`acordo_id`) REFERENCES `acordo` (`id`) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT=''Quais reus do processo fazem parte de cada acordo/alvara/avulso (so informativo).'';',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT
  IF(@ok = 0, @motivo,
     CONCAT('PRONTO — tabela acordo_reu: ', IF(@tem_tabela = 1, 'já existia', 'criada'), '.')) AS resultado;
