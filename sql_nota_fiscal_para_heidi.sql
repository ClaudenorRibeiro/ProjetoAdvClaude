-- IMPORTANTE — NÃO APAGAR. Script de atualização do banco: NOTA FISCAL (NFS-e) — 10/12/2026, pedido do usuário.
-- PARA QUE SERVE: cria a tabela `nota_fiscal`, onde fica cada nota fiscal eletrônica (NFS-e) emitida (ou em
--   tentativa) a partir de uma parcela, multa ou recebimento avulso do Financeiro. A configuração fiscal do
--   escritório (CNPJ, certificado, alíquota, etc.) usa a tabela `configuracoes_integracoes` que já existe
--   (módulo 'nfse') — não precisa de tabela nova para isso.
-- QUEM RODA E QUANDO: o usuário, no HeidiSQL, em cada banco (local primeiro; Erick e Antônio só quando ele
--   decidir). Pode rodar quantas vezes quiser: se a tabela já existir, não faz nada.
-- A FEATURE NASCE DESLIGADA: enquanto ninguém configurar e ativar a Nota Fiscal em Configurações, nada muda
--   em nenhuma tela do sistema.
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

-- ---------- Diagnóstico do que já existe ----------
SET @tem_tab_nota_fiscal := IF(@ok = 1, (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'nota_fiscal'), 0);

-- ---------- Cria a tabela `nota_fiscal` (se ainda não existir) ----------
SET @sql := IF(@ok = 1 AND @tem_tab_nota_fiscal = 0,
 'CREATE TABLE `nota_fiscal` (
    `id` int NOT NULL AUTO_INCREMENT,
    `origem_tipo` varchar(10) NOT NULL COMMENT ''parcela | multa -- acordo avulso e um tipo de acordo com 1 parcela, mesma tabela acordo_parcela'',
    `origem_id` int NOT NULL,
    `tomador_tipo` varchar(10) DEFAULT NULL COMMENT ''fisica | juridica'',
    `tomador_pessoa_id` int DEFAULT NULL,
    `valor` decimal(15,2) NOT NULL,
    `descricao` varchar(500) NOT NULL,
    `aliquota_simples_usada` decimal(5,2) DEFAULT NULL,
    `retencao_iss_usada` tinyint(1) DEFAULT NULL,
    `ambiente` varchar(12) NOT NULL DEFAULT ''homologacao'' COMMENT ''homologacao | producao'',
    `serie_dps` varchar(5) DEFAULT NULL,
    `numero_dps` bigint DEFAULT NULL,
    `numero_nfse` varchar(20) DEFAULT NULL,
    `chave_acesso` varchar(60) DEFAULT NULL,
    `xml_nfse` longtext COMMENT ''XML oficial retornado pelo governo após emitir, para download'',
    `status` varchar(25) NOT NULL DEFAULT ''pendente'' COMMENT ''pendente | enviando | emitida | erro | cancelamento_pendente | cancelada'',
    `mensagem_erro` text,
    `tentativas` int NOT NULL DEFAULT ''0'',
    `proxima_tentativa_em` datetime DEFAULT NULL,
    `usuario_id` int DEFAULT NULL,
    `criado_em` datetime DEFAULT CURRENT_TIMESTAMP,
    `atualizado_em` datetime DEFAULT NULL,
    PRIMARY KEY (`id`),
    KEY `idx_nota_fiscal_origem` (`origem_tipo`,`origem_id`),
    KEY `idx_nota_fiscal_status` (`status`,`proxima_tentativa_em`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT=''Notas fiscais (NFS-e) emitidas ou em tentativa, a partir de uma parcela/multa/avulso recebido.'';',
 'DO 0;');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT
  IF(@ok = 0, @motivo,
     CONCAT('PRONTO — tabela nota_fiscal: ', IF(@tem_tab_nota_fiscal = 1, 'já existia', 'criada'), '.')
  ) AS resultado;
