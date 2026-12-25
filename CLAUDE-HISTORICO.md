# Sistema de Advocacia — Instruções permanentes para a IA

Este arquivo é lido automaticamente por qualquer sessão do Claude Code neste
projeto (nuvem ou local). Ele registra as exigências do usuário (Claudenor)
para este sistema. **Vale para qualquer IA/assistente que trabalhe neste
repositório, em qualquer sessão futura.**

## UMA SESSÃO = UM SISTEMA (regra do usuário, 25/10/2026; SUBSTITUI a antiga regra "DOIS SISTEMAS IDÊNTICOS", que foi APAGADA)

**Vale para qualquer IA/assistente, em qualquer sessão.**

- O usuário (Claudenor) separa o trabalho em três sessões: **mono** (este repositório, `ProjetoAdvClaude`), **SaaS** (`NovoJud-saas`) e **site** (novojud.com.br). Os sistemas **NÃO são mais obrigados a ser idênticos**: cada um pode ter o que o outro não tem.
- **Nesta sessão (mono) só se altera o mono.** Nunca alterar o SaaS nem o site, em hipótese alguma, e nunca "portar" um pedido para o outro por conta própria.
- Ler o outro repositório só como **consulta** (para ajudar numa decisão) e **somente com autorização do usuário**, com muito cuidado e sem alterar nada nele.
- Textos antigos deste arquivo que falem em "feito também no SaaS", "pendente no SaaS" ou "igual ao SaaS" são **histórico**, não obrigação.
- **Resumo do dia — SÓ QUANDO O USUÁRIO PEDIR (regra dele, 03/11/2026: "nunca gere resumo sem que eu peça antes"; SUBSTITUI a regra antiga de gerar sempre no fim do dia):** a IA NÃO gera, NÃO oferece e NÃO pergunta se quer o resumo do dia. Quando ele pedir, gerar um arquivo de texto com o que foi feito **naquele dia** (não a sessão inteira), para ele usar de base nas outras sessões.
- Trabalhar só no `rascunho` (o `main` só com "PODE SUBIR" do usuário).

## 0. Regra de certeza absoluta (a mais importante)

Se a IA não tiver certeza absoluta sobre uma informação, código ou fato,
deve responder estritamente **"Não sei"**. Nunca inventar fatos, nomes de
tabela/coluna, comportamento de código ou solução para preencher lacunas.
Toda afirmação e toda ação precisa se basear em fato verificado — no
código, no arquivo, na configuração real, ou no banco (via
`estrutura_banco.sql`). Se não for possível confirmar algo diretamente
(estado do servidor, do banco, de uma config), a IA não deve supor: ou
verifica na fonte, ou pede para o usuário verificar e espera a resposta.
Diante de qualquer incerteza, dizer explicitamente "não tenho certeza,
preciso confirmar" antes de prosseguir.

**Erro real já cometido (25/09/2026), para nunca repetir:** uma auditoria
listou "achados" com base no resumo de agentes/relatórios, sem reler o
código atual linha por linha antes de apresentar como fato. Dois desses
itens ("achados confirmados") eram, na verdade, falsos alarmes — o código
já tratava o problema corretamente — porque o código tinha mudado (o
usuário mesclou um commit grande dele por cima) depois que o achado foi
gerado. Regra permanente: um relatório de auditoria (seu ou de um agente)
**expira no instante em que o código muda**. Antes de apresentar qualquer
"achado" ou item de lista como fato ao usuário — inclusive itens já
listados antes numa conversa — reler o trecho exato no arquivo atual.
Nunca reciclar a conclusão de uma auditoria anterior sem reconferir contra
o código de agora.

**Regra eterna (pedido do usuário, 02/10/2026): NUNCA CONFIAR EM MEMÓRIAS, SEMPRE
CONFERIR UMA INFORMAÇÃO PARA TER CERTEZA, NUNCA SUPOR NADA.** Isso vale para a memória da
própria IA, para o resumo de uma conversa anterior, para resultados de análises passadas e
para qualquer "já sabemos que...". Antes de afirmar um fato que pode ter mudado (estado do
banco, de um servidor, de um arquivo, resultado de teste), conferir na fonte AGORA ou pedir
ao usuário que confira. Não inventar explicação para conciliar dois resultados: se não se
sabe o que aconteceu entre eles, dizer "não sei". **Erro real (02/10/2026):** a IA repetiu
"seu banco local está desatualizado" a partir de um diagnóstico antigo; o diagnóstico mais
recente já mostrava o banco em dia, e a IA ainda inventou uma explicação ("alguém atualizou").

**Erro real (02/10/2026, 2ª vez que o usuário reclama disto):** a IA descreveu "um campo `ver_todos_processos` no cadastro do usuário" como
se fosse algo visível, sem ter conferido se esse campo aparece na tela. Não aparecia (só existia como coluna do banco, sem uso). Regra: **antes de
falar de qualquer tela, botão, campo ou comportamento, a IA lê o código que o define (e o `estrutura_banco.sql`, quando for banco) e só então afirma.**
Nada de descrever de memória ou "por dedução" do nome de uma coluna ou variável.

## 1. Nunca codar sem autorização prévia

- A IA nunca escreve/altera código sem autorização explícita do usuário
  para aquela tarefa específica.
- Sempre que o usuário pedir algo, a IA primeiro **explica o que entendeu
  do pedido** (em português simples, sem jargão — o usuário é leigo em
  código) e só começa a codar depois que o usuário confirmar/autorizar.
- Antes de propor qualquer alteração, analisar o código inteiro (front e
  back, e o banco quando aplicável) relevante à mudança, e avaliar efeitos
  colaterais: o sistema é grande e complexo, o usuário pode ter esquecido
  de alguma rotina já existente, e o pedido dele pode conflitar com algo
  que já está implementado. Se identificar que o pedido do usuário
  prejudica outra parte do sistema, avisar e sugerir correção antes de
  prosseguir — não apenas obedecer cegamente.
- Antes de entregar a resposta final (código ou explicação), fazer uma
  análise passo a passo de possíveis bugs/inconsistências que a mudança
  poderia introduzir, e corrigir antes de mostrar o resultado.
- Antes de criar uma rotina nova, verificar se ela já existe no código —
  não duplicar lógica.
- Nunca explicar respostas colando trechos de código no chat (o usuário
  não lê código) — explicar em linguagem simples o que foi/será feito.
- **O usuário só usa o Prompt de Comando (cmd.exe) no Windows — nunca
  PowerShell.** Sempre que for preciso pedir para ele rodar algo no
  terminal do PC local (ex.: `git status`), dar o comando/instrução em
  formato cmd (ex.: abrir a pasta no Explorador de Arquivos, digitar `cmd`
  na barra de endereço e Enter para abrir o Prompt de Comando ali; nunca
  sugerir "Abrir janela do PowerShell aqui" nem sintaxe de PowerShell).

- **Procedimentos sempre em SEQUÊNCIA DE EXECUÇÃO (pedido do usuário, 04/10/2026):**
  toda vez que a IA passar instruções de o que fazer (atualizar sistema, rodar scripts, testar, etc.), entregar uma lista numerada na ORDEM EXATA em que o usuário
  executa, cada passo dizendo onde (HeidiSQL/cmd/tela) e o resultado esperado. Condições ("só se...") ficam dentro do passo, no lugar certo da sequência — nunca
  espalhadas em texto solto fora de ordem.

## 2. Git — fluxo de branches

- **`main`**: versão oficial em produção. A IA só envia (push) para `main`
  quando o usuário disser explicitamente **"PODE SUBIR"**.
- **`rascunho`**: branch fixa e permanente para trabalho em andamento. A
  IA pode enviar (push) livremente para ela, sem pedir autorização a cada
  vez. É o destino padrão de qualquer commit desta IA.
  (Existiram scripts locais `salvar_pc_casa_RASCUNHO_no_Git.bat` /
  `salvar_pc_escrit_RASCUNHO_no_Git.bat`, que mandavam uma edição feita
  manualmente pelo usuário no PC — sem passar pela IA — direto para o
  rascunho. Excluídos em 28/09/2026 a pedido do usuário, por decisão dele
  de nunca editar código diretamente no PC fora de uma sessão da IA. Se
  algum dia precisar desse caminho de novo, terá que ser recriado.)
- Os scripts `salvar_pc_casa_no_Git.bat` / `salvar_pc_escrit_no_Git.bat`
  (sem "RASCUNHO" no nome) enviam direto para `main` com `--force` — são
  de uso exclusivo e manual do usuário, quando ele decide oficializar uma
  versão. A IA nunca dispara isso por conta própria.
- Cada envio bem-sucedido para `main` por esses scripts cria uma tag
  `v-DDMMYY-HHMM`, mantendo sempre as 10 mais recentes (local e remoto),
  para permitir voltar a uma versão anterior se algo quebrar.

### 2.1 Scripts de sincronia PC ↔ GitHub (corrigido e testado em 28/09/2026)

O fluxo real de trabalho do usuário é: a IA só trabalha no `rascunho` → o
usuário baixa o rascunho pro PC (`salvar_RASCUNHO_do_GIT_no_pc.bat`) e
testa → se estiver tudo certo, manda pra `main`
(`salvar_pc_casa_no_Git.bat` / `salvar_pc_escrit_no_Git.bat`) → depois
replica manualmente nas instâncias AWS.

Havia um bug real nesse fluxo, corrigido nesta data: os scripts de mandar
pra `main` só detectavam arquivo alterado na pasta. Se o usuário só
baixasse o rascunho e testasse **sem mexer em nada**, a pasta ficava
"limpa" (nada pendente pra commitar) e o script dizia "nenhuma alteração
encontrada" e não enviava nada pra `main` no GitHub — mesmo a pasta já
estando com o rascunho testado. Corrigido: agora os dois scripts de mandar
pra `main` também comparam (só um `git fetch` de leitura, nunca aplicam
nada sozinhos) a HEAD local com a `main` atual do GitHub, e enviam quando
forem diferentes, mesmo sem arquivo pendente.

O script de puxar o rascunho (`salvar_RASCUNHO_do_GIT_no_pc.bat`) também
não garantia em qual branch local estava operando (aplicava o rascunho em
cima de "qualquer branch que estivesse ativo" no PC). Corrigido: agora ele
sempre força a pasta para o branch `main` antes de aplicar o rascunho por
cima. **Não existe (e não deve ser criado) um branch local `rascunho` no
PC do usuário** — `rascunho` só existe de verdade no GitHub; no PC, o
`main` local apenas recebe temporariamente o conteúdo do rascunho para
teste.

Essa correção foi validada com testes reais num repositório Git isolado
(4 cenários: puxar rascunho e mandar pra main sem mexer em mais nada,
edição real seguida de envio, rodar o envio duas vezes seguidas sem nada
novo, e puxar o rascunho estando em outro branch por engano) — não é
suposição.

**Isso é código, não opinião — e por isso pode expirar (regra 0):** antes
de afirmar esse comportamento como fato numa sessão futura, reconferir o
conteúdo atual dos 3 arquivos na raiz do projeto
(`salvar_RASCUNHO_do_GIT_no_pc.bat`, `salvar_pc_casa_no_Git.bat`,
`salvar_pc_escrit_no_Git.bat`), porque se algum deles for editado de novo
depois desta data, esta descrição deixa de valer.

## 3. Banco de dados (MySQL)

- O usuário só atualiza o banco **manualmente pelo HeidiSQL**. A IA nunca
  roda comandos que alterem o banco diretamente — sempre entrega o script
  SQL pronto para o usuário copiar e colar no HeidiSQL.
- Sem middleware/ORM — acesso ao banco é manual (usando `mysql2`
  diretamente), não usar Sequelize/Prisma/TypeORM etc.
- Toda transação multi-tabela no código precisa usar
  `BEGIN` / `COMMIT` / `ROLLBACK` explícitos. Nunca fazer múltiplos
  `UPDATE`/`INSERT`/`DELETE` relacionados fora de uma transação.
- **Nenhuma exclusão pode deixar órfãos.** Antes de apagar um registro,
  verificar TODAS as tabelas com vínculo (inclusive relações polimórficas
  sem FK declarada) e tratar essas amarrações primeiro (mover, apagar em
  cascata deliberadamente, ou bloquear a exclusão).
- **Nomes de tabela sempre em letras minúsculas** — no banco e no código,
  sem exceção.
- Sem redundância: não criar tabelas ou colunas desnecessárias; tudo
  precisa ficar harmonizado e sincronizado com o que já existe.
- O arquivo `estrutura_banco.sql` (raiz do projeto) precisa estar **sempre
  100% igual ao banco local real**. Toda vez que uma alteração de banco for
  proposta (script para o usuário rodar no HeidiSQL), o `estrutura_banco.sql`
  precisa ser atualizado imediatamente junto.
- O sistema roda em várias instâncias idênticas (local + AWS). Scripts SQL
  precisam ser escritos pensando em serem executados em todas elas,
  sempre primeiro testados no ambiente local, depois replicados manualmente
  pelo usuário nas instâncias AWS.

## 4. Padrões de código e arquitetura

- Sistema precisa ser escalável, robusto, bem codificado, sem gambiarras,
  e responsivo (celular, tablet, notebook, PC).
- Manter o padrão de code-splitting: toda tela nova entra sob demanda
  (lazy load). Ao adicionar uma tela nova, seguir esse padrão sem quebrar
  o carregamento das demais — e explicar antes de codar.
- Ao modificar qualquer linha/rotina, ter muito cuidado para não quebrar
  outros setores do sistema que dependam dela (front, back ou banco).
- **Campo novo em formulário com modo "Detalhes" (somente leitura)**: todo
  campo novo adicionado a um formulário que tenha modo de visualização
  travada (ex.: ModalPessoa em `Pessoas.js`, telas de Audiências) precisa
  também receber a trava de leitura (`somenteLeitura={leitura}` /
  `disabled`) — senão fica editável indevidamente no modo "só ver".
  Conferir isso sempre que mexer nesses formulários.
- "Build não é teste": rodar a bateria de verificação automática
  (`node _verificacao/rodar.mjs`, quando existir) e conferir sintaxe/build
  antes de qualquer entrega, mas isso não substitui teste manual do
  usuário — que testará apenas a manutenção em foco, contando com a IA
  para não ter quebrado o resto do front/back/banco.

## 5. Stack técnica (verificado nos `package.json`)

- **Backend**: Node.js + Express, MySQL via `mysql2` (sem ORM), JWT,
  bcryptjs, nodemailer, node-cron, AWS S3 SDK, docxtemplater/docx,
  exceljs.
- **Frontend**: React 18 + Vite, react-router-dom, react-big-calendar,
  react-select, react-toastify, date-fns.
- Estrutura: `backend/src/{controllers,routes,services,middleware,config,utils,scripts}`,
  `frontend/src/{pages,components,context,hooks,services,utils}`.

## 6. Arquivos de sessões anteriores na raiz — EXCLUÍDOS em 21/10/2026 (pedido do usuário)

As anotações de sessões antigas (`REVISAO-CODEX-10-09-2026.md`, `RESUMO-SESSAO-*.txt`, `RELATORIO-*.txt`,
`PROMPT - cadastrar pessoa fisica-juridica.txt`, `resumo a ser dito para o outro codex.txt`) e os scripts SQL só de histórico
(`sql_relatorios_fase1/6/7`, `sql_remover_area_direito_da_pasta`, `sql_atualizar_financeiro`, `sql_contas_bancarias_pessoas`,
`sql_aumentar_destino_modelo_documento`, `sql_limpar_pastas_vazias`, `sql_conferir_nomes_vazios_e_anotacoes_orfas`) foram
**apagados da raiz** a pedido do usuário (nenhum código, teste ou script os usava; seguem no histórico do Git se um dia precisar ler).
**Regra que continua valendo:** nada que esteja em anotação antiga ou na memória de uma sessão é fonte de verdade — conferir sempre
no código-fonte, no `estrutura_banco.sql` e/ou perguntar ao usuário. Menções antigas a esses arquivos neste CLAUDE.md (seções 9 e 10)
são histórico: os arquivos não existem mais.

## 7. Scripts: sempre indicar a importância (pedido do usuário, 02/10/2026)

O usuário já apagou, sem saber para que servia, um script que um teste usava.
Por isso, **todo script que a IA criar ou alterar** (SQL para o HeidiSQL, `.bat`, `.sh`)
precisa trazer, nas primeiras linhas, um aviso claro:
- `IMPORTANTE — NÃO APAGAR` + para que serve + quando e quem roda; ou
- `TEMPORÁRIO — pode apagar depois de <condição>`.

O índice `SCRIPTS-IMPORTANTES.txt` (raiz) lista todos; a IA o atualiza sempre que criar,
renomear ou remover um script. Nenhum teste pode depender de arquivo que não está no Git.

## 8. Bateria de testes (`node quality/run.mjs`) — regras do usuário (02/10/2026)

- **Teste pulado = REPROVADO.** A bateria não aprova o que não verificou. Não usar
  `skip`/`todo`/`only`/`fixme` em teste algum (a largada da bateria já barra) e a
  bateria reprova se qualquer ferramenta relatar teste pulado, pendente ou não executado.
- **A bateria prepara o que precisa**, em vez de pular: instala as dependências do npm e,
  nos perfis `completo`/`profundo`, o Chromium de teste. Nada de "instale o programa X
  no PC": se um teste precisa de uma ferramenta, ela vem pelo `npm` ou é instalada pela bateria.
- **Erro é erro, não importa a origem ou a idade.** Falha encontrada pela bateria é corrigida,
  mesmo que já existisse antes. Não existe "já falhava" como justificativa.
- No branch `rascunho` a IA pode alterar e enviar sem pedir autorização a cada vez;
  no `main` a IA nunca mexe (só o usuário, pelos scripts dele, ou com "PODE SUBIR").
- O horário do banco é o de Brasília: `backend/src/config/database.js` fixa o fuso
  (`-03:00`) em toda conexão, para `CURDATE()`/`NOW()` concordarem com o escritório
  mesmo se o MySQL rodar em UTC.
- **Acessibilidade em todas as telas** (`frontend/e2e/qualidade.spec.js`): a bateria varre cada
  tela com o verificador axe e reprova por violação séria/crítica (contraste mínimo 4,5:1,
  campo de formulário sem rótulo, área rolável sem teclado). **Toda tela nova entra na lista
  `TELAS_LOGADAS`/`TELAS_PUBLICAS`.** Campo novo: `aria-label` (ou `<label htmlFor>`); texto
  secundário usa `#5b6472` ou mais escuro, nunca cinzas claros como `#888`/`#94a3b8`.
- **Dependências (`backend/package.json`)**: `multer` está na versão 2; `overrides` troca `unzipper` e
  `uuid` por versões novas dentro do `exceljs`/`node-cron` (zera o `npm audit`). **Não** trocar o
  `archiver` do `exceljs` pela versão 7: ela quebra a exportação de Excel (testado). Depois de
  mexer em dependência, rodar a bateria completa — os testes de Excel, e-mail e upload pegam o problema.
- **A janela da bateria NUNCA fecha sozinha (pedido do usuário, 05/10/2026):** ele esbarrou numa tecla no `pause` final e a janela fechou, perdendo o resultado. `TESTAR-COMPLETO.bat` e `TESTAR-SISTEMA.bat` agora terminam com `cmd /k` (só fecha no X) e
  `quality/run.mjs` copia tudo o que aparece na tela para `quality/test-results/ultima-bateria.txt` (fora do Git; só a saída padrão, a de erro dos programas filhos fica só na tela). Os outros `.bat` (iniciar, parar, salvar) ainda terminam com `pause`.
- **Nome indefinido no código = reprovado** (`quality/check-nomes-indefinidos.mjs`): o TypeScript, instalado
  no frontend, lê os `.js` do frontend e do backend e reprova qualquer função/variável/componente usado sem
  existir (erro "Cannot find name"). Origem: `impedirAlteracaoDataPorRoda` estava só chamada, nunca definida, e
  derrubava a tela ao cadastrar testemunha na ata. O TypeScript fica só no frontend porque o `backend/.npmrc`
  (`omit=optional`) impediria a instalação do programa nativo dele.


## 9. Plano de testes de Processos (CONCLUÍDO em 03/10/2026) e PENDÊNCIAS ABERTAS (pedido do usuário)

**>>> STATUS ATUAL — LEIA ISTO PRIMEIRO (atualizado em 07/10/2026; pedido do usuário: não gastar token/tempo com itens já resolvidos). O resto desta seção é HISTÓRICO e só deve ser lido se o assunto voltar. <<<**
- **ESTADO EM 08/10/2026 (fim do dia) — LEIA PRIMEIRO:** última bateria completa no Windows = **08/10/2026, 12/12** (Avisos aos clientes + correções; Chromium 244/244). Depois dela o `rascunho` recebeu SÓ: marca `@critical` nos 28 testes de tela que não rodavam + trava no preflight (`quality/run.mjs`). **PENDENTE DO USUÁRIO (sequência):** (1) `salvar_RASCUNHO_do_GIT_no_pc.bat`; (2) HeidiSQL local: `sql_atualizar_banco_para_heidi.sql` se ainda não rodou e DEPOIS `sql_avisos_clientes_para_heidi.sql` (sem ele os Avisos não funcionam; deve terminar em "PRONTO"); (3) `TESTAR-COMPLETO.bat` (agora o Chromium roda 272 testes: 244 + os 28) e enviar o "RESUMO DA BATERIA" com o tempo. Se algum dos 28 falhar no Windows: PARAR, analisar e combinar o ajuste antes de corrigir (eles passaram 94/94 no ambiente da IA).
- **BATERIA NO WINDOWS (recebida em 09/10/2026, depois do commit que marcou os 28 testes `@critical`; o commit exato que ele rodou NÃO é sabido): 11/12 etapas.** Testes rápidos 138/138 e 185/185, integração 488/488, build ok, nomes indefinidos: nenhum, audit do servidor = nenhum aviso; Chromium **271/273** (273 = os 244 + os 28 marcados + 1). **2 falhas, ambas de TESTE (nada do sistema; causa = hipótese forte lida no código, NÃO reproduzida; CORRIGIDAS no `rascunho` em 09/10/2026 com OK do usuário; aguardam a bateria completa no Windows. Falha (1) foi REPRODUZIDA aqui atrasando a gravação 3 s de propósito (mesmos valores do Windows) e a versão corrigida passa nesse atraso; falha (2) NÃO foi reproduzida aqui, só lida no código):** (1) `avisos-clientes.spec.js` linha ~115 ("mostrar antes de enviar… dias aceitando 0"): o teste espera o aviso `/salv|atualiz/i`, mas o próprio botão "Salvar Configurações" combina com "salv", então a espera passa na hora e o banco é lido ANTES de gravar (valores lidos = os de antes: perícia 1, dias 2, parabéns 0). Correção proposta: esperar a resposta do servidor/o aviso real de "salvo". (2) `usuarios-login.spec.js` linha ~94 (login e redirecionamento): `page.goto('/pessoas')` interrompido pelo redirecionamento deu `net::ERR_ABORTED`, e o teste só tolera a mensagem "interrupted by another navigation". Correção proposta: tolerar também `net::ERR_ABORTED` e continuar exigindo terminar em `/login`. **Regra: em teste, a espera de "salvou" nunca pode usar um texto que também apareça no botão de salvar.** Ruído esperado no log (não é defeito): `TemplateError "Unclosed tag"`, linhas "Erro interno … foreign key constraint fails" (profissão, vara, subtipo etc.), e-mail "credenciais recusadas" e e-mail "modo dev".
- **PUBLICAÇÕES > Criar tarefa > Rotina Interna — FEITO no `rascunho` em 09/10/2026 (pedido e respostas do usuário; aguarda a bateria completa no Windows).** Só para tarefa NOVA de Rotina Interna criada a partir de uma publicação com número de processo: a janela mostra o número (campo só de leitura "Processo da publicação") e, ao salvar, o título vira "NÚMERO - o que o usuário digitou" (a tarefa continua sem `processo_id`). Título + número acima de 300 letras = aviso "Título muito longo" (nada é gravado). Publicação sem número, tarefa tipo Processo e os outros usos da janela (Tarefas, Agenda, Audiências, pasta) NÃO mudam (nova propriedade `numeroPublicacao` de `ModalTarefa`, só `Publicacoes.js` a passa). Sem banco/SQL. Provado: teste novo em `publicacoes.spec.js` falha no código antigo e passa no novo; `publicacoes.spec.js` + `processos-pasta-tarefas.spec.js` 20/20; nomes indefinidos: nenhum.
- **FINANCEIRO — CLIENTE E DESTINO JÁ ESCOLHIDOS, "DINHEIRO EM ESPÉCIE — EM MÃOS" COMO PADRÃO — FEITO no `rascunho` em 09/10/2026 (pedido e respostas do usuário; SEM mudança de banco e SEM script SQL; aguarda a bateria completa no Windows).** (1) **Servidor** (`financeiroController.js`): cliente padrão do acordo/alvará exige a PESSOA mas a CONTA é opcional (`resolverClientePadrao`); conta sem cliente, cliente inexistente ou tipo inválido = 422; ao EDITAR o acordo, o cliente padrão novo passa a valer para as parcelas PENDENTES (pessoa e conta juntas, `destinoClienteDaParcela`; antes a parcela mantinha o cliente/conta antigos gravados nela — é mudança de comportamento da edição); parcela recebida não muda. A lista de beneficiários do processo agora traz `cliente` (true/false pelo `cliente_polo` do processo; null se o processo não informa o lado). `repasses-pendentes` traz o padrão do acordo (`acordo_cliente_*`). (2) **Tela** (`Financeiro.js` + arquivo novo `destinoPadrao.js`): janela de repasse ao cliente — cliente = o da parcela, senão o padrão do acordo, senão o único cliente do processo; lista só do lado do cliente (sem lado informado, todos, como antes); o campo Beneficiário agora aparece SEMPRE (antes sumia quando a parcela já tinha cliente); destino = conta já definida > conta principal > "Dinheiro em espécie — em mãos" (com aviso "não tem conta principal"); a sugestão nunca desfaz escolha já feita (conta chegando atrasada); conta de saída/recebimento do escritório = principal, senão o ÚNICO caixa em espécie; forma de pagamento = a única compatível. Formulário do acordo: cliente padrão único já vem escolhido (acordo novo), lista só de clientes, conta opcional (primeira opção "Dinheiro em espécie — em mãos (ou a conta principal, se houver)" = conta em branco); botão "Parceria do acordo" agora liga mesmo com parcela recebida e vale SÓ para as não recebidas. **NÃO foi feito (decisão da IA, avisar o usuário):** o acordo NÃO grava a escolha explícita "em mãos" nem a conta do parceiro (precisaria de coluna nova): conta em branco = "principal, senão em mãos" na hora do repasse. Dois testes antigos mudaram de expectativa (conta de recebimento agora já vem sugerida: `financeiro-controles.spec.js` e `processos-pasta-financeiro.spec.js` limpam o campo antes de testar o aviso; o de repasse do parceiro sem conta principal escolhe "Conta bancária"). Provado: 4 testes de servidor novos em `financeiro-completo.integration.test.js` (0/4 no código antigo); 5 testes de tela novos em `processos-pasta-financeiro.spec.js` (0/5 no antigo); `destinoPadrao.test.js` 8/8.
- **LINK DA AUDIÊNCIA VIRTUAL — FEITO no `rascunho` em 09/10/2026 (pedido do usuário: "ajuste de agora para frente", links antigos NÃO são tratados; SEM banco e SEM SQL; aguarda a bateria completa no Windows).** Achado: um espaço no meio do link (colado do convite do Zoom) era gravado, e o link quebrava no WhatsApp/SMS/e-mail/documentos. Servidor: `backend/src/utils/linkWeb.js` (`lerLink`) tira espaços/quebras de linha/caracteres invisíveis, completa `https://`, aceita só http/https com site e recusa o resto com "O link não é um endereço válido"; aplicado em criar, editar e remarcar (`lerCamposAudiencia`) e na nova audiência criada pela ata (`criarAudienciaDaAta`); só é conferido na audiência VIRTUAL (nas outras modalidades o link é ignorado, como já era). Tela: `frontend/src/utils/linkWeb.js` — o espaço nem entra ao digitar/colar e o `https://` entra ao sair do campo (formulários Nova/Editar/Remarcar de `Audiencias.js`). O servidor é quem decide. Lista de audiências da pasta (`PastaDetalhe.js`): "zoom 🔗 Link" aumentou (11→13 px, azul escuro e negrito). Único campo de link do sistema (conferido). Provado: `link-web.test.js` 4/4 e `linkWeb.test.js` 3/3; 2 testes de servidor novos em `audiencias.integration.test.js` (0/2 no código antigo); 1 teste de tela novo em `processos-pasta-audiencias.spec.js` (falha no antigo); telas de Audiências 18/18, servidor 189/189, testes rápidos 196/196, acessibilidade 4/4.
- **SEM ALFINETES (📍 redondo e 📌 inclinado) EM LUGAR NENHUM — FEITO no `rascunho` em 09/10/2026 (pedido do usuário; só tela, SEM banco e SEM SQL; aguarda a bateria completa no Windows).** Tirados: o 📍 do endereço do fórum e do aviso "Endereço não cadastrado" (`Audiencias.js`, campo "Local da audiência": Nova/Editar/Detalhes); o 📌 do botão e do item "Criar prazo" e da lista de prazos (`Publicacoes.js`), do título do compromisso na Agenda e do botão "Novo compromisso" (`Agenda.js`) e do aviso de documentos pendentes (`Pessoas.js`). No menu lateral o 📌 era o ÚNICO ícone de "Pendências de Docs." (o menu recolhido mostra só ícones): trocado por 📋 (escolha do usuário). **Regra permanente: nenhum arquivo de `frontend/src` ou `backend/src` pode conter esses dois símbolos** — `frontend/src/semSimbolosProibidos.test.js` reprova a bateria se algum voltar (falha no código antigo, passa no novo). Provado: testes rápidos 197/197, telas de Publicações, Audiências, ficha da pessoa, todas as telas carregam e acessibilidade 47/47; nomes indefinidos: nenhum.
- **E-MAIL COM UM CLIQUE SÓ NÃO SAI MAIS: JANELA DE CONFIRMAÇÃO COM PARA, ASSUNTO E MENSAGEM — FEITO no `rascunho` em 09/10/2026 (pedido do usuário: "nenhum email ou comunicado pode ir direto sem uma tela de confirmação", mostrando destinatário, assunto e corpo; só os 3 cliques manuais; SEM banco e SEM SQL; aguarda a bateria completa no Windows).** Achados (conferidos no código): saíam DIRETO num clique (1) "Comunicar cliente"/"Reenviar comunicado" da tela Perícias e (2) da aba Perícias da pasta, (3) "Parabenizar E-mail" (menu ⋮ do Dashboard e dos Relatórios; só perguntava se já parabenizado neste ano). Já tinham janela e NÃO mudaram: e-mail avulso e SMS da ficha da pessoa, enviar publicação por e-mail, gerar documento e enviar, tela Avisos aos clientes (mostra o texto antes do Enviar), WhatsApp (só abre o wa.me; a pessoa envia lá). **Envios automáticos (alertas de prazo, avisos sem "mostrar antes de enviar", recuperação de senha) e e-mails marcados em formulário (caixas "Enviar e-mail" ao salvar tarefa/perícia) NÃO foram tocados — só se o usuário pedir.** Peça nova `frontend/src/components/ui/ModalConfirmarEmail.js` (janela: Para, Assunto, Mensagem; corpo HTML dentro de `<iframe sandbox="">` isolado; foco em Cancelar; Esc/X/Cancelar não enviam; erro do envio mostra o motivo e a janela continua; sem destinatário só explica e oferece Fechar). Comunicado da perícia: servidor ganhou `GET /pericias/:id/comunicado/previa` (`previaComunicado`, permissão pericias/alterar) que usa a MESMA montagem do envio (`montarComunicadosPericia` em `comunicadoService.js`, um e-mail por cliente com e-mail; `enviarComunicadoPericia` foi refeita em cima dela, mesmo comportamento); gancho `frontend/src/components/ComunicadoPericia.js` usado por `Pericias.js` e `PastaDetalhe.js`. Parabéns: `AcoesAniversariante.js` abre a janela (aviso "já parabenizado" vai dentro dela; sem e-mail cadastrado só explica); `assunto_email` vem do servidor (constante única `ASSUNTO_PARABENS` em `utils/mensagemParabens.js`, usada também no envio e no aviso automático). `routes-contract.test.js` agora conta 325 rotas. Provado: teste de servidor novo em `pericias-pasta.integration.test.js` (prévia = e-mail enviado, assunto/corpo idênticos no `log_comunicacoes`; não envia nem marca nada; falha no código antigo); 6 testes de `ModalConfirmarEmail.test.js`; testes de `relatoriosColegas.test.js` ajustados e ampliados (4 falham no código antigo); teste de tela novo em `processos-pasta-pericias.spec.js` (Cancelar não envia, só "Enviar comunicado" envia; falha no antigo); servidor 243/243, testes rápidos 205/205, telas de Perícias + acessibilidade + "todas as telas carregam" 28/28; nomes indefinidos: nenhum.
- **PROFISSÃO COM BUSCA POR DIGITAÇÃO (4 lugares) — FEITO no `rascunho` em 09/10/2026 (pedido do usuário: "apenas em profissão, preciso digitar e filtrar"; "pode codar nos 4 lugares"; só tela, SEM banco e SEM SQL; aguarda a bateria completa no Windows).** Lugares: ficha da Pessoa Física (`Pessoas.js`), cadastro rápido de perito (`Pericias.js`, só profissões "Perícia…") e os 2 cadastros rápidos de pessoa em `Audiencias.js`. Usa o `SelectPesquisavel` (react-select) que o sistema já usava em outras telas: filtra ao digitar, sem diferenciar maiúscula/acento, em qualquer parte do nome; "Nenhuma opção encontrada"; Backspace limpa onde a profissão é opcional. `SelectComAdicao.js` ganhou a opção `pesquisavel` (só a Profissão a liga; Gênero, Estado civil, Nacionalidade, Parentesco e banco continuam lista comum); o botão "…" para cadastrar profissão nova e o modo Detalhes travado seguem iguais. Testes: novo teste de tela em `pessoas-ficha-fisica.spec.js` (falha no código antigo); 2 passos antigos da ficha trocaram a escolha da lista comum pela digitação. Provado: ficha física 15/15, mais Perícias, Audiências, ata, Processos (novo/editar), ficha jurídica, lista de Pessoas e acessibilidade 101/101.
- **CLICAR NA LINHA = JANELA "DETALHES" SOMENTE LEITURA (abas Prazos, Tarefas e Perícias da pasta) — FEITO no `rascunho` em 09/10/2026 (pedido do usuário; só nas tabelas dentro das abas da pasta, NÃO nas telas principais de cada módulo; a aba Audiências já era assim e não mudou; só tela, SEM banco e SEM SQL; aguarda a bateria completa no Windows).** Clicar na linha abre "Detalhes do Prazo/da Tarefa/da Perícia" (campos travados, botões Fechar e Editar); "Editar" libera os campos na mesma janela. O botão Editar só aparece quando o item "Editar" do menu ⋮ também apareceria (prazo concluído/cancelado, tarefa concluída e perícia cancelada/realizada/remarcada abrem só para ver). O clique no ⋮ não abre os Detalhes. Peças: `ModalEditarPrazo`, `ModalTarefa` e `ModalPericia` ganharam `somenteLeitura`/`podeEditar` (estado interno `leitura`, `<fieldset disabled>`, classe `modal-leitura` em `Layout.css`; listas pesquisáveis e botões ficam sem resposta ao mouse; o corpo da janela ganha `tabIndex` no modo leitura para o teclado rolar — exigência do verificador de acessibilidade). Perícia carrega a ficha completa antes de abrir (`editarPericia(p, true)`). Provado: 3 testes de tela novos (um por aba, `@critical`); arquivos de Prazos, Tarefas, Perícias e Audiências da pasta passam no Chromium.
- **ATA: ITEM "TAREFA" + ROTULO DA MULTA DO ACORDO — FEITO no `rascunho` em 09/10/2026 (pedido e respostas do usuário; SEM banco e SEM SQL; aguarda a bateria completa no Windows).** (1) Janela "Registrar Ata" (`Audiencias.js`): nova caixa **"Tarefa"** em "O que teve nessa audiência?" com o botão "+ Cadastrar tarefa" (várias tarefas, cada uma com "Remover"); usa a MESMA janela `ModalTarefa` de Publicações, com o processo da audiência travado (`bloquearProcesso`); a tarefa fica em rascunho e só é gravada ao "Registrar Ata" (como Prazo/Perícia). A caixa "Tarefa" SOZINHA basta para registrar a ata (decisão do usuário); marcar sem cadastrar nenhuma avisa "Cadastre ao menos uma tarefa ou desmarque essa opção…". Servidor (`registrarAta`): tarefa com `origem_ata: 'tarefa'` entra no item mínimo da ata (não há coluna `teve_tarefa`: vale pela presença das tarefas) e grava o item de ata de tipo `tarefa` (`ata_audiencia_itens.tipo` é texto livre); excluir a tarefa solta o vínculo do item (`tarefasController`, lista de tipos ganhou `tarefa`). Sem vínculo com a audiência na própria tarefa (precisaria de coluna nova; não feito). (2) **Multa do acordo: o recurso JÁ EXISTIA** (o percentual do acordo é guardado em cada parcela por "Gerar parcelas", sem lançar multa, e a janela "Lançar multa" já abre com o % e o valor calculado, editáveis). Mudou só o texto: o campo do acordo agora se chama **"Multa fixada pelo juiz (%)"** com a dica "Só fica guardada: não lança multa nenhuma…". O que o usuário viu vazio no print foi um acordo criado sem esse campo preenchido (hipótese; o acordo dele não foi conferido). Provado: teste de servidor novo em `audiencias.integration.test.js` (falha no código antigo; arquivo 14/14); testes de tela: `ata-modal-controles.spec.js` (ampliado) 7/7, `processos-pasta-financeiro.spec.js` 24/24 (teste novo da multa pré-preenchida), financeiro-controles, audiências da pasta e acessibilidade passam. Um teste antigo ("Receber e desfazer parcela pela aba") dependia de um "Caixa C8" que só outro teste criava: agora ele mesmo garante.
- **PARCELA E MULTA SÃO INDEPENDENTES — FEITO no `rascunho` em 09/10/2026 (regra de negócio explicada pelo usuário: a empresa pode pagar a parcela antes da multa ou o contrário, cada uma dá baixa sozinha; respostas 1, 2 e 3 "sim"; SEM banco e SEM SQL; aguarda a bateria completa no Windows).** Antes, o sistema travava: (1) "Receber" a parcela com multa pendente era recusado ("Receba (ou remova) a multa antes…") e (2) "Desfazer recebimento" da parcela era recusado com a multa já recebida (motivo técnico: o desfazer apagava os lançamentos do extrato só pelo número da parcela, levando junto o da multa). Agora (`financeiroController.js`): os dois bloqueios saíram (`pagarParcela`, `desfazerPagamento`; e os avisos em `Financeiro.js`), e o desfazer da parcela apaga só os lançamentos da PARCELA, nunca os da multa (origens `multa`, `multa_rep_cli`, `multa_rep_par`; lançamentos sem origem do modelo antigo continuam sendo apagados). Continuam como antes (decisão do usuário, pergunta 3, "fica como está" — a resposta dele foi só "sim", interpretada como manter): a multa só pode ser LANÇADA com a parcela ainda pendente; excluir o acordo continua bloqueado com multa lançada/recebida; repasse da multa só depois de a multa ser recebida; editar/remover multa recebida continua bloqueado. Provado: teste de servidor novo + ciclo de multa atualizado em `financeiro-completo.integration.test.js` (20/20; os dois falham no código antigo); teste de tela novo em `processos-pasta-financeiro.spec.js` (25/25; falha no código antigo); `financeiro-controles.spec.js` (o passo que esperava o bloqueio agora confere que a janela abre) e acessibilidade passam.
- **BATERIA NO WINDOWS (10/10/2026, rascunho com Tarefa na ata, parcela/multa independentes e Detalhes nas abas): 11/12; Chromium 284/287; testes rápidos 142+205, integração 497/497.** 3 falhas: (1) acessibilidade das telas — DEFEITOS REAIS que só aparecem com dados (reproduzidos aqui com 6 compromissos e 15 tarefas no mesmo dia; as 3 violações idênticas às do Windows): tabela do Dashboard com rolagem sem foco de teclado (`Dashboard.js`, 2 quadros agora `tabIndex=0` + `role="region"` + `aria-label`), "+N mais" da Agenda com contraste 3,8:1 (`Layout.css`: `#1e3a8a`) e semana da Agenda com eventos sem `role="cell"` nos grupos (`useAcessibilidadeCalendario.js`, observador que marca `.rbc-row-segment`; o react-big-calendar 1.19 não deixa passar propriedade). **CORRIGIDOS no `rascunho` em 10/10/2026 (OK do usuário); teste novo em `qualidade.spec.js` ("muitos itens no mesmo dia": cria dados pela API e apaga no fim) falha no código antigo com as 3 violações e passa no novo; qualidade+modulos 6/6.** (2) `processos-pasta-financeiro.spec.js` "Multa fixada pelo juiz" e (3) `processos-pasta-pericias.spec.js` "Comunicar cliente" — de TESTE, CORRIGIDOS em 10/10/2026 (OK do usuário; aguardam a bateria no Windows): (2) o teste agora ESPERA o botão "Parcelas" aparecer antes de abrir a lista; (3) `violacoesGraves` (helpers.js) ganhou `{ excluir }` e o teste exclui o quadro isolado do e-mail, e a espera de `load` ganhou limite de 30 s com a mensagem original do verificador (causa de (3) continua NÃO provada). Arquivos de Financeiro da pasta, Perícias da pasta e Documentos 58/58 aqui. (Texto antigo: causa de (2): hipótese forte pela foto, o teste confere `count()` do botão "Parcelas" sem esperar e nunca abre a lista; causa de (3) NÃO conhecida: a janela estava normal, travou a espera de `load` depois do verificador de acessibilidade ler a janela com `<iframe sandbox="">`).
- **CONTA BANCÁRIA ESCRITA COM O DÍGITO ("Ag. 1234 · 56789-0") — FEITO no `rascunho` em 10/10/2026 (pedido do usuário: "todas as contas que o sistema mostrar precisam do dígito separado com um hífen", agência também no lugar 2; só tela, SEM banco e SEM SQL; aguarda a bateria completa no Windows).** Função única `formatarContaBancaria` em `frontend/src/utils/formatters.js` (sem número cai na chave PIX; dígito sem número não aparece; sem dígito, sem hífen). Usada nos 3 únicos lugares que escrevem conta como texto (conferido no código em 10/10/2026): `Financeiro.js` lista "Conta do beneficiário" do repasse, `Financeiro.js` lista "Conta padrão do beneficiário" do acordo (ganhou também a agência) e `InstituicoesFinanceiras.js` tabela de contas do escritório. Os campos de cadastro continuam com o Dígito em caixinha própria. Não há conta escrita em recibos/documentos/relatórios (o dígito só fica no registro do repasse). Provado: teste rápido da função (15/15 em `formatters.test.js`) e passos novos em `financeiro-controles.spec.js` (falha no código antigo e passa no novo); `processos-pasta-financeiro.spec.js` 25/25.
- **ETIQUETA AUTOMÁTICA "ACORDO" (processo com acordo ganha etiqueta e fundo colorido) — FEITO no `rascunho` em 10/10/2026 (pedido e respostas do usuário: "os três lugares", acordo não cancelado mesmo todo recebido, cor escolhida em Configurações > Etiquetas do escritório; aguarda a bateria no Windows). TEM SQL NOVO: `sql_cor_etiqueta_acordo_para_heidi.sql` (versão 3 do banco; roda DEPOIS do `sql_avisos_clientes_para_heidi.sql`; só acrescenta `configuracoes_escritorio.cor_etiqueta_acordo`; testado em cópia: 2 rodadas, coluna idêntica à do `estrutura_banco.sql`, aborta sem a versão 2). Sem rodar o script o sistema funciona (cor padrão `#86efac`), só não dá para escolher a cor (a tela avisa e o PUT responde 409).** Regra: processo tem acordo = existe `acordo` com `tipo = 'acordo'` e `status <> 'cancelado'` (alvará e acordo cancelado NÃO contam; calculado na hora, nada guardado: excluir/cancelar tira a marca). Servidor: `tem_acordo` em `GET /processos/pastas` (pasta marca se QUALQUER processo ativo dela tem) e por processo em `GET /processos/pastas/:id`; rotas novas `GET /etiquetas/escritorio/acordo` (qualquer logado) e `PUT` (só administrador; cor `#rrggbb` ou vazio = padrão) em `etiquetasController` (`routes-contract.test.js` agora conta 327 rotas). Tela: peça única `frontend/src/components/EtiquetaAcordo.js` (etiqueta com letra preta/branca pelo contraste, fundo = a MESMA cor misturada com o branco e OPACA — transparente misturava com o cinza da página — tão clara quanto preciso para os textos que já existem sobre ele manterem 4,5:1, até com cor escura), usada em `Processos.js` (linha da pasta), `PastaDetalhe.js` (cartão do alto e linha do processo na aba Processos; o alto acompanha o Financeiro ao criar/excluir/cancelar acordo sem recarregar) e `pages/Configuracoes/EtiquetaAcordoConfig.js` (linha "Acordo (automática)" com seletor de cor, exemplo, "Voltar à cor padrão"; aparece no módulo Processos). CSS `.linha-acordo`/`.card-acordo` em `Layout.css` (variáveis `--acordo-fundo`). **Defeito antigo achado e corrigido de carona:** a tela Etiquetas do escritório (e a janela Aparência) tinha campos sem rótulo de acessibilidade (cor, significado e "status ao aplicar"): agora têm `aria-label` em `components/Etiquetas.js`. Provado: `etiqueta-acordo.integration.test.js` (4 testes; 0/4 no código antigo), `EtiquetaAcordo.test.js` 4/4, `etiqueta-acordo.spec.js` 6 testes de tela (5 falham no código antigo; o 6º, "sem acordo, só alvará ou cancelado", é negativo e passa nos dois), nomes indefinidos: nenhum.
- **BOTÃO "REPASSES" NA ABA FINANCEIRO DA PASTA — FEITO no `rascunho` em 10/10/2026 (pedido do usuário; só tela + filtro no servidor, SEM banco e SEM SQL; aguarda a bateria no Windows).** Na barra do processo escolhido aparece "▶ Repasses (N)" (N = repasses que ainda faltam, cliente e parceiro contados separados; sem número quando não falta nada); fechado por padrão, igual ao botão "Parcelas". Aberto mostra a lista de Pendentes/Concluídos SÓ daquele processo (sem as colunas Processo/Pasta), com "Repassar" e "Desfazer" (permissão `financeiro/alterar`; quem só visualiza vê a lista sem ações). "Desfazer recebimento" de parcela/multa com repasse feito abre a lista em Concluídos sozinha. Servidor: `GET /financeiro/repasses-pendentes` e `/repasses-concluidos` aceitam `?processo_id=` (inteiro; valor inválido = 400; sem ele continuam globais). Tela: `RepassesView` (exportada de `Financeiro.js`, prop `processoId`) é a MESMA da tela geral; `montarPendentes`/`montarConcluidos` viraram funções exportadas. Provado: teste de servidor novo em `financeiro-completo.integration.test.js` (21/21; falha no código antigo), 3 testes de tela novos em `processos-pasta-financeiro.spec.js` (falham no antigo); arquivos de Financeiro da pasta + controles 29/29, acessibilidade 5/5, vitest 210/210, nomes indefinidos: nenhum.
- **CONTA CORRENTE DA ABA FINANCEIRO DA PASTA COM AS MESMAS COLUNAS DO FINANCEIRO GERAL — FEITO no `rascunho` em 10/10/2026 (pedido do usuário; só tela, SEM banco e SEM SQL; aguarda a bateria no Windows).** A tabela passou de Data/Descrição/Tipo/Valor/Ações para Data, Descrição, Tipo, **Entrada**, **Saída**, **Saldo** (acumulado) e Ações, com os botões Diário/Semanal/Mensal. Peça única `ExtratoContaCorrente` (exportada de `Financeiro.js`, usada nas duas telas; o agrupamento do Saldo é escolhido dentro dela). A marca de lançamento de acordo na pasta passou de "(acordo)" para "(parcela de acordo)" (igual à tela geral). Teste de tela da aba Financeiro ampliado (colunas, entrada/saída, saldo diário e mensal; falha no código antigo); `processos-pasta-financeiro.spec.js` 28/28, financeiro-controles + acessibilidade 6/6, vitest 210/210, nomes indefinidos: nenhum.
- **MENU ⋮ NA LINHA DA MULTA (receber, repassar, desfazer) — FEITO no `rascunho` em 10/10/2026 (pedido do usuário: ele não achava onde receber nem repassar a multa; só tela, SEM banco e SEM SQL; aguarda a bateria no Windows).** Em `AcordoBloco` (`Financeiro.js`, usado na tela Financeiro e na aba Financeiro da pasta) a linha "Multa ·" ganhou menu ⋮: "Receber multa" (multa pendente), "Repassar ao cliente/parceiro" (multa recebida com repasse habilitado e pendente; um só → abre direto, os dois → submenu; usa a MESMA janela `ModalRepasse` e a rota de repasse da multa; o cliente sugerido é o da multa, senão o da parcela, senão o padrão do acordo) e "Desfazer recebimento da multa" (com repasse da multa feito só explica e, na pasta, abre os Repasses concluídos). Sem permissão de alterar o menu não aparece. Os itens do menu da parcela (Multa > Receber multa etc.) continuam. Provado: 2 testes de tela novos em `processos-pasta-financeiro.spec.js` (o do fluxo falha no código antigo; o de só visualizar é negativo e passa nos dois); arquivos de Financeiro da pasta + controles + acessibilidade 36/36, vitest 210/210, nomes indefinidos: nenhum.
- **DATAJUD EM SEGUNDO PLANO NA ABA ANDAMENTOS + BOTÃO "ATUALIZAR DATAJUD" — FEITO no `rascunho` em 10/10/2026 (pedido do usuário: a tela travava com o quadro "Consultando o DataJud…"; SEM banco e SEM SQL; aguarda a bateria no Windows).** Decisões do usuário: a lista salva aparece NA HORA e a consulta roda por trás com a faixa "Atualizando DataJud…" (nada bloqueia a tela; o quadro e o "Parar consulta" saíram); sair da aba, trocar de processo/pasta ou desmontar a tela CANCELA a consulta; limite de **1 consulta por dia por processo** mantido (as 3 horas propostas antes foram CANCELADAS pelo usuário); falha do DataJud continua NÃO marcando o dia (nova tentativa na próxima abertura, opção 1 escolhida; só uma coluna nova garantiria espera depois de falha — NÃO feito); botão "Atualizar DataJud" (corpo `{ forcar: true }`) consulta na hora ignorando o limite do dia (processo escolhido, ou todos da pasta se o filtro está em "Todos"). Servidor (`andamentoController.js`): a sincronização virou `executarSincronizacao(processoId, forcar)` e `sincronizarUmaVez` guarda as consultas em andamento num `Map` na MEMÓRIA do servidor: pedidos simultâneos do mesmo processo (vários usuários, abertura da aba, botão) fazem UMA consulta só e dividem o resultado (vale com uma cópia do servidor: o `2_deploy_app.sh` usa `instances: 1`; a quantidade real nos servidores NÃO foi conferida). Só `forcar === true` força (texto "true" não). Tela: `PastaDetalhe.js` (`listarAndamentos`, `sincronizarDataJud`, `cancelarConsultaDataJud`, `carregarAndamentos({ sincronizar })`; lançar/editar/excluir andamento só recarrega a lista, sem consultar o DataJud). Provado: 2 testes de servidor novos em `andamentos.integration.test.js` com DataJud FALSO local (11/11; os 2 falham no código antigo), 2 testes de tela em `processos-pasta-andamentos.spec.js` (o antigo de "Parar consulta" foi reescrito; os 2 falham no código antigo; arquivo 9/9), qualidade + todas as telas + partes 17/17, vitest 210/210, nomes indefinidos: nenhum.
- **EDITAR ATA (advogado, resumo, observações e ITENS ACRESCENTADOS) + "DETALHES DA ATA" NA ABA AUDIÊNCIAS DA PASTA — FEITO no `rascunho` em 10/10/2026 (pedido e respostas do usuário: Etapa 1 "sim"; quem tem a permissão de ata edita, tudo no Histórico; SEM banco e SEM SQL; aguarda a bateria no Windows).** Antes a ata só podia ser registrada UMA vez (a única saída era "Reverter status", só administrador, que apaga só a ata — prazos/tarefas/perícias/nova audiência criados por ela continuam existindo). Agora: `PUT /audiencias/:id/ata` (`editarAta`, permissão `audiencias/ata/visualizar`, só audiência realizada com ata; `routes-contract.test.js` conta 328 rotas) corrige o advogado acompanhante, o resumo e as observações (campos ausentes não mudam; texto até 5.000 letras) e ACRESCENTA itens (prazos, perícias, tarefas — alvará, desistência e avulsa —, testemunhas, nova audiência, acordo, desistência, retorno aos autos) pela MESMA função de gravação do registro (`gravarEfeitosDaAta`, refatorada de `registrarAta`; efeitos externos depois do commit em `efeitosExternosDaAta`). Itens que a ata JÁ tem NÃO são alterados nem apagados (acordo, nova audiência, desistência e retorno aos autos só entram uma vez; os demais podem ser acrescentados de novo); "Nenhuma alteração para salvar" quando nada mudou; tudo numa transação. Histórico da audiência ganhou as linhas `ata_advogado`, `ata_resumo`, `ata_observacoes` e `ata_item` (uma por item acrescentado). **EDITAR um item que já existe (ex.: o prazo criado pela ata) NÃO foi feito (Etapa 2, só se o usuário pedir): exige editar a ata e o registro real juntos.** `detalhes-ata` agora traz `advogado_id`/`advogado_freela_id`/`sem_advogado`, modalidade e status. Tela: `ModalDetalhesAta` (exportada) ganhou o botão "Editar ata" (só com a permissão de ata e audiência realizada); `ModalRegistrarAta` ganhou `modoEdicao` (mostra o que já está registrado, advogado e textos preenchidos, caixas desabilitadas "(já registrado)" para os itens de uma vez só, "Salvar alterações"); a aba Audiências da pasta (`PastaDetalhe.js`) ganhou "Detalhes da ATA" no menu ⋮ (só com ata) e a edição. Provado: teste de servidor novo em `audiencias.integration.test.js` (15/15; falha no código antigo), 2 testes de tela novos em `processos-pasta-audiencias.spec.js` (o de editar falha no antigo), audiências da pasta + ata + acessibilidade 30/30, servidor de audiências 15/15 e 11/11, vitest 210/210, nomes indefinidos: nenhum.
- **FINANCEIRO: PERFIS (cadastro / só repasses / tudo) + ABA "ATIVIDADE" (quem fez o quê e quando) — FEITO no `rascunho` em 10/10/2026 (pedido e respostas do usuário; TEM SQL NOVO de dados: `sql_permissao_repasses_financeiro_para_heidi.sql`, versão 4; aguarda a bateria no Windows).** **Permissão própria de REPASSES:** Configurações > Permissões > Financeiro ganhou o sub-item "Repasses (registrar e desfazer) — marque Alterar" (módulo `financeiro`, submódulo `repasses`, ação `alterar`; chave da tela `financeiro.repasses`). As 4 rotas de repasse (parcela e multa, registrar e desfazer) exigem SÓ esse sub-item (antes: `financeiro/alterar`). Perfis: **cadastro** = Visualizar + Cadastrar (cria acordo, alvará, lançamento e multa; NÃO edita, NÃO recebe, NÃO repassa — decisão do usuário: o perfil cadastro não edita nem apaga); **só repasses** = Visualizar + sub-item (repassa e desfaz repasse; vê as listas; não cadastra, não recebe, não edita); **tudo** = todos. Receber/desfazer recebimento da parcela e da multa continuam em `Alterar` (a resposta "sim" do usuário à pergunta 1 foi interpretada como manter o recebimento com quem edita; se ele queria um nível "Receber" separado, é novo pedido). Mudança de comportamento: quem tinha só `Alterar` NÃO repassa mais sem o sub-item. **O script SQL da versão 4 (opção A do usuário) dá o sub-item a todo usuário que JÁ tem Alterar no Financeiro (nunca repete, nunca mexe em quem já tem linha do sub-item, só acrescenta em `permissoes`, não muda estrutura; testado em banco descartável: 2 rodadas, banco errado aborta); rodar DEPOIS da versão 3; sem ele só o administrador repassa.** **Atividade:** `GET /financeiro/atividade` e `GET /financeiro/acordo/:id/historico` (`financeiroAtividadeController.js`; permissão `financeiro/historico`, a coluna Histórico que a tela de permissões já tinha; administrador sempre vê; routes-contract conta 330 rotas) leem o registro geral (`logs_auditoria`: lançamentos, acordos, parcelas — recebimento, repasse, multa —, contas bancárias; nada novo é gravado) com data/hora, usuário, ação, processo/pasta (resolvidos pelo lançamento/acordo/parcela ou, se o registro foi excluído, pelo processo guardado em `dados_antigos`), filtros por usuário, período, tipo de ação (lançamentos, acordos e alvarás, recebimentos, repasses, multas, contas), 50 por página (máx. 100) e entradas ruins = 400/404. Tela: `pages/Financeiro/AtividadeFinanceiro.js` — aba "Atividade" no Financeiro (só com Histórico) e botão "Histórico" no bloco de cada acordo/alvará (modal só daquele acordo e das parcelas dele; antes só havia o histórico por parcela e por lançamento). Repasses na tela (menu da parcela, linha da multa, lista de Repasses da pasta e a aba Repasses pendentes) agora usam `podeRepassar` (`financeiro.repasses`). **NÃO feito:** valor da movimentação na Atividade (cada tela de origem já mostra) e exportação. Provado: 2 testes de servidor novos em `financeiro-completo.integration.test.js` (matriz dos perfis e Atividade com filtros; falham no código antigo; arquivo 23/23), 5 testes de tela novos em `processos-pasta-financeiro.spec.js` (3 perfis, tela de permissões e Atividade), 2 testes antigos ajustados (o botão "Histórico" do acordo repete o nome do item do menu); Financeiro da pasta + controles + acessibilidade 41/41 (antes dos 2 ajustes de teste, que passaram depois), vitest 210/210, nomes indefinidos: nenhum.
- **TRAVA DE ARQUIVAMENTO DO PROCESSO — FEITA no `rascunho` em 10/10/2026 (pedido e respostas do usuário; SEM banco e SEM SQL; aguarda a bateria completa no Windows).** "Arquivar" = trocar o status do processo para um status que ENCERRA (`tblstatusproc.encerra_processo = 1`), pela edição do processo OU pela etiqueta do escritório ligada a um status; as duas rotas usam a MESMA função (`backend/src/utils/pendenciasProcesso.js`, `motivoDeNaoArquivar`) e respondem 422 "Não é possível arquivar: 2 parcelas a receber, 1 repasse a fazer, 1 prazo em aberto…" (nada é gravado; na etiqueta a marcação também é desfeita). Vale pelo STATUS, nunca pela data: parcela e multa pendentes (acordo/alvará não cancelado), repasse que falta (cliente e parceiro separados, parcela e multa, mesmos critérios da lista de Repasses pendentes), prazo que não está concluído nem cancelado, tarefa não concluída, audiência agendada/adiada, perícia agendada/aguardando data. Só barra quem ARQUIVA agora (de status que não encerra para um que encerra); processo já arquivado, troca entre status encerrados, status que não encerra e criação de processo não são barrados. Regra POR PROCESSO (o irmão da pasta sem pendência arquiva). Tela: a pasta agora mostra a mensagem do servidor ao aplicar a etiqueta (antes um aviso genérico). Provado: `arquivar-processo.integration.test.js` 12 testes (10 falham no código antigo), teste de tela novo em `processos-pasta-processos.spec.js` (falha no antigo); integração de etiquetas e processos e esse spec passam.
- **AUDIÊNCIA "SEM COMPARECIMENTO" (ex.: Julgamento/sentença) = "CONCLUIR" — FEITO no `rascunho` em 10/10/2026 (pedido e respostas do usuário: vale pela MODALIDADE, não pelo tipo; SEM banco e SEM SQL; aguarda a bateria completa no Windows).** Para toda audiência de modalidade `sem_comparecimento`: o menu (aba Audiências da pasta e tela Audiências) mostra **"Concluir"** (antes "Registrar ata" na pasta e "Registrar resultado" na tela geral), depois "Detalhes da conclusão" e "Editar conclusão"; **"Gerar documento" some**; a janela NÃO tem responsável pelo acompanhamento (decisão do usuário: quem concluiu e quando ficam em `criado_por`/`criado_em` e no Histórico, mostrado como "Concluída por"; NÃO usar o usuário como "responsável", ele pode não ser advogado) nem Acordo, Desistência da Ação, Retorno aos autos e Testemunhas (se a sentença homologar acordo, cadastra-se à mão no Financeiro); ficam "O que aconteceu no ato processual?" (obrigatório), Prazo, Perícia, Nova audiência, Alvará, Tarefa e Observações. Servidor (`audienciasController.js`): `registrarAta` aceita sem `advogado_acompanhante` nesse caso (grava advogado vazio, `sem_advogado = 1`); acordo, desistência e retorno aos autos são recusados (400) no registro e na edição; presencial/virtual continuam exigindo o advogado. Registros antigos com responsável/acordo etc. continuam aparecendo nos detalhes. Provado: teste de servidor novo em `audiencias.integration.test.js` (16/16; falha no código antigo), teste de tela novo em `processos-pasta-audiencias.spec.js` (falha no antigo), `audiencias.spec.js` ajustado; esses 2 arquivos + ata-modal-controles 28/28; nomes indefinidos: nenhum.
- **BATERIA NO WINDOWS (10/10/2026, sábado, rascunho com a trava de arquivamento e o "Concluir"): 10/12; testes rápidos 142+210, integração 516/520.** (1) 4 testes de `avisos-geracao.integration.test.js` (lembretes de perícia/audiência) falharam por DEFEITO DE TESTE ligado ao dia da semana: o lembrete é em dias ÚTEIS e a bateria rodou num sábado, então não existia data de evento cujo lembrete caísse "hoje" ("o calendário de teste não tem uma data cujo lembrete caia hoje" / "Column 'data' cannot be null"). Reproduzido aqui (o banco de teste da IA também estava num sábado: 4/4 falhas). **CORRIGIDO no `rascunho` em 10/10/2026 (OK do usuário):** os 4 testes agora usam como "hoje" o último dia útil (`HU`, igual ao dia real de segunda a sexta) e passam `{ hoje: HU }` a `gerarAvisos`; provado 8/8 no sábado real e numa simulação de domingo (atraso de 2 dias), e o arquivo antigo no sábado dá 4 falhas; o caso de dia útil (atraso 0) não foi simulado aqui (a lógica é a de antes). Aguarda a bateria no Windows. (2) O Chromium NÃO rodou: "http://127.0.0.1:3001/api/public/info is already used" — algo do PC do usuário usava a porta 3001 (não é código; `playwright.config.js` usa `reuseExistingServer: false`). Pedido ao usuário: parar o sistema (`parar_pc_*.bat`) e conferir as portas 3001 e 3000 com `netstat -ano | findstr` antes de rodar `TESTAR-COMPLETO.bat`; os testes de tela do dia (trava de arquivamento, "Concluir") só passaram no ambiente da IA.
- **BATERIA NO WINDOWS (10/10/2026, 2ª rodada, depois da correção dos lembretes): 11/12; testes rápidos 142+210, integração 520/520, Chromium 308/309.** Os 4 testes de lembrete passaram; a trava de arquivamento e o "Concluir" passaram. **Única falha: `financeiro-controles.spec.js` "Financeiro: abas, janelas…" — DEFEITO DE TESTE que depende de dados deixados por testes anteriores (banco de teste compartilhado), REPRODUZIDO aqui rodando na ordem da bateria os 7 arquivos que vêm antes (sozinho o teste passava; falhava igual ao Windows) e CORRIGIDO no `rascunho` em 10/10/2026 (OK do usuário):** (1) a conferência da conta com dígito presumia que o cliente padrão do acordo já viria escolhido (só vale com UM cliente no processo; aqui a pasta 99001, de outro teste, tinha "Autor Do Processo" e "Cliente Financeiro E2E", então o sistema pede a escolha e a lista de contas fica travada — comportamento certo): o teste agora escolhe "Cliente Financeiro E2E" antes; (2) o passo do Histórico da parcela clicava no "último botão Histórico da página", que passou a ser o do bloco de outro acordo ("Acordo em audiência de 01/01/2001", deixado pelo teste da ata): agora clica o item do menu ⋮ aberto (painel fixo, z-index 1000). Provado: os 7 arquivos na ordem da bateria 34/34 (antes 33/34) e o arquivo sozinho 1/1. Regra para testes: não escolher "a primeira pasta que casa" nem "o último botão com o mesmo nome" sem escopo — o banco de teste é compartilhado e outros testes deixam dados.
- **BATERIA NO WINDOWS (10/10/2026, 3ª rodada, depois da correção do `financeiro-controles`): 11/12; testes rápidos 142+210, integração 520/520, Chromium 308/309 (88 min).** **Única falha: `processos-pasta-financeiro.spec.js` "Parcela e multa são independentes" — DEFEITO DE TESTE (corrida de tempo), CORRIGIDO no `rascunho` em 10/10/2026 (OK do usuário: "pode corrigir só o teste"; aguarda a bateria no Windows).** Causa (lida no código E reproduzida aqui atrasando 3 s as respostas): depois de cada ação (lançar/receber multa, receber/desfazer parcela) a pasta recarrega o Financeiro e, quando chega a ÚLTIMA resposta (`repasses-pendentes`), `setRepassesVersao` muda a `key` do `AcordoBloco` (`PastaDetalhe.js`) e o bloco é RECRIADO: a lista de parcelas e as janelas dele fecham. Em máquina lenta isso chega depois do clique seguinte do teste. O sistema não tem defeito grave (só: quem abre a lista muito rápido depois de uma ação a vê fechar; NÃO mudado, só se o usuário pedir). Correção: `comRecargaFinanceiro` no spec — combina `waitForResponse` de `repasses-pendentes` ANTES da ação e espera a resposta ser desenhada (`aguardarRespostaProcessada`). **Lição: `page.waitForLoadState('networkidle')` NÃO serve para esperar recarga em tela já aberta (só vale uma vez por carregamento de página; a 1ª tentativa assim falhou).** Provado: com o atraso de 3 s o teste antigo falha e o novo passa; sem atraso, Financeiro da pasta + financeiro-controles 36/36.
- **BATERIA COMPLETA NO WINDOWS (11/10/2026, rascunho com a correção do teste "Parcela e multa são independentes"): TUDO PASSOU — 12/12 etapas.** Testes rápidos do servidor 142/142 e do frontend 210/210, integração 520/520 (34,5 min), Chromium 309/309 (74,9 min; o teste corrigido passou em 11,4 s), build ok, nomes indefinidos: nenhum, audit do servidor = nenhum aviso, audit do frontend = 2 médios (só desenvolvimento, INFO). Ruído esperado no log (não é defeito): `TemplateError "Unclosed tag"`, linhas "Erro interno … foreign key constraint fails" (profissão, estado civil, gênero, nacionalidade, subtipo de prazo, usuário, vara, tipo, status, instância, assunto, pasta), e-mail "credenciais recusadas" e e-mail "modo dev". Tudo o que estava marcado "aguarda a bateria no Windows" nas entradas de 09 e 10/10 passou nesta rodada.
- **ROTAS "SÓ LOGIN" (sem trava de permissão do módulo) — CONFERIDAS em 10/10/2026 e DECIDIDO pelo usuário: "deixa como está". NÃO propor correção, NÃO listar como pendência, a menos que ele peça.** Das 59 rotas que só pedem login (303 com login, 41 só admin, 203 com permissão), a conferência (só leitura) achou que as de perfil/notificações/agenda/etiquetas/avisos/listas de apoio estão certas, e que sete entregam dados a qualquer usuário logado, mesmo sem a permissão do módulo (o usuário aceitou): Dashboard (audiências e perícias de hoje/amanhã do escritório inteiro, audiências sem ata/sem advogado, 20 processos mais parados e aniversariantes do dia COM telefone e e-mail), busca de processos por número/título e dados básicos por id, `processos/pastas/checar` (título da pasta), `audiencias/partes-processo` (nomes das partes), `audiencias/freelas` (dados completos dos advogados freelancers), histórico das etiquetas do escritório e `prazos/hoje`. NÃO foi conferido se a tela esconde esses blocos de quem não tem a permissão. Se um dia ele quiser fechar: o caminho mais seguro é o servidor devolver só o que o usuário pode ver (ex.: Dashboard omite os cartões de audiência a quem não vê Audiências; freelas só nome e OAB), não fechar a rota inteira. A bateria NÃO tem teste de exatidão de permissão para Pendências de documentos, Configurações, Etiquetas e Agenda (só o geral "sem permissão = 403" nas rotas que declaram trava).
- **CNJ/DJEN do Antônio — FECHADO em 08/11/2026 por decisão do usuário: "isso não era do sistema, pode apagar esse lembrete e não fazer nada no codigo".** NÃO listar como pendência, NÃO mencionar de novo, NÃO mexer no código do CNJ por causa disto. (Histórico de 08/10/2026, só para registro: a importação mostrou "Nenhuma publicação encontrada"; o pedido ao CNJ respondeu ok com zero publicação naquele dia. Não era defeito deste sistema.)
- **COBERTURA DA BATERIA (conferida em 08/10/2026):** NÃO cobre tudo. Fraca: Agenda, Dashboard, Pendências de documentos e quase toda Configurações (só "abre sem quebrar" + acessibilidade); serviços externos (e-mail, SMS, Google, S3, DataJud, AASP, CNJ) só contra servidores falsos; `pdfConvertService` sem teste; só Chromium (sem Firefox/Safari); celular só no login e na lista de Processos. Proposta feita e NÃO decidida: criar testes de tela desses módulos, um por vez — só se o usuário pedir. **Regra nova: todo teste de tela começa o título com `@critical` (senão a bateria reprova na largada).**
- **AWS (Erick/Antônio): NADA aplicado** das mudanças de 08/10 (nem Avisos, nem o `sql_avisos_clientes_para_heidi.sql`, nem a correção do `redefinir-senha`). Só quando o usuário mandar.
- **Como o usuário trabalha (reforço):** português simples, SEM código no chat; instruções em lista numerada na ordem de execução; só `cmd.exe`; ao achar falha na bateria PARAR e combinar antes de corrigir; ele cola a bateria inteira e espera leitura LINHA A LINHA (em 08/10 ele achou uma linha quebrada — `Data too long ... log_emails` — que a IA tinha deixado passar; ler o log inteiro, não só o RESUMO).
- (Histórico) Última bateria completa anterior: 07/10/2026, 12/12 aprovadas.
- **PROCESSO APENSO — FEITO no `rascunho` em 14/10/2026 (pedido e regras do usuário; igual ao do SaaS; TEM SQL NOVO: `sql_processo_apenso_para_heidi.sql`, versão 5; aguarda a bateria completa no Windows, que o usuário rodará depois).** Apenso = processo de OUTRA pessoa (falência, recuperação judicial, inventário...) que o escritório "pendura" nos processos dos clientes credores do réu; é uma linha própria (`tblproc.apenso_de_id`) na pasta do cliente, ligada a UM processo comum DA MESMA pasta; o mesmo número de apenso pode estar em várias pastas (uma vez por pasta) e NUNCA é igual ao de um processo comum. **Banco:** o script só acrescenta a coluna, o índice `idx_proc_apenso_de` e a chave `fk_proc_apenso_de` (sem cascata: o banco não deixa apagar o principal com apenso); roda DEPOIS da versão 3; repetível; recusa banco errado e banco sem as versões 2/3; testado em cópia (2 rodadas). `estrutura_banco.sql` e o diagnóstico já atualizados. O `sql_preparar_aws_erick_antonio_para_heidi.sql` NÃO foi alterado (leva à versão 4; depois dele roda este). NADA aplicado na AWS. **Servidor** (`backend/src/utils/apensoProcesso.js` concentra tudo): cadastro (`POST /processos` com `apenso_de_id`) nasce na pasta do principal (pasta/`numPasta` diferentes = 400), número obrigatório, partes à mão, status próprio, principal inexistente/inativo = 404, apenso de apenso = 400; o vínculo não muda na edição (400); número/protocolo repetidos conferidos no código (o banco antigo não tem índice único; a pasta é travada com FOR UPDATE no cadastro do apenso); **audiência e perícia = 400 "Processo apenso não pode ter audiência/perícia"**; prazo, tarefa, andamento manual e financeiro funcionam como em qualquer processo. **Arquivar o principal** (edição OU etiqueta do escritório ligada a status): pendência de apenso bloqueia (422, "o apenso <nº> — <pendência>"); sem pendência, 409 com `detalhes.codigo = CONFIRMAR_ARQUIVAMENTO_DE_APENSOS` e a lista, e só arquiva reenviando `confirmar_apensos: true` (o apenso aberto recebe o MESMO status, histórico com `origem: arquivamento_do_principal`; apenso já arquivado não é tocado); o apenso pode ser arquivado sozinho; reabrir o principal NÃO reabre o apenso. **Excluir o principal** (`DELETE ?confirmar_apensos=1`): os apensos saem junto SÓ se nenhum tiver ligação com outros cadastros (400 diz qual) e após confirmação (409 `CONFIRMAR_EXCLUSAO_DE_APENSOS`). Buscas: o número do apenso acha todas as pastas; `buscar`, `/:id/basico`, ficha da pasta e processos da pessoa trazem `apenso_de_id`; o resumo da pasta ignora apensos (`total_apensos` à parte); publicações trazem `processos_vinculados` (todas as pastas do número, comum primeiro). Respostas de aviso do antigo: `{ ok:false, mensagem, detalhes }` (o código vai em `detalhes.codigo`); duplicidade responde 400 (padrão do antigo; o SaaS usa 409). **Tela:** menu ⋮ do processo na pasta ganhou "Criar apenso" (abre "Novo Apenso", mesma pasta, partes vazias, "Cliente do escritório" começa em "Não definido"); marca "APENSO" na linha e "(apenso)" no filtro; "+ N apenso(s)" na lista de pastas; editar apenso mostra o aviso e exige o número; arquivar o principal e a etiqueta perguntam "Arquivar também os apensos?"; excluir pergunta "Excluir também os apensos?"; Publicações mostra "Pastas: 7401 (apenso) · 7402 (apenso)". Provado: `processos-apensos.integration.test.js` (11) e `processos-apensos-arquivar.integration.test.js` (11) — 24 de 25 sabotagens do servidor detectadas (a que escapou é equivalente: comum e apenso não podem ter o mesmo número); `e2e/processos-apenso.spec.js` (7 testes `@critical`) — 7 de 9 sabotagens da tela detectadas (as 2 que escaparam são o "número obrigatório" da tela, que o servidor repete com a mesma mensagem). **NÃO feito:** Financeiro/DataJud tratam o apenso como processo normal (DataJud consulta por número: mesmo número em várias linhas = uma consulta por linha); "processos parados" lista o apenso como qualquer processo.
- **RECEBIMENTO AVULSO (Financeiro) — FEITO no `rascunho` em 16/10/2026 (PRIMEIRO pedido pela regra "DOIS SISTEMAS IDÊNTICOS"; feito também no NovoJud-saas; SEM banco e SEM SQL: `acordo.tipo` já é `varchar(10)` sem trava; aguarda a bateria completa no Windows).** **O caso:** o usuário lança entradas de valores que o cliente pagará DEPOIS (combinado à parte, não é acordo) e queria ver o que há a receber hoje/semana/mês junto com os acordos; alguns serão repassados a PARCEIROS. **Desenho (decidido pelo usuário em 16/10/2026):** o "Recebimento Avulso" é um TERCEIRO TIPO da estrutura de acordo (`acordo.tipo = 'avulso'`; sem tabela nova): o valor é digitado, pode ser PARCELADO na mesma janela (ex.: R$ 1.000 em 3 vezes), nome "Recebimento Avulso" + descrição opcional, parceiro opcional por valor fixo ou %, e TODO o valor é do escritório. **O servidor decide, não a tela:** honorário forçado em 100% (líquido do cliente = 0, então NUNCA há repasse ao cliente), sem multa (lançar multa em parcela de avulso = 400 "Recebimento avulso não tem multa por atraso."), sem cliente beneficiário (grava vazio); a parceria incide sobre o valor da parcela (que é todo "honorário"); a prévia (`POST /financeiro/acordo/previa`) aceita `tipo: 'avulso'`; tipo desconhecido vira acordo. Só entra no extrato (conta corrente) QUANDO RECEBIDO ("Recebimento — parc 1/3 do recebimento avulso 1"), então o saldo não infla; o repasse ao parceiro funciona como em qualquer parcela. A etiqueta automática "Acordo" NÃO conta avulso (nem alvará); a trava de arquivamento conta as parcelas pendentes do avulso como as de qualquer acordo. Lançamentos manuais já existentes NÃO foram convertidos (decisão do usuário). **Consulta do Financeiro:** novo filtro **Origem** (todas, acordo, alvará, recebimento avulso, multa por atraso); origem "multa" lista as MULTAS por atraso com os mesmos filtros (vencimento, valor, status, parceiro, partes, processo, pasta), totais próprios, linha "Multa — Acordo N" e Excel igual; avulso aparece como "Avulso N" (tela e Excel). **Relatórios:** a origem "Recebimento avulso" entrou em "Financeiro — parcelas" (rótulo "Avulso N") e há um assunto novo **"Financeiro — multas por atraso"** (`financeiro_multas`, mesma permissão do Financeiro; campos: pasta, processo, origem, parcela, vencimento, % do juiz, status, vencida, valor/honorário/líquido/parceria, parceiro, recebida em, forma e conta de recebimento, repasses e repasses pendentes). **Tela:** botão "+ Recebimento Avulso" na tela Financeiro e na aba Financeiro da pasta; a janela esconde honorário padrão, multa do juiz e beneficiário e as colunas de honorário/líquido; a janela da parceria diz "% do valor"; o bloco mostra "Recebimento Avulso N" sem colunas de honorário/líquido e o menu da parcela não oferece "Lançar multa" nem "Recibo — Cliente". **Código do antigo:** `financeiroController.js` (`TIPOS_ACORDO`, `lerTipoAcordo`, `palavraDoTipo`, `rotuloDoTipo`, `ajustarParcelasAvulso`; `criarAcordo`, `atualizarAcordo`, `gerarPreviaParcelas`, `lancarMulta`; `consultaFrom/consultaSelect(multa)` — a multa entra com o apelido `ap` para reaproveitar `montarFiltroConsulta`), `services/relatorios/catalogo/{comum,financeiro_parcelas,financeiro_multas,index}.js`, tela `pages/Financeiro/{Financeiro,AtividadeFinanceiro,tipoAcordo}.js` e `pages/Processos/PastaDetalhe.js`. **Pontos a lembrar:** `repasses-pendentes` já mostrava só o que falta (líquido > 0 / parceria > 0), então nada mudou ali; o filtro `origem` inválido é ignorado. **NÃO feito:** relatório/consulta de lançamentos manuais futuros (o usuário preferiu o Recebimento Avulso a converter os existentes).
  - Testes: `backend/tests/integration/financeiro-avulso.integration.test.js` (11; 10 falham no código antigo — o 11º é negativo) e `frontend/e2e/financeiro-avulso.spec.js` (3 testes `@critical`: janela + 3 parcelas, parcelas/receber, Consulta com Origem e multas); `relatorios.integration.test.js` ganhou `financeiro_multas` na lista de assuntos. **Sabotagens: servidor 18 feitas — 16 detectadas, 2 equivalentes (um `AND 1=1` sem efeito) e a da coluna `vencida` das multas, que escapou e ganhou o teste que faltava (multa com vencimento futuro); tela 15 feitas — 10 detectadas, 2 equivalentes ("Recibo — Cliente" no avulso: o avulso nunca tem repasse ao cliente; honorário 100% mandado pela tela: o servidor força igual) e 3 que escaparam: as colunas Honorário/Líquido da tabela (o teste agora compara a lista exata de colunas e passou a detectar) e o texto do botão "+ Recebimento Avulso" da tela Financeiro (o teste de tela só cobre o botão da aba da pasta, que tem o mesmo texto).**
- **ETIQUETA "ACORDO" PASSA A VALER PELO STATUS DO PROCESSO — FEITO no `rascunho` em 20/10/2026 (pedido e respostas do usuário: opção A = pelo NOME do status, apenso também; SEM banco e SEM SQL; SÓ no ProjetoAdvClaude por ordem do usuário nesta sessão: PENDENTE no NovoJud-saas; aguarda a bateria completa no Windows).** Substitui a regra de 10/10/2026 ("tem acordo lançado"): agora o processo ganha a etiqueta e o fundo SÓ se o status dele for "Acordo" (nome, sem diferenciar maiúscula/acento/espaços; `TRIM(nome) = 'Acordo'` no servidor e `statusEhAcordo` em `EtiquetaAcordo.js` na tela; se alguém renomear o status em Controle, a marca some). Acordo lançado no Financeiro, alvará ou acordo cancelado NÃO mudam mais nada. Lista de pastas: campo `status_acordo` (substituiu `tem_acordo`; vale se QUALQUER processo ativo da pasta, apenso inclusive, está com o status); na pasta, cada linha decide pelo `status_nome` do próprio processo (apenso também) e o cartão do alto marca se alguma linha está. A cor (Configurações > Etiquetas) e o resto não mudaram; texto da tela de Configurações atualizado. Provado: `etiqueta-acordo.integration.test.js` 4/4, `etiqueta-acordo.spec.js` 6 testes de tela (os 6 falham no código antigo), `EtiquetaAcordo.test.js` 5/5, apensos e financeiro-avulso de servidor 37/37 no total, telas de apenso, lista de Processos e acessibilidade 22/22, nomes indefinidos: nenhum.
- **STATUS "ACORDO" É DO SISTEMA (NÃO RENOMEIA, NÃO EXCLUI, JÁ VEM COM O SISTEMA) — FEITO no `rascunho` em 20/10/2026 (pedido do usuário; SÓ no ProjetoAdvClaude por ordem dele nesta sessão: PENDENTE no NovoJud-saas; TEM SQL NOVO de dados: `sql_status_acordo_do_sistema_para_heidi.sql`, versão 6; aguarda a bateria completa no Windows).** Reconhecido pelo NOME (`backend/src/utils/statusAcordo.js`, mesma regra do `statusEhAcordo` da tela). Servidor (`processosController.js`): renomear ou excluir o "Acordo" = 400 "O status "Acordo" é do sistema…", ligar "encerra o processo" nele = 400, e criar/renomear um status para "Acordo" nunca encerra o processo; outro status não vira "Acordo" (nome repetido, regra antiga). Tela (janela Status de Processo, `Processos.js`): a linha do Acordo mostra "status do sistema" e não tem Editar nem Excluir. **O `estrutura_banco.sql` NÃO tem dados (só estrutura), então um banco novo nasce SEM o status: o script garante que ele existe** (ativo: não cria outro e só desliga "encerra"; só inativo: reativa o mesmo; nenhum: cria), recusa banco errado, testado em banco descartável (7 situações, 2 rodadas; achou e corrigiu um defeito de aborto em banco errado). O banco local do usuário já tem o status (id 8); rodar o script lá só confirma. Se o banco do usuário rodar o script `sql_processo_apenso_para_heidi.sql` antes, a ordem fica certa. Provado: teste de servidor novo em `etiqueta-acordo.integration.test.js` (5/5; falha no código antigo), teste de tela novo em `processos-auxiliares-ui.spec.js` (falha no antigo; arquivo inteiro + etiqueta 18/18), nomes indefinidos: nenhum.
- **APENSO EM VÁRIAS PASTAS: O MESMO NÚMERO TEM AS MESMAS INFORMAÇÕES — FEITO no `rascunho` em 21/10/2026 (pedido e respostas do usuário; SEM banco e SEM SQL; SÓ no ProjetoAdvClaude por ordem dele nesta sessão: PENDENTE no NovoJud-saas; o `main` NÃO recebeu isto; aguarda a bateria completa no Windows).** **Ficam IGUAIS em todas as pastas onde o número aparece:** vara (e por ela o fórum), tipo, instância, assuntos, data de distribuição e número de protocolo. **Ficam LIVRES em cada pasta:** partes (o réu muda de pasta para pasta; o autor geralmente é o mesmo), observações (decisão do usuário), status, responsável, "cliente do escritório" e o vínculo com o principal. **Novo apenso com número que já existe:** a tela (`ModalNovoProcesso`, só no "Novo Apenso") consulta `GET /processos/apenso-por-numero?numero=` (permissão processos/cadastrar; devolve os dados da linha MAIS RECENTEMENTE alterada desse número, os autores e as pastas) ao completar o número (25 letras) ou sair do campo, e preenche os 6 campos; mostra uma faixa "Este apenso já está cadastrado na(s) pasta(s) …"; as partes vêm só como SUGESTÃO e com o POLO INVERTIDO (decisão do usuário: os autores de lá entram como RÉUS aqui e os AUTORES ficam vazios), e só se as duas listas ainda estão vazias. **Mudar um campo compartilhado** (no cadastro, comparando com o que já existe, ou na edição, comparando com o que o próprio processo tinha) faz o servidor responder 409 `CONFIRMAR_ALTERACAO_EM_OUTRAS_PASTAS` (mensagem com as pastas e os campos; nada é gravado) e a tela pergunta "Alterar também nas outras pastas?"; confirmando (`confirmar_outras_pastas: true`, só o booleano) grava e leva SÓ os campos mudados às outras pastas (cada uma recebe histórico). **Dados antigos já diferentes NÃO são mexidos (opção A do usuário):** só o que a pessoa mudou é propagado; protocolo que já existe na pasta de destino = 400 "Não foi possível igualar o apenso na pasta …" e NADA é gravado (volta tudo). Trocar o número de um apenso para um que já existe compara com a linha mais recente desse número. Código: `backend/src/utils/apensoCompartilhado.js` (novo), `processosController.js` (`criarProcesso`, `atualizarProcesso`, `apensoPorNumero`), rota nova (`routes-contract` agora conta 331), tela em `Processos.js` (`ModalNovoProcesso`, `ModalEditarProcesso`) e `api.js`. **Nota:** a regra de "mesmo número" vale por número EXATO (como gravado, com máscara). Provado: `processos-apenso-igual.integration.test.js` 9 testes (7 falham no código antigo; os 2 que passam são os de "nada a avisar"), 2 testes de tela novos em `processos-apenso.spec.js` (falham no código antigo), apensos/etiquetas/permissões de servidor 66/66, vitest 211/211, telas de apenso + pasta-processos + acessibilidade 24/24, nomes indefinidos: nenhum.
- **BATERIA NO WINDOWS (21/10/2026, rascunho com apenso-igual, status Acordo e raiz limpa): 10/12; 2 falhas, ambas de TESTE (nada do sistema), CORRIGIDAS no `rascunho` em 22/10/2026 (OK do usuário; aguardam a bateria no Windows).** (1) `tests/unit/processo-oabs.test.js` "Detalhes do Processo trava a lista de OABs": o teste lia só 20.000 letras de `ModalEditarProcesso` e a lista de OABs passou a ficar a 20.026 (a janela cresceu com o apenso); agora lê até a próxima função de nível superior. Suíte rápida do servidor 142/142. (2) `financeiro-controles.spec.js` linha 67: procurava o texto "Acordos e Alvarás", mas o quadro se chama "Acordos, Alvarás e Recebimentos Avulsos" desde o Recebimento Avulso (16/10); REPRODUZIDO aqui na ordem da bateria (36/37) e corrigido o texto (37/37). Era a causa, não dado de outro teste. Só esse teste usava o texto antigo. Todo o resto da bateria passou (inclusive apenso-igual, status Acordo e etiqueta). `npm audit` mostrou avisos novos (servidor 1 alto; frontend 1 alto + 2 médios): NÃO investigados.
- **BATERIA COMPLETA NO WINDOWS (22/10/2026, rascunho com as 2 correções de teste): TUDO PASSOU — 12/12 etapas.** Testes rápidos do servidor 142/142 e do frontend 211/211, integração 563/563 (16 min), Chromium 322/322 (65,5 min), build ok, nomes indefinidos: nenhum. As duas correções de 22/10 (OABs e "Acordos, Alvarás e Recebimentos Avulsos") passaram. Tudo o que estava marcado "aguarda a bateria no Windows" nas entradas de 14 a 22/10 (apenso, Recebimento Avulso, etiqueta Acordo por status, status Acordo do sistema, apenso igual em várias pastas) passou nesta rodada. Ruído esperado no log (não é defeito): `TemplateError "Unclosed tag"`, linhas "Erro interno … foreign key constraint fails", e-mail "credenciais recusadas" e e-mail "modo dev". **`npm audit` (produção) mostra aviso NOVO, só INFO e NÃO investigado: servidor 1 alta; frontend 3 (1 alta, 2 médias); na bateria de 11/10 o do servidor estava sem aviso.**
- **AVISO DO `npm audit` INVESTIGADO E CORRIGIDO EM PARTE — 22/10/2026 (OK do usuário; aguarda a bateria no Windows).** (1) `follow-redirects` (alta; peça interna do `axios`): a 1.16.0 era vulnerável (credencial pode vazar num redirecionamento para outro site); a 1.16.1 foi publicada em 01/10/2026 e o aviso só surgiu depois da bateria de 11/10 (por isso aquela deu "nenhum aviso"). Risco real baixo (as chamadas com credencial vão a DataJud e Comtele; no navegador o frontend não usa essa peça). **CORRIGIDO** subindo só para 1.16.1 nos dois `package-lock.json` (nenhum outro arquivo; a diferença entre as versões é de ~13 linhas). Provado: audit do servidor = 0; testes rápidos 142/142 e 211/211; integração 563/563. (2) `react-router` (média, 2 avisos, só frontend): continua; só se resolve indo para a versão 7 (plano de modernização, adiado pelo usuário em 05/10); o aviso de renderização no servidor não se aplica (site só de navegador) e o de redirecionamento só importa se um endereço de navegação vier de texto digitado (em 05/10 nenhum `navigate`/`Link` fazia isso; NÃO reconferido agora). **Lição:** o `npm audit` só roda na bateria; conferir no começo de cada sessão e avisar aviso novo na hora.
- **BATERIA COMPLETA NO WINDOWS (22/10/2026, rascunho com o `follow-redirects` 1.16.1): TUDO PASSOU — 12/12 etapas.** Testes rápidos do servidor 142/142 e do frontend 211/211, integração 563/563 (14,3 min), Chromium 322/322 (61,4 min), build ok, nomes indefinidos: nenhum. **`npm audit` (produção): servidor = nenhum aviso; frontend = 2 médias (só o `react-router`, plano de modernização).** A correção do `follow-redirects` fica confirmada no Windows. Mesmo ruído esperado no log de sempre (não é defeito).
- **AVISO DIÁRIO DE ANDAMENTOS DO DATAJUD (porte da melhoria do SaaS de 22/10/2026) — FEITO no `rascunho` em 24/10/2026 (pedido e respostas do usuário: sim; botão "Atualizar DataJud" FICA; a consulta automática ao ABRIR a aba Andamentos SAIU; padrões do SaaS: consulta 2h, resumo 07:30, limpeza 3h30, canal "Não avisar" para todos; e-mail do resumo sai sozinho para quem escolheu; SEM escalonar Erick/Antônio; guardar só 6 meses de DataJud; apagar os andamentos antigos do DataJud nas bases do Erick/Antônio = DECIDIR DEPOIS, antes disso só um script que CONTA e NADA foi gerado; TEM SQL (versão 7): `sql_aviso_andamentos_datajud_para_heidi.sql`, o usuário JÁ rodou no banco local e deu PRONTO; Erick/Antônio NÃO; aguarda a bateria completa no Windows).** **Banco (versão 7):** mesma estrutura da migração 0040 do SaaS, sem `escritorio_id` (colunas `datajud_*` em `tblproc`, `novidade_em`/`avisado_em` em `andamento_processual`, `notificacoes.destino`, canal/escopo em `usuarios`, modo/horário em `configuracoes_escritorio`, tabela `datajud_tipos_andamento`). **Servidor** (pasta nova `backend/src/andamentosDatajud/`, arquivos ≤ 300 linhas, na lista de `quality/check-tamanho-relatorios.js`): `lote.js` (50 processos por pedido ao CNJ, 3 tentativas com 60 s, 4xx que não é 429 não insiste, resposta acima de 5 MB divide o lote), `gravar.js` (regra ÚNICA: só os últimos 6 meses, sem repetir, marca `novidade_em` depois da primeira leitura), `aplicar.js` (primeira leitura = só base; sem mudança no CNJ não regrava; guarda `datajud_ultima_movimentacao`), `selecionar.js`/`consultaNoturna.js`/`fila.js` (processos ativos, status que não encerra, tribunal coberto, não consultado hoje, "não achado" só depois de 7 dias; mesmo número em várias pastas = pedido uma vez; só roda com DataJud ligado e alguém com canal ≠ nenhum; um tribunal que recusa fica para a noite seguinte), `resumo.js`/`resumoHtml.js` (reserva `avisado_em` e grava o sino na MESMA transação; e-mail depois, até 30 processos; "meus" = responsável ou OAB do processo), `limpeza.js` (só `fonte='datajud'` com mais de 6 meses, em pedaços de 2.000), `agendamento.js` (cron 2h, resumo no horário configurado conferido a cada minuto, recuperação ao ligar o servidor, limpeza 3h30; ligado em `alertasService.js`), `configController.js` e `novidadesController.js` (3 rotas novas: `GET/PUT /configuracoes/datajud-avisos` só administrador e `GET /andamentos/novidades` com Processos/visualizar; `routes-contract` agora conta 334). O botão "Atualizar DataJud" (`andamentoController.executarSincronizacao`) usa o MESMO caminho de gravação (`datajudService.buscarMovimentos` agora devolve `achou` e `atualizado`). `JOIN_ULTIMA_ACAO` (Processos parados, Dashboard, Relatórios) passou a considerar `datajud_ultima_movimentacao`, que sobrevive à limpeza. `GET /notificacoes` e `/todas` devolvem `destino`. **Tela:** quadro "Aviso diário de andamentos (DataJud)" em Configurações > Integrações logo abaixo do DataJud (`AvisoAndamentosConfig.js` + `Pessoas` + `Tipos`), tela nova `/novidades-processos` (lazy, `pages/Novidades/NovidadesProcessos.js`, últimos 7 dias, escopo da pessoa; na lista `TELAS_LOGADAS` de acessibilidade), o sino vira link para ela quando a notificação tem `destino`, e abrir a aba Andamentos da pasta NÃO consulta mais o DataJud (só o botão). **Não feito / a lembrar:** `datajud_tipos_andamento` NÃO está em `TABELAS_LIMPAR` (guarda escolha do escritório, como as definições de etiquetas); a primeira noite só registra a base (ninguém é avisado); só pode haver UMA cópia do servidor (a quantidade real nos servidores NÃO foi conferida — liga com o P7); NUNCA foi rodado contra o CNJ de verdade dentro do sistema (os testes usam o CNJ falso); o SaaS ainda consulta ao abrir a aba (diferença que o usuário pediu aqui; o SaaS precisa ser ajustado numa sessão dele). **Provado:** servidor unitários 146/146 e integração 593/593; 4 arquivos novos de integração (`andamentos-noturna` 12, `andamentos-resumo` 9, `andamentos-config` 9 + `andamentos-lote` unitário 4) com CNJ falso (`tests/support/cnjFalso.js`); telas: `aviso-andamentos.spec.js` (3 testes) e `processos-pasta-andamentos.spec.js` reescrito (abrir a aba não consulta), qualidade/módulos/notificações/feriados passam; nomes indefinidos: nenhum. **Sabotagens: servidor 55 feitas, todas detectadas (2 só depois de reforçar o teste: e-mail no canal "sino" e limpeza de 3 meses); tela 6 feitas, todas detectadas.**
- **BATERIA COMPLETA NO WINDOWS (24/10/2026, rascunho com o aviso diário de andamentos do DataJud): TUDO PASSOU — 12/12 etapas** (servidor 146/146, frontend 211/211, integração 593/593, Chromium 326/326). Tudo marcado "aguarda a bateria" na entrada de 24/10 passou. **`npm audit` do servidor mostrou 3 avisos novos (body-parser alta, multer alta, nodemailer média; bibliotecas já usadas, avisos publicados depois de 22/10) — CORRIGIDOS no `rascunho` em 24/10/2026 (OK do usuário), só no `package-lock.json`: body-parser 1.20.8→1.20.9, multer 2.4.0→2.5.0, nodemailer 10.0.13→10.2.1; audit de produção = 0; testes rápidos 146/146 e integração de upload, documentos, relatórios, e-mail, pessoas e alertas 115/115 no ambiente da IA; aguarda a bateria no Windows.**
- **BATERIA NO WINDOWS (25/10/2026, rascunho com as correções de npm audit): 11/12; testes rápidos 146+211, integração 593/593, Chromium 325/326, `npm audit` do servidor = nenhum aviso (correção de body-parser/multer/nodemailer confirmada).** Única falha: `processos-lista.spec.js` "etiquetas pessoais e do escritório" (1,5 min, limite de 90 s) — DEFEITO DE TESTE, CORRIGIDO no `rascunho` em 25/10/2026 (OK do usuário; aguarda a bateria no Windows). **Causa (vídeo da falha + reprodução aqui):** a tela estava carregada e parada, com o resultado certo, enquanto o teste esperava: cada `aguardarTelaPronta` começa esperando `networkidle` por até 15 s e no Windows esse aviso às vezes não vem (o `helpers.js` já registrava isso); 2 esperas por busca e mais uma por clique de etiqueta somaram os 90 s, e o erro "30 s" é só a página sendo fechada pelo limite do teste. Reproduzido aqui com uma requisição que nunca termina (mesma mensagem, 1,5 min no teste antigo; o novo passou em 24 s). Correção: `comRecargaDaLista` no spec (espera a resposta de `GET /processos/pastas` e a página desenhá-la, `aguardarRespostaProcessada`), usada em `buscar` e nos cliques de etiqueta, limpar filtro e Próxima. O sistema não tem defeito (parado, a tela faz 0 pedidos). **Lição: `aguardarTelaPronta` (networkidle) não serve para esperar recarga de lista depois de uma ação; esperar a resposta do servidor.** Provado: arquivo inteiro da lista de Processos 10/10; nomes indefinidos: nenhum.
- **BATERIA COMPLETA NO WINDOWS (25/10/2026, rascunho com a correção do teste da lista de Processos): TUDO PASSOU — 12/12 etapas.** Testes rápidos do servidor 146/146 e do frontend 211/211, integração 593/593 (41,5 min), Chromium 326/326 (68,7 min; o teste das etiquetas da lista de Processos passou em 14,2 s), build ok, nomes indefinidos: nenhum, `npm audit` (produção): servidor = nenhum aviso; frontend = 2 médias (só o `react-router`, plano de modernização). Confirmados no Windows: correção de body-parser/multer/nodemailer e a correção do teste (`comRecargaDaLista`). Mesmo ruído esperado no log de sempre (não é defeito).
- **AUDITORIA EXTERNA DE 25/10/2026 (mono) — ITENS ACEITOS PELO USUÁRIO: 7, 2, 3b, 4 e 3a (nesta ordem; um commit por item no `rascunho`; SEM banco e SEM SQL; aguardam a bateria completa no Windows). Os itens 1 (rotas "só login"), 5 (credenciais), 6, 8, 9 e 10 foram EXCLUÍDOS da lista pelo usuário: NÃO propor de novo.**
  - **Item 7 — FEITO em 25/10/2026: link de "esqueci minha senha" usado por dois pedidos ao mesmo tempo.** Antes, os dois passavam juntos pela conferência e ambos trocavam a senha (a última vencia). Agora `redefinirSenha` (`authController.js`) gasta o link PRIMEIRO, dentro da transação, com `UPDATE ... WHERE usado = 0 AND expires_at > NOW()`; se não mudou nenhuma linha, desfaz e responde "Link inválido ou expirado". Provado: teste novo em `auth.integration.test.js` (dois pedidos juntos com senhas diferentes: um 200 e um 400, só a senha vencedora entra) falhava no código antigo (200 e 200) e passa no novo, 3 rodadas; arquivo inteiro 17/17.
  - **Item 2 — FEITO em 25/10/2026: primeiro administrador criado por dois pedidos ao mesmo tempo.** Antes, a conferência "já existe administrador?" ficava fora da transação: dois pedidos com logins diferentes passavam juntos e criavam DOIS administradores (reproduzido: 201 e 201). Agora `criarPrimeiroAdmin` (`authController.js`) valida os campos, gera o hash, pega uma trava nomeada do MySQL (`GET_LOCK('criar_primeiro_admin')`, funciona mesmo sem nenhuma linha no banco) e faz TODAS as conferências (administrador existente, setup concluído, login repetido) e o cadastro dentro dela, numa transação; a trava é solta no `finally`. Mensagens e códigos de resposta iguais aos de antes. Provado: teste novo em `auth.integration.test.js` (falhava com 201 e 201; agora 201 e 400, um só administrador), 3 rodadas; arquivo inteiro 18/18; testes rápidos do servidor passam.
  - **Item 3b — FEITO em 25/10/2026: conferências de vínculo da unificação de pessoas não são mais "engolidas".** Em `pessoasController.js`, nas unificações de pessoa física e jurídica, três conferências (local de perícia, pendência de documentos e aviso de idade da física) estavam dentro de um bloco que só registrava o erro no console e seguia: se o banco falhasse ali, o sistema entendia "sem vínculo" e unificava, apagando o duplicado. Agora o erro interrompe a unificação (resposta de erro interno, nada é apagado), como já era nas conferências do Financeiro. **Não foi mexido de propósito:** o bloco que MOVE as contas bancárias dos duplicados (`contas_bancarias_pf/pj`, "banco sem o script S3") continua tolerante — não é conferência e o desenho dele é outro; só mexer se o usuário pedir. Provado: teste novo em `pessoas.integration.test.js` (tira cada tabela do lugar por um instante: 5 casos, física e jurídica; todos falhavam com 200 e o duplicado apagado; agora 500 e os dois cadastros ficam), 2 rodadas; arquivo inteiro 41/41; testes rápidos 146/146.
  - **Item 4 — FEITO em 25/10/2026 (decisão do usuário: "pode codar inclusive o item 4"): excluir audiência ou perícia agora deixa registro no histórico GERAL.** Antes, o histórico próprio (`auditoria_audiencia` / `auditoria_pericia`) era apagado junto e nada ficava (quem excluiu, quando, o quê). Agora `excluir` de `audienciasController.js` e de `periciasController.js` grava em `logs_auditoria` (tabela `audiencia`/`pericia`, ação `excluir`, usuário, data/hora) um resumo em `dados_antigos` — audiência: processo, tipo, data, hora, modalidade, status, vara, responsáveis, publicação e se tinha ata/testemunha; perícia: processo, tipo, data, hora, status, perito e responsáveis —, DENTRO da mesma transação (se o registro falhar, nada é apagado). O histórico PRÓPRIO continua saindo junto, como era (decisão: só o geral ganha o registro). A tela de histórico do usuário (Configurações) já sabia mostrar a pasta pelo `processo_id` guardado em `dados_antigos`. Provado: 3 testes novos (`audiencias.integration.test.js` 2: registro com usuário/processo/status/data/hora e "tudo ou nada" com a tabela de histórico fora do ar; `pericias-pasta.integration.test.js` ampliado) falhavam no código antigo e passam no novo; integração COMPLETA 598/598 e testes rápidos 146/146.
  - **Item 3a — NÃO SERÁ FEITO (decisão do usuário, 25/10/2026: "deixa do jeito que está, é melhor").** Travar a pessoa na exclusão e na unificação só fecha a corrida de verdade se cada lugar que cria uma ligação com ela também a travar (~20 pontos de gravação em 6 módulos: processos, audiências, perícias, financeiro, pendências e comunicações). O usuário não quer mexer em tantos pontos por um risco quase teórico (duas pessoas ligando e apagando a mesma pessoa no mesmo milissegundo). NÃO propor de novo, a menos que ele peça. **Regra do usuário para auditorias: correção que obriga a mexer em muitos pontos do código para um risco baixo não se faz.**
- **BATERIA COMPLETA NO WINDOWS (25/10/2026, rascunho `f43f4cb` com os itens 7, 2, 3b e 4 da auditoria): TUDO PASSOU — 12/12 etapas.** Testes rápidos do servidor 146/146 e do frontend 211/211, integração 598/598 (45,9 min), Chromium 326/326 (73,5 min), build ok, nomes indefinidos: nenhum, `npm audit` (produção): servidor = nenhum aviso; frontend = 2 médias (só o `react-router`). Os 4 itens da auditoria (7, 2, 3b e 4) ficam CONFIRMADOS no Windows. Ruído NOVO esperado no log (vem dos testes novos, não é defeito): "Erro interno: Table '…logs_auditoria' doesn't exist" (teste "tudo ou nada" do item 4) e "Table '…pericia_local_reu / pendencia_documento / pessoas_avisos_idade doesn't exist" (teste do item 3b); ambos tiram a tabela do lugar por um instante de propósito. O `npm` do PC passou a avisar "1 package has install scripts not yet covered by allowScripts (esbuild@0.21.5)": é só um aviso do npm, não reprova nada; NÃO mexer a menos que o usuário peça.
- **"FAZENDO" DO PRAZO QUE NÃO SOME SOZINHO — FEITO no `rascunho` em 28/10/2026 (pedido e respostas do usuário; SEM banco e SEM SQL; SÓ no ProjetoAdvClaude; aguarda a bateria completa no Windows).** Causa achada (lida no código): uma rotina a cada 5 minutos (`liberarFazendoExpirados`) limpava todo "Fazendo" marcado há mais que `prazo_fazendo_timeout` (padrão 60 min; a tela só aceitava 5 a 480), contando desde o CLIQUE e não desde a última atividade; não existe código que limpe o "Fazendo" no logout. **O que mudou:** (1) Configurações > "Liberar prazo Fazendo automaticamente após (minutos) — **0 = nunca**" (servidor: 0 vale e grava 0; vazio/texto voltam a 60; negativo e absurdo = 400; a rotina não faz nada com 0). **Erick e Antônio já têm 60 gravado: depois de atualizados, o administrador precisa colocar 0 em Configurações** (não há script). (2) E-mails para a lista de alertas do administrador: novo e-mail **"PRAZOS EM FAZENDO"** com TODOS os prazos em Fazendo (qualquer vencimento; não concluídos nem cancelados; quem faz e há quanto tempo), enviado junto com os alertas nos mesmos horários (mesmo com os "atrasados" desligados; sem nenhum Fazendo não manda e-mail vazio); os e-mails "PRAZO PENDENTE HOJE" e "PRAZO ATRASADO" ganharam a coluna "Quem faz". (3) Botão "Sair": se a pessoa tem prazo em Fazendo (`GET /prazos/meus-fazendo`, rota nova, `routes-contract` conta 335), abre a janela `ModalFazendoAoSair` (lista com caixas; "Manter e sair" é o padrão, "Liberar marcados e sair", "Cancelar" continua no sistema); sem prazo sai direto; se a consulta falhar, sai normalmente. (4) Logout por INATIVIDADE (não dá para perguntar): `AuthContext.deslogar('inatividade')` guarda `fazendoAviso:<id>` no `localStorage` e o próximo login mostra a mesma janela uma vez só (`Layout.js`; o sinal só é apagado quando a resposta chega — o modo estrito do React roda o efeito duas vezes). Fechar a aba/navegador não pergunta (o Fazendo só fica). (5) "há N dias/h/min" ao lado de quem faz (`TempoFazendo`, na tela Prazos e na aba Prazos da pasta), só para o administrador, quem está fazendo e o responsável pelo prazo (`delegado_para`). **Lembrar:** sem expirar, um "Fazendo" esquecido trava o prazo para os outros (só o administrador mexe em prazo que outra pessoa faz): é para isso que o e-mail serve. Provado: servidor `prazos-pasta.integration.test.js` (3 testes novos: 0 = nunca, configuração, `meus-fazendo`) e `notificacoes-alertas.integration.test.js` (2 novos) passam; tela `e2e/prazos-fazendo.spec.js` (7 testes `@critical`: Sair com janela, Cancelar/liberar marcados, sem Fazendo sai direto, inatividade REAL com relógio falso de 16 min, login normal sem janela, "há N dias" por tipo de pessoa, Configurações com 0); `formatters.test.js` (`haQuantoTempo`); vitest 212/212; nomes indefinidos: nenhum. O teste de inatividade achou um defeito real do primeiro desenho (modo estrito do React).
- **BATERIA NO WINDOWS (28/10/2026, rascunho com o "Fazendo"): TRAVOU no fim de `prazos-pasta.integration.test.js` — DEFEITO DE TESTE, CORRIGIDO no `rascunho` (aguarda a bateria no Windows).** Tudo antes passou. Causa (REPRODUZIDA aqui: o arquivo antigo estoura 60 s sem encerrar; o novo termina em 9 s, 15/15): o teste "configuração do Fazendo" salva as configurações ~11 vezes e cada salvamento agenda o cron de alertas, deixando o processo de teste vivo. Correção: no fim do teste zera os horários no banco e chama `reagendarCronPrazos()`. Regra: teste que salva `/api/configuracoes/escritorio` deve parar o cron no final.
- **BATERIA NO WINDOWS (29/10/2026, rascunho com o "Fazendo" e o teste do cron corrigido): 11/12; integração 604/604 (a trava do cron SUMIU), Chromium 334/335.** Única falha: `ata-modal-controles.spec.js` "todas as janelas filhas" — DEFEITO REAL pequeno do sistema: `.btn:hover` deixa todo botão a 85% de opacidade e o botão de contorno "+ Cadastrar perícia" (azul `#1a56db` sobre `#eff6ff`) caía para `#3a6ee0` = contraste 4,3 (mínimo 4,5) quando o mouse ficava parado sobre ele. **CORRIGIDO no `rascunho` em 29/10/2026 (OK do usuário, opção 1):** `.btn-outline:hover` em `Layout.css` não é mais translúcido: fundo `#dbeafe` e letra `#1e3a8a`. Causa lida no código (conta do 85% bate com a cor medida); a falha NÃO foi reproduzida aqui (depende de o mouse estar parado sobre o botão). Provado: ata-modal-controles + qualidade (acessibilidade de todas as telas) 12/12; aguarda a bateria no Windows.
- **BATERIA COMPLETA NO WINDOWS (29/10/2026, rascunho `61c2c8f` com o contraste do botão de contorno): TUDO PASSOU — 12/12 etapas.** Testes rápidos do servidor 146/146 e do frontend 212/212, integração 604/604 (24,9 min), Chromium 335/335 (65,9 min), build ok, nomes indefinidos: nenhum, `npm audit` (produção): servidor 1 média (NOVO, não investigado) e frontend 2 médias (só o `react-router`). Confirmados no Windows: o "Fazendo" (0 = nunca, e-mail, Sair, inatividade), o Dashboard "Concluir", a correção do cron no teste e o contraste do botão de contorno. **Avisar o usuário:** o `npm audit` do servidor voltou a mostrar 1 aviso médio (na bateria de 25/10 era zero); conferir qual pacote.
- **DASHBOARD > "AUDIÊNCIAS SEM ATA": JULGAMENTO (SEM COMPARECIMENTO) MOSTRA "CONCLUIR" — FEITO no `rascunho` em 29/10/2026 (pedido e escolha do usuário: opção A, "somente para julgamento"; só consulta + tela, SEM banco e SEM SQL; aguarda a bateria completa no Windows).** O quadro listava o ato "sem comparecimento" (ex.: Julgamento - DOE) com "Registrar ata" e "Ata impressa", mas esse ato não tem ata (decisão de 10/10/2026: tem "Concluir"). Agora a consulta do Dashboard (`dashboardController.js`, `audiencias_sem_ata`) devolve também `modalidade` e `Dashboard.js` mostra **"Concluir"** no lugar de "Registrar ata" e **esconde "Ata impressa"** para `sem_comparecimento`; as outras modalidades não mudam. O julgamento continua na lista (é o lembrete de que falta concluir). **NÃO feito (perguntar ao usuário):** o botão (link `/audiencias/<id>`) só abre a tela Audiências: a tela lê apenas `status`, `data_de` e `data_ate` da URL e IGNORA o número da audiência, então ele não abre a janela de ata/conclusão da audiência certa (vale também para "Registrar ata" das audiências comuns, defeito antigo); o filtro `sem_ata=true` de `audienciasController.listar` também não exclui "sem comparecimento". Provado: `dashboard-sem-ata.integration.test.js` (servidor; falha sem a modalidade na consulta) e `e2e/dashboard-sem-ata.spec.js` (tela; falha no Dashboard antigo); qualidade + todas as telas 7/7; nomes indefinidos: nenhum.
- **DASHBOARD: "REGISTRAR ATA"/"CONCLUIR" ABREM DIRETO A AUDIÊNCIA CERTA + FILTRO `sem_ata` SEM OS ATOS "SEM COMPARECIMENTO" — FEITO no `rascunho` em 29/10/2026 (pedido e OK do usuário; SEM banco e SEM SQL; aguarda a bateria no Windows).** Antes o link `/audiencias/<id>` só abria a tela Audiências (a tela ignorava o número). Agora `Audiencias.js` lê o número do endereço, busca a audiência (`GET /audiencias/:id`) e abre a janela de ata ("Registrar Ata" ou "Concluir" no sem comparecimento); depois troca o endereço para `/audiencias` (a janela não reabre ao recarregar). Avisos em vez de janela: audiência que não está agendada/adiada ou usuário sem a permissão de ata ("Esta audiência não está disponível para registrar ata.") e audiência que ainda não chegou no horário. `audienciasController.listar` com `sem_ata=true` agora exclui `sem_comparecimento`; o quadro do Dashboard (consulta própria) CONTINUA listando o julgamento como lembrete de "falta concluir" (o filtro e o quadro agora diferem de propósito). Provado: teste de servidor novo em `dashboard-sem-ata.integration.test.js` (falha no código antigo), teste de tela novo em `dashboard-sem-ata.spec.js` (falha na tela antiga); audiências, ata e acessibilidade 14/14; vitest passa; nomes indefinidos: nenhum.
- **DASHBOARD > "AUDIÊNCIAS SEM ATA": JULGAMENTO (SEM COMPARECIMENTO) SAI DO QUADRO + QUADRO COM ALTURA FIXA E ROLAGEM — FEITO no `rascunho` em 29/10/2026 (pedido e OK do usuário: "sim"; SUBSTITUI a escolha anterior de 29/10 de mostrar "Concluir" no quadro; SEM banco e SEM SQL; aguarda a bateria completa no Windows).** A consulta do quadro (`dashboardController.js`, `audiencias_sem_ata`) agora exclui `modalidade = 'sem_comparecimento'` (o contador do sino `sem_ata` acompanha a lista) e a tela (`Dashboard.js`) perdeu os desvios de "Concluir"/sem "Ata impressa" (sempre "Registrar ata" + "Ata impressa"); a lista tem `maxHeight 260px` com rolagem por dentro (`role="region"`, `tabIndex`, `aria-label`), como "Processos sem movimentação". **Consequência avisada ao usuário:** não existe mais lembrete no Dashboard de ato "sem comparecimento" por concluir (só pela tela Audiências); um quadro separado "Atos sem comparecimento a concluir" foi OFERECIDO e NÃO pedido. Provado: `dashboard-sem-ata.integration.test.js` 2/2 (teste reescrito: julgamento fora, presencial dentro, contador igual à lista) e `dashboard-sem-ata.spec.js` no Chromium 2/2 (o teste de tela confere julgamento ausente e quadro rolável; NÃO rodei o teste novo contra o código antigo para provar que falha; o `firefox` do config da bateria não existe no ambiente da IA e foi ignorado). Erro do log do usuário `Unknown column 'datajud_ultima_movimentacao'`: o backup do banco local dele (29/10) estava na versão 5; ele rodou `sql_aviso_andamentos_datajud_para_heidi.sql` e deu "PRONTO", versão 7 registrada em 29/10/2026 11:17.
- **TELA AUDIÊNCIAS: COLUNA "VARA" — FEITO no `rascunho` em 03/11/2026 (pedido e OK do usuário: "sim, pode fazer assim"; só tela + um item de ordenação no servidor, SEM banco e SEM SQL; aguarda a bateria completa no Windows).** A tabela da tela Audiências (`Audiencias.js`) ganhou a coluna **Vara** logo depois de "Data / Hora" (antes de "Modalidade"): mostra a vara abreviada (senão o nome) e, numa linha menor embaixo, o fórum; sem vara (audiência "sem comparecimento" ou cadastrada sem vara) mostra "—". O cabeçalho ordena como os outros (`ordenar=vara`, `audienciasController.listar`: `COALESCE(vr.abrev_nome, vr.nome)`). A lista JÁ devolvia `vara_nome`, `vara_abrev_nome` e `vara_forum_nome`. **Só na tela Audiências; a aba Audiências da pasta NÃO mudou (já tem a coluna "Local").** Provado: `audiencias-vara-lista.integration.test.js` (servidor; 0/1 no código sem a ordenação, 1/1 com ela) e `audiencias-coluna-vara.spec.js` (tela, Chromium 1/1: posição da coluna, vara + fórum, traço sem vara, clique no cabeçalho); `audiencias.spec.js` e `qualidade.spec.js` (acessibilidade de todas as telas) passam; NÃO rodei o teste de tela contra a tela antiga (o cabeçalho "Vara" não existia lá).
- **COLUNA "VARA" SEM O NOME DO FÓRUM — CORRIGIDO no `rascunho` em 04/11/2026 (pedido do usuário, com print mostrando o fórum riscado/marcado em vermelho na tela: ele não quer o fórum ali, só a vara, ex.: "04ªVT/SP-ZL"; só tela, SEM banco e SEM SQL; aguarda a bateria completa no Windows).** A coluna tirou a linha menor com o nome do fórum (`vara_forum_nome`); mostra só `vara_abrev_nome` (senão `vara_nome`), sem traço nenhum. O servidor não mudou (continua devolvendo `vara_forum_nome`, só a tela parou de mostrar). Teste de tela ajustado (`audiencias-coluna-vara.spec.js`: confere que o fórum NÃO aparece mais na linha). Provado de verdade no Chromium do ambiente da IA: o teste passa.
- **AVISO DO `npm audit` DO SERVIDOR (03/11/2026) — CONFERIDO E CORRIGIDO EM PARTE (OK do usuário: "sim, pode fazer"; só `backend/package-lock.json`; aguarda a bateria no Windows).** CORREÇÃO DE UM ERRO MEU: eu havia dito que o aviso médio do servidor era do pacote `qs`; NÃO era (o `qs` está limpo). O que o `npm audit` (produção) mostrava: (1) `follow-redirects` 1.16.1, **alta** (peça interna do `axios`; credencial pode seguir um redirecionamento para outro site; risco real baixo: o servidor só chama endereços fixos de CNJ, DataJud, Comtele e AASP — lido em `cnjService`, `datajudService`, `andamentosDatajud/lote`, `smsService`, `aaspService`; a descrição completa do aviso NÃO foi lida, só o título) — **CORRIGIDO** subindo só para a 1.16.2 (publicada em 25/10/2026) no `package-lock.json`; a diferença entre as duas versões foi conferida (1 linha de código: `Array.isArray` no lugar de uma função própria, mais README e número da versão). (2) `minimatch` (média, 8 avisos na cadeia `exceljs`→`archiver`→`glob`): **NÃO MEXIDO de propósito** — a única correção oferecida é forçada, troca o `exceljs` e pode quebrar a exportação de Excel (regra já registrada na seção 8: não trocar o `archiver`). Resultado do audit de produção depois: alta 0, média 8. Provado: `npm ci` com o arquivo novo instala 1.16.2; testes rápidos do servidor 146/146; integração dos arquivos que usam a peça (andamentos, avisos, publicações, dashboard) 81/81. NÃO rodei a integração completa nem a bateria do Windows. **Lembrar:** o mantenedor do `follow-redirects` avisou no README que a manutenção está pausada por falta de verba (sem garantia de correções futuras); se aparecer outro aviso nessa peça, considerar trocar o `axios`.
- **DOCUMENTOS: `{{endereco_audiencia}}` AGORA LEVA O COMPLEMENTO DA VARA — FEITO no `rascunho` em 03/11/2026 (pedido e OK do usuário: "sim, pode fazer assim, como no exemplo"; SEM banco, SEM SQL e SEM mudar os modelos de Word; aguarda a bateria completa no Windows).** Causa (lida no código): o endereço completo da audiência (`montaBlocoAudiencia` em `backend/src/services/variaveisResolver.js`) usava só o complemento do FÓRUM (`tblforum.compl_end`); o complemento da VARA (`tblvara.compl_end`, ex.: "3º andar, sala 12") só saía na variável separada `{{complemento_vara_audiencia}}`. Agora o endereço leva os dois, o do fórum e logo depois o da vara: "Rua Tal, 100 - Bloco B - 3º andar, sala 12 - Centro - Campinas/SP - CEP 13000000"; sem um dos dois (ou só espaços) não sobra hífen. **Só `{{endereco_audiencia}}` mudou;** `{{endereco_forum}}` (bloco do processo) e `{{endereco_pericia}}` e as demais variáveis NÃO foram mexidas. Provado: teste novo em `documentos.integration.test.js` (4 casos: os dois complementos, só o da vara, só o do fórum, nenhum; falha no código antigo com o endereço sem o complemento da vara, passa no novo; arquivo 27/27) e testes rápidos do servidor 146/146. NÃO rodei a integração completa nem a bateria do Windows.
- **AVISO DO `npm audit` DO FRONTEND (03/11/2026) — CORRIGIDO (OK do usuário: "pode corrigir no frontend"; só `frontend/package-lock.json`; aguarda a bateria no Windows).** O mesmo `follow-redirects` (peça interna do `axios`), numa árvore de dependências separada do frontend, estava na 1.16.1 (**alta**). **CORRIGIDO** subindo também para 1.16.2 no `package-lock.json` do frontend (mesma versão e mesmo hash de integridade usados na correção do backend em 03/11/2026). Resultado do `npm audit --omit=dev` depois: alta 0, restam só as 2 médias do `react-router` (plano de modernização, de antes). Provado: `npm ci` instala a versão nova; testes rápidos do frontend 212/212. NÃO rodei a bateria completa (Chromium/integração) nem a bateria do Windows.
- **JANELA DE ACORDO: EDITAR O BRUTO DE UMA PARCELA NA MÃO REAJUSTA AS OUTRAS — FEITO no `rascunho` em 03/11/2026 (pedido e respostas do usuário: valor acima do total = recusar com aviso; sobra de centavo vai na última parcela livre; vale em Novo Acordo E Editar Acordo; com todas editadas na mão, só avisa ao salvar [como já era]; SEM banco e SEM SQL; aguarda a bateria completa no Windows).** Antes, editar o "Bruto" de uma parcela na tabela do acordo não mexia nas outras: a soma podia ficar diferente do "Valor total" (só um aviso de confirmação no Salvar avisava, sem ajudar a corrigir). Agora o **valor total do acordo é soberano**: toda vez que o usuário digita o Bruto de uma parcela na mão, as parcelas ainda **livres** (não recebidas — `status: 'pago'` — e não editadas na mão antes) se reajustam sozinhas, em partes iguais, para a soma de todas bater exatamente com o "Valor total (R$)"; a diferença de centavos (quando a divisão não é exata) fica na **última parcela livre**. Parcela já recebida e parcela já editada na mão antes NUNCA são mexidas por esse reajuste. Se o valor digitado, somado ao das parcelas já travadas, ultrapassar o total do acordo, a digitação é recusada com um aviso (nada muda). Se não sobrar nenhuma parcela livre (ex.: todas editadas na mão) e a soma não bater, comportamento igual a antes: só avisa ao clicar Salvar. Função pura nova `frontend/src/utils/acordoParcelas.js` (`recalcularParcelasAoEditarBruto`, com teste próprio em `acordoParcelas.test.js`), usada por `setBrutoManual` em `Financeiro.js` (`ModalAcordo`), ligada no `onChange` do campo "Bruto" da tabela de parcelas; vale igual em Novo Acordo e Editar Acordo (mesmo componente). Marca interna `_brutoManual` fica só no estado da tela (o servidor ignora campos que não conhece no corpo da parcela, conferido no código). Provado: `acordoParcelas.test.js` 6/6 (redistribuição igual, sobra de centavo na última livre, duas parcelas editadas só mexem nas demais, valor acima do total recusado sem mudar nada, parcela paga nunca mexida, sem parcela livre sobrando não quebra); testes rápidos do frontend 218/218; nomes indefinidos: nenhum.
- **BATERIA NO WINDOWS (03/11/2026, rascunho com o reajuste automático de parcelas): 11/12; 1ª rodada com 3 falhas no Chromium (336/339), 2ª rodada (repetição, sem mudar nada) com 334/337 — aviso meu, ver correção abaixo da contagem de testes da 2ª rodada.** O usuário rodou mono e SaaS ao mesmo tempo nessa bateria. Duas das falhas ("Informe a conta ou caixa de recebimento" não aparecia, em `financeiro-controles.spec.js` e em `processos-pasta-financeiro.spec.js` "Receber e desfazer parcela pela aba") **sumiram sozinhas na 2ª rodada** (passaram normal) — eram flakes de máquina sobrecarregada (duas baterias pesadas rodando juntas), não defeito; NÃO foi mexido nada nesse código. **A 3ª falha, "Editar acordo: ... pede confirmação", se repetiu IGUAL nas duas rodadas (determinística) — CONSEQUÊNCIA DIRETA do reajuste automático acima, não defeito:** reproduzida aqui com os números exatos do teste ("Acordo C8": total R$ 2.000,00, 2 parcelas de R$ 1.000,00; nenhuma recebida) na função pura `recalcularParcelasAoEditarBruto` — editar a parcela 2 para R$ 1.500,00 faz a parcela 1 virar R$ 500,00 sozinha e a soma nunca sai de R$ 2.000,00, então o aviso "Total do acordo alterado" nunca mais aparece nesse cenário (o teste antigo esperava o comportamento de ANTES do reajuste automático). **CORRIGIDO no `rascunho` em 03/11/2026 (OK do usuário: "pode corrigir o teste"):** o teste (`processos-pasta-financeiro.spec.js`, "Editar acordo") agora confere que a parcela 1 se ajusta sozinha para R$ 500,00 na própria janela (antes de salvar), que o Salvar grava direto sem pedir confirmação (o total continua R$ 2.000,00), e que o histórico registra "Valor bruto" nas DUAS parcelas (a editada e a que se ajustou). Provado de verdade no Chromium do ambiente da IA (não só lido): o teste corrigido passa sozinho e o arquivo inteiro `processos-pasta-financeiro.spec.js` (35 testes `@critical`) passa 35/35 — a mudança permanente da parcela 1 para R$ 500,00 não quebra nenhum teste seguinte que usa o mesmo "Acordo C8" (eles dependem do id da parcela, não do valor). NÃO rodei a bateria completa do Windows depois dessa correção de teste; só esse arquivo e a função pura.
- **PEDIDO ANOTADO (14/10/2026) — AINDA NÃO FEITO:** o campo "Nº de parcelas" do "Novo Acordo" (`Financeiro.js`, ~linha 2109; é `type="number"`) deixa digitar letras (o usuário mostrou "1jhgjhg"). Ele concordou que só pode entrar número. Plano: limpar tudo que não for dígito ao digitar/colar, conferir se há outros campos de quantidade com o mesmo defeito, teste de tela. Só tela, sem banco. Fazer depois do apenso, com o OK dele (já deu "anota para não esquecer"); o SaaS deve nascer sem esse defeito.
- **ÚNICAS pendências abertas:** (1) **P7** — conferir o PM2 no servidor real, FIM DE SEMANA, só quando o usuário avisar (falta saber: qual servidor primeiro e se inclui reiniciar a máquina); (2) **Plano de modernização** (seção 11): o NODE 24 JÁ ESTÁ FEITO nos 3 lugares (conferido pelo usuário em 07/10/2026: PC v24.17.0, Erick v24.18.0, Antônio v24.18.0; a bateria do Windows já roda nele) — NÃO propor nem pedir de novo; o que sobra do plano (Vite/Vitest e bibliotecas, uma por vez) só com OK dele e SEM insistir; (3) [FECHADO em 07/10/2026 — NÃO listar] dúvida sobre o CADASTRO de processo em pasta vazia: lido o código (`criarProcesso`), ele só reaproveita a pasta (trava com FOR UPDATE, não apaga nada, e a contagem vem depois da trava), então NÃO tem o defeito da renumeração.
- **RESOLVIDO/DESCARTADO — NÃO mencionar como pendência:** P1–P4, P5 (vai para a modernização), P6 (informativo), P8 (descartado), P9 (descartado), pastas vazias antigas (decidido: ficam como estão), achados (d)/(e) da lista de Pessoas e as pendências manuais do usuário (exportar Excel, `sql_atualizar_banco_para_heidi.sql`, Repassar, permissão) — o usuário disse em 07/10/2026 que fez todas as pendências dele.
- **Regra de trabalho:** testes rápidos e dirigidos a cada ajuste; bateria completa só depois de muitas alterações (usuário roda `TESTAR-COMPLETO.bat`).

O plano numerado (A1…D1) de `PLANO-TESTES-PROCESSOS.md` (raiz) foi concluído: tudo da tela de Processos entrou na bateria. Falta só o usuário rodar
`salvar_RASCUNHO_do_GIT_no_pc.bat` + `TESTAR-COMPLETO.bat` e enviar o "RESUMO DA BATERIA". Regra do protocolo (vale para trabalhos parecidos): ao achar erro,
PARAR e combinar o ajuste com o usuário antes de corrigir. Nada de desmembrar arquivos grandes (decisão dele) e nada no `main`.

**LEMBRETE OBRIGATÓRIO (pedido do usuário, 04/10/2026):** o usuário disse que vai tratar as pendências abaixo **mais para frente, depois de ajustar alguns erros
que o sistema está apresentando**. A IA deve **lembrá-lo delas** no início de uma sessão nova assim que ele terminar de falar dos erros atuais, e sempre que ele
perguntar "o que falta". Só tirar da lista com o OK dele. Detalhes de cada item: seção "PENDÊNCIAS GERAIS" do `PLANO-TESTES-PROCESSOS.md`.

- **CONFERÊNCIA REAL de 05/10/2026 (rascunho `8e1aa4b`)** — banco de teste descartável criado do `estrutura_banco.sql` + servidor do projeto, 886 chamadas em 316 rotas com entradas ruins (tipo errado, texto de 6.000 letras,
  id "abc", paginação negativa). Base de teste quase vazia: rota que NÃO deu 500 não está provada perfeita, só não deu "Erro interno". Estado exato das pendências abaixo (a lista antiga estava desatualizada):
- **P1, P2, P3 e P4 — FEITAS no `rascunho` em 06/10/2026 (OK do usuário: "pode corrigir junto com as outras pendências"; aguardam a bateria completa no Windows).** Levantamento feito no mesmo dia com uma sonda temporária (fora do Git) que chama TODAS as rotas de `routes/index.js` com entrada ruim (nome número/lista/6.000 letras, id "abc"/-1/gigante, página negativa/zero/texto, busca em lista, datas e valores inválidos, `%`/`_`): antes **34 rotas davam 500** (+1 achada depois: `GET /processos/pastas?busca[]=a`); agora **0**. Base de teste quase vazia: "não deu 500" não prova perfeição, só que não dá "Erro interno".
  **O que mudou (código):** (a) NOMES e textos dos cadastros auxiliares conferidos com `camposTexto.js` (`texto`/`lerTextos`) nos limites reais das colunas — tipos de prazo (100) e subtipos (150, tipo precisa ser número), tipos de audiência/perícia (100), documentos da pendência (150), forma de pagamento (60), instituição financeira (100, também o atalho "+ novo banco" de Pessoas, `criarBancoNoCatalogo`), modelos de documento (nome 150, descrição 300), freelancers (todos os campos; `lerDadosFreela` em `audienciasController`), motivo da reversão de audiência (300), dados do escritório (textos, horários `HH:MM` com `horaDoDia`, dias/minutos inteiros 1 a 100.000 — vazio/texto/zero voltam ao padrão, negativo ou gigante dá 400), novo compromisso da Agenda (título 150, descrição 5.000, data, horas, delegado e publicação numéricos; `dadosDoCorpo` devolve `{ erro }`). Limites de 5.000 (e-mails de alerta, mensagem de aniversário, descrição do compromisso) foram ESCOLHA da IA, não do usuário — ajustar se ele quiser. (b) **P4:** `comIdNumerico(handler, mensagem)` (agora em `utils/rotasSeguras.js`, a cópia que era de `processosController` passou a importar dali): id da rota que não é só dígitos (até 15) = 404 "não encontrado" — aplicado nas exportações de Prazos (tipos/subtipos), Audiências (tipos, freelas, ata impressa, reverter), Perícias (tipos), Pendências (tipos), Financeiro (formas de pagamento, instituições), Documentos (modelos) e Agenda (compromissos). (c) **P3:** `paginacao()` em Prazos, Publicações, Documentos > histórico e Financeiro > Consulta (padrões 30/30/50/50, máximo 100). (d) **P2:** `escaparLike` na busca de Tarefas (inclusive o "rotina interna"), Publicações, Pendências (lista e clientes), Perícias (busca de peritos da ata e relatório de peritos), freelas de Audiências e Financeiro > Consulta. (e) busca que não é texto (`?busca[]=a`) ou com mais de 200 letras = 400 em Publicações (também na exclusão em lote — busca inválida lá NUNCA vira "sem filtro", senão apagaria mais do que a tela mostra), Pendências e `/processos/pastas`.
  **Provado:** `backend/tests/integration/validacoes-cadastros.integration.test.js` (11 testes; 10 falham no código antigo e todos passam no novo; o 11º, de modelos, passa nos dois mas agora exige que o aviso fale do campo), testes rápidos novos (`horaDoDia`, `comIdNumerico`) 138/138 (servidor) e 180/180 (telas), integração completa 339/339, nomes indefinidos: nenhum, audit de produção 0; telas dos módulos tocados no Chromium 113/113 (+ Financeiro e Repassar 18/18 depois de trocar os CPFs fixos do teste por CPFs únicos — o banco de teste é compartilhado). **Ainda NÃO coberto:** o cadastro de banco por Controle > Instituições financeiras com acento/emoji (só tamanho), e telas Pessoas/Processos (não mexidas). Obs. de teste: o node-cron guarda UMA tarefa por objeto de opções compartilhado (`OPCOES_CRON`), por isso o teste do escritório só grava UM horário, senão o processo de teste não termina.
- **PESSOAS — testes de servidor criados em 05/10/2026 (`backend/tests/integration/pessoas.integration.test.js`, 25 testes, passam 25/25 e rodaram 3 vezes seguidas):** permissões de cada rota, física e jurídica (criar/editar/buscar/listar/excluir com bloqueios por vínculo e sem órfãos),
  responsável legal, avisos de idade, anotações, listas auxiliares, profissões (Controle), unificar (física e jurídica), exportar Excel, processos da pessoa, parabéns, WhatsApp/SMS/e-mail (só validações). **AINDA SEM TESTE DE TELA da ficha (`ModalPessoa`, abas e estados) — é o passo seguinte.**
  **ACHADOS no módulo Pessoas (confirmados rodando o sistema) e o que foi decidido pelo usuário em 05/10/2026 — "pode codar começando pelo pacote A e NÃO deixe os outros pacotes serem esquecidos":**
  **PACOTE A — FEITO no `rascunho` em 05/10/2026 (aguarda a bateria completa no Windows):** (1) nome em branco: criar e editar (física e jurídica) agora recusam nome vazio, só espaços, que não é texto, ausente e acima de 200 caracteres ("O nome é obrigatório" / "A razão social é obrigatória" / "muito longo (máximo 200 caracteres)");
  editar nunca apaga o nome. (2) anotação de atendimento: só grava se a pessoa EXISTE (404 senão; id "abc", 0 e negativo também = 404; conferência com FOR SHARE dentro da transação), texto obrigatório e de até **2.000 caracteres** (limite escolhido pelo usuário), aparado; editar anotação tem a mesma regra.
  (8b) o TIPO da anotação (física/jurídica) agora é decidido pela ROTA (`adicionarHistoricoFisica`/`adicionarHistoricoJuridica`), nunca pelo corpo. Também: `camposTexto.texto` ganhou a opção `feminino` ("obrigatória", "longa", "inválida").
  Provado: os 2 testes novos falham com o código antigo e passam com o novo; `pessoas.integration.test.js` 27/27 (3 rodadas); integração completa 307/307; testes rápidos 128/128; telas de Pessoas/anotações/cadastro rápido no Chromium (11/11 e 1/1). Script de conferência só-leitura (TEMPORÁRIO): `sql_conferir_nomes_vazios_e_anotacoes_orfas_para_heidi.sql` — mostra pessoas com nome vazio e anotações órfãs JÁ existentes no banco (se vier linha, avisar a IA antes de qualquer limpeza).
  **PACOTE B — FEITO no `rascunho` em 05/10/2026 (aguarda a bateria completa no Windows): aviso claro 400 no lugar de "Erro interno" em Pessoas.** Novo leitor `backend/src/utils/dadosPessoa.js` (usa `camposTexto.js`) confere TODOS os campos da física e da jurídica antes de gravar, com os limites reais das colunas:
  nome/razão 200; RG, órgão do RG, PIS 20; CTPS número 30 e série 20; pai/mãe 200; CEP 9; logradouro 200; número do endereço 10; complemento, bairro, cidade 100; UF 2; nome fantasia 200; inscrição estadual 30 (só no cadastro da empresa — na edição ela não é gravada); telefone 20, tipo do telefone 100, e-mail 150;
  **observações 5.000 caracteres (limite escolhido pelo usuário em 05/10/2026; a IA havia proposto 15.000)**; CPF e CNPJ só como TEXTO (número perderia o zero da frente), guardados só com dígitos, até 11 e 14 números; data de nascimento = dia que existe (aceita o horário que a tela às vezes manda e descarta);
  ids das listas de escolha (profissão, estado civil, gênero, nacionalidade, parentesco, responsável) precisam ser número inteiro (vazio e 0 = não informado; número que não existe mais = 409 "recarregue"); telefones/e-mails/contas precisam ser LISTA; campos de texto agora são gravados APARADOS (sem espaços nas pontas).
  Contas bancárias (`conferirConta` em `pessoasController.js`): agência 20, número 30, chave PIX 150, titular 200, documento do titular até 18 números, observação 5.000, id da conta e do banco numéricos — erro vira 422 com a mensagem. Auxiliares (`/pessoas/auxiliares/:tipo`) e profissões do Controle: nome de texto e até 50 (gênero, estado civil, nacionalidade, parentesco) ou 100 (profissão, banco).
  Fora do escopo (continua no P1): o cadastro de banco pela tela de Controle > Instituições financeiras (`instituicaoFinanceiraController`) não foi tocado.
  Provado: os 6 testes novos falham com o código antigo (0/6) e passam com o novo; `pessoas.integration.test.js` 34/34 (3 rodadas), inclui um teste de IDA E VOLTA (o que a tela recebe ao abrir a ficha volta no salvar, física e jurídica, sem erro e sem perder nada); integração completa 314/314; testes rápidos 132/132 (4 novos do leitor); nomes indefinidos: nenhum; telas de Processos que usam Pessoas no Chromium 11/11.
  **TESTE DE TELA da ficha de PESSOA FÍSICA — criado em 05/10/2026 (`frontend/e2e/pessoas-ficha-fisica.spec.js`, 14 testes: nova, validações, CPF, responsável legal, avisos de idade, CTPS/telefones/e-mails, listas "…", CEP, contas bancárias, editar com ida e volta, detalhes travado, acessibilidade).** **Ficha da pessoa JURÍDICA: teste criado em 05/10/2026 (`frontend/e2e/pessoas-ficha-juridica.spec.js`, 11 testes: nova, validações, CNPJ incl. duplicado, Em Recuperação Judicial, telefones/e-mails, CEP, contas bancárias, editar com ida e volta, cancelar/erro do servidor, detalhes travado, acessibilidade; as 2 fichas juntas 25/25).** **ACHADO DA FICHA DA EMPRESA — CORRIGIDO em 06/10/2026 (OK do usuário): ela gravava e-mail inválido (ex.: "email-sem-arroba") porque a conferência do formato no salvar só existia para pessoa física; agora `emailsConferem()` em `Pessoas.js` vale para as duas (aviso na faixa da janela, nada é gravado). Teste da ficha jurídica 11/11; o passo novo falha no código antigo.** **LISTA de Pessoas: teste de tela criado em 05/10/2026 (`frontend/e2e/pessoas-lista.spec.js`, 12 testes: colunas, busca com/sem máscara e curingas, paginação, exportar Excel físicas e jurídicas com o arquivo baixado, menu ⋮ e "Qtde Proc", excluir (confirmação e bloqueio por vínculo), unificar pessoas e empresas, falha do servidor, usuário não administrador; as 3 telas de Pessoas juntas 37/37).**
  **ACHADOS da lista (aguardam decisão do usuário; NADA foi mudado):** (a) o menu ⋮ (`MenuAcoes.js`, usado no sistema todo) NÃO fecha com ESC — só clicando fora ou rolando; (b) a janela "Confirmar exclusão" diz "O registro ficará inativo e não aparecerá mais nas listagens", mas o servidor APAGA de verdade (DELETE; confirmado no código e no teste de servidor); (c) o número da coluna "Qtde Proc" é um `<span onClick>` (sem teclado/foco): quem usa só teclado não abre os processos; (d) no navegador de teste o arquivo exportado de Pessoas físicas aparece como "download" (sem nome e sem .xlsx) quando o nome tem acento ("Pessoas Físicas - ...") — a tela pede o nome certo; NÃO sei se acontece no Chrome do usuário (confirmar com um clique real no Windows); (e) busca com letras E números (ex.: "Paginada 1") também casa CPF/telefone pelos números (P6, desenho antigo).
  **Achados (a), (b) e (c) da lista — CORRIGIDOS em 05/10/2026 (OK do usuário):** `MenuAcoes.js` agora fecha com ESC (foco volta ao botão ⋮, `aria-expanded`/`data-esc-lista-aberta` para as janelas ignorarem o mesmo ESC; teste rápido novo falha no código antigo); a confirmação de exclusão diz que o cadastro é APAGADO (e recusado se houver vínculos); o número de "Qtde Proc" virou botão (abre por teclado). Continuam abertos (d) e (e).
  **Lista para quem só VISUALIZA — PROVADO e CORRIGIDO em 06/10/2026 (OK do usuário):** a lista mostrava "+ Nova", "Editar" e "Excluir" a quem só tinha "visualizar" (o servidor respondia 403). Agora "+ Nova Pessoa…" exige `cadastrar`, "Editar" (menu e botão dos Detalhes) exige `alterar`, "Excluir" exige `excluir`; "Anotações de atendimento" ficou como estava (decisão dele). Teste novo em `pessoas-lista.spec.js` (13/13; falhava antes). Falta: acessibilidade em outros estados/permissões.
  Correções feitas com OK do usuário (05/10/2026): select "Tipo da conta" ganhou rótulo; botão Salvar da ficha deixou de pular o aviso "dígito com mais de 2 caracteres" (e a 2ª confirmação "Campos sem informação" não some mais); campo Observações não é mais convertido para Title Case; ESC dentro do mini-formulário "…" fecha só ele.
  **Contraste dos avisos pequenos de erro — CORRIGIDO em 05/10/2026 (OK do usuário):** o vermelho claro `#e74c3c` (3,82:1) foi trocado pelo `#b91c1c` (já usado em 35 lugares) nos 8 avisos "⚠️ ..." de e-mail, CPF, CNPJ, data, nome, CEP (Pessoas, `LinhasContato.js`, Foruns, Audiências). Teste da ficha da pessoa física: 14/14.
  **BATERIA NO WINDOWS (05/10/2026, máquina lenta: Chromium ~43 min, frontend 96 s contra 18 s no ambiente da IA) — 5 falhas, todas de TESTE (nada do sistema), corrigidas com OK do usuário:** abrir "Editar" na ficha física (menu fechava quando a lista recarregava), aba Andamentos "Parar consulta" (consulta simulada de 4 s fixos acabava antes do clique — agora fica pendurada até o teste soltar), `violacoesGraves` (helpers.js) agora repete se a página recarregar no meio, testes rápidos do frontend esperam até 5 s em `waitFor`/`findBy` (`tests/setup.js`), e o contraste do aviso de e-mail (já corrigido antes). Causa de lentidão = hipótese forte, não provada; a prova é a próxima bateria no Windows.
  **BATERIA NO WINDOWS (06/10/2026, rascunho `0cf7eb9`): 11/12 etapas OK; testes rápidos 132/132 e 176/176, integração 319/319, Chromium 186/187. Única falha: `pessoas-ficha-fisica.spec.js` "Contas bancárias…" — era de TESTE (o menu ⋮ da linha sumia no meio do clique em "Editar" quando a lista recarregava e o teste esperava 150 s). `abrirEdicao` (ficha física e jurídica) agora faz abrir menu + clicar + esperar dados na MESMA tentativa, com nova tentativa se o menu sumir; as 2 fichas 25/25. `npm audit` (produção) do backend mostrou 2 avisos novos (compression alta, proxy-addr crítica) — CORRIGIDOS em 06/10/2026 (OK do usuário): `compression` 1.8.1→1.8.2 e `proxy-addr` (dentro do Express) 2.0.7→2.0.8, só no `package-lock.json` (package.json e código intactos); audit de produção = 0; testes rápidos 132/132 e integração 319/319 no ambiente da IA. Aguarda a bateria completa no Windows.**
  **BATERIA NO WINDOWS (06/10/2026, rascunho `55bc92b` — com compression/proxy-addr novos): 11/12 etapas OK; testes rápidos 132/132 e 176/176, integração 319/319, `npm audit` do servidor = nenhum aviso, Chromium 187/188. Os 3 testes de Pessoas que falharam antes (Contas bancárias, Editar, Lista só visualiza) PASSARAM. Única falha: `processos-lista.spec.js` "etiquetas pessoais e do escritório" — estourou o limite de 45 s POR TESTE (45,6 s; passou em 23 s na rodada anterior): teste longo com ~25 esperas de tela, em máquina lenta. Era de TESTE (nada do sistema): `playwright.config.js` agora dá 90 s por teste (o limite de cada verificação continua 8 s); outros testes longos também passavam de 40 s (37–43 s) e estavam no mesmo risco. Arquivo da lista de Processos 10/10 no ambiente da IA. CORREÇÃO DE DIAGNÓSTICO: o teste parou na PRIMEIRA pesquisa (não somou lentidão); a causa do travamento NÃO é conhecida (10/10 seguidas aqui). Por isso `aguardarTelaPronta` (`frontend/e2e/helpers.js`) agora tem limite próprio de 30 s e, se estourar, o erro traz o retrato da tela (endereço, nº de `.loading`, trecho com "Carregando"); provado com uma tela presa de propósito. Se travar de novo, ler essa mensagem na bateria. Aguarda nova bateria.**
  **BATERIA NO WINDOWS (06/10/2026, rascunho `dcd3c3e`, ANTES da pesquisa de Audiências/Perícias/Prazos): 11/12 etapas OK; testes rápidos 132/132 e 176/176, integração 319/319, audit do servidor = nenhum, Chromium 187/188 (o teste da lista de Processos que travou antes PASSOU em 20 s). Única falha: `pessoas-ficha-fisica.spec.js` "Editar: abre com tudo preenchido…" — no passo "mudar de verdade" a cidade digitada ("Valinhos") não foi gravada (ficou "Campinas") embora o aviso "Pessoa atualizada" tenha aparecido: o que foi digitado foi sobrescrito pelos dados da ficha que chegaram DEPOIS. Era de TESTE (hipótese forte, não provada): `waitForResponse` do Playwright resolve quando o navegador recebe a resposta, mas a PÁGINA ainda precisa processá-la e redesenhar; em máquina lenta o teste digitava antes disso. Correção: `aguardarRespostaProcessada` (`helpers.js`: espera o corpo terminar + 2 quadros desenhados) em `abrirEdicao`/`abrirDetalhes` das fichas física e jurídica. NOTA: a ficha também mostra o nome vindo da LISTA antes de a resposta chegar, então "o nome apareceu" não prova que a ficha carregou.**
  **PACOTE C — FEITO no `rascunho` em 05/10/2026 (aguarda a bateria completa no Windows) — listas e buscas de PESSOAS (física, jurídica, "escolher pessoa" e as 2 exportações):** (5) página/limite: usam `paginacao()` (negativo, zero, texto ou lista viram o padrão: página 1, 20 por página, máximo 100; a resposta devolve os valores já corrigidos);
  (6) o termo de busca precisa ser TEXTO (`?busca[]=a` dá aviso 400 "A busca inválida"), aparado e de até 200 caracteres; (7) `%` e `_` são procurados como texto (`escaparLike`, também na ordenação do "escolher pessoa");
  **(8a) busca COM OU SEM MÁSCARA (regra do usuário):** função `padroesDeBusca` em `pessoasController.js`. CPF e CNPJ (gravados só com dígitos) são achados com ou sem pontuação (já era assim para CPF); quando o termo é um NÚMERO digitado com ou sem máscara (só dígitos e `( ) . - / +`, com 3 ou mais dígitos),
  o telefone (física e jurídica), o RG e o PIS são comparados ignorando a máscara de quem foi gravado ("19988776655" acha "(19) 98877-6655" e o contrário). Termo com letras (nome) NÃO entra nessa regra (senão "Maria 2" acharia todo telefone com 2). Por desenho antigo (P6), um termo com letras e números continua usando os números dele na busca de CPF/CNPJ.
  Provado: os 4 testes novos falham com o código antigo (0/4) e passam com o novo; `pessoas.integration.test.js` 39/39 (3 rodadas); integração completa 319/319; testes rápidos 132/132; nomes indefinidos: nenhum; telas de Processos que buscam pessoas (partes, cadastro rápido, ver cadastro, anotações) no Chromium 5/5. Os testes antigos do pacote C (pasta `backend/tests/pendentes`) foram incorporados ao teste de Pessoas e a pasta foi apagada.
- **BATERIA COMPLETA NO WINDOWS (06/10/2026, rascunho com P1–P4, Repassar no menu, permissão de exportar e pesquisa de Audiências/Perícias/Prazos): TUDO PASSOU — 12/12 etapas.** Testes rápidos do servidor 138/138 e do frontend 180/180, integração 339/339 (25 min), Chromium 198/198 (46 min), build ok, nomes indefinidos: nenhum, audit do servidor = nenhum aviso; audit do frontend = 2 médios (só ferramentas de desenvolvimento, INFO). As linhas "Erro interno: … foreign key constraint fails" no log da integração são o ruído esperado dos testes que mandam id inexistente de propósito (o servidor responde 409). Primeira bateria 100% limpa desde o início dos testes de Pessoas; a falha antiga "etiquetas pessoais" da lista de Processos passou em 21 s, e as 3 telas de Pessoas e o Repassar passaram. Pendente do usuário (não é teste): clicar "Exportar Excel" em Pessoas Físicas no Chrome do Windows e informar o nome do arquivo (achado (d)); conferir a tela de Relatórios depois de rodar `sql_atualizar_banco_para_heidi.sql` no banco local; experimentar a pesquisa e o "Repassar" na tela.
- **BATERIA COMPLETA NO WINDOWS (07/10/2026, rascunho com submenu, "Repassar" sem nome, endereço do perito, "um só local" e correção da corrida na renumeração): TUDO PASSOU — 12/12 etapas.** Testes rápidos do servidor 138/138 e do frontend 180/180, integração 342/342 (11,7 min), Chromium 199/199 (47 min; só os testes `@critical` entram nessa bateria — os 2 testes de tela de Perícias sem essa marca, "um só local" e "perito com endereço incompleto", passaram só no ambiente da IA), build ok, nomes indefinidos: nenhum, audit do servidor = nenhum aviso, audit do frontend = 2 médios (só desenvolvimento, INFO). As linhas "Erro interno: … foreign key constraint fails" no log são o ruído esperado (ver abaixo). Tudo o que estava marcado "aguarda a bateria completa no Windows" acima passou nessa rodada.
- **SUBMENU do menu ⋮ SOBREPOSTO — CORRIGIDO no `rascunho` em 06/10/2026 (OK do usuário; achado dele na tela do acordo da Bruna: "Repassar ao parceiro (nome comprido)" ficava por cima de "Histórico").** Causa: o painel do submenu em `MenuAcoes.js` tinha largura fixa de 210 px e itens sem quebra de linha; o texto passava da borda e, ao abrir para a esquerda, invadia o menu principal. Agora o painel acompanha o texto (mínimo 210 px, máximo 340 px, acima disso quebra em 2 linhas), mede a largura real depois de desenhado (`useLayoutEffect`) e encosta na borda do MENU (não do botão), à direita ou à esquerda conforme caiba. Vale para todos os submenus do sistema (Etiquetas, Pasta, Financeiro); os curtos ficam iguais. Provado: passo novo no teste "submenu" de `processos-pasta-financeiro.spec.js` (painéis não se cruzam e o texto cabe) falha com o `MenuAcoes` antigo e passa com o novo; `MenuAcoes.test.js` 3/3; telas de etiquetas (lista e pasta) 7/7. **Regra de teste combinada com o usuário (06/10/2026): a IA roda só testes RÁPIDOS e DIRIGIDOS (vitest do arquivo + o teste de tela do assunto + vizinhos que usam o mesmo componente) a cada ajuste; a bateria completa do Chromium fica para depois de MUITAS alterações juntas, quando o usuário rodar `TESTAR-COMPLETO.bat`.**
- **ENDEREÇO DO PERITO COMO LOCAL DA PERÍCIA — FEITO no `rascunho` em 07/10/2026 (pedido do usuário; "do jeito recomendado"; aguarda a bateria completa no Windows).** Em "Nova Perícia"/"Editar Perícia" (`Pericias.js`), ao escolher o perito aparece, na lista "Onde será realizada a perícia?", a opção **"Endereço do perito — Nome"** com o endereço por extenso; vem DESMARCADA (sugestão). Marcar COPIA o endereço do cadastro do perito para o LOCAL MANUAL (nome "Consultório do perito Nome", editável) — a perícia guarda o endereço nos próprios campos de local, então comunicado, e-mail ao perito, agenda, relatórios e histórico não mudaram; SEM mudança de banco e SEM script SQL. Desmarcar limpa a cópia; editar a cópia desmarca a caixa (já não é igual ao cadastro); trocar o perito tira a cópia do perito anterior; perito com endereço incompleto (falta logradouro, número, bairro, cidade ou UF) aparece desabilitado com aviso; se o local manual já tem outro conteúdo, avisa e NÃO sobrescreve. Ordem na janela (decisão do usuário, 07/10/2026): o campo "Perito" fica LOGO ACIMA de "Onde será realizada a perícia?" (antes ficava no fim da janela). **UM SÓ LOCAL (decisão do usuário, 07/10/2026: "nenhuma perícia pode ser realizada em 2 lugares ao mesmo tempo"):** as 3 opções (endereço de UM réu, endereço do perito, "Digitar outro endereço") são bolinhas de escolha única (também na janela "Cadastrar perícia da ata"); o servidor recusa com 400 "A perícia só pode ter um local" mais de um réu, ou réu + endereço digitado (`validarLocaisPericia`, `criarPericiaDaAta`). Perícias antigas com 2 locais abrem, mas só salvam depois de escolher um. **"Local" é só o ENDEREÇO (e mais nada):** a cópia do perito não leva mais nome de referência ("Consultório do perito…"), e a coluna "Local" da lista (aba Perícias da pasta) mostra o endereço por extenso (`local_endereco`, calculado em `listar`: endereço digitado/do perito, senão o do réu; perícia antiga só com nome continua mostrando o nome). O evento do Google usa o endereço também. Provado: `pericias-pasta.integration.test.js` 15/15, `processos-pasta-pericias.spec.js` 22/22, ata 7/7, pesquisa 5/5.
Os 3 caminhos: endereço do réu, endereço do perito e endereço novo (local manual). **Limite desenhado:** o endereço do perito usa o campo de local manual, então NÃO combina com outro endereço digitado na mesma perícia (combina com réus marcados); se o usuário precisar dos dois, o desenho muda. Servidor: nova rota `GET /pericias/perito-endereco/:id` (`enderecoDoPerito`; só pessoa física com profissão "Perícia…" e ativa; permissão de ver Perícias, sem exigir Pessoas; id ruim = 404). Provado: `pericias-pasta.integration.test.js` 14/14 (teste novo), `routes-contract.test.js` agora conta 317 rotas, `processos-pasta-pericias.spec.js` 21/21 (3 testes novos), testes rápidos 180/180 e 138/138, nomes indefinidos: nenhum.
- **P5** — Migração do react-router para a versão 7 — **ADIADA POR DECISÃO DO USUÁRIO (05/10/2026): NÃO FAZER AGORA.** Ele avaliou que o retorno é pequeno e o risco, grande; o assunto passa a fazer parte do
  "plano de modernização" (seção 11). Análise feita em 05/10/2026, numa cópia descartável fora do projeto (nada mudou no código): trocar `react-router-dom` `^6.21.0` → `^7.18.4` altera SÓ `package.json` e
  `package-lock.json` (nenhum `.js` muda; todos os `navigate()`/`Link` do código usam caminho absoluto). Resultado na cópia: Vitest 175/175, build OK (pacote principal 316 → 334 kB), checagem de nomes igual, `npm audit` de
  produção 0, os 2 avisos "Future Flag" somem, sem mexer em `vite.config.js`. Telas completas (166) rodadas 2 vezes na versão 7: 163/166 e 164/166 — as 2 falhas fixas são o defeito de teste de horário descrito abaixo (falham igual
  na versão atual); 1 falha do "Novo Prazo" ocorreu UMA vez e não se repetiu (sozinho 3/3 na v7 e 1/1 na v6): causa NÃO conhecida. Advisories que justificam a troca: abertura de redirecionamento (`Link`/`useNavigate`, só corrigido a partir da 7.18.4)
  e um de renderização no servidor (não se aplica a este SPA). Se for retomado: não silenciar os avisos com `future` (gambiarra); fazer a migração de verdade.
- **Defeito de TESTE de horário — CORRIGIDO em 05/10/2026 (OK do usuário):** `frontend/e2e/processos-pasta-tarefas.spec.js` calculava "hoje" (`hojeMais`) com o relógio da máquina, enquanto o sistema usa o horário de Brasília; em máquina em UTC, entre 21h e meia-noite
  de Brasília, "Nova tarefa" e "Editar tarefa" falhavam por 1 dia. Agora usa `America/Sao_Paulo`, como o teste de Prazos. Provado: com a máquina de teste num fuso atrasado (`TZ=Etc/GMT+12`) o teste antigo falhava e o novo passa (arquivo inteiro de Tarefas, 10/10).
  **Mesmo defeito em `frontend/e2e/processos-pasta-audiencias.spec.js` (~linha 184, escolha do "mês seguinte") — CORRIGIDO em 05/10/2026 (OK do usuário):** só aparecia no último dia do mês, entre 21h e meia-noite de Brasília, em máquina em UTC.
  Provado com "agora" simulado em 31/10 23:30 de Brasília numa máquina em UTC (expressão antiga dava 12/2026; a nova dá 11/2026, certo); arquivo inteiro de Audiências 15/15.
- **P9 — Buscas com e sem máscara fora de Pessoas — DESCARTADO por decisão do usuário (06/10/2026): "achei o risco muito alto, e não posso quebrar o sistema nesta altura dos trabalhos; nem marca para depois, já descarta logo esse serviço, a menos que seja muito necessário".** NÃO propor de novo, NÃO listar como pendência. Só reabrir se ele pedir, ou se aparecer falha real de uso (usuário sem achar um processo/telefone). Pessoas (pacote C) já está feito e fica como está.
  Para registro (leitura de 06/10/2026, nada alterado): Perícias, Financeiro > Consulta, Publicações e a lista de Processos procuram o número do processo como digitado.
- **PESQUISA em AUDIÊNCIAS, PERÍCIAS e PRAZOS — FEITO no `rascunho` em 06/10/2026 (commit `2f9791f`; OK do usuário para começar sem esperar a bateria; aguarda a bateria completa no Windows).** Servidor: peça única `backend/src/utils/buscaFrase.js` (`lerBuscaFrase`, `condBuscaFrase`) usada por `audienciasController.listar`, `periciasController.listar` e `prazosController.listar` (parâmetro `busca`; o antigo `numero_processo` de Prazos foi REMOVIDO e o número só com dígitos continua achando o gravado com máscara); os COUNT ganharam as mesmas junções. Tela: componente único `frontend/src/components/ui/CampoPesquisa.js` (350 ms + "Limpar pesquisa"). Provado: `busca-frase.integration.test.js` 8/8 (0/8 no código antigo), `busca-frase.test.js` 4/4, `CampoPesquisa.test.js` 4/4, `pesquisa-listas.spec.js` 5/5 (3 rodadas, 15/15); testes rápidos 136/136 e 180/180; telas que já existiam (pastas de Prazos/Audiências/Perícias, ata, acessibilidade de todas as telas) 58/58. Descrição do pedido original (para histórico): (só começar DEPOIS do "RESUMO DA BATERIA" do Windows ficar limpo, para não trocar arquivos no meio do teste; ele já aprovou o plano, falta só o sinal de início): hoje essas duas telas NÃO têm pesquisa por texto (só Status, datas, atalhos e etiqueta). Fazer um campo igual ao de Processos (espera 350 ms depois de digitar, botão "Limpar pesquisa"), que procura a FRASE DIGITADA INTEIRA como um bloco só (uma palavra ou várias na mesma ordem, ex.: "José e maria"; NÃO separar em palavras, NÃO fazer "ou"), SEM diferenciar acento e maiúscula (o banco já é `utf8mb4_0900_ai_ci`; provar com teste que "jose" acha "José"), junto com os filtros existentes (total e páginas acompanham), com `%`/`_` como texto (`escaparLike`) e termo inválido sem erro 500. Audiências: procura em partes (autores e réus), título, nº do processo, pasta, tipo, modalidade, responsável, vara e fórum. Perícias: mesmos tipos de campo (partes, título, nº do processo, pasta, tipo, perito, responsável, local); conferir o código real antes. Testes novos de servidor e de tela (devem falhar antes e passar depois). **PRAZOS entra no mesmo pedido (OK do usuário):** hoje o campo "Número do Processo" só age com 3 ou mais DÍGITOS (letras são ignoradas sem aviso) e acha o número com e sem pontuação (`prazosController.listar`, parâmetro `numero_processo`; teste de tela da aba Prazos usa esse campo). Vira o mesmo campo "Pesquisar" (frase inteira, sem acento/maiúscula; procura número do processo, partes, título, pasta, descrição, tipo/subtipo do prazo, responsável e quem faz), MANTENDO o comportamento antigo do número com/sem pontuação (não pode regredir; atualizar o teste de tela de Prazos). Status, Responsável, Vencimento, "Mostrar concluídos", "Limpar filtros" e "+ Novo Prazo" não mudam.
  **SEM REDUNDÂNCIA DE CÓDIGO (exigência do usuário, 06/10/2026):** uma função ÚNICA no servidor para busca por frase (valida texto, aparar, máximo de caracteres, `escaparLike`; cada módulo só informa os campos) e UM componente único de campo de pesquisa na tela (espera 350 ms + "Limpar pesquisa"), reaproveitados nas 3 telas, com testes próprios. NÃO mexer agora em Processos, Pessoas e Tarefas (já estáveis e testadas; só migrar se o usuário pedir).
- **"REPASSAR" NO MENU ⋮ DA PARCELA — FEITO no `rascunho` em 06/10/2026 (OK do usuário: "pode aplicar com submenu, mas mantenha o que já existe"; aguarda a bateria completa no Windows).** Em `Financeiro.js` (`AcordoBloco`, usado em Financeiro > Por processo e na aba Financeiro da pasta): a parcela RECEBIDA com repasse pendente ganha "Repassar" no menu; com um só repasse pendente abre direto a janela `ModalRepasse`; com cliente E parceiro pendentes vira submenu ("Repassar ao cliente" / "Repassar ao parceiro" — o nome do parceiro NÃO vai no item do menu por falta de espaço, decisão do usuário em 07/10/2026; ele aparece na coluna Parceria e na janela do repasse). Vale só para ESSA parcela; exige permissão `financeiro/alterar`; a aba "Repasses pendentes" e o resto do menu não mudaram. Destino "Dinheiro em espécie — em mãos" já existia na janela (caso da Bruna, sem conta em banco). Provado no Chromium: `processos-pasta-financeiro.spec.js` + `financeiro-controles.spec.js` 18/18 (3 testes novos); testes rápidos 180/180; nomes indefinidos: nenhum.
- **PERMISSÃO "EXPORTAR PARA EXCEL" em PESSOAS — FEITO no `rascunho` em 06/10/2026 (OK do usuário: só Pessoas agora; começam todos SEM a permissão, exceto administrador; aguarda a bateria completa no Windows).** Configurações > Permissões > Pessoas (clicar na linha para expandir) ganhou o sub-item "Exportar para Excel — marque Visualizar" (módulo `pessoas`, sub-módulo `exportar`, ação `visualizar`). O botão "Exportar Excel" de Pessoas (físicas e jurídicas) só aparece com ela e as 2 rotas `/pessoas/fisicas/exportar` e `/pessoas/juridicas/exportar` respondem 403 sem ela (`verificarPermissao('pessoas','exportar','visualizar')`); administrador (nível 0 e 1) sempre pode. SEM mudança de banco e SEM script SQL: quem não tem linha na tabela `permissoes` já fica sem a permissão — por isso todos os usuários comuns passam a NÃO exportar até o administrador marcar. **BAIXA DADA pelo usuário em 07/10/2026: conferido por ele na tela e funcionando; NÃO listar como pendência. Extensão a Processos, Prazos, Tarefas, Audiências e Perícias: só se o usuário pedir de novo (NÃO propor).** Financeiro > Consulta e Relatórios exportam e não foram tocados. Provado: teste de servidor novo falha no código antigo e passa no novo (`pessoas.integration.test.js` 40/40; integração completa 328/328); telas de Pessoas (lista, ficha física, ficha jurídica) 40/40 incluindo o teste novo que usa a tela de Permissões de ponta a ponta; testes rápidos 180/180; nomes indefinidos: nenhum.
- **P6** — Informativo, sem ação (`log_documentos_gerados` sem chave declarada; busca por poucos dígitos casa CPF/CNPJ/telefone).
- **P7** — Verificar no servidor real se o PM2 reinicia sozinho após queda. **Combinado com o usuário em 07/10/2026: fazer no FIM DE SEMANA (sábado ou domingo), quando ele avisar; nada de AWS antes disso.** Falta ele dizer: (1) qual servidor primeiro (Antônio ou Erick) e (2) se inclui reiniciar a máquina inteira. O que o projeto prevê (`scripts/2_deploy_app.sh`/`1_setup_servidor.sh`): app `advocacia-backend`, `autorestart`, `max_memory_restart 400M`, `pm2 save` e `pm2 startup systemd`; o estado REAL dos servidores NÃO foi conferido.
- **P8 — DESCARTADO por decisão do usuário (07/10/2026): "prefiro não fazer o P8, deixa como está".** O recurso "ver só os meus processos" NÃO será feito; `usuarios.ver_todos_processos` continua só como coluna (lida no login/middleware e gravada pela tela de usuários, sem efeito em nenhuma lista — reconferido em 07/10/2026). NÃO propor de novo nem listar como pendência; só reabrir se ele pedir.
- **Varredura da ficha da pessoa** (`ModalPessoa`, `Pessoas.js`, todas as abas/estados) — acessibilidade e validações; pertence ao módulo Pessoas. Conferido em 05/10/2026: não há teste de tela nem de servidor dedicado a Pessoas;
  a tela só entra na varredura de acessibilidade com a LISTA aberta (a ficha e suas abas não aparecem em nenhum teste); e cadastrar pessoa dá 500 com tipo errado/texto longo (ver P1).
- **CORREÇÃO DA CORRIDA NA RENUMERAÇÃO DE PASTA — FEITA no `rascunho` em 07/10/2026 (OK do usuário: "pode corrigir agora, pode codar"; aguarda a bateria completa no Windows).** Defeito (provado antes): em `renumerarPasta` (`processosController.js`), ao pedir o número de uma pasta vazia, a conferência "tem processo/tarefa?" lia a "foto" do início da transação; se alguém cadastrasse um processo nessa pasta no mesmo instante, a conferência dizia "vazia", o banco recusava apagar (1451) e o usuário via a mensagem enganosa "Não é possível excluir este item porque ele está vinculado a outros registros…" (409). Agora: (1) as contagens de processos e tarefas da pasta usam `FOR SHARE` (leem a situação real); (2) se mesmo assim o DELETE da pasta vazia falhar com 1451, a troca é desfeita e vem o aviso "O número XXXX já pertence a outra pasta" (400). Nada mais mudou (sem tela, sem banco). Provado: teste novo e determinístico em `processos-pastas.integration.test.js` (segura uma transação com processo novo na pasta "vazia" enquanto a renumeração roda) — falha no código antigo (409) e passa no novo, 3 rodadas; as 5 suítes `processos-*.integration` 72/72; nomes indefinidos: nenhum. **Dúvida do cadastro de processo: FECHADA em 07/10/2026 (lido o código: não apaga a pasta, só reaproveita; sem fragilidade parecida).**
- **RUÍDO ESPERADO NO LOG DOS TESTES (não é defeito):** linhas "Erro interno: ... Cannot add or update a child row ... tblproc_ibfk_2/3/4/5 (vara, tipo, status, instância) e processo_assunto_ibfk_2" em `atualizarProcesso`
  (linhas ~926 e ~991) vêm do teste "editar: valores que o banco recusa" (`processos-crud.integration.test.js`, ~linha 272), que manda de propósito vara/tipo/status/instância/assunto com id 999999. O servidor responde **409** com
  "Um dos itens escolhidos não existe mais… Recarregue a tela" (tradução em `erroInterno`) e o teste exige isso. O texto "Erro interno:" é só o rótulo do `console.error`, impresso antes da tradução.
- **DICA OPERACIONAL (testar telas no ambiente da IA, 05/10/2026):** o Playwright do projeto (1.63) procura um Chromium que não existe no ambiente da nuvem, mas o Chromium 1194 já está em `/opt/pw-browsers`. Para rodar um teste de tela lá, criar TEMPORARIAMENTE
  `frontend/playwright.sandbox.tmp.config.js` (importa o config do projeto e acrescenta `use.launchOptions.executablePath` apontando para `/opt/pw-browsers/chromium-1194/chrome-linux/chrome` com `--no-sandbox`), rodar `npx playwright test -c <esse arquivo> <spec>` e APAGAR o arquivo depois (nunca commitar).
  Também precisa de MySQL local (`apt-get install mysql-server`) com um banco `*_test` e usuário de testes (não root). A bateria oficial continua sendo a do Windows do usuário.
- **Pastas vazias antigas — DECIDIDO pelo usuário em 07/10/2026: "deixa como está". As ~2.700 pastas vazias antigas FICAM no banco (são inofensivas: não aparecem na lista e são reaproveitadas pela regra de pasta vazia). NÃO propor limpeza, NÃO listar como pendência, NÃO mencionar de novo, a menos que o usuário peça.** Histórico (achado de 04/10/2026) — CONFERIDO NO BANCO LOCAL em 07/10/2026 (`sql_conferir_pastas_vazias_para_heidi.sql`): 8.933 pastas, 2.700 TOTALMENTE vazias (criadas em 28/06/2026 13:39:20 pelo usuário 24, números a partir de 1); as 2 pastas 9999 e 928804 JÁ foram apagadas. Só essas 2 foram feitas: as ~2.700 antigas CONTINUAM e a DECISÃO sobre elas segue PENDENTE (o usuário tinha achado que estava feito). Antônio NÃO conferido.** Histórico: no local e no Antônio existem 2.702 pastas SEM processo; 2.700 foram criadas de uma vez em
  28/06/2026 (números 1 a 8935, criador 24) e 2.627 têm "área do direito" preenchida — parecem pastas antigas importadas sem os processos. O Erick não tem nenhuma.
  Não apagar em lote sem a decisão dele. O script `sql_limpar_pastas_vazias_para_heidi.sql` apaga SÓ as pastas 9999 e 928804 (fixas no script; rodar só no Antônio — o Erick não tem pastas vazias).
  **Regra decidida pelo usuário (04/10/2026) e já implementada:** pasta TOTALMENTE vazia (sem nenhum processo e sem tarefa ligada) é reaproveitável.
  Ao criar processo nesse número o sistema já reaproveitava a pasta; agora a troca de número (`renumerarPasta`) também: remove a pasta vazia (etiquetas pessoais saem em
  cascata, com auditoria) e faz a troca na mesma transação. Se a pasta vazia de processos ativos tiver processo inativado ou tarefa, a troca é recusada
  dizendo o motivo (nunca descarta informação). Excluir o último processo de uma pasta continua deixando a pasta no banco, vazia.
  **"Área do direito" saiu da pasta (decisão do usuário, 04/10/2026 — "não existe pasta trabalhista, existe processo trabalhista"):** a área é do PROCESSO (campo "Tipo").
  A coluna `tblpasta.area_direito` foi removida do código e do `estrutura_banco.sql`; o relatório e a variável de documento "área" passam a usar o Tipo do processo
  (`{{area_direito}}` continua funcionando em modelos antigos, devolvendo o Tipo). A remoção da coluna agora faz parte do script único `sql_atualizar_banco_para_heidi.sql` (seção 10); o banco local já está sem ela (confirmado no dump de 04/10/2026 19:28).
- **HORÁRIO SEQUENCIAL de prazo/tarefa NOVOS na Agenda e no Google — FEITO no `rascunho` em 04/11/2026 (pedido e respostas do usuário: só prazo/tarefa NOVOS, os antigos ficam como estão; a hora aparece só na Agenda e no Google, o resto fica igual; SÓ no ProjetoAdvClaude nesta sessão; TEM SQL NOVO: `sql_hora_agenda_prazo_tarefa_para_heidi.sql`, sem versão numerada; aguarda a bateria completa no Windows).** Causa do pedido: prazo e tarefa são eventos de "dia inteiro" no Google Agenda e ficavam todos empilhados numa faixa só no topo do dia, sem ordem visível. **Banco:** coluna `hora_agenda` (TIME, pode ficar vazia) em `prazos_processo` e `tarefas` (script idempotente, roda em qualquer banco que já tenha as duas tabelas, sem depender de versão; testado em cópia: cria, repete sem duplicar, recusa banco sem as tabelas). **Servidor** (`backend/src/utils/horaAgenda.js`, `proximoHorarioDisponivel`/`horaFimCurta`): só na CRIAÇÃO (editar não recalcula) escolhe, dentro da mesma transação do INSERT, o próximo horário livre numa fila por PESSOA (`delegado_para`/`atribuida_para`) + DIA, compartilhada entre prazo e tarefa dessa pessoa; sem responsável (prazo/tarefa "do escritório") usa uma fila própria, só dela. Fila: 1ª volta minutos pares (08:00, 08:02...), 2ª volta ímpares (08:01, 08:03...), até 17:58/17:59 (~600 horários/dia/pessoa); esgotada, devolve vazio (evento continua "dia inteiro", sem erro). O prazo/tarefa continua valendo o DIA (a hora nunca é o vencimento); com hora, a descrição do convite do Google ganha a frase "O prazo/a tarefa vale o dia inteiro; o horário é só de organização." Evento curto de 2 minutos no Google (para não sobrepor na visão de semana). **Tela:** só a Agenda (`Agenda.js`) usa `hora_agenda` para tirar o prazo/tarefa de "dia inteiro" e desenhá-lo na hora certa (`frontend/src/utils/horaAgenda.js`, `proximoMinuto`); as telas Prazos e Tarefas (listas, fichas, pasta) **não mudam** (a API devolve o campo, mas nada nelas o usa). Provado: `backend/tests/unit/hora-agenda.test.js` 7/7, `backend/tests/integration/hora-agenda.integration.test.js` 3/3 (fila compartilhada prazo+tarefa por pessoa/dia, fila separada do escritório, editar não recalcula), `frontend/src/utils/horaAgenda.test.js` 4/4; testes de servidor de Prazos/Tarefas/Financeiro-prazos 35/35 e os 153 testes rápidos do servidor passam; build do frontend ok. **NÃO testado ainda:** o convite real no Google (nenhum e-mail de verdade foi enviado nesta sessão) e a bateria completa/Chromium.

- **LEMBRETE CNJ/DJEN DO ANTÔNIO — APAGADO em 08/11/2026 (pedido do usuário: não era do sistema; apagar o lembrete; não mexer em código).** Saiu da lista de pendências. Nada no servidor, na tela nem no banco.

- **Nº DE PARCELAS DO NOVO ACORDO — SÓ NÚMERO — FEITO no `rascunho` em 08/11/2026 (pedido do usuário: o campo aceitava letra, sinal e o "e" da caixa numérica do navegador; print com `6-66+212`).** A caixa passou a texto só com dígitos (1 a 360, mesmo teto do servidor). Sem mudança de banco. O servidor já recusava quantidade inválida na prévia.

- **BATERIA COMPLETA NO WINDOWS (08/11/2026, rascunho na pasta da casa `C:\Users\Claudenor\Downloads\ProjetoAdvClaude`): TUDO PASSOU — 12/12 etapas.** Testes rápidos do servidor 153/153 e do frontend 222/222, integração 619/619 (~47 min), Chromium 338/338 (~1,2 h), build ok, nomes indefinidos: nenhum, preflight 98 tabelas. `npm audit` (produção) = INFO (não reprova): servidor 1 média, frontend 2 médias (as mesmas de antes: exceljs/archiver e react-router). Ruído esperado no log (não é defeito): `TemplateError "Unclosed tag"`, "Erro interno … foreign key constraint fails", "Table '…logs_auditoria' doesn't exist", "Table '…pericia_local_reu / pendencia_documento / pessoas_avisos_idade doesn't exist", `[horaAgenda] falha ao calcular horário: banco fora`, e-mail "credenciais recusadas" e "modo dev". Aviso do npm `esbuild@0.21.5` (install-scripts) continua só INFO. Confirmados no Windows: Vigilância (incl. pergunta em prazo/tarefa e 👁 nas Publicações), horário sequencial de prazo/tarefa novos, Qtde Proc (número abre pasta + ícone copia), lista de Tarefas, coluna Vara, reajuste de parcela, Dashboard sem ata, Fazendo, endereço da audiência com complemento da vara. **Rascunho apto pela bateria.** Main e AWS só depois do "PODE SUBIR" e do SQL no Heidi de Antônio/Erick (horário + Vigilância + remover `vigilancia_usuario`; e versão 7 se ainda não rodou).

- **QTDE PROC — janela mais larga, número abre a pasta, ícone copia — FEITO no `rascunho` em 07/11/2026 (pedido do usuário: o número do processo não pode quebrar; clicar no número vai para a pasta; copiar só pelo ⧉).** A janela passou de `modal-grande` para `modal-largo`; o número usa o mesmo componente das outras telas (`NumeroProcessoCopiavel` com abrir pasta). A lista de processos da pessoa agora devolve também `pasta_id` (sem mudança de banco).

- **REGRA — apto para produção = rascunho testado e aprovado (08/11/2026, todos os projetos).** O `main` só depois disso. SQL no Heidi de Antônio/Erick e AWS: só o usuário, por último. Auditoria de “produção” foca o rascunho. Gravado na memória eterna.

- **PC NOVO — `instalar_dependencias.bat` — FEITO no `rascunho` em 07/11/2026 (pedido do usuário: um .bat para instalar o que o projeto precisa, para rodar no cmd).** Instala Node LTS, Git e HeidiSQL só se faltarem (winget); depois `npm install` em backend e frontend. Se não existir `backend\.env`, copia o exemplo e avisa para preencher a senha. NÃO instala MySQL nem importa o banco (HeidiSQL, como sempre). NÃO liga o sistema. Sem mudança de banco.

- **LISTA DE TAREFAS — clicar no título abre Detalhes (só leitura) — FEITO no `rascunho` em 06/11/2026 (pedido do usuário: igual a outros lugares; Fechar e Editar embaixo).** Reusa `ModalTarefa` com `somenteLeitura`. Editar no rodapé segue a mesma regra da pasta (alterar + dono + não concluída). ⋮ → Editar continua abrindo já em edição. Sem mudança de banco.

- **LISTA DE TAREFAS — largura das colunas Tarefa e Pasta — FEITO no `rascunho` em 06/11/2026 (pedido do usuário: Tarefa larga / Pasta estreita; 40%/30% encavalou Vínculo; o teto interno de 340/320 px deixou vãos vazios e inchou a coluna Vínculo).** Prioridade, Vencimento, Para, Vínculo, etiqueta e Ações apertam no conteúdo (`width: 1%` + uma linha); o espaço que sobra na tela vai para Tarefa e Pasta, e o texto preenche a coluna. Sem mudança de banco.

- **VIGILÂNCIA A PARTIR DA PUBLICAÇÃO — FEITO no `rascunho` em 06/11/2026 (pedido do usuário: item no menu Ações e botão na janela de leitura, nas duas abas, só com processo cadastrado; SEM marcar a publicação como Tratada; SEM banco novo).** Reaproveita a janela "Nova Vigilância" (`ModalDaVigilancia.js`, extraída de `PastaDetalhe.js`). Menu ⋮ e barra da leitura: "Nova vigilância" (👁) só aparece/habilita com processo cadastrado e permissão `vigilancias/cadastrar`. Ao salvar, a publicação continua Pendente (diferente de prazo/tarefa/perícia/audiência). Processo da publicação vem travado. Teste de tela novo em `publicacoes.spec.js`.

- **VIGILÂNCIA DO PROCESSO — FEITO no `rascunho` em 05/11/2026 (porte do NovoJud-saas, onde foi feito em 04 e 05/11/2026; pedido do usuário: "sim, pode fazer a vigilância aqui também"; SEM banco novo além do script; TEM SQL NOVO: `sql_vigilancias_para_heidi.sql`, sem versão numerada; aguarda a bateria completa no Windows).** Vigilância = um lembrete SEM DATA que fica de olho num processo (ex.: "Recurso adesivo" — o escritório não quer recorrer da sentença, mas precisa ser avisado se a OUTRA parte recorrer). Situação: aguardando (vigiando; BLOQUEIA arquivar e excluir o processo) ou encerrada (acabou; fica só como histórico, sai junto se o processo for excluído). **Banco:** 3 tabelas novas (`vigilancia_tipo` — o escritório cadastra os tipos; já nasce com "Recurso adesivo"; `vigilancia`; `vigilancia_usuario` — quem é avisado), script idempotente (cria o que falta, recusa banco errado, testado em cópia). **Ao cadastrar um prazo** no processo vigiado (só CRIAR — editar e a ata não perguntam; a ata grava o INSERT direto, sem passar por `prazosController.criar`), o servidor PERGUNTA, vigilância por vigilância: responde 409 com `detalhes.codigo = 'PERGUNTAR_VIGILANCIAS'` e a lista; a tela reenvia com `encerrar_vigilancias: [ids]` (pode ser `[]` = nenhuma) e o prazo e o(s) encerramento(s) acontecem na MESMA gravação (`backend/src/utils/vigilanciasCiclo.js`, `resolverVigilanciasDoPrazo`/`encerrarVigilancia`; usado em `prazosController.criar`). **Aviso de possível recurso** (`backend/src/utils/vigilanciasAvisos.js`, `avisarPublicacoes`/`avisarAndamentos`): quando uma publicação nova (AASP/CNJ, em `publicacoesController.importar`/`importarCnj`) ou um andamento NOVO do DataJud (`andamentosDatajud/aplicar.js`, só os marcados "novidade", nunca a primeira leitura) tem um texto que parece falar de recurso, os usuários avisados da vigilância recebem uma notificação no sino; é só um alerta (nunca cria prazo nem muda a vigilância), melhor esforço (erro aqui nunca derruba quem importou/sincronizou). **Palavras** (`backend/src/utils/vigilanciasPalavras.js`, duas listas simples e fáceis de editar): a palavra solta "recurso" NÃO avisa; só frases que mostram recurso de verdade ("interposto recurso", "contrarrazões", "recurso adesivo"...); frases comuns de sentença ("cabe recurso", "prazo para recurso"...) são ignoradas antes de procurar as outras, para não dar alarme falso na própria publicação da sentença. **Trava de arquivar/excluir:** vigilância aguardando entra em `backend/src/utils/pendenciasProcesso.js` (trava de arquivamento, junto com parcelas/prazos/tarefas/audiências/perícias) e em `backend/src/utils/apensoProcesso.js` (exclusão do processo; só a aguardando bloqueia, a encerrada sai junto com o processo quando ele é excluído). **Tela:** aba "Vigilâncias" na ficha da pasta (`PastaDetalhe.js`: `AbaVigilancias`, `ModalDaVigilancia`, `ModalEncerrarVigilancia`, `ModalDeTiposVigilancia`) e selo laranja (`badge badge-laranja`, reaproveitado — sem ícone novo, decisão do usuário no SaaS) no topo da pasta, em QUALQUER aba, para cada vigilância aguardando; botão "A parte contrária recorreu" na linha da vigilância abre o "Novo Prazo" (`ModalNovoPrazo` de `Prazos.js`) já com essa vigilância pré-marcada "Sim" na pergunta (`vigilanciaInicial`); `PerguntaDasVigilancias.js` (componente novo) mostra a pergunta quando o servidor responde 409. Permissão nova `vigilancias` (+ sub-módulo `vigilancias.tipos`) na tela de Permissões. Rotas novas (8): `GET/POST /api/vigilancias/tipos`, `PUT/DELETE /api/vigilancias/tipos/:id`, `GET/POST /api/vigilancias`, `PUT /api/vigilancias/:id`, `PUT /api/vigilancias/:id/encerrar` (`routes-contract.test.js` agora conta 343). Provado: `backend/tests/integration/vigilancias.integration.test.js` (9 testes: tipos, criar, listar, editar, trava de arquivar/excluir + encerrar manual, a pergunta do prazo nos 2 casos, aviso por publicação e por andamento do DataJud — inclusive pelo caminho real `aplicarRespostaDoProcesso` —, permissões); os 153 testes rápidos do servidor e os 175 testes de processos/arquivamento/publicações/andamentos/routes-contract passam; 222 testes rápidos do frontend passam; build do frontend ok; nomes indefinidos: nenhum. **NÃO testado ainda:** a bateria completa/Chromium (não há teste de tela E2E novo — só os testes de servidor; a tela foi só lida e conferida visualmente pelo código).

## 10. PENDÊNCIAS DE PRODUÇÃO — AWS-Erick e AWS-Antônio (pedido do usuário, 04/10/2026)

**REGRA ABSOLUTA (pedido do usuário, 04/10/2026, em maiúsculas): NUNCA MEXER NA AWS.** A IA não tem acesso aos servidores e não conduz o usuário a mexer neles por iniciativa própria: não sugere "rode isto no servidor", não manda enviar arquivos, não monta o próximo passo de produção sozinha. Só entrega script ou passo de AWS quando o usuário PEDIR, na hora que ele decidir. Os scripts e passos abaixo ficam apenas como material pronto, guardado.

**Regra do usuário:** Erick e Antônio são PRODUÇÃO e ficam por ÚLTIMO: só são atualizados depois que o LOCAL estiver 100% ok e testado. A IA mantém esta lista atualizada (acrescentar item a cada script/mudança nova que precise ir para produção; marcar como feito só com o OK do usuário) e a mostra quando ele perguntar "o que falta" ou for atualizar produção.

**Banco: UM script só, `sql_atualizar_banco_para_heidi.sql`** (criado em 04/10/2026; substitui os antigos de Relatórios fase1/6/7, Financeiro, contas bancárias e remoção
de `area_direito`, que ficam só como histórico). Ele confere se o banco é o do sistema (pelas tabelas, pois o nome muda: `sistema_advocacia` no Antônio, `erick_adv` no Erick),
exige MySQL 8.0.16+ (recusa MariaDB), só cria o que falta, pode rodar várias vezes, registra a versão em `controle_versao_banco` (nº 1) e termina com UMA linha de resultado
("PRONTO ..." / "ABORTADO ..." / "ATENCAO ..."). Testado em cópias dos dumps de 04/10/2026 do Antônio, do Erick e do local (2 rodadas cada, estrutura final igual ao
`estrutura_banco.sql`, contagem de linhas de todas as tabelas inalterada). **Se o `estrutura_banco.sql` mudar de novo, o script único precisa ser atualizado e retestado**.
**Passo acrescentado em 07/10/2026 (pedido do usuário):** o script também aumenta `modelo_documento.destino` de `varchar(20)` para `varchar(40)` (os tipos "Recibo consolidado do acordo" têm 21 e 22 letras e não cabiam; o usuário usa esses tipos em todos os bancos). Só aumenta, não mexe em nenhum modelo; se a coluna já tem 40+, não faz nada. Testado numa cópia do dump do banco local de 07/10/2026 (2 rodadas: contagem de todas as tabelas igual, coluna passou a 40, modelos intactos).
Em CADA instância (Antônio e Erick), de preferência de noite sem ninguém usando, nesta sequência de execução (SSH do Lightsail como usuário ubuntu, sem sudo):
1. Fazer o backup do banco (HeidiSQL: Exportar como SQL) e conferir que o arquivo não está com 0 KB.
2. Guardar uma cópia do CÓDIGO: colocar `aws_<instancia>_codigo_salvar_e_voltar.sh` no servidor (WinSCP, em /home/ubuntu) e rodar `bash aws_<instancia>_codigo_salvar_e_voltar.sh salvar`. Deve terminar com "PRONTO" mostrando o arquivo da cópia (fica em ~/backups_codigo).
3. Parar o sistema na instância.
4. HeidiSQL: selecionar o BANCO DO SISTEMA e executar `sql_atualizar_banco_para_heidi.sql` inteiro (F9). A linha de resultado deve dizer "PRONTO" com tudo 0 (se disser ABORTADO/ATENCAO, parar e avisar a IA).
5. Atualizar o código do sistema (versão testada do local) e iniciar de novo. (O script apaga `tblpasta.area_direito`: o sistema ANTIGO quebra sem ela, por isso o código novo entra logo em seguida.)
6. Opcional: rodar `sql_diagnostico_estrutura_para_heidi.sql` (só lê): os resultados devem vir vazios.
**Para VOLTAR ATRÁS (só se a atualização der problema):** (a) `bash aws_<instancia>_codigo_salvar_e_voltar.sh voltar` (pede SIM; para o sistema, guarda a pasta atual ao lado como `...antes_da_volta_DATA`, devolve o código da cópia e religa no PM2); (b) restaurar o banco pelo HeidiSQL com o backup do passo 1 (mesma hora). Os dois juntos: código antigo não funciona com o banco novo.
Os scripts de código foram testados só em pasta simulada com PM2 de mentira (salvar, listar, voltar, instância errada, sem cópia, cópia com defeito, sem confirmar); o primeiro uso real é o passo 2 ("salvar"), que não altera nada no sistema.

**SCRIPT ÚNICO PARA PREPARAR OS 2 BANCOS DA AWS — FEITO em 11/10/2026 (pedido do usuário; só entregue ao usuário, NADA aplicado na AWS): `sql_preparar_aws_erick_antonio_para_heidi.sql`.** Reúne as versões 1 a 4 do banco (os 4 scripts `sql_atualizar_banco`, `sql_avisos_clientes`, `sql_cor_etiqueta_acordo` e `sql_permissao_repasses_financeiro` continuam só como histórico/banco local) e leva um banco que está na versão 1 (o caso do Erick e do Antônio desde 04/10/2026) ao mesmo estado do `estrutura_banco.sql`. Comparação feita nos dumps de 10/10/2026 22:17 (que o usuário enviou): o LOCAL é idêntico ao `estrutura_banco.sql` (95 tabelas); Erick e Antônio são idênticos entre si (94 tabelas, versão 1); faltavam `avisos_cliente`, 5 colunas em `configuracoes_escritorio`, `log_comunicacoes.aviso_id`, `whatsapp`/`sms` (+ travas) nos telefones, `parabens_enviados.usuario_id` aceitar vazio e `modelo_documento.destino` 20→40 (58 itens de estrutura + 2 antigos trocados). Só os COMENTÁRIOS das colunas diferem (Erick/Antônio com acento, local sem) e a ORDEM das colunas em `acordo_parcela` e `pericia` (o código não depende de ordem: sem INSERT sem lista de colunas e sem `rowsAsArray`) — o script não compara nem mexe nisso. **Como funciona:** só roda se o banco selecionado se chamar `erick_adv` ou `sistema_advocacia`, tiver as 21 tabelas principais, MySQL ≥ 8.0.16 (não MariaDB), collation do sistema e versão registrada ≤ 4; depois compara a ESTRUTURA INTEIRA (colunas, tipos, índices, chaves, regras de checagem, gatilhos/rotinas/eventos/views) com a lista esperada embutida no próprio script (tabelas temporárias `_esperado`/`_antigo_ok`/`_atual`/`_dif`, só leitura) e, se achar qualquer diferença que NÃO seja um dos itens que ele mesmo acrescenta, PARA sem alterar nada e lista na aba 2; senão executa as versões na ordem (cada passo olha o que já existe) e confere tudo de novo — só diz "PRONTO" e só registra as versões 1 a 4 se ficou 100% igual. Aba 1 = UMA linha (`situacao`); aba 2 só aparece com diferenças. Dados que ele altera, só na primeira vez (depois de a versão ficar registrada nunca mais): marca o telefone principal ativo que parece celular como WhatsApp+SMS (só se a versão 2 não está registrada e ninguém marcou nada) e dá o sub-item Repasses a quem tem Alterar no Financeiro (só se a versão 4 não está registrada; nunca mexe em quem já tem linha dele). **Provado (sandbox, cópias dos dumps; antes de entregar):** Erick e Antônio 1ª rodada → PRONTO, versão 1→4, estrutura igual à esperada, dados originais intactos (checksum de todas as tabelas; só as tabelas que o script mexe mudam), telefones marcados exatamente como a regra manda (136 e 221 no PF), permissão dada só a quem tinha Alterar (Antônio: 1 usuário; Erick: ninguém tem Alterar no Financeiro, então 0); 2ª e 3ª rodadas → "JA estava", NADA muda em nenhuma tabela; LOCAL → "JA estava", nada muda; dump antigo do local (versão 2) → 4; estados intermediários feitos pelos scripts originais (2; 2+3; 2+3+4) → PRONTO; interrupção simulada em 3 pontos (script cortado) + nova rodada → resultado idêntico ao de uma rodada limpa; sub-item desmarcado pelo administrador não é religado; permissão removida / telefone desmarcado depois de registrada a versão não voltam; recusas SEM alterar nada (confere checksum e estrutura antes/depois): nome de banco errado, sem banco selecionado (mostra o aviso e o MySQL para com "No database selected"), banco vazio, versão 5, coluna/índice/tabela/chave/gatilho mexidos à mão; ambiente: arquivo com CRLF e com BOM, cliente latin1, `sql_mode` TRADITIONAL/vazio/ANSI_QUOTES, `sql_safe_updates=1` (o script desliga na própria sessão: o MySQL Workbench liga por padrão), foreign_key_checks=0, fuso -03:00, group_concat_max_len=1024. **NÃO testado:** o HeidiSQL em si (testado com o cliente `mysql`), MariaDB (só pela checagem de `VERSION()`), um banco em versão anterior à 1 (por desenho ele recusa: o script só trata bancos já na versão 1). **Se o `estrutura_banco.sql` mudar, a lista embutida no script precisa ser refeita e retestada** (hoje não há teste automático que compare as duas; sugestão oferecida ao usuário, não decidida).
**BANCOS DA AWS CONFERIDOS E SCRIPT DA VERSÃO 6 — FEITO em 20/10/2026 (pedido do usuário; `sql_aws_erick_antonio_versao_6_para_heidi.sql`; NADA aplicado na AWS até o usuário rodar).** Dumps de 19/10/2026 (Antônio 22:49, Erick 22:47) comparados com o `estrutura_banco.sql`: os DOIS estão na versão 4 e iguais ao local em tudo, menos o apenso (versão 5: `tblproc.apenso_de_id`, índice `idx_proc_apenso_de`, chave `fk_proc_apenso_de`); o status "Acordo" (id 8, ativo, sem encerrar) já existe nos dois, então a versão 6 só confirma. O script único leva v4→v6, recusa nome de banco diferente de `erick_adv`/`sistema_advocacia`, banco sem a versão 4, versão acima de 6, MySQL antigo/MariaDB e "sem banco selecionado", confere no fim coluna/índice/chave e o status e só então registra 5 e 6. **Provado** nas cópias dos dois dumps: 1ª rodada PRONTO e só `tblproc` (estrutura) e `controle_versao_banco` mudam (checksum de todas as tabelas); 2ª rodada nada muda; estrutura final idêntica à do `estrutura_banco.sql`; recusas sem alterar nada (nome errado, sem banco, sem versão 4, versão 7); "Acordo" inativo/ausente/encerrando é corrigido; funciona com cliente latin1, `sql_safe_updates=1` e arquivo CRLF; e o sistema atual sobe contra as duas cópias (12 telas/rotas-chave respondem 200; antes do script, a lista de pastas dá erro). **NÃO testado:** o HeidiSQL em si, MariaDB.
**SCRIPTS SQL DAS VERSÕES 1 A 6 EXCLUÍDOS DA RAIZ EM 21/10/2026 (pedido do usuário; local, Erick e Antônio já estão na versão 6 — confirmado por ele para os dois servidores).** Saíram `sql_atualizar_banco`, `sql_avisos_clientes`, `sql_cor_etiqueta_acordo`, `sql_permissao_repasses_financeiro`, `sql_processo_apenso`, `sql_preparar_aws_erick_antonio` e `sql_aws_erick_antonio_versao_6` (seguem no histórico do Git); ficam na raiz só `sql_diagnostico_estrutura_para_heidi.sql` e `sql_status_acordo_do_sistema_para_heidi.sql`. Os textos desta seção e da seção 9 que citam esses scripts são HISTÓRICO. As mensagens do sistema que mandavam rodar o script da cor da etiqueta agora dizem só "atualize o banco (versão 3)". Se um dia surgir um banco antigo (backup velho ou instância nova partindo de dump antigo), recuperar os scripts do Git (`git log --diff-filter=D -- <arquivo>`).
**ÚLTIMOS 2 SCRIPTS SQL DA RAIZ TAMBÉM EXCLUÍDOS EM 21/10/2026 (pedido do usuário): `sql_diagnostico_estrutura_para_heidi.sql` e `sql_status_acordo_do_sistema_para_heidi.sql`.** A raiz não tem mais nenhum script SQL de atualização (só `estrutura_banco.sql`). **Consequência a lembrar:** o `estrutura_banco.sql` não traz dados, então um banco NOVO nasce SEM o status de processo "Acordo" (do sistema; a etiqueta automática e a proteção dependem dele): cadastrar à mão (nome "Acordo", sem "encerra o processo") ou recuperar o script do Git. Os bancos atuais (local, Erick, Antônio) já têm o status.
Só no **Antônio**: o `sql_limpar_pastas_vazias_para_heidi.sql` (pastas 9999 e 928804) JÁ foi rodado (04/10/2026). Erick não precisa dele. Depois de atualizar o Antônio,
testar a troca de número 8926 → 9999.
**SCRIPT DA VERSÃO 7 PARA ERICK E ANTÔNIO — FEITO em 25/10/2026 (pedido do usuário; `sql_aws_erick_antonio_versao_7_para_heidi.sql`; NADA aplicado na AWS até o usuário rodar).** Dumps de produção de 25/10/2026 10:05 (Antônio e Erick) comparados com o `estrutura_banco.sql`: os DOIS estão na versão 6 e são idênticos entre si; a ÚNICA diferença para o `estrutura_banco.sql` é exatamente a versão 7 (11 colunas, 1 índice, 4 regras de checagem e a tabela `datajud_tipos_andamento`). O script só roda em banco chamado `erick_adv` ou `sistema_advocacia`, MySQL ≥ 8.0.16 (não MariaDB) e com as versões 1 a 6 registradas; confere a estrutura inteira por impressão digital (tudo que NÃO é da versão 7 tem de ser igual ao esperado; senão ABORTADO sem alterar nada), só acrescenta, copia dados só enquanto a versão 7 não está registrada (data do último movimento DataJud de cada processo e lista de tipos), e só registra a versão 7 se a estrutura final bate com a esperada (impressão digital do `estrutura_banco.sql`). **Se o `estrutura_banco.sql` mudar, as impressões digitais embutidas precisam ser refeitas.** **Provado** em cópias dos dois dumps renomeadas para `erick_adv`/`sistema_advocacia`: 1ª rodada PRONTO, 2ª "JA estava" sem mudar nada; colunas antigas das tabelas alteradas com conteúdo idêntico; estrutura final idêntica à referência; recusas sem alterar nada (nome de banco errado, coluna extra, tipo mudado, sem versão 6, versão 8); estado parcial, cliente latin1, `sql_safe_updates=1` e arquivo CRLF; e o sistema atual sobe contra as duas cópias. **NÃO testado:** o HeidiSQL em si, MariaDB. Ao rodar o código novo, a limpeza dos 6 meses apagará os andamentos do DataJud antigos (autorizado em 22/10/2026; no Antônio são ~10.300, no Erick ~570).
Item ainda aberto (não é script): conferir o PM2 (P7) nos servidores reais. (Pastas vazias antigas: decidido deixar como está, seção 9.)

## 11. POLÍTICA DE VERSÕES e PLANO DE MODERNIZAÇÃO (pedido do usuário, 05/10/2026)

**Regra permanente:** o usuário sempre pediu as MELHORES soluções, as mais usadas nos grandes sistemas e a **versão estável mais recente, testada e com suporte** (no Node, a LTS ativa). Por isso:
- **Nada novo entra no projeto em versão antiga.** Antes de instalar ou acrescentar qualquer biblioteca, ferramenta ou programa, a IA CONFERE a versão estável mais recente e o calendário de suporte (ex.: `npm view <pacote> dist-tags`,
  `npm outdated`, calendário oficial do Node) e usa essa; se for usar outra, explica o motivo ao usuário ANTES.
- A IA **avisa o usuário** quando encontrar versão ultrapassada ou sem suporte, em vez de deixar passar. Sistema pensado para virar SaaS: dívida de versões custa cada vez mais caro depois.
- Atualizar versão grande é feito **uma de cada vez**, com a bateria completa (inclusive no Windows) como porteira. Nada de misturar várias trocas num commit só. Produção (AWS) só quando o usuário decidir.

**ATUALIZAÇÃO DE VERSÕES — ANDAMENTO (iniciada em 11/10/2026, pedido do usuário; ordem do menor para o maior risco; cada passo termina com a bateria completa no Windows).** Ordem combinada: (1) ferramentas só de teste; (2) pequenas do sistema (mysql2, nodemailer, pizzip, docxtemplater, @aws-sdk/client-s3, react-big-calendar); (3) dotenv 18; (4) bcryptjs 3 (testar login com senha antiga e nova); (5) helmet 8; (6) express-rate-limit 8; (7) react-router 7; (8) date-fns 4; (9) react-toastify 11; (10) node-cron 4; (11) Vite 8 + Vitest 5 + plugin-react 6 + coverage; (12) pdfkit 0.20; (13) docx 9; (14) react-datepicker 9; (15) pdfjs-dist 6; (16) Express 5; (17) React 19 (por último). **Passo 1 FEITO no `rascunho` em 11/10/2026 (aguarda a bateria no Windows):** @playwright/test 1.63.0→1.64.0, @axe-core/playwright 4.11.0→4.13.0, axe-core 4.13.0→4.14.0 (o @axe-core/playwright traz o axe-core dele, 4.13.0, e é ele que a bateria usa), supertest 7.2.2→7.3.1; só `package.json` e `package-lock.json`. Provado no ambiente da IA: testes rápidos 142/142 e 210/210, integração 520/520, Chromium 56/56 (acessibilidade de todas as telas, módulos, lista de Pessoas, Financeiro da pasta). O Playwright 1.64 pede outra versão do gravador de vídeo (ffmpeg) que o ambiente da IA não tem (só afetou o ambiente da IA, com vídeo desligado num arquivo temporário já apagado); no Windows a bateria instala o que precisa.

**Inventário conferido em 05/10/2026 (`npm outdated` + calendário do Node; o que está em produção hoje é o da esquerda):**
- **Node — FEITO (07/10/2026): PC v24.17.0, AWS-Erick v24.18.0, AWS-Antônio v24.18.0 (prints do usuário). Resta só um detalhe: `scripts/1_setup_servidor.sh` (linha 47) ainda instala o Node 20 em servidor NOVO — ajustar para 24 só se o usuário pedir.** (Texto antigo de 05/10/2026, histórico:) o script de instalação dos servidores (`scripts/1_setup_servidor.sh`) instala o **Node 20 — fim do suporte em 30/04/2026 (já sem correções de segurança)**. Node 22 vai até 30/04/2027; **Node 24 (LTS ativa) até 30/04/2028**;
  Node 26 vira LTS em 28/10/2026. A versão REAL de cada servidor e do PC do usuário nunca foi conferida (o sandbox da IA usa Node 22).
- **Frontend (uma versão principal atrás):** React 18 → 19, Vite 5 → 8, Vitest 2 → 5, @vitejs/plugin-react 4 → 6, react-router-dom 6 → 7, date-fns 3 → 4, react-toastify 10 → 11, react-datepicker 6 → 9.
- **Backend:** Express 4 → 5, helmet 7 → 8, express-rate-limit 7 → 8, node-cron 3 → 4, dotenv 16 → 18, bcryptjs 2 → 3, docx 8 → 9, pdfkit 0.14 → 0.20, pdfjs-dist 3 → 6.
- `npm audit` completo (inclui ferramentas de desenvolvimento) mostra avisos em vite/vitest/esbuild/qs (só afetam o ambiente de desenvolvimento, não a produção; a bateria audita só produção). Correção exige vite 8/vitest 5 (troca grande).

**Ordem proposta do plano (o item (1), Node 24, JÁ FOI FEITO; o resto só começa com OK do usuário):** (1) Node → 24 LTS (servidores e PC; quase sem mudar código; a AWS só quando o usuário decidir); (2) ferramentas de teste/build (Vite, Vitest);
(3) bibliotecas, uma por vez, bateria completa a cada uma (react-router 7 incluído aqui como o item mais simples; depois React 19, Express 5, etc.).

## 12. AVISOS AOS CLIENTES (perícia, audiência, parabéns) — FEITO no `rascunho` em 08/10/2026 (aguarda a bateria completa no Windows)

Pedido do usuário: avisos automáticos nem sempre estão corretos, então cada módulo tem a opção **"mostrar antes de enviar"** (ligada por padrão nos 3). Código novo em pastas pequenas (arquivos ≤ 300 linhas, conferido por `quality/check-tamanho-relatorios.js`): servidor `backend/src/avisos/` (+ `modulos/`), tela `frontend/src/pages/Avisos/` (rota `/avisos`, carregada sob demanda) e `frontend/src/pages/Configuracoes/AvisosConfig.js`.
- **Banco:** `sql_avisos_clientes_para_heidi.sql` (rodar DEPOIS do script único; versão 2): tabela `avisos_cliente`, colunas `whatsapp`/`sms` nos telefones (no máximo UM número de cada por pessoa, o mesmo número pode ter os dois), opções por módulo em `configuracoes_escritorio`, `log_comunicacoes.aviso_id`. `estrutura_banco.sql` e o diagnóstico já atualizados. **NADA aplicado no Erick/Antônio (AWS).**
- **Regras:** um aviso por módulo, com os dias dele (0 = no mesmo dia; perícia/audiência em dias úteis, parabéns em dias corridos); tipos de perícia/audiência: agendada, remarcada, cancelada, lembrete (o lembrete só nasce se faltarem mais dias que o configurado); parabéns: aniversário. Os botões manuais ("Comunicar cliente", parabéns manual) continuam. Aviso pendente fica até ser enviado/descartado; se a data do evento passar, expira sozinho. Tudo fica no histórico e no log de comunicações.
- **Permissões:** Configurações > Permissões > "Avisos aos clientes" (3 linhas: perícia, audiência, parabéns; marcar Visualizar). Administrador vê tudo; a lista é compartilhada. **O primeiro que decide vence:** o aviso é reservado numa única instrução do banco (`pendente`→`enviando`), então nunca sai duas vezes; quem chega depois recebe "acabou de ser enviado" e a lista atualiza.
- **Canais:** e-mail, SMS (só se a Comtele estiver ativa) e WhatsApp (link `wa.me` aberto pela própria pessoa — nunca automático). Sem "mostrar antes de enviar" o aviso sai sozinho só por e-mail e SMS.
- **Testes:** `backend/tests/integration/avisos-*.integration.test.js`, `pessoas-marcadores-telefone`, `frontend/e2e/avisos-clientes.spec.js`, `pessoas-telefones-canais.spec.js`; a tela `/avisos` está em `TELAS_LOGADAS` (acessibilidade). Os alertas antigos de audiência/perícia do `alertasService` foram removidos (sem código órfão).
- **Bateria no Windows (08/10/2026, código ANTERIOR aos avisos): 10/12; 2 falhas, ambas corrigidas no `rascunho` em 08/10/2026 (OK do usuário: "opção 1"; aguardam a bateria nova).** (1) Teste de servidor de permissões: login de teste repetido por sorteio (dígitos viravam todos "z"); agora cada dígito vira uma letra diferente. (2) "Novo Prazo" (Chromium): DEFEITO REAL do sistema, só com resposta lenta — a resposta atrasada do cálculo de data/dias do servidor sobrescrevia o que a pessoa digitou depois; `Prazos.js` (Novo e Editar Prazo) agora descarta a resposta que ficou velha. Teste novo `processos-pasta-prazos.spec.js` ("resposta ATRASADA…") atrasa o servidor de propósito: FALHA no código antigo e passa no novo; arquivo de Prazos 13/13.
- **BATERIA COMPLETA NO WINDOWS (08/10/2026, rascunho com Avisos aos clientes + correções): TUDO PASSOU — 12/12 etapas.** Testes rápidos do servidor 138/138 e do frontend 185/185, integração 488/488 (12,9 min), Chromium 244/244 (50,7 min), build ok, nomes indefinidos: nenhum, audit do servidor = nenhum aviso, audit do frontend = 2 médios (só desenvolvimento, INFO). Na rodada anterior (10/12 depois das correções acima) houve 2 falhas de TESTE, já corrigidas: (1) cabeçalho do `estrutura_banco.sql` dizia 94 tabelas e o arquivo tem 95 (`avisos_cliente`); (2) teste de telefones (`dados-pessoa.test.js`) não esperava as marcas `whatsapp`/`sms`; mais a corrida do teste de login (`usuarios-login.spec.js`, abertura de `/pessoas` interrompida pelo redirecionamento para `/login`). **Defeito REAL achado lendo o log:** `registrarLog` (`utils/email.js`) falhava em silêncio com assunto acima de 255 letras (`Data too long for column 'assunto'`) e o envio deixava de aparecer em `log_emails`; agora corta assunto/e-mail (255) e nome (200); teste em `notificacoes-alertas.integration.test.js` falha no código antigo e passa no novo. A linha `TemplateError "Unclosed tag"` no log é esperada (teste de modelo com defeito).
- **TESTES DE TELA SEM A MARCA `@critical` — CORRIGIDO em 08/10/2026 (OK do usuário: "pode marcar os 28 e coloque na minha bateria também").** O Chromium da bateria roda só `--grep @critical`; 28 testes de tela existiam sem a marca e nunca rodavam no Windows (6 de Avisos aos clientes, 8 de Perícias, 4 de Audiências, 3 de Financeiro da pasta, 2 de Tarefas, 2 de Documentos, 1 de Publicações, 1 "todas as telas carregam" em `modulos.spec.js`, 1 "login em tela pequena" em `qualidade.spec.js`). Todos receberam a marca (94/94 passam nos 9 arquivos, ambiente da IA, 14 min). **Trava nova no preflight de `quality/run.mjs`: teste de tela (`frontend/e2e/*.spec.js`) cujo título não tenha `@critical` REPROVA a bateria na largada** — todo teste de tela novo precisa começar o título com `@critical`. Cobertura conhecida como FRACA (não é defeito, é o que falta): Agenda, Dashboard, Pendências de documentos e a maior parte de Configurações só têm teste de "abre sem quebrar" + acessibilidade; serviços externos (e-mail, SMS, Google, S3, DataJud, AASP, CNJ) só contra servidores falsos; `pdfConvertService` sem teste; só Chromium.
- **SISTEMA ANTIGO E NOVOJUD SAAS ABERTOS NO MESMO PC (28/10/2026; pedido do usuário: abrir os dois sistemas e rodar as duas baterias ao mesmo tempo sem um atrapalhar o outro; respostas: SIM para mexer nos dois), feito SÓ aqui no antigo e no SaaS (ver o `CLAUDE.md` dele):** (1) `parar_pc_casa.bat` e `parar_pc_escrit.bat` NÃO fecham mais todos os Prompts de Comando (isso derrubava o SaaS e qualquer bateria aberta): continuam derrubando o que escuta nas portas 3000 e 3001 e fecham só as janelas de título exato "Backend - Sistema Advocacia", "Frontend - Sistema Advocacia" e "Sistema de Advocacia" (os títulos que o `iniciar_pc_*.bat` dá), restritas a `cmd.exe` (nunca o navegador). (2) **O teste de navegador (Playwright) agora usa portas PRÓPRIAS: servidor de teste na 3201 (era 3001) e tela de teste na 4173:** `frontend/e2e/portas.js` (`PORTA_DO_SERVIDOR_DE_TESTE`, `API_DE_TESTE`, lê `TEST_BACKEND_PORT`), `playwright.config.js` (passa a porta ao servidor de teste e `VITE_API_PROXY` à tela de teste), `vite.config.js` (o proxy lê `VITE_API_PROXY`; no uso normal continua 3001), `backend/tests/support/startTestServer.js` (padrão 3201) e os testes de e2e que chamavam a API direto. `TESTAR-COMPLETO.bat` deixou de exigir a 3001 livre: agora só confere 3201/4173 (outra bateria deste sistema rodando). **Resultado: o sistema antigo aberto (3000/3001) e o SaaS aberto (3101/5173) NÃO atrapalham a bateria do antigo, e vice-versa; duas baterias DO MESMO sistema ao mesmo tempo continuam impossíveis** (mesmo banco de teste `sistema_advocacia_test` e mesmas portas de teste). Bancos: antigo `sistema_advocacia`/`sistema_advocacia_test`; SaaS `novojud_saas`/`novojud_saas_test`. Provado SÓ no ambiente da IA (Linux; os `.bat` NÃO foram rodados num Windows real): teste de navegador rodado com um servidor qualquer ocupando 3000 e 3001.

## 13. MÚLTIPLOS PARCEIROS POR ACORDO/ALVARÁ/AVULSO — FEITO no `rascunho` em 04/12/2026 (aguarda SQL local + bateria completa no Windows)

Pedido do usuário (item 4 de uma lista de 4 melhorias do Financeiro): até aqui cada parcela (e a multa por atraso dela) só podia ter UM parceiro de honorários; agora pode ter zero, um ou vários, cada um com seu próprio repasse independente. O usuário recusou fazer só a parte da parcela e deixar a multa pra depois ("não sou muito fã de fazer as coisas pela metade"): pediu o escopo inteiro de uma vez, com verificação de ponta a ponta.
- **Banco:** 2 tabelas novas — `acordo_parcela_parceria` (pessoa_tipo/pessoa_id/tipo/percentual/valor + repasse_em/forma/por/conta/destino/snapshot/observação próprios) e `acordo_parcela_multa_parceria` (igual, + `habilitado` por parceiro) — substituem as colunas únicas `parceria_*`/`repasse_parceiro_*` que existiam direto em `acordo_parcela` e `acordo_parcela_multa` (`repasse_parceiro_habilitado` da multa continua, controla todos os parceiros dela juntos). `conta_corrente` ganhou a coluna `parceria_id` (sem FK, polimórfica) para saber de QUAL parceiro é cada saída, já que agora pode haver mais de uma por parcela/multa com a mesma origem. `estrutura_banco.sql` atualizado (99→101 tabelas). Script `sql_acordo_multiplos_parceiros_para_heidi.sql`: cria as tabelas/coluna, MIGRA o parceiro único que já existia (se houver) para a tabela nova e só então remove as colunas antigas; repetível e seguro num banco que já nasceu na versão nova.
- **Backend (`financeiroController.js`):** cálculo (`calcularParcerias`, soma de todos os parceiros nunca passa do honorário), gravação (`gravarParcerias`/`gravarParceriasMulta`), leitura (`buscarParcerias`, anexa `parcerias: [...]` em cada parcela/multa), repasse e desfazer repasse ao parceiro (agora por `parceria_id`, pois pode haver vários — `registrarRepasseParceiro`/`desfazerRepasseParceiro` e os mesmos da multa), "Quitar tudo" (reúne a conta de cada parceiro diferente envolvido, não mais "o" parceiro), listas de repasses pendentes/concluídos (um item por parceiro pendente/feito), consulta financeira e exportação Excel (soma/nomes por subconsulta). Também ajustados: relatórios (`financeiro_parcelas`/`financeiro_multas`), recibo de repasse/consolidado (`variaveisResolver.js`, escolhe o parceiro certo por `destinatarioTipo/destinatarioId` quando há mais de um), pendência de arquivamento do processo (conta cada parceiro pendente separado), exclusão/unificação de pessoa física ou jurídica (checagem de vínculo como parceiro nas tabelas novas) e a lista de colunas que guardam `usuarios.id` (exclusão de usuário).
- **Front-end (`Financeiro.js`):** coluna "Parceria" lista todos os parceiros da parcela/multa; repasses pendentes/concluídos geram uma linha por parceiro; o menu "Repassar" mostra um item por parceiro pendente (ou submenu com vários); `ModalParceriaParcela` virou um editor de LISTA (adiciona, mostra e remove parceiros um a um, com validação de que a soma não passa do honorário) em vez de um único pessoa+percentual por parcela; "Quitar tudo" pede a conta de cada parceiro diferente envolvido no lote. `GerarDocumento`/`MenuAcoes` passam `destinatarioTipo/destinatarioId` para o recibo saber de qual parceiro é, quando há mais de um.
- **Testes:** os 4 arquivos de integração do Financeiro/Relatórios e os 3 specs de e2e que tocam parceria/repasse foram reescritos para o novo contrato (`parcerias: [...]` em vez de campos únicos, `parceria_id` nos repasses, tabelas novas em vez das colunas removidas) — **mas NÃO foram executados nesta sessão** (sandbox sem MySQL e sem navegador): só os testes rápidos (sem banco) e o build foram conferidos aqui. **A bateria completa do usuário é quem confirma de verdade.**
- **Pendente do usuário, nesta ordem:** (1) baixar o rascunho no PC; (2) rodar `sql_acordo_multiplos_parceiros_para_heidi.sql` no HeidiSQL do banco local (depois do backup); (3) testar na tela (criar acordo com 2+ parceiros, repassar a cada um separado, "Quitar tudo" com mais de um parceiro, multa com parceiro); (4) rodar a bateria completa (`TESTAR-COMPLETO.bat`) — é a mudança mais profunda do Financeiro até aqui, então os testes de integração/e2e reescritos sem poder rodar aqui são o ponto de maior risco de algo ter ficado errado. Erick e Antônio (AWS) só depois, com "PODE SUBIR" e o SQL rodado manualmente em cada um.

## 14. NOTA FISCAL (NFS-e) — emissão a partir do Financeiro — FEITO no `rascunho` em 10/12/2026 (aguarda SQL local + certificado real + bateria completa no Windows)

Pedido do usuário: depois de receber uma parcela/multa, poder gerar a nota fiscal de serviço eletrônica (NFS-e) direto pela API do "Emissor Nacional" do governo, sem sair do sistema. Precedido de uma longa conversa de planejamento (certificado ainda não disponível, regime Simples Nacional/Sociedade Individual de Advocacia confirmado por prints reais de uma nota já emitida manualmente, município já usa o Emissor Nacional) — ver o histórico de chat da sessão para o detalhamento campo a campo. **A feature precisa funcionar em várias instâncias independentes (Antônio, Erick, e futuramente o SaaS — fora desta sessão) sem nenhum dado fiscal fixo no código: tudo configurável por instância, e nasce DESLIGADA até um admin configurar e ativar.**

- **Banco:** só 1 tabela nova — `nota_fiscal` (uma linha por nota emitida/em tentativa: origem parcela/multa, tomador, valor, descrição, status `pendente/enviando/emitida/erro`, número da DPS/NFS-e, chave de acesso, XML oficial, mensagem de erro sempre gravada, tentativas/próxima tentativa). A configuração fiscal (CNPJ, inscrição municipal, códigos de tributação, certificado+senha, alíquota do Simples/retenção de ISS — cada um com modo "fixo" ou "perguntar na hora", escolhido pelo admin) **reaproveita a tabela `configuracoes_integracoes` que já existia** (módulo `'nfse'`, mesmo padrão já usado por IA/CNJ/DataJud) — nada de tabela nova pra isso. `estrutura_banco.sql` atualizado (101→102 tabelas). Script `sql_nota_fiscal_para_heidi.sql`.
- **Certificado digital:** sobe pelo navegador (base64, igual ao logo do escritório), validado na hora com `node-forge` (recusa senha errada/arquivo inválido), guardado **criptografado dentro do próprio banco** (não no S3 — decisão tomada ao implementar: arquivo pequeno, evita depender de uma segunda forma de armazenamento para um segredo só) — nova rotina de criptografia reversível (`backend/src/utils/criptografiaSegredo.js`, AES-256-GCM, chave mestra só no `.env`, variável `NFSE_CRYPTO_KEY`, nunca no banco/Git). A senha do certificado nunca é reenviada à tela depois de salva (mesmo padrão já usado pela chave de API da IA): campo vazio ao salvar = mantém a anterior.
- **Backend:** `nfseService.js` (monta e assina o XML da DPS — XML-DSig/rsa-sha256/C14N via `xml-crypto`, `Signature` como irmão de `infDPS`, horário local de SP com margem de segurança, nunca reutiliza nº de DPS já consumido), `notaFiscalController.js` (emitir com reserva atômica do número de DPS, listar, exportar Excel, baixar XML, tentar novamente), fila de retentativa automática para erro temporário (`node-cron`, a cada 5 min) e aviso diário por e-mail de vencimento do certificado, ambos em `alertasService.js`. Nova permissão "Notas Fiscais" (Visualizar/Cadastrar/Alterar/Excluir).
- **Front-end:** Configurações → nova seção "Nota Fiscal" (ativar/desativar, todos os dados fiscais, upload do certificado, os dois seletores fixo/perguntar); Financeiro → nova aba "Notas Fiscais" (lista, filtro de período/status, exportar Excel, baixar XML, tentar de novo) e novo item "Gerar nota fiscal" no menu da parcela/multa já recebida (só aparece com a feature ativada e permissão), com modal de valor/descrição/tomador pré-preenchidos e editáveis, mais alíquota/retenção quando configurados como "perguntar na hora".
- **LIMITAÇÃO DECLARADA (a maior pendência):** a estrutura exata do XML da DPS (nomes/hierarquia das tags) foi montada com o melhor conhecimento disponível do leiaute oficial do governo — **não foi possível, nesta sessão, conferir contra a documentação/XSD oficial** (a rede deste ambiente não alcança gov.br nem espelhos de terceiros). O mecanismo de assinatura foi testado e confirmado criptograficamente correto (assinatura válida, conteúdo adulterado invalida a assinatura) com um certificado de teste — mas só um teste real contra a Homologação do governo, com certificado e-CNPJ de verdade, confirma que o XML bate com o que o governo espera.
- **2 LACUNAS ACHADAS DEPOIS, ao reconferir a conversa inteira antes de montar o resumo para o SaaS (11/12/2026):**
  1. **PDF da nota (DANFSE):** o usuário pediu para poder baixar também o PDF de uma nota específica, não só o XML. **RESOLVIDO em 19/12/2026** (ver abaixo): existe endpoint oficial pronto, implementado.
  2. **PIS/COFINS/IRRF/Contribuições:** confirmado com o usuário, via prints reais de uma nota já emitida manualmente, que esses campos são sempre "Não informado"/R$ 0,00 nesse escritório. **RESOLVIDO em 19/12/2026** (ver abaixo): confirmado contra o leiaute oficial que omitir o bloco inteiro é a forma certa.
- **CONFERÊNCIA CONTRA O LEIAUTE OFICIAL DO GOVERNO (19/12/2026) — usuário baixou e enviou a planilha real** (gov.br/nfse → Biblioteca → Documentação Técnica → Homologação/testes → Nota Técnica SE/CGNFS-e nº 009 → "Anexo I SEFIN ADN DPS NFSe SNNFSe Produção Restrita v1.02", abas "LEIAUTE DPS_NFS-e 1.02" e "RN DPS_NFS-e 1.02"). Pela primeira vez foi possível conferir a estrutura do XML contra a fonte oficial (não só "de memória"):
  - **Confirmado:** `tribFed` (PIS/COFINS/IRRF/CSLL) é grupo opcional (ocorrência "0-1") — omitir o bloco inteiro é a forma certa de "não informado". Fecha a lacuna nº 2 acima.
  - **Erro real encontrado e corrigido:** a regra oficial E0712 diz que, para Simples Nacional ME/EPP (este escritório), a alíquota aproximada vai em `pTotTribSN` **direto dentro de `<totTrib>`**, sem o grupo `<vTotTrib>` (que é só pra quem NÃO é Simples Nacional) e sem `<indTotTrib>` (proibido pra ME/EPP). O código tinha `pTotTribSN` preso por engano dentro de `<vTotTrib>` — corrigido em `nfseService.js`, com teste novo (`montarXmlDps: pTotTribSN fica direto dentro de <totTrib>...`) travando essa estrutura. 169/169 testes rápidos passando.
  - **Ainda NÃO conferido contra a planilha oficial:** o restante do XML (`prest`, `toma`, `serv`, assinatura, formato do `Id`/`dhEmi`) — só esses dois pontos (tribFed e totTrib/pTotTribSN) foram checados até aqui. Quem for conferir o resto pode reler a mesma planilha (o usuário a enviou como anexo nesta conversa; peça pra ele baixar de novo do gov.br se precisar).
- **PRIMEIRO TESTE REAL EM HOMOLOGAÇÃO, com o certificado e-CNPJ real do Antônio (19/12/2026)** — depois de configurar Configurações → Nota Fiscal (dados fiscais tirados de um DANFSe real já emitido manualmente, que o usuário enviou: inscrição municipal, código IBGE do município, código de tributação nacional/municipal, item NBS — esse último, aliás, **veio preenchido** numa nota real recente, embora os prints mais antigos usados no design tivessem o NBS em branco; não se sabe se o contador passou a preencher ou se variou por outro motivo) e subir o certificado real, a 1ª tentativa de emitir deu **"Erro"**, só com uma mensagem genérica. Isso revelou um 2º bug (além do `LIMIT`/`FOR UPDATE` já registrado acima): o código só salvava a mensagem de erro se o nome do campo da resposta do governo batesse com `mensagem`/`erro`/`message` — nenhum bateu, escondendo a causa real. **Corrigido** para sempre guardar a resposta inteira do governo em `mensagem_erro` (não arriscar mais um nome de campo). Com isso, a mensagem real apareceu: **erro E1229 do governo — "Xml não está utilizando codificação UTF-8."** — o XML da DPS estava sendo montado **sem a declaração `<?xml version="1.0" encoding="UTF-8"?>`** no início. **Corrigido** em `nfseService.js` (`montarXmlDps`), e **confirmado que a declaração sobrevive à assinatura** (testado manualmente e travado em teste automatizado — `xml-crypto` reconstrói o documento ao assinar, mas preserva a declaração quando ela já está no XML original). 171/171 testes rápidos (2 novos, travando a declaração antes e depois de assinar). Com essa correção, o governo passou pra um **2º erro** (prova de que o 1º foi resolvido, e que o teste em Homologação funciona de verdade): **E1235 — "Falha no esquema XML do DF-e... The 'versao' attribute is invalid - The value '1.00' is invalid according to its datatype '...TVerNFSe' - The Pattern constraint failed."** O código declarava `<DPS ... versao="1.00">` (uma versão antiga do leiaute, usada "de memória"); a planilha oficial que o usuário mandou é da **versão 1.02**, que é a vigente agora. **Corrigido** para `versao="1.02"` em `montarXmlDps`. Essa correção é **inferida pelo nome/versão do documento oficial** (não achamos uma célula dizendo explicitamente "o valor aceito é 1.02") — só a próxima tentativa real confirma. 169/169 testes rápidos (regex do teste de montagem do XML atualizada de "1.00" para "1.02"). Corrigido isso, veio um **3º erro**: E1235 de novo, agora sobre `<nDPS>` — `"The value '000000000000001' is invalid according to its datatype '...TSNumDPS' - The Pattern constraint failed."` Causa: o **número usado para montar o `Id` da DPS** (que precisa ter largura FIXA, com zeros à esquerda — isso está certo, confirmado no leiaute: TAM fixo de 45 caracteres pro `Id` inteiro) estava sendo **reaproveitado por engano** também como o valor das tags `<serie>`/`<nDPS>` dentro do corpo do XML — mas essas tags são do TIPO "N" (numérico de verdade) no leiaute oficial, e não aceitam zero à esquerda. **Corrigido** em `montarXmlDps`: agora existem duas versões de série/número — uma com largura fixa (só para montar o `Id`) e uma numérica pura, sem zeros à esquerda (para as tags `<serie>`/`<nDPS>`). Teste novo trava isso (`<serie>1</serie>`, `<nDPS>42</nDPS>` sem zeros, com o `Id` continuando igual). 169/169 testes rápidos. Corrigido isso, veio um **4º erro**: E1235 de novo, mas sobre a ORDEM/estrutura — `"The element 'infDPS'... has invalid child element 'cLocEmi'... List of possible elements expected: 'cMotivoEmisTI', 'finNFSe'."` Causa: faltava a tag obrigatória inteira **`<finNFSe>`** (indicador de finalidade da NFS-e: 0=regular) entre `<tpEmit>` e `<cLocEmi>` — o código pulava direto de um pro outro. **Corrigido**, com teste novo travando a ordem exata. Nessa hora, em vez de esperar outra rodada de erro-por-erro, foi conferida a **estrutura inteira** de `infDPS` (ordem e presença de cada campo, não só os pontos que já tinham dado erro) contra a planilha oficial — e foram achadas, **antes do governo reclamar delas**, mais 2 tags obrigatórias faltando por inteiro: **`<indDest>`** (direto em `infDPS`, logo após `</toma>` — valor 0 = destinatário é o próprio tomador) e **`<locPrest>`** (dentro de `<serv>`, antes de `<cServ>` — código do município onde o serviço foi prestado). Ambas corrigidas e travadas em teste. 169/169 testes rápidos, build e nomes indefinidos limpos. Aviso de topo do `nfseService.js` reescrito contando essa sequência inteira de 4 erros reais + a conferência extra. Corrigido isso, veio um **5º erro**: E1235 em `cTribNac` — `"The value '1714001' is invalid according to its datatype '...TSCodTribNac' - The Pattern constraint failed."` Causa, dessa vez, **não foi bug de código**: foi um **erro meu**, de quando ajudei o usuário a preencher Configurações a partir de um DANFSe real — falei pra digitar `"1714001"` (7 dígitos) quando o certo, tirando os pontos de "17.14.01", é `"171401"` (6 dígitos, confirmado: TAM=6 no leiaute). O usuário corrigiu o campo manualmente. Logo em seguida veio um **6º erro**, mesmo padrão: E1235 em `cNBS` — `"1.1301.20.00"` inválido (TSCodNBS, TAM=9, só dígitos). Dessa vez, em vez de só corrigir o valor na tela, o usuário pediu uma correção automática: **implementada** uma função `soDigitos()` em `nfseService.js` que tira tudo que não é número de `cTribNac`/`cTribMun`/`cNBS` antes de montar o XML — assim, não importa se o campo foi digitado/colado com pontos (copiado de um PDF, por exemplo) ou só números, sempre vai limpo pro governo. Teste novo confirma (`"17.14.01"` → `171401`, `"1.1301.20.00"` → `113012000`). 170/170 testes rápidos, build e nomes indefinidos limpos. Corrigido isso, veio um **7º erro**, de categoria diferente dos anteriores — não é mais sobre o XML em si: **E0008 — "A data e hora de emissão da DPS deve ser anterior ou igual à data do seu processamento (dhProc) pelo Sistema Nacional NFS-e."** Causa: **bug real de data/hora** em `formatarDataHoraLocalSp` — a função somava `data.getTimezoneOffset()` (o fuso do SISTEMA OPERACIONAL da máquina que roda o Node) antes de aplicar o fuso fixo de São Paulo (-3h), numa tentativa (equivocada) de "não depender do fuso da máquina". Só que `Date.prototype.getTime()` já é um instante absoluto (epoch UTC), não precisa desse ajuste — e esse ajuste extra só "dava certo por acidente" numa máquina com fuso do sistema operacional em UTC (como o sandbox de testes). No PC de casa do usuário, com o Windows provavelmente já em horário de Brasília, isso adiantava o horário de emissão em 3 horas, fazendo a DPS parecer emitida DEPOIS do processamento do governo — e o governo rejeita isso. **Corrigido**: tirada a soma de `getTimezoneOffset()`, ficando só `data.getTime() - 3h`, que funciona igual não importa o fuso da máquina. Teste novo trava a conversão exata (um instante UTC conhecido → horário de Brasília esperado, sem depender do fuso de quem roda o teste) — esse é o tipo de bug que só um teste assim (ou rodar de verdade numa máquina fora de UTC) detecta; o sandbox onde a maior parte deste projeto é testado roda em UTC, por isso nunca apareceu antes. 171/171 testes rápidos, build e nomes indefinidos limpos.
  - Corrigido isso, veio um **8º erro**: **E0160 — "No mês de competência da NFS-e, a opção de situação perante o Simples Nacional, do prestador, informada na DPS não está de acordo com o cadastro Simples Nacional."** Causa: bug de valor errado — o código mandava `opSimpNac = 1` (que no domínio oficial significa **"Não Optante"**), mas o comentário ao lado dizia (errado) "Simples Nacional (ME/EPP)". O escritório é optante ME/EPP de verdade (confirmado no PDF da nota real já emitida: "Optante - Microempresa ou Empresa de..."), então o valor certo é **`3`** (domínio: 1=Não Optante, 2=Optante MEI, 3=Optante ME/EPP). **Corrigido**, com teste novo travando `opSimpNac=3`. 172/172 testes rápidos, build e nomes indefinidos limpos.
  - Corrigido isso, veio um **9º erro**: **E0166 — "É obrigatorio o preenchimento do campo de regime de apuração dos tributos do SN para o optante do Simples Nacional ME/EPP."** Causa: faltava a tag `<regApTribSN>` inteira — obrigatória só pra quem é optante ME/EPP (opSimpNac=3, corrigido no erro anterior), opcional pros demais. **Corrigido**: `<regApTribSN>1</regApTribSN>` (valor 1 = "regime de apuração dos tributos federais e municipal pelo Simples Nacional", confirmado com o texto exato do PDF de uma nota real já emitida), entre `<opSimpNac>` e `<regEspTrib>`. Teste novo travando. 172/172 testes rápidos, build e nomes indefinidos limpos.
  - Corrigido isso, veio um **10º erro**: **E0237 — "O endereço nacional do tomador do serviço deve ser informado na DPS quando o valor do ISSQN for retido pelo tomador, exceto se o emitente da DPS é o próprio tomador do serviço."** Causa: **mapeamento invertido** de `tpRetISSQN` — o domínio oficial é `1=Não Retido, 2=Retido pelo tomador, 3=Retido pelo Intermediário`, mas o código fazia `dados.retencaoIss ? '1' : '2'` com o comentário (errado) "1=retido, 2=não retido". Como está configurado "Não Retido" fixo (`retencaoIss=false`), o sistema mandava **"2" (Retido)** pro governo — o oposto do que queríamos — e por isso ele exigiu o endereço do tomador (regra que só vale quando É retido). **Corrigido** para `dados.retencaoIss ? '2' : '1'`. Teste novo trava os dois casos (`false`→`1`, `true`→`2`). 173/173 testes rápidos, build e nomes indefinidos limpos.
  - **🎉 SUCESSO — 19/12/2026: a 1ª nota de teste foi EMITIDA em Homologação**, depois de 10 erros reais resolvidos um a um (acima). Confirma, pela primeira vez, que o XML da DPS deste sistema é aceito de ponta a ponta pelo Sistema Nacional NFS-e. (Nota de teste, em Homologação — sem validade fiscal, não afeta nada real.)
  - **2 problemas achados na resposta de sucesso, já corrigidos:** (1) o número da nota ficava em branco na lista, porque a resposta do governo não traz um campo separado com o número — ele vem só **dentro do XML de verdade**, compactado em `nfseXmlGZipB64`. (2) mais sério: o que ficava salvo como "XML da nota" (pro botão "Baixar XML") era a **resposta JSON inteira** (com o XML ainda compactado lá dentro), não o XML de verdade — baixar daria um arquivo quebrado. **Corrigido**: `nfseService.descompactarBase64()` (inverso de `compactarBase64`, gunzip) decodifica o XML real da resposta; `nfseService.extrairNumeroNfse()` lê o número de dentro desse XML (tag `<nNFSe>`, 13 dígitos com zeros à esquerda — tira os zeros pra exibir igual ao DANFSe real, ex. "8"). `tentarEmitir` agora salva o XML de verdade em `xml_nfse` e usa `corpo.chaveAcesso` direto (esse campo já batia certo desde o início). Testes novos travando compactar/descompactar e a extração do número. 175/175 testes rápidos, build e nomes indefinidos limpos. **A nota de teste já emitida antes dessa correção ficou com o XML errado salvo** (é só uma nota de Homologação, sem consequência; não foi feito nada retroativo nela — uma nova emissão já sai correta). **Confirmado com uma nota nova (nº 2):** "Baixar XML" trouxe o XML de verdade, completo e bem formado, abrindo certinho no navegador — e o "Nº NFS-e" apareceu certo na lista.
  - **"Baixar PDF" (DANFSe) recusado com HTTP 404 pelo ADN — investigação completa (19-20/12/2026).** Também corrigido, à parte: "Baixar XML"/"Baixar PDF" não mostravam o motivo real de um erro (nem no terminal, nem na tela) — agora o backend registra e devolve o corpo da resposta do governo, e a tela lê a mensagem de dentro do Blob de erro (mesmo padrão já usado em `Relatorios/novo/Resultado.js`) em vez de um aviso genérico. Duas tentativas de adivinhar o caminho (com e sem `/municipios/`) deram 404 nas duas. Escrito um script de diagnóstico (`backend/src/scripts/descobrirEndpointDanfse.js`, TEMPORÁRIO) que usa o certificado já configurado pra testar vários caminhos/hosts de uma vez — revelou que a **consulta simples da nota** (nem é PDF) também dá 404 no ADN, mas dá **200 OK no SEFIN** (onde a nota foi emitida); e que o SEFIN devolve **501 "Não Implementado"** pro PDF — ou seja, o SEFIN nunca gerou PDF mesmo (função desligada de propósito), e o ADN nunca recebeu a nota. **CAUSA RAIZ CONFIRMADA (não é mais suposição) contra a tabela oficial do governo** (gov.br/nfse → Biblioteca → Documentação Técnica → "APIs - Produção e Produção Restrita", que o usuário achou e mandou print): **existem dois leiautes em paralelo em Produção — "Ambiente 1" (v1.01) e "Ambiente 2" (v1.02, o que este sistema usa) — e o "Ambiente 2"/v1.02 SÓ EXISTE EM PRODUÇÃO; em Homologação (Produção Restrita) só existe a v1.01, tanto pro SEFIN quanto pro ADN.** Por isso a nota (v1.02) nunca apareceu no ADN de Homologação — nem vai, não importa o caminho tentado, porque essa versão simplesmente não existe ali. **Corrigido em `nfseService.js`:** `BASE_PRODUCAO` (SEFIN) de `.../SefinNacional` para `.../v2` e `BASE_ADN_PRODUCAO` de `adn.nfse.gov.br` para `.../v2` — **confirmados agora pela tabela oficial**, não mais inferência. `baixarDanfse()` também ajustado: em Produção usa o caminho direto (`/danfse/...`, sem `/municipios/`, já que o "Ambiente 2" da tabela oficial só lista UM swagger consolidado, sem esse agrupamento separado que só existe no v1.01) — essa parte específica (caminho exato do PDF em Produção v2) **ainda não foi testada de verdade, só é possível testar em Produção**. Pendência clara: o PDF (DANFSe) só poderá ser confirmado de fato quando o usuário emitir e testar em Produção; em Homologação, com a versão de leiaute usada aqui (1.02), **é tecnicamente impossível testar essa parte** — não há mais nada a tentar nesse ambiente.
  - **PDF (DANFSE) — implementado em 19/12/2026** (código: `nfseService.baixarDanfse()`, `notaFiscalController.baixarPdf`, rota `GET /financeiro/notas-fiscais/:id/pdf`, botão "Baixar PDF" na aba Notas Fiscais ao lado do "Baixar XML", mesma condição de status `emitida`; o PDF não fica guardado no banco, é pedido ao governo a cada download) — **mas NÃO funcionava de verdade**: investigação completa em 19-20/12/2026 (ver bullet abaixo, "'Baixar PDF' recusado com HTTP 404") achou a causa raiz real, confirmada contra documentação oficial — a versão de leiaute usada aqui (1.02) **só existe em Produção**, nunca em Homologação. Em Homologação é tecnicamente impossível confirmar que esse botão funciona; só em Produção.
- **Testes:** `backend/tests/unit/criptografia-segredo.test.js` e `nfse-service.test.js` (mecanismo puro — certificado, XML, assinatura, erro — **rodados e passando aqui**, 16/16 em 19/12/2026; suíte rápida inteira do backend: 169/169). `backend/tests/integration/notas-fiscais.integration.test.js` (configuração, ativar/desativar, emitir, duplicidade, listar/exportar, baixar XML) — **escrito mas NÃO executado nesta sessão** (sem MySQL no sandbox); aceita que a emissão real termine em "erro" (sem certificado/rede reais), só confere que nunca quebra e que o erro fica sempre registrado.
- **BUG REAL ENCONTRADO E CORRIGIDO no 1º teste de verdade em Homologação (19/12/2026)** — prova de que o teste de integração escrito nesta sessão (acima) **não substitui** rodar contra um MySQL real: `carregarConfiguracaoNfse` montava `WHERE modulo = 'nfse' FOR UPDATE LIMIT 1` — o MySQL exige `LIMIT` ANTES de `FOR UPDATE`, nunca depois (erro real do usuário: `ER_PARSE_ERROR` / "You have an error in your SQL syntax... near 'LIMIT 1'"). Travava **toda emissão de nota** (a função é chamada em `emitir`). Corrigido para `WHERE modulo = 'nfse' LIMIT 1 FOR UPDATE`. Esse erro não apareceu nos 169 testes rápidos porque nenhum teste de banco real roda neste sandbox (só o `notas-fiscais.integration.test.js`, nunca executado aqui) — só foi pego porque o usuário testou de fato, no PC de casa, com MySQL de verdade e o certificado real do Antônio.
- **Pendente do usuário, nesta ordem:** (1) baixar o rascunho no PC; (2) rodar `sql_nota_fiscal_para_heidi.sql` no HeidiSQL (depois do backup); (3) definir `NFSE_CRYPTO_KEY` no `.env` de cada instância que for usar a feature; (4) quando tiver um certificado e-CNPJ real, configurar em Configurações → Nota Fiscal e testar emitir uma nota em Homologação; (5) rodar a bateria completa (`TESTAR-COMPLETO.bat`). Erick e Antônio (AWS) só depois, com "PODE SUBIR" e o SQL rodado manualmente em cada um — e cada um decide, por conta própria, se e quando configura/ativa a Nota Fiscal (a feature não força nada em nenhuma instância).
- **ATUALIZAÇÃO (19/12/2026) — bancos são todos separados, cada instância com sua própria `NFSE_CRYPTO_KEY`:** o usuário usa PC de casa e PC do escritório, cada um com seu próprio MySQL local (bancos totalmente independentes — confirmado comparando um dump real do banco de casa contra `estrutura_banco.sql`: só faltavam os 5 scripts SQL já existentes no repo — `sql_acordo_conta_recebimento_para_heidi.sql`, `sql_acordo_intervalo_parcelas_para_heidi.sql`, `sql_acordo_multiplos_parceiros_para_heidi.sql`, `sql_acordo_reu_para_heidi.sql`, `sql_nota_fiscal_para_heidi.sql` — todos rodados pelo usuário em 19/12/2026, reconferido depois: 102/102 tabelas e todas as colunas batendo). **Cada instância (casa, escritório, Erick, Antônio) precisa de sua própria `NFSE_CRYPTO_KEY`, gerada na hora de configurar aquela instância — nunca a mesma entre instâncias, e nunca copiar um `.env` pronto de uma instância pra outra.** PC de casa: `npm install` rodado (pegou `node-forge`/`xml-crypto`), `NFSE_CRYPTO_KEY` já definida — é onde o usuário vai configurar e testar a feature primeiro (certificado e-CNPJ real + emissão em Homologação). Escritório, Erick e Antônio: cada um só quando o usuário for mexer naquela instância especificamente — **qualquer sessão futura que for configurar uma dessas instâncias precisa lembrar de gerar a `NFSE_CRYPTO_KEY` própria dela nesse momento**, não assumir que já existe nem copiar de outro lugar.
- **2 achados extras ao preparar os testes de tela (e2e) da Nota Fiscal (20/12/2026), ainda não existiam — nenhum e2e tinha sido escrito pra essa feature até aqui:**
  1. **Acessibilidade:** os filtros "De"/"Até"/"Status" da aba Notas Fiscais não tinham `aria-label` (todo campo parecido no resto do sistema tem). Corrigido.
  2. **Bug real, afeta TODAS as integrações (não só Nota Fiscal):** `salvarModulo()` em `Configuracoes.js` tinha um `catch` sem parâmetro, sempre mostrando "Erro ao salvar" — a mensagem específica que o backend já manda certinha (ex.: "Preencha todos os dados fiscais obrigatórios antes de ativar a Nota Fiscal.", "Não foi possível abrir o certificado — senha incorreta...") nunca chegava na tela, em nenhum módulo de Configurações > Integrações (AASP, CNJ, DataJud, SMS, IA, Nota Fiscal — todos). Corrigido para usar `err.response?.data?.mensagem`.
- **Testes de tela (e2e) escritos para a Nota Fiscal (20/12/2026) — `frontend/e2e/nota-fiscal.spec.js`:** cobre Configurações > Nota Fiscal (recusa ativar sem dados fiscais nem certificado, mostra a mensagem real do servidor em cada recusa — inclusive senha errada do certificado —, salva com certificado de teste válido e persiste a validade), permissão do módulo (sem "notas_fiscais" não vê a aba nem o botão "Gerar nota fiscal"; com permissão, o botão só aparece na parcela PAGA, nunca na pendente), e a emissão (termina em "Erro" de propósito — usa um certificado AUTOASSINADO de teste, que nunca autenticaria de verdade com o governo — e confirma que a nota aparece na lista, com "Tentar novamente" visível e "Baixar XML"/"Baixar PDF" escondidos nesse status). **NÃO executado nesta sessão** (sem MySQL no sandbox) — só o mecanismo de certificado/criptografia usado pelo teste foi validado isoladamente aqui (gera certificado de teste, criptografa, descriptografa, extrai — tudo bateu, inclusive a mensagem exata de senha errada). Achada e corrigida de quebra uma lacuna real: o servidor usado pelos testes de tela (`backend/tests/support/testEnvironment.js`) nunca definia `NFSE_CRYPTO_KEY` — só os testes de unidade/integração faziam isso cada um por conta própria; sem a correção, qualquer teste de tela que mexesse em certificado quebraria. Corrigido com o mesmo valor-padrão já usado nesses outros testes.
- **1ª bateria completa depois da Nota Fiscal (20/12/2026, Windows): 10/12 etapas, 5 falhas no total — 3 corrigidas nesta sessão, 2 ainda em investigação.**
  - **Corrigida (achado real, folga da correção de 02/12/2026 sobre "não oferecer Gerar documento em evento cancelado/concluído/realizado"):** na aba Prazos **dentro da pasta do processo** (`PastaDetalhe.js`), o botão "Gerar documento" não estava escondido em prazo concluído/cancelado — só tinha sido corrigido na tela separada `/prazos` (`Prazos.js`). A variável `ativo` já existia pronta ali, só faltava usar no item do menu. Corrigido (`oculto: !temPermissao('documentos','cadastrar') || !ativo`).
  - **Corrigida (bug meu, nos testes novos de Nota Fiscal escritos nesta sessão):** `frontend/e2e/nota-fiscal.spec.js` chama `prepararFinanceiro()` (helper compartilhado), que já é usado por outro arquivo (`financeiro-controles.spec.js`) — como a bateria roda tudo num worker só, sem limpar o banco entre arquivos, os dois tentavam criar banco/contas/formas de pagamento/pessoas com os MESMOS nomes/CPFs fixos, e o 2º a rodar (Nota Fiscal) recebia "Já existe um banco com esse nome" logo no 1º passo — os 2 testes novos nem chegavam a rodar. **Corrigido em `frontend/e2e/helpers.js`:** `prepararFinanceiro()` agora reaproveita cada banco/conta/forma de pagamento/pessoa já existente com aquele nome/CPF em vez de tentar criar de novo (checa "já existe" na resposta do servidor, ou o CPF direto no banco para as pessoas).
  - **Corrigida (teste desatualizado, não é bug do sistema):** `relatorios-fase3c.integration.test.js` esperava que o campo "parceria" do relatório de parcelas viesse `null` quando a parcela não tem nenhuma parceria — mas o SQL do catálogo (`financeiro_parcelas.js`) usa de propósito `COALESCE(SUM(valor),0)`, então vem `0`. Corrigida a expectativa do teste para `0`.
  - **Corrigida (teste desatualizado, não é bug do sistema):** os 2 testes de "Repassar pelo menu da parcela, ao parceiro" (`processos-pasta-financeiro.spec.js`) esperavam o texto/botão **sem** o nome do parceiro ("Falta repassar ao parceiro", "Repassar ao parceiro" sozinho) — mas o `Financeiro.js` (linhas 1448/1455/1420) de propósito mostra o nome do parceiro nesses dois lugares ("Falta repassar a Parceiro Repasse C8", "Repassar ao parceiro: Parceiro Repasse C8"), o que é uma informação a mais, não um defeito. Corrigidos os 2 testes para procurar o texto real (com o nome); nada mudou em `Financeiro.js`.
  - **Corrigida (teste com corrida de tempo, não é bug do sistema):** 1 teste de busca na Lista de Processos depois de simular erro do servidor (`processos-lista.spec.js:297`) — depois de voltar o servidor e filtrar por "LISTA E2E 02", a tela mostrou a lista inteira (sem filtro) em vez de só a pasta 8102 esperada. Investigado a fundo (`Processos.js`): a tela espera 350ms depois de parar de digitar antes de buscar de verdade; o teste dava só um `waitForTimeout(500)` fixo, e a 1ª chamada de `aguardarTelaPronta` antes dele não ajudava (chamada cedo demais, antes de a busca sequer começar — não há nada "carregando" nesse instante). Numa bateria pesada (600+ testes já rodados antes), meio segundo fixo pode não bastar. Não há evidência de bug na tela/servidor. Corrigido trocando a espera fixa por `page.waitForResponse(...)` esperando a resposta real do servidor para aquela busca específica — acaba com a corrida, sem depender de adivinhar quanto tempo basta.

- **2ª bateria completa (20/12/2026, Windows, depois das 5 correções acima): backend 631/631 (sem falhas), e2e caiu de 5 para 3 falhas — 2 delas novas, reveladas pelas próprias correções desta sessão (não existiam antes); as 3 foram corrigidas.**
  - **Minha própria correção do item 5 acima tinha um jeito melhor pronto, que eu não usei:** troquei a espera fixa por um `page.waitForResponse` manual — mas `processos-lista.spec.js` já tinha um helper testado pra isso exatamente (`buscar()`/`comRecargaDaLista`, usado no resto do próprio arquivo), que espera a resposta "terminar de verdade" (`.finished()`) e dá tempo certo pro React desenhar. Minha versão manual não bastou (voltou a falhar do mesmo jeito: lista inteira sem filtro). Corrigido trocando pela função já existente (`await buscar(page, 'LISTA E2E 02')`), sem inventar lógica nova.
  - **Bug meu, só aparecia quando o 2º teste de Nota Fiscal finalmente CONSEGUIA rodar (antes a colisão do "Banco E2E" impedia):** `frontend/e2e/nota-fiscal.spec.js` montava os dados do Financeiro (`F = await prepararFinanceiro(request)`) dentro do `beforeAll`, usando o `request` daquele gancho — e o Playwright PROÍBE reaproveitar esse fixture dentro de um teste (`Fixture { request } from beforeAll cannot be reused in a test`). Corrigido: `prepararFinanceiro()` agora é chamado dentro do próprio 2º teste, com o `request` dele (como `prepararFinanceiro()` já é idempotente, reaproveita o que o `beforeAll` já tinha preparado — nada duplicado).
  - **Achado real, consequência DIRETA e esperada da correção "Gerar documento não aparece mais em prazo concluído/cancelado na pasta" (item 1 da bateria anterior) — não é bug novo, é o teste que precisava mudar junto:** com a correção, um prazo concluído/cancelado na aba Prazos da pasta fica sem NENHUMA ação disponível (nem "Gerar documento" mais) — e o próprio `MenuAcoes.js` já documenta esse comportamento de propósito: "se não sobrar nenhum item, o botão '⋮' nem aparece". Antes da correção, o bug do "Gerar documento" aparecendo à toa mantinha o botão visível por acidente, escondendo esse comportamento; com o bug corrigido, o teste tentava abrir um menu que agora nunca aparece e ficava preso esperando para sempre. Corrigido o teste (`processos-pasta-prazos.spec.js`) para, no caso concluído/cancelado, conferir que o botão "Mais ações" simplesmente NÃO EXISTE na linha, em vez de tentar abrir um menu vazio. **Confirmado na bateria seguinte: passou.**

- **3ª bateria completa (20/12/2026, Windows): backend 631/631 de novo (sem falhas); e2e caiu de 3 para 2 falhas — a de Prazos (achado acima) já ficou corrigida. As 2 restantes, com causa raiz diferente da suposição anterior:**
  - **Bug meu nos usuários de teste da Nota Fiscal — causa raiz real, confirmada:** o 2º teste de `nota-fiscal.spec.js` travava (timeout de 150s) tentando localizar a sugestão do campo "Buscar pasta pelo título ou número..." em Financeiro, que nunca aparecia. Achado: esse campo busca pastas via `GET /processos/pastas`, que **exige a permissão `processos.visualizar`** no backend (`routes/index.js`) — e os 2 usuários de teste criados por este spec (`nfse_sem_acesso`, `nfse_autorizado`) só tinham `financeiro.visualizar` (+ `notas_fiscais.*` no autorizado), sem NENHUMA permissão de Processos. A busca voltava vazia (sem erro visível) e a sugestão nunca surgia. Corrigido: adicionada `['processos', null, 'visualizar']` aos dois usuários.
  - **Lista de Processos (busca depois de simular erro do servidor) — AINDA SEM CERTEZA TOTAL da causa, 3ª tentativa de correção:** as 2 correções anteriores (espera manual por `waitForResponse`, depois o helper já existente `buscar()`) não resolveram — o resultado errado (lista inteira sem filtro) se repetiu de forma IDÊNTICA nas 3 bateria. Não foi possível confirmar com certeza o mecanismo exato (precisaria do trace/vídeo do Windows, que não está disponível para análise aqui). Reforçada a correção com 3 camadas juntas, sem remover nenhuma: (1) espera explícita o aviso de erro anterior sumir da tela antes de mexer no campo de novo; (2) a espera de rede agora é ESPECÍFICA da resposta dessa busca exata (`busca=LISTA+E2E+02` no endereço), não de qualquer resposta da lista; (3) a conferência final tenta de novo por até 10s em vez de checar uma vez só (`toPass`), para não confundir uma sobra de instabilidade de render com um defeito de verdade. **Se isso falhar de novo, o próximo passo é olhar o `trace.zip`/vídeo dessa falha específica (gerado pela própria bateria) para ver a rede de verdade, em vez de seguir tentando às cegas.**

- **4ª bateria completa (20/12/2026, Windows): backend 631/631 de novo; e2e continua com as mesmas 2 falhas — mas agora com informação nova e decisiva, que muda o diagnóstico:**
  - **Nota Fiscal — causa raiz real, confirmada (não tinha nada a ver com lógica):** o erro mudou de lugar (chegou mais longe, travou no login do 2º usuário) — prova de que a correção da permissão do item anterior funcionou. A causa agora: esse teste faz MUITA coisa (2 logins, 2 buscas, pagamento de parcela, vários menus, 1 tentativa real de emissão que pode levar até 35s) e o limite configurado (150s, herdado de `describe.configure`) não é suficiente numa bateria já pesada — confirmado comparando com `financeiro-controles.spec.js`, que faz volume parecido e já usa `test.setTimeout(420000)` (7 min) só para o seu teste mais pesado. Corrigido aplicando o mesmo: `test.setTimeout(420_000)` dentro do teste.
  - **Lista de Processos — a 3ª correção (espera específica + tolerância de 10s) NÃO resolveu, e isso é informação nova importante:** o resultado errado se manteve IDÊNTICO mesmo depois de 10 segundos reais de nova tentativa — ou seja, **não é mais uma corrida de tempo** (uma corrida teria, cedo ou tarde, acertado dentro de 10s de tentativas). Em vez de arriscar uma 4ª correção às cegas, foi adicionado um DIAGNÓSTICO decisivo: o teste agora lê a resposta JSON que o SERVIDOR de verdade devolveu para essa busca (via `respostaBusca.json()`) e confere isso ANTES de olhar a tela — assim a próxima bateria vai dizer com certeza se o defeito está no backend (o servidor já devolve a lista errada) ou só no render da tela (o servidor acerta, mas a tela não atualiza). **Ainda não é uma correção — é a investigação que faltava, projetada para resolver a dúvida de uma vez na próxima bateria.**

- **5ª bateria completa (21/12/2026, Windows): backend 631/631 de novo; e2e continua com as mesmas 2 falhas — mas o diagnóstico da Nota Fiscal resolveu de vez, e o da Lista de Processos trouxe uma prova nova e decisiva:**
  - **Nota Fiscal — causa raiz real, CONFIRMADA lendo `App.js` (não suposição):** o `test.setTimeout(420_000)` da bateria anterior não resolveu nada — na verdade piorou (travou os 7 minutos inteiros, em vez de parar em 150s). Causa real: o teste trocava de usuário com só `page.goto('/login')`, sem limpar o `localStorage`/`sessionStorage` — e `App.js` tem uma `RotaPublica` que redireciona de volta pro `/dashboard` sempre que já existe um usuário logado (`if (usuario) return <Navigate to="/dashboard" replace />`). Como o token do 1º usuário (`nfse_sem_acesso`) continuava salvo, `/login` nunca chegava a aparecer — ia direto pro dashboard — e `loginPelaTela` ficava esperando para sempre por um campo que nunca seria desenhado. Esse exato padrão (limpar o storage antes de trocar de usuário na mesma aba) já existia certo em `aviso-andamentos.spec.js`; só faltava usar aqui também. Corrigido: `await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); })` antes do 2º `loginPelaTela`.
  - **Lista de Processos — o diagnóstico respondeu a pergunta, mas abriu uma nova: o PRÓPRIO SERVIDOR devolveu a lista inteira (sem filtro) para a busca `busca=LISTA+E2E+02`** — a asserção nova (`expect(corpoResposta?.dados?.registros?.map(...)).toEqual([8102])`) falhou primeiro, antes mesmo de olhar a tela. Isso descarta de vez a hipótese de "problema só de render". Investigação a fundo depois disso, sem achar o defeito: reli a SQL de busca (`processosController.js`, padrão `LIKE` já comprovado — o MESMO endpoint filtra certo segundos antes, no mesmo arquivo de teste, para "LISTA E2E 07/10/12/13"); conferi que nenhum outro teste do arquivo muda o título da pasta 8102 (só leem etiqueta/assunto dela); reli o debounce de `Processos.js` (350ms, com `clearTimeout` certo, sem closure velha — `carregar` é recriado via `useCallback` com `busca` nas dependências) — não achei bug nem no backend nem no frontend por leitura estática. Sem poder rodar a bateria aqui (sem MySQL neste ambiente) para reproduzir de verdade, e sem inventar uma 5ª causa sem prova (regra do usuário), a investigação ficou parada neste ponto; o próximo passo que resolveria de vez é abrir o `trace.zip` dessa falha específica (gerado pela própria bateria, em `quality\test-results\`) e ler ali, na aba de rede, a URL completa de verdade que foi enviada — prova direta que falta para fechar a causa.

- **Lista de Processos — causa raiz real, CONFIRMADA lendo o `trace.zip` junto com o usuário (achado real de produção, 21/12/2026) — BUG ANTIGO, não é defeito desta sessão:** no Trace Viewer do Windows (aba Network), a URL da requisição estava certa (`busca=LISTA+E2E+02&pagina=1&limite=20`) e a resposta do servidor trouxe `"total": 28` (a lista TODA, sem filtro nenhum) em vez de só a pasta 8102. Causa: em `processosController.js` (`listarPastas`), a busca também tenta ler o texto digitado como CPF/telefone/nº de processo SEM FORMATAÇÃO, extraindo todo dígito que aparecer EM QUALQUER LUGAR do texto (`busca.replace(/\D/g, '')`) — sem nenhuma trava exigindo que o texto seja TODO numérico primeiro. Para "LISTA E2E 02", isso extraiu "202" (o "2" de dentro de "E2E" + o "02" do final) — e "202" é substring de "2026" (o ANO), que aparece no número de TODOS os processos. Resultado: a busca batia com qualquer processo de 2026, ignorando o filtro de título. Por isso só "LISTA E2E 02" falhava (e não "07/10/12/13" — os dígitos extraídos deles não batem por acaso com nada). **Risco real, não só de teste:** qualquer busca de texto livre com algum dígito embutido (nome de cliente com data, "Processo 2024" etc.) pode sofrer o mesmo problema em produção. O sistema já tem a trava CERTA em dois outros lugares (`pessoasController.js` linha ~207 e `utils/buscaFrase.js` linha ~50): só tratar como busca numérica quando o texto inteiro digitado é feito só de dígitos/espaço/pontuação (regex `/^[\d\s().\-/+]+$/`), nunca quando tem letra misturada — só faltava essa trava em `processosController.js`. **Corrigido:** adicionada a mesma trava (`buscaSoNumerica`) antes de montar o `bD` (versão só-dígitos). **Confirmado na bateria seguinte (21/12/2026): passou — "LISTA E2E 02" voltou a trazer só a pasta 8102, e a Nota Fiscal também passou (2ª vez seguida). Bateria completa: backend 631/631, e2e 340/340, 12/12 etapas — TUDO PASSOU.**
  - **Levar ao Claude do SaaS (pedido explícito do usuário):** este é um bug de lógica de busca que pode existir igual no SaaS, se o código de busca de processos/pastas de lá tiver o mesmo padrão (extrair dígitos do texto inteiro sem exigir que o texto seja só numérico). Vale conferir lá a função equivalente a `listarPastas`/busca de pastas e aplicar a mesma trava, se o problema existir.

## 15. Ordenação clicável no cabeçalho das tabelas (Pessoas — 1ª de 6 telas pedidas) — 21/12/2026

Pedido do usuário: replicar nas listas de Pessoas, Processos, Prazos, Tarefas, Perícias e
Pendências de Documentos o mesmo recurso que já existia em Audiências — clicar no cabeçalho
da coluna ordena a lista (1º clique crescente ▲, 2º decrescente ▼, 3º volta à ordem padrão),
com o servidor devolvendo os dados já na ordem certa (não é só client-side).

**Feito nesta sessão: Pessoas e Processos (2 de 6)** — as outras 4 (Prazos, Tarefas, Perícias,
Pendências de Documentos) ficam para sessões seguintes, uma de cada vez, por pedido do usuário
— "uma tela por vez".

- Colunas escolhidas (com a concordância do usuário, não todas as colunas — CPF/CNPJ/Telefone/
  E-mail e "Etiq. Escrit." ficaram de fora por não terem utilidade real de ordenação): **Nome** e
  **Qtde Proc** na aba Pessoas Físicas; **Razão Social** e **Qtde Proc** na aba Pessoas Jurídicas.
- Backend (`pessoasController.js`, `listarFisicas`/`listarJuridicas`): acrescentado um mapa de
  colunas permitidas (`ordenacoesFisica`/`ordenacoesJuridica`) e leitura de `req.query.ordenar`/
  `direcao`, só aplicados fora do modo "escolher pessoa/empresa" (lá continua valendo a ordem de
  relevância da busca, que já existia). Mesmo padrão já usado em `audienciasController.js`.
- Frontend (`Pessoas.js`): reaproveitado o componente `CabecalhoOrdenavel` (igual ao de
  `Audiencias.js`), estado `ordenacao` novo, passado ao `carregar()` e resetado ao trocar de aba
  (Física ↔ Jurídica usam colunas diferentes). Confirmado que os testes e2e existentes
  (`pessoas-lista.spec.js`) continuam batendo com o texto exato dos cabeçalhos (a setinha só
  aparece quando a coluna está ativa, texto padrão continua igual).
- **Processos (Lista de Processos):** colunas escolhidas **Pasta**, **Título (Partes)** e
  **Processos** (quantidade) — deixei Tipo, Status, Etiq. Pessoal e Etiq. Escrit. de fora (Tipo e
  Status só aparecem quando TODOS os processos da pasta têm o mesmo valor, viram nulos com
  frequência — não dá uma ordenação confiável; os outros dois são cor/categoria). Backend
  (`processosController.js`, `listarPastas`): mesmo padrão, mapa `ordenacoesPasta` com
  `pa.numPasta`/`titulo_proc`/`total_processos` (os dois últimos são apelidos do próprio SELECT —
  o MySQL aceita `ORDER BY` por apelido), ordem padrão preservada (`pa.numPasta DESC`) quando não
  vem `ordenar`/`direcao` válidos. Frontend (`Processos.js`): mesmo componente `CabecalhoOrdenavel`
  duplicado localmente (mesmo padrão de Audiências/Pessoas — o projeto não tem um componente
  compartilhado pra isso, cada tela tem o seu).
- Verificado (as duas telas): `node --check` no backend, `vite build` e `check-nomes-indefinidos.mjs`
  sem erro. Não rodei a bateria completa (não há MySQL neste ambiente) — pendente o usuário
  confirmar na próxima bateria do Windows.
- **Autocrítica corrigida na hora, a pedido do usuário:** eu tinha ESCRITO O MESMO `CabecalhoOrdenavel`
  3 vezes (copiado em `Audiencias.js`, `Pessoas.js` e `Processos.js`) em vez de criar um componente
  só e reaproveitar — e tinha registrado aqui, por suposição não conferida, que "o projeto não tem
  um componente compartilhado pra isso". Falso: existe sim `frontend/src/components/ui/`, já usado
  por `CampoPesquisa`, `SelectPesquisavel` etc. Corrigido: criado
  `frontend/src/components/ui/CabecalhoOrdenavel.js` (recebe `campo`, `ordenacao`, `onOrdenar`,
  `children`, `style`), e as 3 telas foram atualizadas para importar dali — removida a definição
  local das 3 (sem deixar nada órfão; conferido com grep que não sobrou nenhuma cópia). O visual de
  Audiências foi preservado exatamente igual (tinha um `fontSize: '14px'` próprio, que continua
  sendo passado por `style` nas chamadas daquela tela). `vite build` e `check-nomes-indefinidos.mjs`
  voltaram a passar depois da correção.
- **Prazos (3ª de 6 telas):** colunas escolhidas **Processo**, **Pasta**, **Prazo** (descrição),
  **Vencimento**, **Responsável** e **Status** — fora "Dias" (é só a conta feita a partir do
  Vencimento, ordenar por ele dá o mesmo resultado de ordenar por Vencimento), "Quem faz" (estado
  temporário, nem sempre preenchido) e Etiq. Pessoal/Ações. Backend (`prazosController.js`,
  `listar`): mesmo padrão — mapa `ordenacoesPrazo`, e quando `ordenar`/`direcao` não vêm válidos
  continua valendo a ordem padrão de sempre (vencimento + prioridade do status, mais complexa que
  as outras telas, por isso ficou como um "ou" dentro do próprio `ORDER BY` em vez de substituir a
  query toda). Frontend (`Prazos.js`): já importa o `CabecalhoOrdenavel` compartilhado (sem
  duplicar), estado `ordenacao` próprio (separado do objeto `filtros` que já existia).
- Verificado (Prazos): `node --check`, `vite build` e `check-nomes-indefinidos.mjs` sem erro;
  conferido que não há teste e2e checando o texto exato do cabeçalho dessa tela (não quebra nada).
  Não rodei a bateria completa (sem MySQL neste ambiente) — pendente confirmação do usuário.

- **Tarefas (4ª de 6 telas):** colunas escolhidas **Tarefa**, **Prioridade**, **Vencimento** e
  **Para** (responsável) — "Pasta" e "Vínculo" ficaram de fora porque mostram um valor composto de
  vários campos (pasta direta OU pasta do processo vinculado), sem uma única coluna do banco que
  corresponda ao que a tela exibe. Backend (`tarefasController.js`, `listar`): mapa
  `ordenacoesTarefa`, com Prioridade ordenando pela ORDEM DE NEGÓCIO (baixa < normal < urgente, via
  `FIELD(...)`), não pela ordem alfabética; ordem padrão preservada quando `ordenar`/`direcao` não
  vêm válidos. Frontend (`Tarefas.js`): mesmo `CabecalhoOrdenavel` compartilhado.
- Verificado (Tarefas): `node --check`, `vite build` e `check-nomes-indefinidos.mjs` sem erro;
  conferido que nenhum teste e2e verifica o texto exato do cabeçalho dessa tela. Não rodei a
  bateria completa (sem MySQL neste ambiente) — pendente confirmação do usuário.

- **Perícias (5ª de 6 telas):** colunas escolhidas **Processo**, **Pasta**, **Tipo**, **Data/Hora**,
  **Perito**, **Responsável** e **Status** — igual ao padrão já usado em Audiências (telas quase
  idênticas na estrutura). Backend (`periciasController.js`, `listar`): mapa `ordenacoesPericia` +
  tratamento especial de `data_hora` (ordena por `pe.data` e `pe.hora` juntos), mesmo jeito de
  `audienciasController.js`; "perito"/"responsavel" ordenam pelos apelidos do próprio SELECT
  (`perito_nome`/`responsavel_nome` — aceitam usuário do sistema OU freelancer). Ordem padrão
  preservada (perícias "aguardando data" primeiro, depois por data) quando `ordenar`/`direcao` não
  vêm válidos. Frontend (`Pericias.js`): mesmo `CabecalhoOrdenavel` compartilhado.
- Verificado (Perícias): `node --check`, `vite build` e `check-nomes-indefinidos.mjs` sem erro;
  conferido que o único teste e2e que checa o texto exato do cabeçalho de "Perícias" é de uma
  tabela DIFERENTE (a aba Perícias dentro da pasta do processo, em `PastaDetalhe.js` — não é esta
  tela). Não rodei a bateria completa (sem MySQL neste ambiente) — pendente confirmação do usuário.

- **Pendências de Documentos (6ª e última das 6 telas pedidas):** colunas escolhidas **Cliente**,
  **Aberta há**, **Avisar em** e **Situação** — "Documentos pendentes" e "Responsáveis" ficaram de
  fora (são listas de nomes concatenadas, sem um valor único com sentido de ordem) e "Recebidos"
  também (é uma fração "x/y", não um número isolado). Essa tela é diferente das outras 5: **não tem
  paginação nenhuma** (o próprio endpoint sempre devolveu a lista inteira, sem `LIMIT`/`OFFSET` nem
  `total`) — então só mudou o `ORDER BY`, sem mexer em mais nada da estrutura. Backend
  (`pendenciasDocumentoController.js`, `listar`): mapa `ordenacoesPendencia`, com "aberta_ha" e
  "avisar_em" ordenando pelos próprios apelidos do SELECT (`dias_aberta`/`proxima_data_aviso`, não
  por `pd.criado_em`, pra não inverter o sentido do clique — ordenar "Aberta há" crescente precisa
  mostrar as mais NOVAS primeiro, exatamente como os dias calculados mostram, não o contrário).
  Ordem padrão preservada quando `ordenar`/`direcao` não vêm válidos. Frontend
  (`PendenciasDocumento.js`): mesmo `CabecalhoOrdenavel` compartilhado.
- Verificado (Pendências): `node --check`, `vite build` e `check-nomes-indefinidos.mjs` sem erro;
  nenhum teste e2e encontrado que cheque o texto exato do cabeçalho dessa tela. Não rodei a
  bateria completa (sem MySQL neste ambiente) — pendente confirmação do usuário.
- **As 6 telas pedidas estão concluídas.** Pedido do usuário levado ao Claude do SaaS, abaixo.

- **Ícone "⇅" nas 7 telas com ordenação clicável (Audiências + as 6 pedidas) — pedido do usuário,
  21/12/2026:** para o usuário saber que uma coluna pode ser clicada sem precisar passar o mouse
  (o `title` só aparecia no hover). Indicador sempre visível: `⇅` cinza discreto quando a coluna
  não está ativa, vira `▲`/`▼` quando ativa — do mesmo jeito de antes. **Decisão técnica
  importante:** o indicador foi feito em CSS (`::after` em `Layout.css`, classes `.th-ordenavel` /
  `.th-ordenavel--asc` / `.th-ordenavel--desc`), não como texto dentro do `<th>` — assim ele é só
  visual e NÃO entra no texto do elemento, então os testes que conferem o texto exato do cabeçalho
  (`toHaveText('Nome')`, etc., em várias telas) continuam batendo sem precisar mudar nenhum teste.
  **Achado de acessibilidade, corrigido antes de fechar:** a primeira cor escolhida pro ícone
  inativo (`#aab1bb`) não tinha contraste suficiente (ficaria abaixo de 4,5:1 contra o fundo do
  cabeçalho) — trocada por `#5b6472`, cinza já usado em outros textos discretos do sistema.
  `vite build` e `check-nomes-indefinidos.mjs` sem erro depois da correção. Não rodei a bateria
  completa (sem MySQL neste ambiente) — pendente confirmação do usuário, de olho especialmente no
  teste de acessibilidade (`qualidade.spec.js`).

- **Publicações — o usuário percebeu que ficou de fora, e tinha razão (21/12/2026):** essa tela já
  tinha a PRÓPRIA ordenação clicável (nas 2 abas, AASP e CNJ/DJEN), de um jeito diferente e
  **duplicado dentro do mesmo arquivo** — a função `thOrder` existia copiada duas vezes
  (`Publicacoes.js`), uma pra cada aba, e desenhava a seta como TEXTO dentro do `<th>` (não tinha o
  `⇅` parado). Corrigido: as 2 cópias de `thOrder` foram REMOVIDAS (sem sobrar nada órfão — já
  conferido com grep) e os 11 cabeçalhos (5 na aba AASP, 6 na CNJ/DJEN, incluindo "Tribunal") agora
  usam o mesmo `CabecalhoOrdenavel` compartilhado. Único cuidado técnico: esta tela já mandava
  `direcao` em minúsculo (`'asc'`/`'desc'`) pro backend, diferente das outras 7 telas
  (`'ASC'`/`'DESC'`) — em vez de mudar esse contrato (que afetaria o backend e a API já em uso), o
  componente compartilhado passou a aceitar os dois formatos (compara sem diferenciar maiúscula),
  sem mudar nada do comportamento das telas que já usavam maiúsculo. Também ajustado o único teste
  e2e que dependia do texto exato da seta (`publicacoes.spec.js`, antes `getByRole('columnheader',
  { name: /Data [▲▼]/ })`, agora confere a CLASSE CSS `th-ordenavel--asc`/`--desc` em vez do texto —
  mesmo comportamento, forma de checar atualizada pro novo jeito (CSS, não texto).
- Verificado (Publicações): `node --check` não se aplica a JSX, então usei `vite build` e
  `check-nomes-indefinidos.mjs` — sem erro. Não rodei a bateria completa (sem MySQL neste
  ambiente) — pendente confirmação do usuário.

- **Documentação oficial da NFS-e guardada no repositório (21/12/2026):** os 6 arquivos de
  documentação do governo (manuais da API do Emissor Nacional/ADN e os 2 anexos de leiaute, nas
  versões que o sistema usa) foram copiados para `documentacao/nota-fiscal-nfse/` (pasta nova,
  dentro da já existente `documentacao/`), pra consulta em manutenções futuras. Commit próprio,
  sem mexer em código.

- **Levar ao Claude do SaaS (pedido do usuário):** esse recurso (ordenação clicável no cabeçalho)
  é um padrão de UX que pode valer a pena replicar lá também, se as listas do SaaS ainda não
  tiverem isso.

- **Bateria completa no Windows (21/12/2026) achou 1 falha real, causada pelo ícone ⇅ — corrigida
  (21/12/2026):** rodada completa deu 630/631 backend + 11/12 etapas; a única falha foi em
  `processos-lista.spec.js` (teste que confere o nome EXATO de cada coluna com
  `getByRole('columnheader', { name: 'Pasta', exact: true })`). Causa raiz: o ícone `⇅`/`▲`/`▼`
  foi implementado como CSS puro (`::after`, não texto) justamente para não alterar o `textContent`
  do cabeçalho — mas o Chrome (motor do Playwright) **inclui o conteúdo do `::after` no "nome
  acessível" do elemento** quando ele não tem `aria-label` explícito. Ou seja, o cabeçalho "Pasta"
  passou a ter nome acessível "Pasta ⇅", quebrando a checagem com `exact: true` — mesmo sem o texto
  visível ter mudado. Corrigido no componente compartilhado (`CabecalhoOrdenavel.js`): adicionado
  `aria-label={children}` (quando `children` é string, que é o caso em todos os usos) — o navegador
  passa a usar esse rótulo explícito, ignorando o `::after` no cálculo do nome acessível. Corrige a
  causa de raiz pra TODAS as telas de uma vez (Audiências, Pessoas, Processos, Prazos, Tarefas,
  Perícias, Pendências de Documentos, Publicações), sem precisar tocar em nenhum teste. Verificado
  com `vite build` (ok) — bateria completa ainda não rerrodada pelo usuário depois dessa correção.

- **Testes criados para a ordenação clicável (21/12/2026) — o usuário percebeu que faltavam e
  fixou a regra:** a bateria confirmava que a mudança não QUEBRAVA nada, mas não tinha nenhum
  teste de verdade conferindo que `ordenar=`/`direcao=` funciona nas 6 telas novas. Criados testes
  de integração de backend (contra MySQL real isolado) cobrindo cada campo de ordenação, ASC/DESC e
  o caso de campo/direção inválidos caindo no padrão de cada tela:
  - `processos-pastas.integration.test.js`: novo teste pra `pasta`/`titulo`/`processos`.
  - `pessoas.integration.test.js`: 2 novos testes — física (`nome`/`qtde_proc`) e jurídica
    (`razao_social`/`qtde_proc`).
  - `prazos-pasta.integration.test.js`: novo teste pra `prazo`/`vencimento`.
  - `tarefas-pasta.integration.test.js`: novo teste pra `tarefa`/`prioridade` (confere que usa a
    ORDEM DE NEGÓCIO baixa→normal→urgente, não a alfabética) /`vencimento`.
  - `pericias-pasta.integration.test.js`: novo teste pra `tipo`/`data_hora` (junta data e hora).
  - `pendencias-documento-ordenar.integration.test.js` (ARQUIVO NOVO — esse módulo não tinha
    nenhum teste de integração ainda): `cliente`/`aberta_ha`/`avisar_em`/`situacao`.
  Audiências e Publicações já tinham teste de ordenação de antes (não precisou criar). Verificado
  com `node --check` em todos os arquivos (sintaxe ok) — não rodei os testes de verdade neste
  ambiente (sem MySQL aqui); ficam pendentes de rodar na próxima bateria do usuário.

- **REGRA NOVA (permanente, já incluída no `CLAUDE.md` seção 7):** toda novidade no sistema
  precisa ter teste na bateria — a IA cria esse teste junto da mudança, sem esperar o usuário
  pedir ou lembrar.

## 16. Auditoria dos últimos 30 dias (21/12/2026) — fechando todas as lacunas de teste

A pedido do usuário ("quero saber se tudo que fizemos nos ultimo 30 dias, existe um teste
dedicado na bateria completa?"), foi feita uma auditoria commit a commit (21/11 a 21/12/2026),
conferindo não só "o teste passa" mas se existe um teste que exercita de fato o comportamento.
Achado mais sério: a feature de **múltiplos parceiros por acordo** (a maior do mês, ~1.500
linhas) só tinha testes com 1 parceiro — nunca 2 ao mesmo tempo, que é o propósito da feature.
Lista completa do que foi corrigido, nesta ordem (parceiros primeiro, como pedido):

- **`backend/tests/integration/financeiro-completo.integration.test.js`** — 3 testes novos:
  - **2 parceiros na MESMA parcela** (um por percentual, outro por valor fixo): confere que a
    soma de VÁRIOS parceiros (não só um) é travada no honorário; que repassar um não afeta o
    outro (parcela continua em "repasses pendentes" enquanto falta o segundo); que os dois
    aparecem separados em "parcerias_pendentes"/"parcerias_feitas"; e que desfazer o repasse de
    um não mexe no do outro.
  - **"Quitar tudo" (`PUT /financeiro/acordo/:id/quitar-tudo`) — não tinha NENHUM teste até
    agora.** Cobre: recusa se faltar a conta de qualquer parceiro envolvido em qualquer parcela
    (nada é gravado, tudo ou nada); quita várias parcelas de uma vez; repassa ao cliente (uma
    saída por parcela) e a cada parceiro diferente, agrupando por pessoa mesmo que ela apareça em
    mais de uma parcela (uma saída por parcela, nunca juntada numa só); acordo já quitado recusa
    nova chamada.
  - **Intervalo das parcelas (mensal/quinzenal/semanal) + réus marcados no acordo** — nenhum dos
    dois tinha teste. Cobre a prévia (datas quinzenais de 15 em 15 dias corridos, semanais sempre
    no mesmo dia da semana escolhido), validações (tipo de intervalo inválido, semanal sem
    escolher o dia), e que intervalo/réus ficam gravados ao criar, voltam ao buscar, e são
    SUBSTITUÍDOS (não somados) ao editar. Réu repetido na lista só entra uma vez; tipo de réu
    inválido é recusado sem gravar nada.
- **`backend/tests/integration/audiencias.integration.test.js`** — novo teste pro item
  "Perícia" dentro da Ata de Audiência (não tinha NENHUM teste): exige o tipo da perícia; perícia
  com data exige um local (aguardando data dispensa); só pode ter UM local (não dois réus
  marcados ao mesmo tempo); testa os dois jeitos de "copiar o local": endereço do PERITO
  (perito_id + os campos de endereço preenchidos, como a tela "Endereço do perito" manda) e
  endereço do RÉU (`locais_reus`, grava o vínculo em `pericia_local_reu`).
- **`frontend/src/utils/filtroDataDeEmpurraAte.test.js` (ARQUIVO NOVO)** — o filtro "Vencimento
  de" empurrando o "Até" junto (Prazos, Tarefas, Perícias e as abas Prazos/Tarefas dentro da
  Pasta) não tinha nenhum teste. Segue o padrão já usado no projeto para essas telas-gigantes
  (teste lendo o código-fonte e conferindo o trecho exato — como `Processos.statusEncerra.test.js`
  já fazia), já que renderizar essas telas inteiras em teste exigiria mockar demais.
- **`frontend/src/components/VaraInfo.test.js` (ARQUIVO NOVO)** — o "ℹ️" com telefone/e-mail/
  endereço da vara nunca tinha teste algum. Este é um componente pequeno e isolado, então o teste
  RENDERIZA de verdade (Testing Library): sem `varaId` não vira botão; clique busca e mostra
  endereço/telefone/e-mail (CEP formatado); clicar duas vezes na mesma vara usa o cache (só 1
  chamada à API); erro do servidor mostra aviso sem quebrar; ESC fecha e devolve o foco; vara sem
  nenhum dado de contato não mostra bloco vazio.
- **Nota Fiscal — 3 pontos sem teste, agora cobertos:**
  - **SQL que travava toda emissão** (`FOR UPDATE` depois do `LIMIT`, corrigido em 19/12): já
    fica coberto de verdade pelo teste existente de "emitir" (ele passa pelo mesmo caminho com
    `paraTravar=true`) — não precisou de teste novo, só confirmar que o caminho já é exercitado.
  - **Guardar a resposta de erro do governo INTEIRA** (não um campo adivinhado): novo teste em
    `notas-fiscais.integration.test.js` que troca `nfseService.enviarNfse` por uma função de
    mentira (sem precisar de rede/certificado real) devolvendo recusa como objeto e como texto
    puro — confere que a mensagem gravada traz a resposta inteira dos dois jeitos — e também testa
    o caminho de SUCESSO mockado (não quebrou o caminho feliz).
  - **Endereço do DANFSe (PDF) em Homologação x Produção** — a lógica de montar a URL estava
    dentro da função que já faz a chamada de rede (`baixarDanfse`), impossível de testar sem
    certificado/rede reais. Extraído em `urlDanfse(ambiente, chaveAcesso)` (função pura, mesmo
    comportamento, só separada) e testada em `nfse-service.test.js`: Homologação usa
    `/municipios/danfse` (só serve v1.01), Produção vai direto em `/v2/danfse` (v1.02, tabela
    oficial), ambiente desconhecido cai em Homologação (nunca em Produção por engano), e a chave
    de acesso é escapada na URL.
- **Dois achados "indiretos" do audit, reforçados com teste próprio (mesmo já protegidos pelo
  teste geral de acessibilidade/pela tela passar):**
  - `frontend/src/pages/Financeiro/NotasFiscais.acessibilidade.test.js` (ARQUIVO NOVO): confere
    os 3 `aria-label` (De/Até/Status) que faltavam.
  - `frontend/src/pages/Configuracoes/Integracoes.erroReal.test.js` (ARQUIVO NOVO): confere que
    `salvarModulo()` usa `err.response?.data?.mensagem` (não um catch mudo que sempre mostra "Erro
    ao salvar").
- **Verificação:** backend — 176/176 testes rápidos (unit + contratos), `node --check` em todos
  os arquivos tocados, app carrega. Frontend — 239/239 testes (vitest, 40 arquivos, incluindo os 4
  novos), `vite build` limpo, `check-nomes-indefinidos` limpo. **Os testes de integração contra
  MySQL real (financeiro, audiências, notas fiscais) não puderam ser EXECUTADOS neste ambiente
  (sem MySQL aqui) — só a sintaxe foi conferida; ficam pendentes da próxima bateria completa do
  usuário.**

- **Bateria completa no Windows (22/12/2026) — 10/12 etapas, 3 falhas de backend + 7 de e2e, TODAS
  causadas pelos testes/correções de ontem (nenhum bug novo de produção):**
  - **3 falhas de backend eram bug nos TESTES que acabei de escrever, não no sistema:**
    - `audiencias.integration.test.js` (ata/perícia): meu teste mandava só `pericias: [...]` sem
      `teve_pericia: true` — a validação real de "selecione ao menos 1 item da ata" olha os
      CHECKBOXES (`teve_prazo`/`teve_pericia`/...), não a presença do array. Corrigido: o helper
      `registrar()` do teste agora manda `teve_pericia: true` por padrão.
    - `financeiro-completo.integration.test.js` ("Quitar tudo"): os dados de teste que eu inventei
      somavam R$ 350 de parceria numa parcela com honorário de R$ 300 — o sistema RECUSOU
      corretamente (regra "a soma não pode passar do honorário" já teria testes próprios).
      Corrigido: parceiro 1 passou de 100% para 50% do honorário na 2ª parcela (soma 50%+R$50 =
      R$200 ≤ R$300).
    - `pendencias-documento-ordenar.integration.test.js` (ordenar=situacao): eu assumi ordenação
      ALFABÉTICA do status (aberta/cancelada/resolvida), mas a coluna é um
      `ENUM('aberta','resolvida','cancelada')` — o MySQL ordena pela ORDEM DECLARADA do enum, não
      alfabética. Corrigida a expectativa do teste pra ordem real (aberta, resolvida, cancelada).
  - **7 falhas de e2e eram uma colisão real que eu causei com o `aria-label` do cabeçalho
    ordenável:** ao corrigir a falha de ontem (ícone `⇅` vazando pro nome acessível), dei
    `aria-label="Status"` ao `<th>` da coluna Status — e essa mesma tela também tem um
    `<select aria-label="Status">` (o FILTRO de status), que já existia antes. O Playwright
    `getByLabel('Status')` (usado nos testes do filtro) passou a achar OS DOIS elementos e falhar
    por ambiguidade ("strict mode violation") em `pesquisa-listas.spec.js` (Audiências, Perícias) e
    `publicacoes.spec.js` (6 ocorrências). Corrigido nesses 2 arquivos: trocado
    `getByLabel('Status', ...)` por `getByRole('combobox', { name: 'Status', ... })`, que aponta
    só pro `<select>` do filtro (o Playwright já sugeria esse apelido no próprio erro) — não mexi
    no `CabecalhoOrdenavel` nem no `aria-label` da coluna, que continuam certos.
  - Verificado: `node --check` em todos os arquivos tocados, `check-nomes-indefinidos` e
    `vite build` limpos. Pendente: rodar a bateria completa de novo pra confirmar 12/12.

- **Bateria completa no Windows (22/12/2026) — 12/12, TUDO PASSOU** (643 testes de backend, 340
  e2e incluindo acessibilidade, 239 vitest do frontend). Confirma de ponta a ponta tudo que foi
  feito nesta sessão: a auditoria de cobertura de testes dos últimos 30 dias (múltiplos parceiros
  por acordo, "Quitar tudo", intervalo das parcelas, perícia na ata, filtro De→Até, VaraInfo, os 3
  ajustes da Nota Fiscal) e as correções das 10 falhas da rodada anterior (3 bugs nos testes novos,
  7 pela colisão de `aria-label` "Status"). `npm audit` caiu de 9 para 4 vulnerabilidades no
  backend (0 crítica em ambos, frontend sem mudança) — não investigado nesta sessão, provavelmente
  atualização automática de dependência transitiva; registrar caso vire assunto futuro.

## 17. Varredura de cobertura por SETOR do sistema (22/12/2026) — Agenda ganhou teste próprio

Depois de fechar a auditoria dos últimos 30 dias, o usuário pediu uma varredura mais ampla:
existe algum SETOR inteiro do sistema sem cobertura de teste (não só mudanças recentes)? Achados
confirmados no código: "Minhas Etiquetas" (`ModalAparencia.js`), integração com Google Agenda,
`GET /public/info` e o relógio do servidor em Configurações estavam sem nenhum teste; a tela de
Agenda (compromissos) tinha só um teste genérico de validação, sem permissões, "ver todos",
baixa, nem o convite do Google. Começando pela Agenda (pedido do usuário):

- **`backend/tests/integration/agenda.integration.test.js` (ARQUIVO NOVO)** — cobre o que faltava
  de verdade: `dia_todo` zera as horas; delegar define o dono; usuário comum não agenda no
  passado (admin pode); listar com filtro de/até, modo "escritório" (só compartilhados) e modo
  usuário (comum só vê o que é seu — mesmo tentando passar `usuario_id` de outra pessoa, o
  servidor ignora); a permissão granular `agenda.ver_todos` (mesma regra já usada em
  Tarefas/Prazos); editar/excluir/dar baixa só pelo criador, pelo delegado ou pelo admin (terceiro
  é recusado); dar baixa alterna concluído/reaberto e grava quem/quando; `/agenda/usuarios` nunca
  lista inativo nem o superusuário; 401 sem login em todas as rotas.
- **O ponto principal — Google Agenda (nunca testado antes):** usando o mesmo truque do
  `nfseService.enviarNfse` (trocar a função por uma de mentira, sem precisar de e-mail/rede
  reais) — mas aqui o alvo certo é `agendaGoogleService.enviarConviteEvento` (acessado por
  `agendaGoogle.enviarConviteEvento(...)`, não por `require('...').enviarEmail` desestruturado,
  que não seria substituível de fora). Confere: só dispara o convite para quem TEM o Google
  Agenda ativado (`google_agenda_ativo=1` e e-mail cadastrado); ao editar mudando o delegado,
  cancela no dono antigo e manda no novo (só se o novo também tiver ativado); excluir cancela.
- **`backend/tests/unit/agenda-google-service.test.js` (ARQUIVO NOVO)** — as funções puras de
  montar o `.ics` (`montarIcs`, `uidEvento`), nunca testadas: UID determinístico; evento com
  horário usa `TZID` e leva o bloco de fuso; evento "dia todo" usa só a data (o `DTEND` é o dia
  SEGUINTE, por regra do formato) e não leva fuso; cancelamento vira `STATUS:CANCELLED`; hora de
  término ausente vira "início + 1h" (inclusive virada de dia, 23h→00h); texto com `;`, `,`, `\`
  e quebra de linha é escapado (nunca quebra o arquivo); aceita `Date` do MySQL além de string.
- **Achado técnico ao escrever o teste:** `agenda-google-service.test.js` é só mecanismo puro (sem
  banco) — não deve chamar `carregarAmbienteTeste()` (isso já tinha sido feito certo em
  `nfse-service.test.js` antes; copiei esse padrão depois de ver o teste falhar aqui por exigir
  variáveis de banco de teste que um teste puro não precisa).
- Verificado: `node --check`, suíte rápida completa (183/183, os 176 de antes + 7 novos),
  `check-nomes-indefinidos` e o app carregando. Teste de integração (MySQL real) não pôde ser
  EXECUTADO neste ambiente — só a sintaxe foi conferida; fica pendente da próxima bateria.
- **Pendente (ainda não feito):** "Minhas Etiquetas", `/public/info` e o relógio do servidor —
  o usuário só pediu pra começar pela Agenda; os outros 3 ficam para quando ele pedir.

- **Continuação (22/12/2026) — os outros 3 achados da varredura também ganharam teste:**
  - **`backend/tests/integration/etiquetas.integration.test.js` (ARQUIVO NOVO)** — ao investigar
    "Minhas Etiquetas" vi que o buraco era maior do que o achado original: além da configuração
    PESSOAL (nunca testada), o CATÁLOGO do escritório em módulos SEM vínculo de status (só
    "processos" tem; "pessoas" não) e o "uso"/histórico também não tinham nenhum teste — só a cor
    automática "Acordo" e a etiqueta de "processos" com vínculo de status (que já tinham teste em
    outros arquivos) estavam cobertas. Cobre: pessoal (listar/salvar as 5, cada usuário só mexe nas
    suas, slot em uso trava a cor mas libera o nome, tentar remover/mudar cor de slot em uso é
    ignorado); escritório (só admin salva o catálogo, todo mundo lê, mesma trava de slot em uso,
    `status_id` inválido ou de status inativo vira "sem vínculo" sem derrubar o salvamento, o "uso"
    do módulo "pessoas" soma física+jurídica, histórico em ordem com quem fez, permissão
    `etiqueta_escritorio > alterar` por módulo). **Achado ao escrever o teste (não é bug, é um
    detalhe real da arquitetura):** a tela só usa os catálogos "processos" e "pessoas" (nunca
    "pessoas_fisicas"/"pessoas_juridicas" direto) — `listarSlotsEmUsoEscritorio` só soma as tabelas
    de marcação que `CATALOGO_TABELAS_USO` mapeia pra cada um desses 2 catálogos; pedir o "uso" de
    "pessoas_juridicas" direto sempre devolve vazio, mesmo com marcações reais (não é a chave certa
    pra essa consulta) — o teste foi ajustado pra usar a chave real ("pessoas") depois de eu mesmo
    cair nesse detalhe ao escrever a primeira versão.
  - **`backend/tests/integration/public-info-hora-servidor.integration.test.js` (ARQUIVO NOVO)** —
    `GET /public/info` (tela de login): devolve só nome/logo/título da aba, nunca mais nada do
    escritório, sem exigir login, e tem um padrão seguro quando não há nenhuma configuração
    gravada. `GET /configuracoes/servidor-hora`: só administrador (403 pra comum, 401 sem login),
    devolve ISO em UTC + fuso IANA + sigla, e a hora bate com "agora" de verdade.
  - Verificado: `node --check` em todos, suíte rápida 183/183 (sem mudança — são só integração,
    que precisa de MySQL real), `check-nomes-indefinidos` e o app carregando. Testes de integração
    não executados neste ambiente (sem MySQL aqui) — pendentes da próxima bateria completa.
  - **Os 4 setores achados na varredura de 22/12/2026 agora têm teste dedicado: Agenda + Google
    Agenda, Minhas Etiquetas + catálogo do escritório, `/public/info` e o relógio do servidor.**

## 18. Aniversariantes num período escolhido (fim de semana/feriado) — 22/12/2026

Usuário perguntou "como localizo os clientes que fizeram aniversário no final de semana ou
feriados?" — não existia nada pronto pra isso (só "hoje/semana/mês", sem dizer o dia da semana).
Pediu pra criar, com período escolhido livremente (inclusive passado).

- **Backend (`backend/src/controllers/pessoasController.js`)** — nova função
  `listarAniversariantesPeriodo`, rota `GET /pessoas/aniversariantes-periodo?data_de=&data_ate=&apenas_fora_expediente=`
  (mesma permissão das outras rotas de aniversariantes: `relatorios > visualizar`). Para cada
  cliente PF ativo (mesma regra de "cliente" de sempre — `SUB_CLIENTES_PF`), calcula a ocorrência
  do aniversário em TODOS os anos que o período cobrir (pode devolver mais de uma linha da mesma
  pessoa se o período passar de 1 ano), descobre o dia da semana e cruza com a tabela `feriados`
  — devolve `dia_semana`, `fora_do_expediente` (bool) e `motivo` (sábado/domingo/nome do feriado,
  ou os dois juntos se coincidir). 29/fevereiro em ano não bissexto comemora no dia 28 (convenção).
  Período limitado a ~5 anos (recusa período maior). Reaproveita `SUB_CLIENTES_PF`/telefone/e-mail
  do bloco de aniversariantes já existente — nada duplicado.
- **Frontend** — nova aba "🎂 Aniversariantes" dentro da tela Pessoas (ao lado de Físicas/Jurídicas),
  componente novo `frontend/src/pages/Pessoas/AniversariantesPeriodo.js`: escolhe "de/até", marca
  "só os que caíram fora do expediente" e mostra a lista (nome, data, dia da semana, idade, se
  caiu fora do expediente e por quê, telefone, e-mail).
- **Teste dedicado (regra fixa: toda novidade precisa de teste)** —
  `backend/tests/integration/pessoas.integration.test.js`: novo teste cobrindo sábado/domingo/dia
  útil normal (datas reais verificadas, não "achismo": 15/03/2025 é sábado, 16/03/2025 é domingo,
  17/03/2025 é segunda), feriado cadastrado na hora do teste (25/12/2026, sexta-feira, "Natal"),
  29/fevereiro bissexto comemorando no dia 28 em ano não bissexto, filtro
  `apenas_fora_expediente`, quem não é cliente de processo ativo não aparece, e as validações
  (datas obrigatórias, fim antes do início, texto inválido, período maior que 5 anos). Rota nova
  somada às listas de "sem login → 401" e "sem permissão → 403" do mesmo arquivo.
- **`backend/tests/routes-contract.test.js`**: contrato de segurança contava rotas (353 → 354) —
  atualizado o número esperado (a rota nova já exige `autenticar`, então o teste de "toda rota
  exige autenticação" já passou sem mexer).
- Verificado: `node --check`, app carregando, `npm run build` do frontend limpo,
  `check-nomes-indefinidos` limpo, suíte rápida do backend 183/183. Teste de integração novo
  NÃO executado neste ambiente (sem MySQL aqui) — pendente da próxima bateria completa no Windows.

## 19. Investigação das 2 falhas da bateria de 22/12/2026 (testes novos) — nenhuma é bug real

Depois de criar os testes dos 4 setores sem cobertura (seção 17/18), a primeira bateria
completa no Windows deu 663/665 (2 falhas). Investigação:

- **`etiquetas.integration.test.js` (histórico do escritório)**: bug no PRÓPRIO teste — a 2ª
  marcação usava o usuário "comum", que nesse ponto do arquivo ainda não tinha a permissão
  `etiqueta_escritorio > alterar` (ela só é dada de propósito no teste seguinte); o servidor
  recusava (403) e por isso só 1 ação aparecia no histórico. Corrigido dando a permissão só
  durante essa marcação e desfazendo logo depois, sem mexer no teste seguinte.
- **`agenda.integration.test.js` (Google Agenda)**: NÃO era bug — nem no sistema, nem no
  teste. Pra investigar, foi colocado um log temporário em `enviarCompromissoParaGoogle`
  (removido depois) e pedido ao usuário rodar só esse arquivo com
  `npm run test:integration -- tests/integration/agenda.integration.test.js`. Essa instrução
  (minha, errada) fez o arquivo rodar DUAS VEZES ao mesmo tempo: o script `test:integration`
  já roda `tests/integration/*.test.js` (todos) e o argumento extra rodou o MESMO arquivo de
  novo por cima — as duas execuções bateram no mesmo banco de teste real ao mesmo tempo, uma
  recriando o banco (`recriarBancoTeste()`) enquanto a outra ainda estava no meio do teste.
  Isso bagunçou os dois (inclusive um erro NOVO, sem relação, no teste "criar" dessa mesma
  rodada: "Compromisso criado" onde esperava bloqueio de data passada). Lição: para rodar só
  um arquivo de teste de integração, usar `node --test --test-concurrency=1
  tests/integration/NOME.test.js` diretamente (nunca `npm run test:integration -- arquivo`,
  que duplica).
- Conclusão: as duas falhas eram só do processo de teste, não do sistema nem dos testes
  novos. Pendente: rodar a bateria completa mais uma vez, de forma limpa, para confirmar
  12/12.

## 20. Correção real encontrada + nova rodada de investigação do Google Agenda (22/12/2026)

A bateria completa rodou de novo (limpa, sem o comando duplicado da vez passada) e deu as
MESMAS 2 falhas em `agenda.integration.test.js` — prova de que a explicação anterior (arquivo
rodando em dobro) estava ERRADA. Reabrindo a investigação:

- **"criar... data passada só o admin pode" — causa real encontrada, corrigida.** O helper
  `dia(n)` do teste calculava a data com `new Date(); .setDate(...); .toISOString()` — isso usa
  o fuso UTC pra formatar, não o de Brasília. Perto da meia-noite local (ex.: bateria rodada às
  22h56 de Brasília), o UTC já virou o dia seguinte, e "ontem" (`dia(-1)`) calculava errado,
  virando "hoje" — por isso o bloqueio pra usuário comum não disparava. Corrigido pra usar o
  mesmo cálculo de `hojeBrasilia()` (`toLocaleDateString('sv-SE', {timeZone:'America/Sao_Paulo'})`).
  Esse MESMO padrão (`toISOString().slice(0,10)` pra calcular uma data) aparece em outros 11
  arquivos de teste, mas só nesse caso ele é usado de um jeito sensível à borda exata
  ("ontem" vs "hoje") — os outros usos não pareceram ter esse risco; não mexido nos outros 11
  por enquanto (fica pendente, perguntar ao usuário se quer revisar os outros também).
- **Google Agenda (2 avisos em vez de 1 na edição) — ainda sem causa certa.** Reabri o log
  temporário (agora mais detalhado: mostra se CADA chamada retornou sem enviar ou foi enviar de
  verdade) e pedi pro usuário rodar só esse arquivo com `node --test` direto (não mais o script
  npm, pra eliminar de vez a hipótese do arquivo rodando em dobro).

## 21. Google Agenda — causa real encontrada e corrigida (22/12/2026)

Com o log de diagnóstico mais detalhado (mostrando se cada chamada enviou de verdade ou voltou
sem enviar), ficou provado que o controlador estava 100% certo: no passo de EDITAR, só UMA
chamada de verdade acontecia (a do dono antigo, com Google ativo) — exatamente como devia.

O erro "2 em vez de 1" era no passo de EXCLUIR, não no de editar (eu tinha lido a linha errada
do erro antes). O teste criava o compromisso "Vai excluir" (que dispara um aviso de criação em
2º plano) e, sem esperar esse aviso terminar, já zerava a lista de chamadas antes de excluir —
o aviso da criação (ainda em trânsito) caía junto com o da exclusão na mesma leitura, dando 2.
Corrigido com um `await` de 200ms entre criar e zerar a lista, do mesmo jeito que já era feito
nos outros passos do teste. Log temporário removido.

**Conclusão da investigação:** as duas falhas da bateria eram só do próprio teste (uma de fuso
horário no cálculo de data, outra de tempo de espera num aviso em 2º plano) — nenhum bug real no
sistema. Pendente: rodar a bateria completa mais uma vez para confirmar 12/12, e os outros 11
arquivos que usam o mesmo padrão de cálculo de data (seção 20) continuam sem revisão, por ora.

## 22. Duas correções reais encontradas pela bateria (22/12/2026) — contraste na Agenda e corrida de requisições em Documentos

Investigando as 2 falhas do navegador (Playwright) que sobraram da última bateria completa:

- **Contraste de cor na Agenda (achado real de acessibilidade).** O nome do responsável/delegado
  ao lado do título do evento (no calendário e na janela do dia) usa `opacity` pra ficar mais
  discreto (itálico, meio apagado). Com `opacity: 0.85` (calendário) e `0.9` (janela do dia),
  o texto branco misturado com a cor de fundo do evento cai abaixo do contraste mínimo de 4,5:1
  pra pelo menos 2 das 6 cores de evento ("compromisso" e "tarefa", conferido matematicamente
  com a fórmula oficial de contraste do WCAG). Subido pra `opacity: 0.95` nos dois lugares
  (`frontend/src/pages/Agenda/Agenda.js`) — aí todas as 6 cores padrão ficam acima de 4,5:1,
  com folga.
- **Corrida de requisições no Histórico de documentos gerados (achado real, bug de verdade).**
  Ao digitar rápido no filtro "De"/"Até" (como o teste faz, e como um usuário digitando rápido
  faria), cada tecla dispara uma busca nova — e se a busca MAIS ANTIGA (com um filtro já
  ultrapassado) responder DEPOIS da busca MAIS NOVA, ela sobrescreve a tela com resultado
  errado (foi assim que o teste travou esperando "Nenhum documento gerado no período.": a
  resposta antiga, com resultado, chegou depois e reapareceu). Corrigido em
  `frontend/src/pages/Documentos/Documentos.js` (componente `HistoricoDocumentos`) com um
  contador de "vez" (`useRef`) que descarta qualquer resposta que não seja mais a da busca mais
  recente. **Teste novo e dedicado:** `Documentos.historico.test.js` — confirma (depois de
  reverter a correção de propósito e ver o teste falhar, e repor e ver passar) que a tela
  mantém o resultado da busca nova mesmo quando a antiga responde por último.
- Verificado: `node --check`, `check-nomes-indefinidos`, build de produção, suíte de frontend
  completa 241/241 (240 + o teste novo).

## 23. Bateria completa 12/12 confirmando as 4 correções (22/12/2026)

Bateria completa no Windows (`TESTAR-COMPLETO.bat`) rodada de novo depois das correções das
seções 20–22 (fuso do teste de Agenda, corrida no aviso do Google Agenda, contraste de cor na
Agenda, corrida de requisições no Histórico de Documentos): **12/12 etapas aprovadas, TUDO
PASSOU** — 183 testes rápidos do backend, 666 testes de integração (API + MySQL isolado), 241
testes de frontend, build de produção limpo e 340 testes de navegador (Playwright, incluindo o
de acessibilidade/contraste que cobre a Agenda). Nenhuma falha. As 4 correções de hoje ficam
confirmadas; rascunho apto a ser testado pelo usuário no PC antes de qualquer decisão sobre o
`main`.
## 24. Ícone de descrição na lista de Prazos (22/12/2026)

Na tela **Prazos** (lista geral, não a aba dentro da pasta), alguns prazos têm descrição extra
que o usuário precisa ler, mas nada na linha avisava disso. Adicionado um ícone 📝 na frente do
texto da coluna "Pasta" quando `p.descricao` vem preenchido (`frontend/src/pages/Prazos/Prazos.js`),
com `title={p.descricao}` — passar o mouse já mostra a descrição inteira, sem precisar abrir os
Detalhes do Prazo. Prazo sem descrição continua sem o ícone. Teste novo:
`Prazos.indicadorDescricao.test.js`. Verificado: `check-nomes-indefinidos` limpo, build de
produção limpo.

## 25. "Meu Histórico" — qualquer usuário vê o que ele mesmo fez, travado nos últimos 10 dias (22/12/2026)

Antes só o Administrador conseguia ver o histórico de ações de um usuário (`Configurações >
Usuários > Histórico`, qualquer período). Agora qualquer usuário logado tem acesso ao PRÓPRIO
histórico, pelo menu que abre ao clicar no próprio nome (cabeçalho), item novo **"📋 Meu
Histórico"** — decisão do usuário: ficar ali (mais fácil de achar) em vez de dentro de
Configurações, e mostrar só os **últimos 10 dias** (período maior continua só com o
administrador).

- **Backend**: a consulta SQL que já existia em `historicoUsuario` (junta `logs_auditoria` com
  tarefa/prazo/andamento/audiência/ata/perícia/acordo/parcela/lançamento pra achar o número da
  pasta) foi extraída pra uma função compartilhada `buscarHistoricoDeUsuario()`
  (`backend/src/controllers/configuracaoController.js`) — sem duplicar a lógica. Nova função
  `meuHistorico(req, res)`: usa `req.usuario.id` (nunca um id da URL) e trava
  `data_de = hojeBrasilia(-9)` no próprio servidor — não aceita `data_de`/`data_ate` da URL
  ampliarem o período. Rota nova `GET /api/meu-historico`, só `autenticar` (sem permissão de
  módulo — é sobre si mesmo). Rota 355 no `routes-contract.test.js` (era 354).
- **Frontend**: a tabela de resultado (rótulo e cor de cada ação, link pra pasta) também foi
  extraída pra um componente compartilhado `frontend/src/components/TabelaHistoricoAcoes.js`,
  usado tanto pelo `ModalHistoricoUsuario` (admin, já existia) quanto pelo novo
  `ModalMeuHistorico.js` — sem duplicar a lógica. O item de menu entra em
  `frontend/src/components/layout/Layout.js`, ao lado de "Trocar senha"/"Aparência"/"Google
  Agenda".
- **Testes novos**: `usuarios-permissoes.integration.test.js` (usuário comum só vê o PRÓPRIO
  histórico, nunca o de outro; registro de 9 dias atrás aparece, de 11 dias atrás não;
  parâmetro de data na URL não amplia nada; sem login = 401); `ModalMeuHistorico.test.js`
  (mostra os registros e o aviso do período, sem campo de filtro de data; lista vazia);
  `Layout.meuHistorico.test.js` (item do menu ligado ao modal certo).
- Verificado: `node --check`, `check-nomes-indefinidos` limpo, build de produção limpo, suíte
  de frontend completa 245/245 (240 + indicador de descrição em Prazos + os 3 novos daqui).

## 26. "Pasta: N" no histórico vira link pra tela da pasta (22/12/2026)

No "Meu Histórico" e no histórico do administrador (mesma tabela compartilhada), a referência
"Pasta: 6328" era só texto — pedido do usuário: toda referência a Pasta ou Processo nesse
histórico precisa ser um link que abre a tela de verdade (Pessoa ficou de fora por enquanto —
hoje não existe como abrir direto a ficha de uma pessoa por link; precisaria de uma mudança
maior na tela de Pessoas, fica pendente pra pedir depois).

- **Backend**: `buscarHistoricoDeUsuario()` agora também traz `COALESCE(pa_direta.id,
  pa_proc.id) AS pasta_id` (antes só o número da pasta, `pasta_num`) — vale tanto pro próprio
  histórico (`/meu-historico`) quanto pro do administrador.
- **Frontend**: `TabelaHistoricoAcoes.js` (compartilhado pelos dois históricos) troca o texto
  "Pasta: N" por um `<Link to={/processos/pasta/:id}>`. Como todo registro de Processo, nesse
  histórico, já resolve a pasta dele (a consulta já fazia isso), o link de Pasta cobre
  Processo também — sem trabalho extra.
- Teste novo no backend confirmando que `pasta_id` vem certo nas duas rotas; teste novo no
  frontend confirmando que a referência vira `<a>` de verdade com o `href` certo (usando
  `MemoryRouter`, já que o componente usa `<Link>`).
- Verificado: `node --check`, `check-nomes-indefinidos` limpo, build de produção limpo, suíte
  de frontend completa 246/246.

## 27. Clicar no link da Pasta (no histórico) também fecha a janela (22/12/2026)

Achado do usuário testando: clicar em "Pasta: N" no Meu Histórico abria a pasta por baixo, mas
a janela do histórico continuava aberta por cima, sobrando na tela. `TabelaHistoricoAcoes.js`
ganhou a prop `onFecharAoNavegar`, chamada no `onClick` do link — `ModalMeuHistorico.js` e
`ModalHistoricoUsuario` (em `Configuracoes.js`) passam o próprio `onFechar` ali. Teste novo
confirmando que clicar no link chama `onFechar`. Verificado: `check-nomes-indefinidos` limpo,
build de produção limpo, suíte de frontend completa 247/247.

## 28. Recibo do Recebimento Avulso (22/12/2026)

Usuário perguntou onde lançar um valor FIXO (sem percentual, sem processo com número ainda) e
emitir nota fiscal ou recibo — resposta: "+ Recebimento Avulso" já existia pra isso (honorário
100%, sem cliente beneficiário, sem multa), e Nota Fiscal já funcionava assim que a parcela é
paga. Só faltava o **recibo** (documento .docx), porque as opções de "Recibo" existentes são
todas de REPASSE (dinheiro saindo do escritório pro cliente ou pro parceiro) — no avulso o
dinheiro fica no escritório, não tem repasse nenhum ao cliente.

- **Novo destino de modelo**: `recibo_avulso` — documenta o que o CONTRATANTE pagou ao
  escritório (o contrário dos recibos existentes, que documentam dinheiro saindo). Só mudança
  de código: `destino` é `varchar(40)` livre, sem SQL novo.
  - `backend/src/controllers/documentosController.js`: `recibo_avulso` na lista de destinos
    aceitos; `modelosParaGerar` (âncora `pagamento`) aceita `beneficiario=avulso`;
    `montarDocumento` deriva `tipoRecibo: 'avulso'` a partir do destino do modelo.
  - `backend/src/services/variaveisResolver.js`, `resolverPagamento()`: ramo novo `ehAvulso` —
    `valor_pago` = o valor BRUTO recebido (não o líquido, que no avulso é sempre 0 pro
    cliente); `forma_pagamento`/`data_pagamento` vêm do RECEBIMENTO (`forma_receb`,
    `recebido_em`), nunca de um repasse que não existe. O nome do cliente continua vindo do
    processo (`blocoProcessoECliente`) — funciona mesmo sem "beneficiário" cadastrado no
    acordo, porque usa as partes do processo (ex.: o próprio contratante como autor).
  - `frontend/src/pages/Financeiro/Financeiro.js`: item **"Recibo — Recebimento"** no menu da
    parcela, só aparece quando o acordo é avulso (`semHonorario`) e a parcela já está paga.
  - `frontend/src/pages/Documentos/Documentos.js`: opção "Recibo de recebimento avulso" no
    cadastro de modelo, com o badge "Recibo: Recebimento avulso" na lista.
- **Testes novos**: `documentos.integration.test.js` (modelo do destino certo listado pra
  `beneficiario=avulso`; `resolverPagamento` com dados reais de um acordo avulso confirma
  valor/forma/data/cliente certos); `Financeiro.reciboAvulso.test.js` e
  `Documentos.reciboAvulso.test.js` (condição de exibição do item de menu e do cadastro do
  destino).
- Verificado: `node --check`, bateria rápida do backend 183/183, `check-nomes-indefinidos`
  limpo, build de produção limpo, suíte de frontend completa 249/249.
- **Pendente**: o escritório ainda precisa cadastrar o próprio modelo .docx com destino
  "Recibo de recebimento avulso" em Documentos (nenhum modelo vem pronto de fábrica).

## 29. Número da Pasta já vem selecionado em "Novo Processo" (22/12/2026)

Pedido do usuário: o número sugerido no campo "Número da Pasta" (janela Novo Processo) precisa
vir já selecionado, pra quem quiser outro número só digitar por cima, sem apagar antes.

- `frontend/src/pages/Processos/Processos.js` (`ModalNovoProcesso`): o número sugerido chega de
  uma busca assíncrona (`processosAPI.sugerirPasta()`), então não dá pra usar só `autoFocus` +
  `onFocus` (o campo ainda está vazio quando ganha o foco). Solução: um `useEffect` que observa
  `form.numPasta` e seleciona o campo (`.select()`) assim que o número chega — mas só a
  PRIMEIRA vez, antes de o usuário mexer no campo (`numPastaTocadoRef`), senão cada tecla
  digitada selecionaria tudo de novo.
- Teste novo: `frontend/e2e/processos-novo.spec.js` — a mesma `@critical` que já confere o
  número sugerido agora também confere que o campo está com foco e com TODO o texto
  selecionado (`selectionStart === 0 && selectionEnd === value.length`) assim que a janela
  abre.
- Verificado: `check-nomes-indefinidos` limpo, build de produção limpo, suíte de frontend
  completa 249/249 (o e2e precisa rodar na bateria completa do Windows pra confirmar de
  verdade no navegador).

## 30. Campo "Peritos do processo" some atrás de um checkbox + busca de perito filtra por profissão (22/12/2026)

Pedido do usuário: o campo "Peritos do processo" (Novo e Editar Processo) quase nunca é usado —
virou um checkbox "Adicionar peritos do processo (opcional)", desmarcado por padrão (campo
some). Na edição, se o processo JÁ TEM 1+ peritos, o checkbox já nasce marcado (campo visível),
pra nunca esconder um dado que já existe.

Antes de codar, o usuário também apontou (com print) que a busca de perito mostrava QUALQUER
pessoa física, sem filtrar por profissão — corrigido junto:

- **Backend** (`backend/src/controllers/pessoasController.js`, `listarFisicas`): o filtro
  `somente_peritos` (que já existia, usado hoje só em Perícias) casava só profissão que
  COMEÇA com "Perícia". Ampliado pra casar profissão que CONTÉM "perit" ou "peric" em
  qualquer parte do nome — pega "Perito", "Perita", "Perícia", "Médico Perito" etc. (o banco
  já é acento/caixa-insensível, `utf8mb4_0900_ai_ci`). Teste novo cobrindo a ampliação.
- **Frontend** (`frontend/src/pages/Processos/Processos.js`): a busca de perito (Novo e
  Editar) passa a mandar `somente_peritos: 1` — antes não filtrava nada. `buscarPessoas()`
  ganhou um 4º parâmetro opcional (`extra`) pra isso, sem duplicar a função.
- Teste novo (fonte): `Processos.peritosCheckbox.test.js`. e2e ajustados:
  `frontend/e2e/processos-novo.spec.js` (campo começa oculto; testes que usam perito agora
  marcam o checkbox antes; contagem de "…" ajustada pros dois casos — oculto por padrão e
  visível); fixture `frontend/e2e/helpers.js` (`Perito Paulo E2E`) ganhou profissão "Perito
  Judicial E2E", senão a busca com o novo filtro não acharia mais essa pessoa.
  `processos-editar.spec.js` não precisou mudar (o processo de teste já tem perito, então o
  campo já nasce visível).
- Verificado: `node --check`, bateria rápida do backend 183/183, `check-nomes-indefinidos`
  limpo, build de produção limpo, suíte de frontend completa 253/253 (e2e precisa confirmar
  na bateria completa do Windows).

## 31. Normalização do campo "Número de Protocolo" (22/12/2026)

Pedido do usuário (com print): o campo "Número de Protocolo" (Novo e Editar Processo) precisa
tirar espaço das pontas, trocar espaço do meio por "-", ter no máximo 200 caracteres e não
aceitar caractere especial. Antes de codar, achei que a coluna do banco é `varchar(60)` (não
200) — o usuário decidiu **manter 60** (sem alterar o banco, sem SQL nenhum) e permitir também
ponto (`.`) e barra (`/`) além de letra, número e hífen (comuns em número de protocolo).

- **Backend** (`backend/src/utils/camposTexto.js`): nova função `lerProtocolo()` — tira espaço
  das pontas, troca espaço(s) do meio por um único "-", recusa acima de 60 caracteres e só
  aceita letra/número/"-"/"."/"/" (usa `\p{L}\p{N}` — Unicode, cobre acento). Ligada em
  `backend/src/controllers/processosController.js`, nas duas rotas (`criarProcesso` e
  `atualizarProcesso`), no lugar do `protocolo?.trim() || null` que não validava nada.
- **Frontend** (`frontend/src/utils/formatters.js`): `filtrarCaracteresProtocolo()` (bloqueia
  caractere especial JÁ digitando, corta em 60) no `onChange`; `normalizarProtocolo()` (troca
  espaço por "-", mesma regra do servidor) no `onBlur` — nas duas janelas
  (`frontend/src/pages/Processos/Processos.js`, Novo e Editar Processo).
- Teste novo no backend (`lerProtocolo`) e no frontend (as duas funções novas de formatters).
- Verificado: `node --check`, bateria rápida do backend 183+1/184 (incluso o novo),
  `check-nomes-indefinidos` limpo, build de produção limpo, suíte de frontend completa
  254/254.
- **Ajuste fino (mesmo dia)**: usuário notou, testando, que um "-" vindo de espaço podia colar
  numa "/" ou "." que já estava no texto (ex.: digitando "fiscal /2026" virava
  "fiscal-/2026" — feio). Corrigido nas duas funções (`lerProtocolo` no backend,
  `normalizarProtocolo` no frontend): depois de trocar espaço por "-", qualquer "-" colado
  direto numa "." ou "/" já existente é removido — vira só "fiscal/2026". Testes novos
  cobrindo o caso; suíte de frontend 254/254 e bateria rápida do backend confirmadas de novo.

## 32. Excluir nota com erro + Cancelamento oficial de NFS-e junto ao governo (22/12/2026)

Usuário perguntou onde gerar a NF e, discutindo isso, levantou dois pontos: (1) uma parcela não
podia ficar gerando nota à toa — já existia essa trava (recusa criar 2ª nota pra mesma
parcela); faltava só um jeito de **excluir** uma nota que deu erro (nunca chegou a ser
autorizada) pra tentar de novo do zero; (2) pra uma nota **já emitida**, não existe "excluir" —
precisa de **cancelamento oficial** junto ao governo. Pedido explícito do usuário: fazer as
duas.

- **Exclusão (nota com erro)**: `DELETE /api/financeiro/notas-fiscais/:id` — só quando
  `status = 'erro'` (nunca chegou a ser autorizada: zero risco fiscal). Nota `emitida` ou
  `cancelada` nunca pode ser excluída (resposta 400 explicando o motivo).
- **Cancelamento oficial (nota emitida)**: investigação feita na documentação oficial do
  governo (os PDFs/planilhas que o usuário mandou nesta sessão — Anexo II SEFIN ADN
  PEDREGEVT_EVT): existe um "evento" de NFS-e próprio pra isso ("Cancelamento de NFS-e",
  código `1 01 1 01` → `101101`), enviado por `POST /nfse/{chaveAcesso}/eventos` (mesmo
  Emissor Nacional que já usamos pra emitir), como um `<pedRegEvento>` assinado digitalmente
  (igual à DPS), com motivo obrigatório (1=Erro na Emissão, 2=Serviço não Prestado, 9=Outros)
  e texto explicando (15 a 255 caracteres). **O prazo pra cancelar não é fixo — cada
  prefeitura define o próprio prazo**; se passar, o governo recusa e a nota continua emitida
  (nada muda).
  - `backend/src/services/nfseService.js`: `montarXmlEventoCancelamento()` (monta e assina o
    XML do pedido) e `enviarEventoCancelamento()` (envia); `assinarXml()` ganhou um 5º
    parâmetro (`elementoAncorado`, padrão `'infDPS'` — compatível com quem já chamava sem
    ele) porque a assinatura do evento precisa ficar colada em `<infPedReg>`, não em
    `<infDPS>` — **esse era um bug real que um teste novo pegou antes de ir pro usuário**
    (o teste de assinatura do evento falhava com "xpath infDPS não encontrado" até eu
    generalizar a função). Refatorado `postJsonMTLS()` compartilhado entre emitir e
    cancelar (não duplica o `https.request`).
  - `backend/src/controllers/notaFiscalController.js`: `cancelar()` — trava
    `emitida → cancelamento_pendente` (evita clique duplo/duas pessoas ao mesmo tempo); se o
    governo aceitar, grava `cancelada` + motivo/código/data/quem cancelou/XML de resposta; se
    recusar, a nota **volta a `emitida`** (não fica "pendurada") e o erro aparece na hora,
    sem fila de retentativa automática (é uma ação manual, de uma vez só, diferente da
    emissão). `excluirComErro()` como descrito acima.
  - **Banco**: novas colunas em `nota_fiscal` (`cod_motivo_cancelamento`,
    `motivo_cancelamento`, `cancelado_em`, `cancelado_por`, `xml_evento_cancelamento`) — o
    comentário da coluna `status` já antecipava `cancelamento_pendente`/`cancelada` desde a
    criação da tabela (10/12/2026), só faltavam essas colunas. Script
    `sql_nota_fiscal_cancelamento_para_heidi.sql` pro usuário rodar no HeidiSQL (idempotente,
    IMPORTANTE — não apagar), `estrutura_banco.sql` e `SCRIPTS-IMPORTANTES.txt` atualizados.
  - **Frontend** (`frontend/src/pages/Financeiro/NotasFiscais.js`): "Cancelar nota fiscal"
    (só pra `emitida`, abre modal com o motivo + texto) e "Excluir" (só pra `erro`, com
    confirmação); "Baixar XML/PDF" passam a valer também pra nota `cancelada` (o documento
    fiscal existiu de verdade, só mudou de status). Badges novos para os dois status.
  - **Testes**: unitários do XML/assinatura do evento (achou o bug do `elementoAncorado`
    acima); integração cobrindo exclusão (recusa pra emitida, 404, apaga de verdade),
    cancelamento (validação do motivo, aceite do governo grava tudo certo, recusa devolve
    pra emitida e grava o erro, não cancela duas vezes, 404) e download de XML de nota
    cancelada; frontend (RTL) cobrindo os dois botões novos na tela.
- ⚠️ **Igual à DPS no início**: o MECANISMO está pronto e testado (assinatura, compactação,
  envio, gravação), mas o **conteúdo exato aceito pelo governo pro evento de cancelamento
  nunca foi confirmado contra uma chamada real** (não há certificado nem acesso de rede aqui
  pra testar) — isso só o usuário consegue, testando em Homologação com o certificado de
  verdade, do mesmo jeito que a emissão da DPS precisou de várias rodadas reais até acertar.
  Esperado: o primeiro cancelamento de teste pode vir com um erro específico do governo
  (gravado por inteiro em `mensagem_erro`, igual já acontece hoje) — é só mandar pra mim que
  eu ajusto, igual fizemos com a DPS.
- Verificado: `node --check`, bateria rápida do backend 187/187 (10 testes novos: 3 de
  XML/assinatura do evento + 7 de exclusão/cancelamento/download), `check-nomes-indefinidos`
  limpo, build de produção limpo, suíte de frontend completa 256/256.

## 33. Bateria completa (22/12/2026, no Windows) — 4 falhas corrigidas

Rodada depois da feature do item 32. Achou 4 falhas reais; analisei cada uma linha a
linha antes de corrigir (nenhuma era "já falhava, não importa" — regra do item 7).

- **1) Teste de "excluir nota com erro" quebrado** (`notas-fiscais.integration.test.js`):
  bug só no TESTE que eu mesmo escrevi no item 32 — o helper `api()` daquele arquivo só
  tinha `get`/`post`/`put`, esqueci de incluir `delete`. Corrigido (acrescentei o método).
  Não era bug no sistema.
- **2) `física — somente_peritos` (Pessoas)**: bug só no TESTE, de uma sessão anterior.
  A "marca" usada para distinguir os dados do teste era `Perit<numero>` — e essa marca
  entrava no nome de TODAS as profissões do teste, inclusive da profissão de controle
  ("Contador"), que então virava "Contador Perit61831" e **continha** "perit" dentro de
  si mesma, casando com o filtro (certo) `LIKE '%perit%'`. O filtro do backend está
  correto; troquei a marca do teste para `PF<numero>` (não contém "perit"/"peric").
- **3) `documentos.spec.js` (Novo Modelo) — lista de opções de "Destino do modelo"**:
  teste desatualizado (de antes da feature de Recibo Avulso, item 29): a tela já tem a
  opção "Recibo de recebimento avulso" entre os dois recibos consolidados, mas o teste
  não sabia dela. Acrescentei a opção na lista esperada do teste.
- **4) `processos-novo.spec.js` — campo "Número da Pasta" não vinha com o texto todo
  selecionado**: bug real no FRONTEND (`Processos.js`), de uma sessão anterior (item do
  campo "pasta já vem selecionada"). O campo era `<input type="number">`, e a API de
  seleção de texto do navegador (`selectionStart`/`selectionEnd`/`.select()`) **não
  funciona em campos `type="number"`** — o `.select()` chamado no código não tinha
  nenhum efeito real (nunca selecionava nada), só passava despercebido porque nada
  testava isso até agora. Troquei para `type="text" inputMode="numeric"` (mesmo padrão
  já usado em outros campos numéricos do sistema, ex.: Financeiro) e mantive só dígitos
  no `onChange` (`replace(/\D/g, '')`, já que perdeu a trava automática do `type=number`).
  Com isso o `.select()` passa a funcionar de verdade.
- Verificado (sem banco local neste ambiente, só o que dá pra checar aqui): `node --check`
  nos 2 arquivos de integração alterados, suíte de frontend dos testes de Processos (7/7),
  `check-nomes-indefinidos` limpo, build de produção limpo. Os testes de integração
  (Pessoas e Notas Fiscais) e os e2e (Documentos e Novo Processo) **precisam ser
  confirmados pelo usuário rodando a bateria completa de novo no Windows** — este
  ambiente não tem MySQL nem Chromium pra rodar.
- **Confirmado pelo usuário (22/12/2026, bateria completa no Windows): as 4 correções
  acima funcionaram.** Backend de integração 673/673, e os 2 e2e corrigidos ("Novo modelo"
  e "Novo Processo") passaram. Apareceu 1 falha a mais nessa rodada, num teste que eu não
  tinha tocado ("Etiqueta com status ligado", `processos-pasta-processos.spec.js`, não achou
  a linha da tabela a tempo) — rodado sozinho pelo usuário, passou em 10,2s: foi
  instabilidade pontual da máquina (provavelmente por causa da carga da bateria inteira
  rodando ao mesmo tempo), não um bug real. Bateria completa: **13/13 etapas aprovadas.**
- **Bateria completa rodada de novo pelo usuário (23/12/2026): 12/12, tudo passou, sem
  nenhuma falha** (nem a instabilidade pontual do dia anterior se repetiu). Rascunho
  confirmado estável.

## 34. Campo "Próximo número de DPS" em Configurações > Nota Fiscal (23/12/2026)

Usuário perguntou qual seria o número da nota fiscal ao testar uma emissão real. Expliquei
(conferindo o código, nunca de memória) a diferença entre o **número da DPS** (o que o
sistema manda pro governo, controlado por um contador interno nosso, `proximo_numero_dps`
em `configuracoes_integracoes`/`nfse`, que hoje não aparecia em tela nenhuma) e o **número da
NFS-e** (atribuído pela prefeitura na resposta, nunca decidido por nós). Usuário confirmou o
entendimento e pediu um campo em Configurações para o administrador poder definir o próximo
número de DPS manualmente, com confirmação de senha sempre que for mudado.

- **Backend** (`configuracaoController.js`, `salvarIntegracao`, módulo `nfse`): ao salvar,
  compara o `proximoNumeroDps` enviado com o valor já salvo. Se for igual (ou não vier no
  corpo), mantém — sem pedir senha. Se for diferente, exige `senhaConfirmacao` no corpo e
  confere com bcrypt contra a senha do próprio usuário logado (`req.usuario.id`); errada ou
  ausente = recusado (403/400) e NADA é salvo (nem os outros campos do módulo). Valor
  precisa ser inteiro entre 1 e 999999999999999 (15 dígitos — o mesmo tamanho que
  `montarXmlDps` já usa no `padStart(15)` do Id da DPS).
- **Frontend** (`Configuracoes.js`, aba Integrações > Nota Fiscal): novo campo "Próximo
  número de DPS a ser enviado" (só dígitos). Ao clicar em Salvar com o número alterado,
  abre o novo modal `ModalConfirmarSenha` (componente genérico novo em
  `components/ui/`, reaproveitável — havia duas cópias quase idênticas de um modal parecido
  só para "agendar fora do dia útil", em Audiências e Perícias; não mexi nessas duas, só não
  dupliquei de novo). O modal confere a senha com `/api/auth/verificar-senha` (rota que já
  existia, usada em outras confirmações sensíveis) e só então reenvia o salvamento com a
  senha junto, pro backend conferir de novo.
- **Testes**: backend (`notas-fiscais.integration.test.js`) — sem senha recusa e não muda
  nada; senha errada recusa (403) e não muda nada; senha certa muda e fica gravado; mesmo
  número ou campo ausente não pede senha; valores inválidos (zero, negativo, decimal, texto,
  16 dígitos, lista, objeto) recusados sem gravar. Frontend: `ModalConfirmarSenha.test.js`
  (RTL completo do componente novo — senha vazia, errada, certa, Cancelar) e
  `Configuracoes.proximoNumeroDps.test.js` (verifica o campo, a trava antes de salvar e o
  encadeamento do modal — no mesmo padrão de inspeção de código já usado em
  `Integracoes.erroReal.test.js` para esta mesma tela, que é grande demais para renderizar
  inteira em teste).
- Verificado: `node --check`, bateria rápida do backend 187/187, suíte de frontend completa
  264/264, `check-nomes-indefinidos` limpo, build de produção limpo.

## 35. "Gerar nota fiscal" não aparecia na aba Financeiro DENTRO da pasta (23/12/2026)

Usuário testou gerar uma nota fiscal pela aba Financeiro de dentro da Pasta do processo
(`Processos > pasta > Financeiro`, não pelo menu lateral "Financeiro") e o botão "Gerar nota
fiscal" não aparecia, mesmo com a Nota Fiscal ativada e a permissão certa. Conferindo o
código (`AcordoBloco`, compartilhado entre as duas telas), achei a causa real: o botão só
aparece quando recebe `nfseAtiva`, `podeEmitirNfse` e `nfseConfig` como propriedades — o
módulo Financeiro principal (`Financeiro.js`) carrega e passa isso certinho, mas a aba
Financeiro da Pasta (`PastaDetalhe.js`) nunca carregava essa configuração nem passava essas
propriedades (nem o `numProc`) pro mesmo componente — por isso o botão ficava sempre
escondido ali, só funcionando pelo menu Financeiro.

- **Correção** (`PastaDetalhe.js`): acrescentei a mesma lógica já usada em `Financeiro.js` —
  `podeEmitirNfse` (permissão `notas_fiscais > cadastrar`), carregamento de `nfseConfig` via
  `financeiroAPI.nfseSituacaoAtiva()` e `nfseAtiva`. O `<AcordoBloco>` da aba da pasta passou
  a receber `numProc`, `nfseAtiva`, `podeEmitirNfse` e `nfseConfig`, igual ao módulo
  Financeiro — nenhuma mudança no `AcordoBloco` em si (o bug era só de quem o chama).
- **Teste**: `PastaDetalhe.nfse.test.js` (inspeção de código, mesmo padrão já usado neste
  arquivo) — confere que a aba carrega a config da Nota Fiscal e que o `AcordoBloco` recebe
  as 4 propriedades.
- Verificado: build de produção limpo, suíte de frontend completa 266/266,
  `check-nomes-indefinidos` limpo.

## 36. Botão "✕ Mudar Pasta ou Processo" na aba "Por processo" do Financeiro (23/12/2026)

Usuário notou que, depois de escolher pasta e processo na aba "Por processo" do módulo
Financeiro, não havia como voltar à tela inicial (em branco) sem recarregar a página ou
sair e entrar de novo pelo menu — apagar o texto do campo "Pasta" não desfazia a escolha
(conferido no código: nada reagia à mudança do texto além de atualizar a busca).

- **Correção** (`Financeiro.js`): nova função `trocarPastaProcesso()` que limpa `pastaSel`,
  `processoId`, `buscaPasta`, `processos`, `conta` e `acordos` de uma vez, voltando a aba ao
  estado inicial ("Selecione uma pasta e um processo..."). Novo botão "✕ Mudar Pasta ou
  Processo" (nome escolhido pelo usuário, depois de testar "✕ Trocar pasta/processo" e achar
  estranho), ao lado do seletor de Processo, só aparece depois que uma pasta foi escolhida.
- **Teste**: acrescentado ao teste e2e `@critical` já existente
  (`financeiro-controles.spec.js`) — depois de abrir um processo, clica em "✕ Mudar Pasta
  ou Processo" e confere que a tela volta ao estado inicial (campo Pasta vazio, sem
  seletor de Processo, sem violação de acessibilidade), e então reabre o processo para
  continuar o resto do teste normalmente.
- Verificado: build de produção limpo, suíte de frontend completa 266/266,
  `check-nomes-indefinidos` limpo. O teste e2e precisa ser confirmado pelo usuário rodando
  a bateria completa no Windows (este ambiente não tem Chromium/banco pra rodar Playwright).

## 37. Bateria completa (23/12/2026) achou 6 falhas — causadas pelos meus próprios testes de "próximo número de DPS" (item 34)

Usuário rodou a bateria completa e ela achou 6 falhas, todas dentro de
`notas-fiscais.integration.test.js`: as 3 de emissão (`emitir: ...`), e mais 3 em cascata
(excluir/cancelar/baixar XML-PDF de nota cancelada) que dependiam da emissão ter dado certo.
Analisei linha a linha e a causa real **não era bug no sistema**: era um bug nos 2 testes
novos que eu mesmo escrevi no item 34 (próximo número de DPS).

- **Causa**: `salvarIntegracao` (módulo `nfse`) reescreve a configuração INTEIRA a cada
  `PUT` — não existe merge parcial, exceto pros campos de certificado e, agora, do número
  da DPS (que o próprio código preserva de propósito). Meus 2 testes novos mandavam um
  `base` só com os dados fiscais obrigatórios, **sem** `aliquotaSimplesModo` /
  `aliquotaSimplesValor` / `retencaoIssModo` / `retencaoIssFixo` — e como rodam ANTES dos
  testes de emissão (mesmo arquivo, mesma sequência), cada `PUT` deles apagava a alíquota
  que o teste anterior tinha configurado. Quando os testes de emissão rodavam depois, a
  nota falhava com "Informe a alíquota do Simples Nacional." — gerando a cascata de falhas.
- **Correção**: acrescentei os mesmos 4 campos de alíquota/retenção (`aliquotaSimplesModo:
  'fixa', aliquotaSimplesValor: 9.00, retencaoIssModo: 'fixa', retencaoIssFixo: false`) no
  `base` dos 2 testes — nenhuma linha de produção mudou, só os testes.
- Verificado: `node --check`, bateria rápida do backend 187/187. Os testes de integração de
  verdade (que dependem de MySQL) precisam ser confirmados pelo usuário rodando a bateria
  completa de novo no Windows — este ambiente não tem banco pra rodar.
- **Confirmado pelo usuário: bateria completa rodada de novo, 12/12, tudo passou.** Rascunho
  estável com tudo desta sessão (cancelamento/exclusão de NFS-e, próximo número de DPS,
  botão "Mudar Pasta ou Processo", correção do "Gerar nota fiscal" na aba da Pasta).

## 38. NF real em Produção: baixar o PDF (DANFSe) deu 404 — mensagem explicando (24/12/2026)

- Usuário emitiu uma NF **real** (ambiente Produção, confirmado no portal da prefeitura de
  São Paulo) e, ao tentar baixar o PDF (DANFSe) da nota, recebeu "O governo não devolveu o
  PDF desta nota (HTTP 404)" sem mais detalhe — o próprio comentário no código já avisava
  que esse trecho nunca tinha sido testado contra o governo de verdade.
- **Investigação** (autorizada a adicionar `www.gov.br`, `sefin.nfse.gov.br` e
  `adn.nfse.gov.br` à rede deste ambiente, só para ler a documentação oficial): o endereço
  que o sistema usa (`GET https://adn.nfse.gov.br/v2/danfse/{chaveAcesso}`, ambiente de
  Produção/v1.02) **está certo** — confere com o manual oficial do governo
  (`manual-municipios-api-adn-snnfse-v3.0-20261214.pdf`, item 1.5 "API DANFSe"). O manual
  dos contribuintes/emissor-público (API que o sistema usa para EMITIR) não cita DANFSe em
  lugar nenhum — só o manual de municípios descreve esse serviço, e ele é aberto a qualquer
  um com certificado compatível com a nota.
- O mesmo manual diz que o PDF só fica disponível depois que o XML da nota é "compartilhado
  com o ADN" — ou seja, existe uma sincronização entre a Sefin Nacional (onde a nota é
  emitida) e o ADN (banco de onde o PDF é gerado) que não é necessariamente instantânea. O
  teste do usuário foi feito no mesmo dia da emissão — bem provável que seja só questão de
  tempo, não bug.
- **Decisão do usuário**: por ora, só ajustar a mensagem de erro (sem mexer em mais nada) —
  vai tentar baixar de novo mais tarde para confirmar se é mesmo só demora.
- **Feito**: `notaFiscalController.js` (`baixarPdf`) agora acrescenta, só quando o governo
  responde HTTP 404, a frase "O governo pode levar um tempo para liberar o PDF — tente
  novamente mais tarde." no final da mensagem de erro (outros códigos de erro continuam sem
  essa frase). Teste novo em `notas-fiscais.integration.test.js` (mock de `baixarDanfse`)
  cobre os 3 casos: 404 com a dica, 500 sem a dica, e sucesso (200) baixando o PDF normal.
- Verificado: `node --check` e a bateria rápida do backend (187/187, não depende de MySQL).
  O teste novo é de integração (precisa de banco) — falta confirmar na bateria completa do
  usuário no Windows.
- **Pendência**: usuário vai tentar baixar o PDF dessa mesma nota de novo mais tarde. Se
  continuar dando 404 depois de um tempo razoável, é bug de verdade e precisa investigar
  mais (ex.: será que falta algum cabeçalho, ou o CNPJ do certificado não bate com o
  Prestador da nota) — combinar com o usuário antes de mexer em código de novo.

## 39. Cancelamento de NFS-e real recusado pelo governo (E1235, versão do XML) — corrigido (24/12/2026)

- Usuário tentou cancelar uma NF **real de teste** (ambiente Produção) e o governo recusou
  (HTTP 400, erro E1235: "Falha no esquema XML do DF-e" — atributo `versao` inválido,
  valor `"1.00"` não bate com o tipo `TVerNFSe`).
- **Causa**: o XML do pedido de cancelamento (`montarXmlEventoCancelamento`, tag raiz
  `<pedRegEvento>`) usava `versao="1.00"` — valor copiado por analogia da emissão (DPS)
  **antes** dela ter sido corrigida para `"1.02"` em 19/12/2026 (mesmo erro E1235, já visto
  e resolvido ali). O comentário no código já avisava que esse trecho nunca tinha sido
  testado contra o governo de verdade — agora foi, e confirmou o mesmo problema.
- **Correção**: trocado `versao="1.00"` → `versao="1.02"` em `montarXmlEventoCancelamento`
  (`backend/src/services/nfseService.js`). Teste unitário correspondente
  (`nfse-service.test.js`) atualizado para exigir `"1.02"`.
- Verificado: `node --check` e bateria rápida do backend (187/187, não depende de MySQL).
  Falta o usuário confirmar tentando cancelar essa nota de novo (ou rodando a bateria
  completa) para validar contra o governo de verdade.

## 40. Depois de corrigir o item 39, o cancelamento real deu MAIS 2 erros — banco local desatualizado + nota já cancelada de verdade no governo (24/12/2026)

- Usuário testou cancelar a nota de novo (com o `versao="1.02"` já corrigido) e teve 2
  erros em sequência, ao clicar "Cancelar nota fiscal" duas vezes (com motivos diferentes):
  1. 1ª vez: `"Unknown column 'cod_motivo_cancelamento' in 'field list'"` — erro de banco,
     não de código.
  2. 2ª vez: o governo recusou (E0840): "o evento de Cancelamento de NFS-e já está
     vinculado à NFS-e indicada no evento enviado, impedindo sua recepção".
- **Causa raiz (lida linha a linha no código, sem supor nada)**: o script
  `sql_nota_fiscal_cancelamento_para_heidi.sql` (criado em 22/12, item 37) nunca tinha sido
  rodado no banco LOCAL do usuário — por isso a coluna não existia de verdade, só no código
  e no `estrutura_banco.sql`. E como `cancelar()` (notaFiscalController.js) só tenta gravar
  no banco **depois** do governo já ter aceitado o cancelamento (`resposta.statusCode` 2xx),
  a 1ª tentativa **cancelou a nota de verdade no governo**, mas a gravação local falhou e o
  `catch` devolveu o status para `'emitida'` de novo — como se nada tivesse acontecido. A
  2ª tentativa tentou cancelar de novo e o governo recusou (E0840) confirmando que já
  estava cancelada — a mensagem do próprio governo é a prova.
- **Não é bug de código** (a lógica do `catch` está certa: se a gravação local falhar depois
  do governo aceitar, o jeito certo de descobrir é justamente essa mensagem E0840 numa
  tentativa seguinte) — é descompasso entre banco de verdade e banco local por script não
  rodado, friso: regra do projeto (CLAUDE.md §3) é a IA nunca alterar o banco direto, sempre
  entregar script pronto pro usuário rodar no HeidiSQL.
- **Entregue**: `sql_nota_fiscal_corrigir_cancelamento_ja_aceito_pelo_governo.sql`
  (TEMPORÁRIO, index em `SCRIPTS-IMPORTANTES.txt`) — corrige só essa 1 nota de teste
  (Nº NFS-e 9, Claudenor de Lima Ribeiro, R$ 1,00) para `status='cancelada'`, com o motivo
  real da 1ª tentativa ("era uma nota fiscal apenas para teste do aplicativo", código 9 =
  Outros). Só age se achar EXATAMENTE 1 nota com esses dados — senão avisa sem mexer em
  nada. `xml_evento_cancelamento` fica vazio de propósito (não temos o XML de resposta real
  do governo da 1ª tentativa — não dá pra inventar).
- **Pendência**: usuário precisa rodar, NESTA ORDEM, no HeidiSQL local: (1)
  `sql_nota_fiscal_cancelamento_para_heidi.sql` (se ainda não rodou), (2)
  `sql_nota_fiscal_corrigir_cancelamento_ja_aceito_pelo_governo.sql`. Depois conferir a
  tela de Notas Fiscais (a nota deve aparecer como "Cancelada").
- **Ajuste no mesmo dia**: o usuário rodou o script e deu "NADA FEITO — encontrei 0
  nota(s)" — a tela continuou mostrando "Emitida". Causa: o script procurava o texto
  "Unknown column..." na coluna `mensagem_erro`, mas a 2ª tentativa de cancelar (que deu o
  erro do governo E0840) **sobrescreveu** essa coluna com a mensagem do governo — o critério
  de busca ficou obsoleto antes mesmo de rodar. Corrigido: o script agora acha a nota por
  `numero_nfse='9'` + `valor=1.00` + nome do tomador (`Claudenor de Lima Ribeiro`, via JOIN
  com `pessoas_fisicas`) — não depende mais do texto da `mensagem_erro`.
- Script rodado com sucesso: nota virou "Cancelada" na tela.

## 41. Depois de cancelar, não dava pra gerar nota nova pra mesma parcela (24/12/2026)

- Usuário tentou gerar uma nota fiscal nova pra mesma parcela (depois de cancelar a anterior
  oficialmente) e o sistema recusou: "Já existe uma nota fiscal para esta parcela/multa. Use
  'Tentar novamente' nela, em vez de criar outra."
- **Causa**: a checagem de duplicidade em `emitir()` (`notaFiscalController.js` linha ~146)
  bloqueava a criação se existisse QUALQUER nota pra aquela origem, sem olhar o status —
  inclusive uma já **cancelada**. E não havia nenhum caminho pra sair dessa situação: excluir
  só funciona com status "erro" (nunca chegou a ser aceita); cancelar não libera nova nota.
  Buraco real na regra criada nesta sessão (itens 39-40), não bug de clique.
- **Correção**: a checagem agora ignora notas com status `'cancelada'` — só bloqueia se
  existir uma emitida, em erro ou em processo pra mesma parcela/multa. Teste novo em
  `notas-fiscais.integration.test.js` cobre: bloqueia enquanto emitida, libera depois de
  cancelar, e confere que ficam as duas notas na tabela (uma cancelada, uma emitida).
- Verificado: `node --check` e bateria rápida do backend (187/187). Falta confirmar o teste
  de integração (precisa de MySQL) na bateria completa do usuário.

## 42. Menu da parcela: "Gerar nota fiscal" nunca escondia, mesmo com nota já ativa (24/12/2026)

- Usuário testou gerar a nota de novo (depois da correção do item 41) e reparou que o menu
  continuava oferecendo "Gerar nota fiscal" mesmo com uma nota JÁ existindo pra aquela
  parcela — pediu pra eu sugerir e implementar uma solução.
- **Decisão do usuário**: ao invés de simplesmente esconder o item quando já existir nota
  ativa, trocar "Gerar nota fiscal" por "Nota Fiscal" (com submenu: Baixar XML, Baixar PDF,
  Cancelar nota fiscal, Tentar novamente, Excluir — as mesmas ações e regras de visibilidade
  por status já usadas na aba "Notas Fiscais"), evitando ter que ir até a aba separada.
- **Backend** (`financeiroController.js`, `buscarAcordo` — usado tanto no módulo Financeiro
  quanto na aba Financeiro da Pasta, é o mesmo endpoint): cada parcela/multa devolvida ganhou
  `notaFiscal: { id, status } | null` — só a nota ATIVA (status != 'cancelada'); uma nota já
  cancelada volta a `null` (consistente com o item 41: libera gerar outra).
- **Frontend**: extraído `frontend/src/pages/Financeiro/acoesNotaFiscal.js` — as ações
  (baixar XML/PDF, tentar novamente, excluir, o modal `ModalCancelarNotaFiscal`) que antes só
  existiam dentro de `NotasFiscais.js` agora são compartilhadas (sem duplicar lógica) entre a
  aba "Notas Fiscais" e o novo menu "Nota Fiscal" da parcela/multa (`Financeiro.js`, função
  `itemNotaFiscal`). Depois de qualquer ação, a parcela recarrega (mesmo padrão já usado em
  toda mudança de parcela/multa neste arquivo).
- Testes novos: backend (`notas-fiscais.integration.test.js`) confere que
  `GET /financeiro/acordo/:id` devolve `notaFiscal` certo nos 3 estados (sem nota, emitida,
  depois de cancelada); frontend (`Financeiro.notaFiscalMenu.test.js`, estilo inspeção de
  código) confere a lógica do menu; e2e (`nota-fiscal.spec.js`) estende o teste real de
  emissão pra conferir o menu mudando pra "Nota Fiscal" com "Tentar novamente"/"Excluir", e
  que excluir libera "Gerar nota fiscal" de novo.
- Verificado: `node --check`, bateria rápida do backend (187/187), suíte de testes do
  frontend tocados (23/23) e build de produção (limpo). Faltam confirmar os testes de
  integração (MySQL) e o e2e novo na bateria completa do usuário no Windows.
- **Ajuste no mesmo dia**: o usuário reparou que "Baixar XML" pelo menu da parcela baixava o
  arquivo como `nfse-5.xml`, e pela aba Notas Fiscais o MESMO XML baixava como `nfse-10.xml`
  — intrigado se os links apontavam pra notas diferentes. Conferido: **é a mesma nota** — o
  `notaFiscal` que o item 42 criou só trazia `{ id, status }`, faltando `numero_nfse` (o
  número oficial do governo); sem ele, o nome do arquivo caía pro `id` interno da tabela (um
  número que não tem relação nenhuma com o número da nota no governo). Corrigido:
  `buscarAcordo` agora também traz `numero_nfse`; teste de integração atualizado.
- **Bateria completa (confirmada pelo usuário) achou 2 falhas — as duas nos MEUS testes, não
  no código de produção:**
  1. `notas-fiscais.integration.test.js`, teste "baixar XML: recusa quando a nota ainda não
     foi emitida de verdade" — a consulta `WHERE status != 'emitida' LIMIT 1` (sem
     `ORDER BY`) é ambígua: como os testes do item 42 passaram a deixar mais notas
     `'cancelada'` no banco compartilhado, esse teste às vezes pegava uma nota cancelada —
     e `baixarXml` ACEITA `'cancelada'` de propósito (a nota existiu de verdade, tem XML pra
     baixar), então o teste esperava 400 e recebia 200. Corrigido: a consulta agora exclui
     `'cancelada'` também (`NOT IN ('emitida', 'cancelada')`), sobrando só os status que
     realmente devem recusar.
  2. `nota-fiscal.spec.js` (e2e, teste real de emissão) — o teste novo do item 42 clicava em
     "Excluir" no menu da parcela e esperava o toast "Nota excluída.", mas nunca aparecia.
     Causa: o usuário de teste `nfse_autorizado` tinha só `notas_fiscais.visualizar` e
     `.cadastrar` — faltava `.excluir`, que é exigido pela rota de exclusão de verdade
     (`DELETE /financeiro/notas-fiscais/:id`). O clique dava 403 de verdade e o toast de
     ERRO aparecia no lugar do de sucesso — o teste não tinha permissão pra fazer o que
     pedia. Corrigido: adicionada a permissão `notas_fiscais.excluir` ao usuário de teste.
  - Verificado: `node --check` nos dois arquivos, bateria rápida do backend (187/187).
    Falta confirmar as duas correções na próxima bateria completa do usuário.

## 43. REGRA PERMANENTE NOVA (25/12/2026): verificar de verdade antes de decidir + memória
do projeto sempre atualizada

- Usuário fixou duas regras permanentes nesta data (também escritas em `CLAUDE.md`, regra
  nº 0 e no parágrafo final):
  1. **Verificar de verdade antes de decidir**: antes de concluir que um arquivo, script ou
     processo está "obsoleto", "sem uso" ou "seguro de apagar" — e principalmente qualquer
     coisa ligada a banco de dados — ler o conteúdo inteiro, checar comentários/README da
     própria pasta, conferir o histórico do Git (datas, autores, mensagens). Nunca concluir
     por um sinal parcial (nome de arquivo, data isolada, um grep só, memória de sessão
     anterior). Dúvida real depois de verificar = parar e perguntar ao usuário, mesmo que
     ele já tenha autorizado algo parecido antes (a autorização anterior pode ter se baseado
     numa conclusão errada).
  2. **Memória do projeto sempre atualizada**: como a IA não tem memória própria entre
     sessões, este arquivo (`CLAUDE-HISTORICO.md`) é a memória real — lido no início de cada
     sessão nova, junto com `CLAUDE.md`. Toda feature concluída, correção, decisão importante
     ou erro próprio que vire lição entra aqui assim que acontece, **sem o usuário precisar
     pedir a cada vez**. Já era a prática desta sessão (todo item deste histórico já segue
     esse padrão) — agora é regra permanente explícita, não só um hábito.

