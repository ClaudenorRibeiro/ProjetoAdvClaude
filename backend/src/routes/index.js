// ============================================================
// ROTEADOR PRINCIPAL — Registra todas as rotas da API
// ============================================================

const express = require('express');
const { protegerRotas, comIdNumerico } = require('../utils/rotasSeguras');
const router = protegerRotas(express.Router());   // erro inesperado numa rota vira resposta 500, nunca derruba o servidor
const rateLimit = require('express-rate-limit');

const { autenticar, apenasAdmin, apenasSuper } = require('../middleware/auth');
const { verificarPermissao } = require('../middleware/permissoes');

// Proteção contra força bruta SÓ no login — chaveada pelo NOME DE USUÁRIO (não por IP),
// para não bloquear um escritório inteiro que compartilha o mesmo IP (NAT).
// skipSuccessfulRequests: logins corretos NÃO consomem o limite — só tentativas que falham.
// Resultado: após 10 falhas no MESMO login em 15 min, aquele usuário é barrado; os demais
// (e logins corretos) seguem normais, mesmo no mesmo IP.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => String(req.body?.login || req.ip || '').toLowerCase().trim(),
  message: { ok: false, mensagem: 'Muitas tentativas de login para este usuário. Aguarde alguns minutos e tente novamente.' },
});

// Proteção contra força bruta em "esqueci a senha" — mesmo padrão do loginLimiter (chaveada
// pelo login/e-mail digitado, não por IP). Sem isso, dava pra martelar a rota sem limite,
// tanto pra tentar adivinhar logins existentes quanto pra spammar e-mail de redefinição
// (auditoria 24/09, item 9).
const esqueciSenhaLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => String(req.body?.loginOuEmail || req.ip || '').toLowerCase().trim(),
  message: { ok: false, mensagem: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' },
});

// Proteção de custo da IA — aplicada DEPOIS da autenticação e chaveada pelo ID
// do usuário, nunca pelo IP compartilhado do escritório. Cada usuário pode fazer
// até 30 consultas em 10 minutos. As demais rotas do sistema não são afetadas.
const sugestoesIaLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `usuario:${req.usuario.id}`,
  message: {
    ok: false,
    mensagem: 'Limite temporário de consultas à IA atingido. Aguarde alguns minutos e tente novamente.',
  },
});

// Controllers
const authCtrl          = require('../controllers/authController');
const pessoasCtrl       = require('../controllers/pessoasController');
const processosCtrl     = require('../controllers/processosController');
const prazosCtrl        = require('../controllers/prazosController');
const tarefasCtrl       = require('../controllers/tarefasController');
const audienciasCtrl    = require('../controllers/audienciasController');
const financeiroCtrl    = require('../controllers/financeiroController');
const financeiroAtividadeCtrl = require('../controllers/financeiroAtividadeController');
const notaFiscalCtrl = require('../controllers/notaFiscalController');
const formaPagamentoCtrl = require('../controllers/formaPagamentoController');
const instituicaoFinanceiraCtrl = require('../controllers/instituicaoFinanceiraController');
const andamentoCtrl     = require('../controllers/andamentoController');
const andamentosAvisosCtrl = require('../andamentosDatajud/configController');
const andamentosNovidadesCtrl = require('../andamentosDatajud/novidadesController');
const documentosCtrl    = require('../controllers/documentosController');
const publicacoesCtrl   = require('../controllers/publicacoesController');
const configuracaoCtrl  = require('../controllers/configuracaoController');
const dashboardCtrl     = require('../controllers/dashboardController');
const periciasCtrl      = require('../controllers/periciasController');
const agendaCompromissoCtrl = require('../controllers/agendaCompromissoController');
const notificacoesCtrl  = require('../controllers/notificacoesController');
const avisosCtrl        = require('../avisos/controller');
const etiquetasCtrl     = require('../controllers/etiquetasController');
const manutencaoCtrl    = require('../controllers/manutencaoController');
const pendenciasDocCtrl = require('../controllers/pendenciasDocumentoController');
const vigilanciasCtrl   = require('../controllers/vigilanciasController');

// ---- PÚBLICO (sem autenticação) ----
router.get('/public/info',              configuracaoCtrl.infoPublica);

// ---- AUTENTICAÇÃO (rotas públicas) ----
router.post('/auth/login',              loginLimiter, authCtrl.login);
router.post('/auth/logout',             autenticar, authCtrl.logout);
router.post('/auth/criar-admin',        authCtrl.criarPrimeiroAdmin);
router.get('/auth/verificar',           autenticar, authCtrl.verificarToken);
// Redefinição de senha via e-mail (rotas públicas — sem autenticação)
router.post('/auth/esqueci-senha',      esqueciSenhaLimiter, authCtrl.esqueciSenha);
router.get('/auth/validar-token/:token',authCtrl.validarToken);
router.post('/auth/redefinir-senha',    authCtrl.redefinirSenha);
router.put('/auth/trocar-senha',        autenticar, authCtrl.trocarSenha);
router.post('/auth/verificar-senha',   autenticar, authCtrl.verificarSenha);
router.put('/auth/cores-agenda',       autenticar, authCtrl.salvarCoresAgenda);
router.put('/auth/cores-menu',         autenticar, authCtrl.salvarCoresMenu);
router.put('/auth/cor-linha',          autenticar, authCtrl.salvarCorLinha);
router.put('/auth/cor-linha-lida',     autenticar, authCtrl.salvarCorLinhaLida);
router.put('/auth/google-agenda',      autenticar, authCtrl.salvarGoogleAgenda);
router.put('/auth/publicacoes-escopo', autenticar, authCtrl.salvarPublicacoesEscopo);
router.get('/calendario/dia-util',     autenticar, configuracaoCtrl.verificarDiaUtil);
router.get('/calendario/periodo-util', autenticar, configuracaoCtrl.calcularPeriodoUtil);

// --- AGENDA: compromissos pessoais/avulsos (cada usuário gerencia os seus) ---
router.get('/agenda/usuarios',                autenticar, agendaCompromissoCtrl.listarUsuariosAtivos);
router.get('/agenda/compromissos',            autenticar, agendaCompromissoCtrl.listar);
router.post('/agenda/compromissos',           autenticar, agendaCompromissoCtrl.criar);
router.put('/agenda/compromissos/:id/baixa',  autenticar, agendaCompromissoCtrl.darBaixa);
router.put('/agenda/compromissos/:id',        autenticar, agendaCompromissoCtrl.atualizar);
router.delete('/agenda/compromissos/:id',     autenticar, agendaCompromissoCtrl.excluir);

// ---- DASHBOARD ----
router.get('/dashboard', autenticar, dashboardCtrl.buscarDados);

// ---- PESSOAS ----
// Aniversariantes (clientes PF) — rotas estáticas ANTES das de /:id.
router.get('/pessoas/aniversariantes',         autenticar, verificarPermissao('relatorios','visualizar'), pessoasCtrl.listarAniversariantes);
router.get('/pessoas/aniversariantes-periodo', autenticar, verificarPermissao('relatorios','visualizar'), pessoasCtrl.listarAniversariantesPeriodo);
router.get('/pessoas/:id/parabens',            autenticar, verificarPermissao('pessoas','alterar'), pessoasCtrl.dadosParaParabens);
router.post('/pessoas/:id/parabens',           autenticar, verificarPermissao('pessoas','alterar'), pessoasCtrl.registrarParabens);
router.post('/pessoas/enviar-email',           autenticar, verificarPermissao('pessoas','visualizar'), pessoasCtrl.uploadAnexosEmail, pessoasCtrl.enviarEmailAvulso);
router.post('/pessoas/registrar-zap',          autenticar, verificarPermissao('pessoas','visualizar'), pessoasCtrl.registrarEnvioZap);
router.get('/pessoas/sms-ativo',               autenticar, pessoasCtrl.smsAtivo);
router.post('/pessoas/enviar-sms',             autenticar, verificarPermissao('sms','cadastrar'), pessoasCtrl.enviarSMS);
router.get('/pessoas/auxiliares',              autenticar, pessoasCtrl.buscarAuxiliares);
// Cadastra novo item em tabela auxiliar (generos, estados_civis, profissoes)
router.post('/pessoas/auxiliares/:tipo',       autenticar, verificarPermissao('pessoas','cadastrar'), pessoasCtrl.criarAuxiliar);
// Controle → Auxiliares → Profissões — área administrativa
router.get('/controle/auxiliares/profissoes',        autenticar, apenasAdmin, pessoasCtrl.listarProfissoes);
router.get('/controle/auxiliares/profissoes/:id/pessoas', autenticar, apenasAdmin, pessoasCtrl.listarPessoasPorProfissao);
router.post('/controle/auxiliares/profissoes',       autenticar, apenasAdmin, pessoasCtrl.criarProfissao);
router.put('/controle/auxiliares/profissoes/:id',    autenticar, apenasAdmin, pessoasCtrl.atualizarProfissao);
router.delete('/controle/auxiliares/profissoes/:id', autenticar, apenasAdmin, pessoasCtrl.excluirProfissao);
router.get('/pessoas/fisicas',            autenticar, verificarPermissao('pessoas','visualizar'), pessoasCtrl.listarFisicas);
// IMPORTANTE: /exportar e /cpf/:cpf devem ficar ANTES de /:id para o Express não capturar a palavra como id
// Exportar para Excel: permissão PRÓPRIA (módulo pessoas, sub-módulo exportar, ação visualizar); quem só visualiza a lista não exporta
router.get('/pessoas/fisicas/exportar',   autenticar, verificarPermissao('pessoas','exportar','visualizar'), pessoasCtrl.exportarFisicas);
router.get('/pessoas/fisicas/cpf/:cpf',   autenticar, verificarPermissao('pessoas','visualizar'), pessoasCtrl.buscarPorCPF);
// Unifica cadastros duplicados de pessoa física (rota estática ANTES de :id) — SOMENTE admin e superadmin
router.post('/pessoas/fisicas/unificar',  autenticar, apenasAdmin,                                 pessoasCtrl.unificarFisicas);
router.get('/pessoas/fisicas/:id',        autenticar, verificarPermissao('pessoas','visualizar'), pessoasCtrl.buscarFisica);
router.post('/pessoas/fisicas',           autenticar, verificarPermissao('pessoas','cadastrar'),  pessoasCtrl.criarFisica);
router.put('/pessoas/fisicas/:id',        autenticar, verificarPermissao('pessoas','alterar'),    pessoasCtrl.atualizarFisica);
router.delete('/pessoas/fisicas/:id',     autenticar, verificarPermissao('pessoas','excluir'),    pessoasCtrl.excluirFisica);
router.post('/pessoas/fisicas/:id/historico', autenticar, verificarPermissao('pessoas','alterar'), pessoasCtrl.adicionarHistoricoFisica);
// Anotações de atendimento (jurídica adicionar; editar/excluir por id da anotação — regra de dono+hoje/admin no controller)
router.post('/pessoas/juridicas/:id/historico', autenticar, verificarPermissao('pessoas','alterar'), pessoasCtrl.adicionarHistoricoJuridica);
router.put('/pessoas/historico/:histId',    autenticar, verificarPermissao('pessoas','alterar'), pessoasCtrl.editarHistorico);
router.delete('/pessoas/historico/:histId', autenticar, verificarPermissao('pessoas','alterar'), pessoasCtrl.excluirHistorico);
router.get('/pessoas/juridicas',          autenticar, verificarPermissao('pessoas','visualizar'), pessoasCtrl.listarJuridicas);
router.get('/pessoas/juridicas/exportar', autenticar, verificarPermissao('pessoas','exportar','visualizar'), pessoasCtrl.exportarJuridicas);
// Busca 1 empresa com telefones/e-mails (edição) — DEPOIS de /exportar para não capturar a palavra como id
router.get('/pessoas/juridicas/:id',      autenticar, verificarPermissao('pessoas','visualizar'), pessoasCtrl.buscarJuridica);
router.post('/pessoas/juridicas',         autenticar, verificarPermissao('pessoas','cadastrar'),  pessoasCtrl.criarJuridica);
// Unifica cadastros duplicados de empresa (rota estática ANTES de /:id) — SOMENTE admin e superadmin
router.post('/pessoas/juridicas/unificar',autenticar, apenasAdmin,                                 pessoasCtrl.unificarJuridicas);
router.put('/pessoas/juridicas/:id',      autenticar, verificarPermissao('pessoas','alterar'),    pessoasCtrl.atualizarJuridica);
router.delete('/pessoas/juridicas/:id',   autenticar, verificarPermissao('pessoas','excluir'),    pessoasCtrl.excluirJuridica);
// Lista os processos de uma pessoa (:tipo = 'fisicas' | 'juridicas') — ao clicar na "Qtde Proc"
router.get('/pessoas/:tipo/:id/processos', autenticar, verificarPermissao('pessoas','visualizar'), pessoasCtrl.processosDaPessoa);

// ---- PROCESSOS E PASTAS ----
// ATENÇÃO: rotas estáticas (sugerir-pasta, auxiliares, pastas) ANTES de /:id
router.get('/processos/buscar',                     autenticar, processosCtrl.buscarProcessosPorNumero);
router.get('/processos/apenso-por-numero',          autenticar, verificarPermissao('processos','cadastrar'), processosCtrl.apensoPorNumero);
router.get('/processos/:id/basico',                 autenticar, processosCtrl.buscarProcessoPorId);
// Relatório: processos parados (risco de prescrição) — estática ANTES de /:id
router.get('/processos/parados',                    autenticar, verificarPermissao('relatorios','visualizar'), processosCtrl.listarProcessosParados);
router.get('/processos/sugerir-pasta',              autenticar, processosCtrl.sugerirNumeroPasta);
router.get('/processos/pastas/checar',              autenticar, processosCtrl.checarPasta);
router.get('/processos/auxiliares',                 autenticar, processosCtrl.buscarAuxiliares);
// Auxiliares — CRUD completo, permissão por ação (não mais só admin)
router.post('/processos/auxiliares/foruns',          autenticar, verificarPermissao('processos','cadastrar'), processosCtrl.criarForum);
router.put('/processos/auxiliares/foruns/:id',       autenticar, verificarPermissao('processos','alterar'),   processosCtrl.atualizarForum);
router.delete('/processos/auxiliares/foruns/:id',    autenticar, verificarPermissao('processos','excluir'),    processosCtrl.excluirForum);
router.post('/processos/auxiliares/varas',           autenticar, verificarPermissao('processos','cadastrar'), processosCtrl.criarVara);
router.put('/processos/auxiliares/varas/:id',        autenticar, verificarPermissao('processos','alterar'),   processosCtrl.atualizarVara);
router.delete('/processos/auxiliares/varas/:id',     autenticar, verificarPermissao('processos','excluir'),    processosCtrl.excluirVara);
// Detalhe (telefone, e-mail, endereço) de UMA vara — qualquer usuário logado, igual aos demais auxiliares
router.get('/processos/auxiliares/varas/:id/detalhes', autenticar, processosCtrl.detalheVara);
router.post('/processos/auxiliares/tipos',           autenticar, verificarPermissao('processos','cadastrar'), processosCtrl.criarTipo);
router.put('/processos/auxiliares/tipos/:id',        autenticar, verificarPermissao('processos','alterar'),   processosCtrl.atualizarTipo);
router.delete('/processos/auxiliares/tipos/:id',     autenticar, verificarPermissao('processos','excluir'),    processosCtrl.excluirTipo);
router.post('/processos/auxiliares/status',          autenticar, verificarPermissao('processos','cadastrar'), processosCtrl.criarStatusProc);
router.put('/processos/auxiliares/status/:id',       autenticar, verificarPermissao('processos','alterar'),   processosCtrl.atualizarStatusProc);
router.delete('/processos/auxiliares/status/:id',    autenticar, verificarPermissao('processos','excluir'),    processosCtrl.excluirStatusProc);
router.post('/processos/auxiliares/instancias',      autenticar, verificarPermissao('processos','cadastrar'), processosCtrl.criarInstancia);
router.put('/processos/auxiliares/instancias/:id',   autenticar, verificarPermissao('processos','alterar'),   processosCtrl.atualizarInstancia);
router.delete('/processos/auxiliares/instancias/:id',autenticar, verificarPermissao('processos','excluir'),    processosCtrl.excluirInstancia);
router.post('/processos/auxiliares/assuntos',        autenticar, verificarPermissao('processos','assuntos','cadastrar'), processosCtrl.criarAssuntoProc);
router.put('/processos/auxiliares/assuntos/:id',     autenticar, verificarPermissao('processos','assuntos','alterar'),   processosCtrl.atualizarAssuntoProc);
router.delete('/processos/auxiliares/assuntos/:id',  autenticar, verificarPermissao('processos','assuntos','excluir'),    processosCtrl.excluirAssuntoProc);
router.get('/processos/pastas',                     autenticar, verificarPermissao('processos','visualizar'), processosCtrl.listarPastas);
router.put('/processos/pastas/:id/renumerar',       autenticar, verificarPermissao('pastas','alterar'),      processosCtrl.renumerarPasta);
router.get('/processos/pastas/:id',                 autenticar, verificarPermissao('processos','visualizar'), processosCtrl.buscarPasta);
router.post('/processos',                           autenticar, verificarPermissao('processos','cadastrar'),  processosCtrl.criarProcesso);
router.put('/processos/:id',                        autenticar, verificarPermissao('processos','alterar'),    processosCtrl.atualizarProcesso);
router.delete('/processos/:id',                     autenticar, verificarPermissao('processos','excluir'),    processosCtrl.excluirProcesso);
router.get('/processos/:id/historico',              autenticar, verificarPermissao('processos','visualizar'), processosCtrl.historicoProcesso);

// ---- PRAZOS ----
router.get('/prazos/tipos',       autenticar, prazosCtrl.buscarTipos);
// Cadastro de novo tipo/subtipo direto na tela (botão "…") — rotas estáticas ANTES de /prazos/:id
router.post('/prazos/tipos',      autenticar, verificarPermissao('prazos','cadastrar'), prazosCtrl.criarTipo);
router.put('/prazos/tipos/:id',       autenticar, verificarPermissao('prazos','alterar'), prazosCtrl.editarTipo);
router.delete('/prazos/tipos/:id',    autenticar, verificarPermissao('prazos','excluir'), prazosCtrl.excluirTipo);
router.post('/prazos/subtipos',   autenticar, verificarPermissao('prazos','cadastrar'), prazosCtrl.criarSubtipo);
router.put('/prazos/subtipos/:id',    autenticar, verificarPermissao('prazos','alterar'), prazosCtrl.editarSubtipo);
router.delete('/prazos/subtipos/:id', autenticar, verificarPermissao('prazos','excluir'), prazosCtrl.excluirSubtipo);
router.get('/prazos/calcular',      autenticar, prazosCtrl.calcularDataFinal);
router.get('/prazos/calcular-dias', autenticar, prazosCtrl.calcularDias);
router.get('/prazos/hoje',        autenticar, prazosCtrl.vencemHoje);
// Prazos que a própria pessoa está fazendo (aviso ao sair) — ANTES de /prazos/:id
router.get('/prazos/meus-fazendo', autenticar, verificarPermissao('prazos','visualizar'), prazosCtrl.meusFazendo);
// Lista de usuários para o filtro "Responsável" — só quem pode ver prazos de todos (admin passa automático)
router.get('/prazos/usuarios',    autenticar, verificarPermissao('prazos','ver_todos','visualizar'), prazosCtrl.listarUsuariosFiltro);
router.get('/prazos',             autenticar, verificarPermissao('prazos','visualizar'), prazosCtrl.listar);
router.post('/prazos',            autenticar, verificarPermissao('prazos','cadastrar'),  prazosCtrl.criar);
router.put('/prazos/:id/status',          autenticar, verificarPermissao('prazos','visualizar'), prazosCtrl.mudarStatus);
router.put('/prazos/:id/fazendo',         autenticar, verificarPermissao('prazos','visualizar'), prazosCtrl.marcarFazendo);
router.put('/prazos/:id/liberar-fazendo', autenticar, verificarPermissao('prazos','visualizar'), prazosCtrl.liberarFazendo);
// ATENÇÃO: rota estática /historico ANTES de /:id para o Express não capturar "historico" como id
router.get('/prazos/:id/historico',       autenticar, verificarPermissao('prazos','historico'), prazosCtrl.buscarHistorico);
router.put('/prazos/:id',                 autenticar, verificarPermissao('prazos','alterar'), prazosCtrl.editar);
router.delete('/prazos/:id',              autenticar, verificarPermissao('prazos','excluir'), prazosCtrl.excluir);

// ---- VIGILÂNCIA DO PROCESSO (lembrete sem data; trava arquivar/excluir e avisa de possível recurso) ----
// Rotas estáticas ("/tipos") ANTES de "/:id".
router.get('/vigilancias/tipos',        autenticar, vigilanciasCtrl.listarTipos);
router.post('/vigilancias/tipos',       autenticar, verificarPermissao('vigilancias','tipos','cadastrar'), vigilanciasCtrl.criarTipo);
router.put('/vigilancias/tipos/:id',    autenticar, verificarPermissao('vigilancias','tipos','alterar'), vigilanciasCtrl.editarTipo);
router.delete('/vigilancias/tipos/:id', autenticar, verificarPermissao('vigilancias','tipos','excluir'), vigilanciasCtrl.excluirTipo);
router.get('/vigilancias',              autenticar, verificarPermissao('vigilancias','visualizar'), vigilanciasCtrl.listar);
router.post('/vigilancias',             autenticar, verificarPermissao('vigilancias','cadastrar'), vigilanciasCtrl.criar);
router.put('/vigilancias/:id',          autenticar, verificarPermissao('vigilancias','alterar'), vigilanciasCtrl.editar);
router.put('/vigilancias/:id/encerrar', autenticar, verificarPermissao('vigilancias','alterar'), vigilanciasCtrl.encerrar);

// ---- NOTIFICAÇÕES ----
router.get('/notificacoes/contagem',     autenticar, notificacoesCtrl.contagem);
router.get('/notificacoes/todas',        autenticar, notificacoesCtrl.listarTodas);
router.get('/notificacoes',              autenticar, notificacoesCtrl.listar);
router.put('/notificacoes/marcar-lidas', autenticar, notificacoesCtrl.marcarLidas);

// Avisos aos clientes (Perícia, Audiência e Parabéns): tela de conferência antes de enviar.
// A permissão é por módulo (avisos > pericia | audiencia | parabens) e é conferida dentro do controller (avisos/permissoes.js).
router.get('/avisos',                  autenticar, avisosCtrl.listar);
router.get('/avisos/contagem',         autenticar, avisosCtrl.contagem);
router.get('/avisos/historico',        autenticar, avisosCtrl.historico);
router.post('/avisos/atualizar',       autenticar, avisosCtrl.atualizar);
router.post('/avisos/dar-baixa',       autenticar, avisosCtrl.darBaixa);
router.put('/avisos/:id',              autenticar, comIdNumerico(avisosCtrl.editar, 'Aviso não encontrado'));
router.post('/avisos/:id/enviar',      autenticar, comIdNumerico(avisosCtrl.enviar, 'Aviso não encontrado'));
router.post('/avisos/:id/descartar',   autenticar, comIdNumerico(avisosCtrl.descartar, 'Aviso não encontrado'));

// ---- TAREFAS ----
router.get('/tarefas',             autenticar, verificarPermissao('tarefas','visualizar'), tarefasCtrl.listar);
router.post('/tarefas',            autenticar, verificarPermissao('tarefas','cadastrar'),  tarefasCtrl.criar);
router.put('/tarefas/:id',         autenticar, verificarPermissao('tarefas','alterar'),    tarefasCtrl.atualizar);
router.put('/tarefas/:id/concluir',autenticar, verificarPermissao('tarefas','visualizar'), tarefasCtrl.concluir);
router.put('/tarefas/:id/reabrir', autenticar, verificarPermissao('tarefas','visualizar'), tarefasCtrl.reabrir);
router.delete('/tarefas/:id',      autenticar, verificarPermissao('tarefas','excluir'),    tarefasCtrl.excluir);
router.get('/tarefas/:id/historico', autenticar, verificarPermissao('tarefas','historico'), tarefasCtrl.buscarHistorico);

// ---- AUDIÊNCIAS ----
router.get('/audiencias/advogados',          autenticar, audienciasCtrl.listarAdvogados);
// Partes do processo — rota estática ANTES de /:id para não conflitar
router.get('/audiencias/partes-processo',    autenticar, audienciasCtrl.buscarPartesProcesso);
// Tipos de audiência (rotas estáticas ANTES de /:id)
router.get('/audiencias/tipos',              autenticar, audienciasCtrl.buscarTipos);
router.post('/audiencias/tipos',             autenticar, verificarPermissao('audiencias','tipos','cadastrar'), audienciasCtrl.criarTipo);
router.put('/audiencias/tipos/:id',          autenticar, verificarPermissao('audiencias','tipos','alterar'),   audienciasCtrl.atualizarTipo);
router.delete('/audiencias/tipos/:id',       autenticar, verificarPermissao('audiencias','tipos','excluir'),   audienciasCtrl.excluirTipo);
// Freelancers
router.get('/audiencias/freelas',            autenticar, audienciasCtrl.listarFreelas);
router.post('/audiencias/freelas',           autenticar, verificarPermissao('audiencias','cadastrar'), audienciasCtrl.criarFreela);
router.put('/audiencias/freelas/:id',        autenticar, verificarPermissao('audiencias','alterar'),   audienciasCtrl.atualizarFreela);
router.delete('/audiencias/freelas/:id',     autenticar, verificarPermissao('audiencias','excluir'),   audienciasCtrl.excluirFreela);
// Audiências
router.get('/audiencias',                    autenticar, verificarPermissao('audiencias','visualizar'), audienciasCtrl.listar);
router.get('/audiencias/:id',                autenticar, verificarPermissao('audiencias','visualizar'), audienciasCtrl.buscar);
router.get('/audiencias/:id/historico',      autenticar, verificarPermissao('audiencias','visualizar'), audienciasCtrl.buscarHistorico);
router.get('/audiencias/:id/detalhes-ata',   autenticar, verificarPermissao('audiencias','visualizar'), audienciasCtrl.buscarDetalhesAta);
router.post('/audiencias',                   autenticar, verificarPermissao('audiencias','cadastrar'),  audienciasCtrl.criar);
router.put('/audiencias/:id',                autenticar, verificarPermissao('audiencias','alterar'),    audienciasCtrl.atualizar);
router.delete('/audiencias/:id',             autenticar, verificarPermissao('audiencias','excluir'),    audienciasCtrl.excluir);
router.put('/audiencias/:id/cancelar',       autenticar, verificarPermissao('audiencias','alterar'),    audienciasCtrl.cancelar);
router.put('/audiencias/:id/remarcar',       autenticar, verificarPermissao('audiencias','alterar'),    audienciasCtrl.remarcar);
router.post('/audiencias/:id/ata',              autenticar, verificarPermissao('audiencias','ata','visualizar'), audienciasCtrl.registrarAta);
router.put('/audiencias/:id/ata',               autenticar, verificarPermissao('audiencias','ata','visualizar'), audienciasCtrl.editarAta);
router.put('/audiencias/:id/ata-impressa',      autenticar, verificarPermissao('audiencias','ata','visualizar'), audienciasCtrl.marcarAtaImpressa);
// Reverter status (Realizada -> Agendada): SOMENTE admin. Apaga a ata; exige motivo.
router.put('/audiencias/:id/reverter',          autenticar, apenasAdmin, audienciasCtrl.reverterStatus);
// Testemunhas — CRUD individual
router.post('/audiencias/:id/testemunhas',             autenticar, verificarPermissao('audiencias','alterar'), audienciasCtrl.adicionarTestemunha);
router.put('/audiencias/:id/testemunhas/:testId',      autenticar, verificarPermissao('audiencias','alterar'), audienciasCtrl.editarTestemunha);
router.delete('/audiencias/:id/testemunhas/:testId',   autenticar, verificarPermissao('audiencias','alterar'), audienciasCtrl.excluirTestemunha);

// ---- FINANCEIRO ----
// Conta corrente (por processo)
router.get('/financeiro/processo/:processoId',             autenticar, verificarPermissao('financeiro','visualizar'), financeiroCtrl.buscarContaCorrente);
router.post('/financeiro/processo/:processoId/lancamento', autenticar, verificarPermissao('financeiro','cadastrar'),  financeiroCtrl.lancar);
router.put('/financeiro/lancamento/:id',                   autenticar, verificarPermissao('financeiro','alterar'),    financeiroCtrl.editarLancamento);
router.get('/financeiro/lancamento/:id/historico',         autenticar, verificarPermissao('financeiro','visualizar'), financeiroCtrl.buscarHistoricoLancamento);
router.delete('/financeiro/lancamento/:id',                autenticar, verificarPermissao('financeiro','excluir'),    financeiroCtrl.excluirLancamento);
// Acordo + parcelas (previa ANTES de /acordo/:id para não casar :id='previa')
router.get('/financeiro/processo/:processoId/beneficiarios', autenticar, verificarPermissao('financeiro','visualizar'), financeiroCtrl.listarBeneficiariosProcesso);
router.get('/financeiro/beneficiario/contas', autenticar, verificarPermissao('financeiro','visualizar'), financeiroCtrl.listarContasBeneficiario);
router.post('/financeiro/beneficiario/:tipo/:id/conta', autenticar, verificarPermissao('financeiro','alterar'), verificarPermissao('pessoas','alterar'), financeiroCtrl.criarContaBeneficiario);
router.get('/financeiro/contas-escritorio', autenticar, verificarPermissao('financeiro','visualizar'), financeiroCtrl.listarContasEscritorio);
router.post('/financeiro/contas-escritorio', autenticar, apenasAdmin, financeiroCtrl.salvarContaEscritorio);
router.put('/financeiro/contas-escritorio/:id', autenticar, apenasAdmin, financeiroCtrl.salvarContaEscritorio);
router.delete('/financeiro/contas-escritorio/:id', autenticar, apenasAdmin, financeiroCtrl.desativarContaEscritorio);
router.get('/financeiro/processo/:processoId/acordos',     autenticar, verificarPermissao('financeiro','visualizar'), financeiroCtrl.listarAcordos);
router.post('/financeiro/acordo/previa',                   autenticar, verificarPermissao('financeiro','cadastrar'),  financeiroCtrl.gerarPreviaParcelas);
router.post('/financeiro/processo/:processoId/acordo',     autenticar, verificarPermissao('financeiro','cadastrar'),  financeiroCtrl.criarAcordo);
router.get('/financeiro/acordo/:id',                       autenticar, verificarPermissao('financeiro','visualizar'), financeiroCtrl.buscarAcordo);
router.put('/financeiro/acordo/:id',                       autenticar, verificarPermissao('financeiro','alterar'),    financeiroCtrl.atualizarAcordo);
router.delete('/financeiro/acordo/:id',                    autenticar, verificarPermissao('financeiro','excluir'),    financeiroCtrl.excluirAcordo);
router.put('/financeiro/acordo/:id/cancelar',              autenticar, verificarPermissao('financeiro','alterar'),    financeiroCtrl.cancelarAcordo);
// Baixa (recebimento de parcela)
router.put('/financeiro/parcela/:id/pagar',                autenticar, verificarPermissao('financeiro','alterar'),    financeiroCtrl.pagarParcela);
router.put('/financeiro/acordo/:id/quitar-tudo',           autenticar, verificarPermissao('financeiro','alterar'), verificarPermissao('financeiro','repasses','alterar'), financeiroCtrl.quitarAcordo);
router.put('/financeiro/parcela/:id/desfazer',             autenticar, verificarPermissao('financeiro','alterar'),    financeiroCtrl.desfazerPagamento);
// Multa por atraso da parcela (lançar/editar/remover/receber/desfazer + repasse dela)
router.post('/financeiro/parcela/:id/multa',               autenticar, verificarPermissao('financeiro','cadastrar'),  financeiroCtrl.lancarMulta);
router.put('/financeiro/parcela/:id/multa',                autenticar, verificarPermissao('financeiro','alterar'),    financeiroCtrl.editarMulta);
router.delete('/financeiro/parcela/:id/multa',             autenticar, verificarPermissao('financeiro','excluir'),    financeiroCtrl.removerMulta);
router.put('/financeiro/parcela/:id/multa/receber',        autenticar, verificarPermissao('financeiro','alterar'),    financeiroCtrl.receberMulta);
router.put('/financeiro/parcela/:id/multa/desfazer',       autenticar, verificarPermissao('financeiro','alterar'),    financeiroCtrl.desfazerMulta);
// REPASSES têm permissão própria (financeiro > sub-item "repasses", ação alterar): quem só repassa não precisa editar nem cadastrar.
router.put('/financeiro/parcela/:id/multa/repasse',            autenticar, verificarPermissao('financeiro','repasses','alterar'), financeiroCtrl.registrarRepasseMulta);
router.put('/financeiro/parcela/:id/multa/repasse/desfazer',   autenticar, verificarPermissao('financeiro','repasses','alterar'), financeiroCtrl.desfazerRepasseMulta);
// Repasses ao cliente/parceiro (2º tempo) + worklist global de repasses pendentes
router.get('/financeiro/repasses-pendentes',               autenticar, verificarPermissao('financeiro','visualizar'), financeiroCtrl.listarRepassesPendentes);
router.get('/financeiro/repasses-concluidos',              autenticar, verificarPermissao('financeiro','visualizar'), financeiroCtrl.listarRepassesConcluidos);
// Consulta / relatório do financeiro (busca por múltiplos filtros + exportação Excel)
router.get('/financeiro/consulta',                         autenticar, verificarPermissao('financeiro','visualizar'), financeiroCtrl.consultarFinanceiro);
router.get('/financeiro/consulta/exportar',                autenticar, verificarPermissao('financeiro','visualizar'), financeiroCtrl.exportarConsultaFinanceiro);
router.put('/financeiro/parcela/:id/repasse',              autenticar, verificarPermissao('financeiro','repasses','alterar'), financeiroCtrl.registrarRepasse);
router.put('/financeiro/parcela/:id/repasse/desfazer',     autenticar, verificarPermissao('financeiro','repasses','alterar'), financeiroCtrl.desfazerRepasse);
// Atividade (quem fez o quê e quando): consulta única do Financeiro e histórico de um acordo — permissão financeiro/historico
router.get('/financeiro/atividade',                        autenticar, verificarPermissao('financeiro','historico'),  financeiroAtividadeCtrl.atividade);
router.get('/financeiro/acordo/:id/historico',             autenticar, verificarPermissao('financeiro','historico'),  financeiroAtividadeCtrl.atividadeDoAcordo);
router.get('/financeiro/parcela/:id/historico',            autenticar, verificarPermissao('financeiro','visualizar'), financeiroCtrl.buscarHistoricoParcela);

// Nota Fiscal (NFS-e) — a feature só aparece/funciona se o escritório tiver ativado em Configurações.
// "situacao-ativa" é só leitura (booleano), sem exigir a permissão do módulo (mesma lógica de
// /processos/auxiliares) — é o próprio menu do Financeiro que decide, com ela, se mostra "Gerar nota fiscal".
router.get('/financeiro/notas-fiscais/situacao-ativa',     autenticar, notaFiscalCtrl.situacao);
router.get('/financeiro/notas-fiscais/exportar',           autenticar, verificarPermissao('notas_fiscais','visualizar'), notaFiscalCtrl.exportarExcel);
router.get('/financeiro/notas-fiscais',                    autenticar, verificarPermissao('notas_fiscais','visualizar'), notaFiscalCtrl.listar);
router.post('/financeiro/notas-fiscais',                   autenticar, verificarPermissao('notas_fiscais','cadastrar'), notaFiscalCtrl.emitir);
router.get('/financeiro/notas-fiscais/:id/xml',            autenticar, verificarPermissao('notas_fiscais','visualizar'), notaFiscalCtrl.baixarXml);
router.get('/financeiro/notas-fiscais/:id/pdf',            autenticar, verificarPermissao('notas_fiscais','visualizar'), notaFiscalCtrl.baixarPdf);
router.post('/financeiro/notas-fiscais/:id/tentar-novamente', autenticar, verificarPermissao('notas_fiscais','cadastrar'), notaFiscalCtrl.tentarNovamente);
router.post('/financeiro/notas-fiscais/:id/cancelar',       autenticar, verificarPermissao('notas_fiscais','alterar'),   notaFiscalCtrl.cancelar);
router.delete('/financeiro/notas-fiscais/:id',              autenticar, verificarPermissao('notas_fiscais','excluir'),   notaFiscalCtrl.excluirComErro);

// Formas de pagamento — cadastro no menu Controle (admin); a lista também alimenta o select do recebimento.
// Escrever (criar/editar/excluir) é só admin — mesma trava da tela, não a permissão comum do Financeiro.
router.get('/financeiro/formas-pagamento',        autenticar, verificarPermissao('financeiro','visualizar'), formaPagamentoCtrl.listar);
router.post('/financeiro/formas-pagamento',       autenticar, apenasAdmin, formaPagamentoCtrl.criar);
router.put('/financeiro/formas-pagamento/:id',    autenticar, apenasAdmin, formaPagamentoCtrl.atualizar);
router.delete('/financeiro/formas-pagamento/:id', autenticar, apenasAdmin, formaPagamentoCtrl.excluir);

router.get('/financeiro/instituicoes-financeiras',        autenticar, verificarPermissao('financeiro','visualizar'), instituicaoFinanceiraCtrl.listar);
router.post('/financeiro/instituicoes-financeiras',       autenticar, apenasAdmin, instituicaoFinanceiraCtrl.criar);
router.put('/financeiro/instituicoes-financeiras/:id',    autenticar, apenasAdmin, instituicaoFinanceiraCtrl.atualizar);
router.delete('/financeiro/instituicoes-financeiras/:id', autenticar, apenasAdmin, instituicaoFinanceiraCtrl.excluir);

// ---- ANDAMENTO PROCESSUAL ----
// Usa sub-módulo 'andamentos' — permissão granular independente do módulo 'processos'
router.get('/andamento/:processoId',    autenticar, verificarPermissao('processos','andamentos','visualizar'), andamentoCtrl.listar);
// Sincroniza com o DataJud ao abrir a tela (trava de 1x/dia no backend). Só precisa de 'visualizar'.
router.post('/andamento/:processoId/sincronizar', autenticar, verificarPermissao('processos','andamentos','visualizar'), andamentoCtrl.sincronizar);
router.post('/andamento/:processoId',   autenticar, verificarPermissao('processos','andamentos','cadastrar'),  andamentoCtrl.criar);
router.put('/andamento/:id',            autenticar, verificarPermissao('processos','andamentos','alterar'),    andamentoCtrl.editar);
router.delete('/andamento/:id',         autenticar, verificarPermissao('processos','andamentos','excluir'),    andamentoCtrl.excluir);
// Aviso diário de andamentos do DataJud: configuração (só administrador) e a tela "Novidades dos processos" (para onde o sino leva)
router.get('/andamentos/novidades',     autenticar, verificarPermissao('processos','visualizar'), andamentosNovidadesCtrl.novidades);
router.get('/configuracoes/datajud-avisos', autenticar, apenasAdmin, andamentosAvisosCtrl.buscar);
router.put('/configuracoes/datajud-avisos', autenticar, apenasAdmin, andamentosAvisosCtrl.salvar);

// ---- DOCUMENTOS ----
// Catálogo de variáveis disponíveis nos modelos (referência ao montar o .docx)
router.get('/documentos/variaveis',            autenticar, documentosCtrl.catalogoVariaveis);
// Catálogo das variáveis POR PESSOA (modelos "Documento de partes")
router.get('/documentos/variaveis-partes',     autenticar, documentosCtrl.catalogoVariaveisPartes);
// Opções de "destino" do modelo (tipos de audiência/perícia, subtipos de prazo, modalidades)
router.get('/documentos/destinos-opcoes',      autenticar, verificarPermissao('documentos','modelos','visualizar'), documentosCtrl.destinosOpcoes);
// Geração de documentos (permissão 'documentos/cadastrar')
router.get('/documentos/modelos-gerar',        autenticar, verificarPermissao('documentos','cadastrar'), documentosCtrl.modelosParaGerar);
router.post('/documentos/gerar',               autenticar, verificarPermissao('documentos','cadastrar'), documentosCtrl.gerar);
router.get('/documentos/destinatario-sugerido',autenticar, verificarPermissao('documentos','cadastrar'), documentosCtrl.destinatarioSugerido);
router.post('/documentos/gerar-e-enviar',      autenticar, verificarPermissao('documentos','cadastrar'), documentosCtrl.gerarEEnviarEmail);
// Geração de "Documento de partes" (vários autores × réus; sem âncora de registro)
router.post('/documentos/gerar-multipessoas',  autenticar, verificarPermissao('documentos','cadastrar'), documentosCtrl.gerarMultipessoas);
// Geração em LOTE (audiências/perícias): preparar (agrupa por tipo + modelos) e gerar (ZIP)
router.post('/documentos/lote/preparar',       autenticar, verificarPermissao('documentos','cadastrar'), documentosCtrl.prepararLote);
router.post('/documentos/lote/gerar',          autenticar, verificarPermissao('documentos','cadastrar'), documentosCtrl.gerarLote);
// Histórico de documentos gerados (permissão 'documentos/historico')
router.get('/documentos/historico',            autenticar, verificarPermissao('documentos','historico'), documentosCtrl.historicoDocumentos);
// Modelos (gestão) — submódulo de permissão 'documentos/modelos'
router.get('/documentos/modelos',              autenticar, verificarPermissao('documentos','modelos','visualizar'), documentosCtrl.listarModelos);
router.get('/documentos/modelos/:id',          autenticar, verificarPermissao('documentos','modelos','visualizar'), documentosCtrl.buscarModelo);
router.get('/documentos/modelos/:id/arquivo',  autenticar, verificarPermissao('documentos','modelos','visualizar'), documentosCtrl.baixarModelo);
router.post('/documentos/modelos',             autenticar, verificarPermissao('documentos','modelos','cadastrar'), documentosCtrl.uploadModelo, documentosCtrl.criarModelo);
router.put('/documentos/modelos/:id',          autenticar, verificarPermissao('documentos','modelos','alterar'),   documentosCtrl.uploadModelo, documentosCtrl.atualizarModelo);
router.put('/documentos/modelos/:id/desativar',autenticar, verificarPermissao('documentos','modelos','excluir'),   documentosCtrl.desativarModelo);
router.put('/documentos/modelos/:id/reativar', autenticar, verificarPermissao('documentos','modelos','alterar'),   documentosCtrl.reativarModelo);
// Exclusão DEFINITIVA do modelo (apaga do banco + arquivo do S3) — mesma permissão do "Desativar"
router.delete('/documentos/modelos/:id',       autenticar, verificarPermissao('documentos','modelos','excluir'),   documentosCtrl.excluirModelo);

// ---- PERÍCIAS ----
router.get('/pericias/tipos',             autenticar, periciasCtrl.tipos);
// CRUD de tipos de perícia (botão "..." no modal) — submódulo de permissão 'pericias/tipos'
router.post('/pericias/tipos',            autenticar, verificarPermissao('pericias','tipos','cadastrar'), periciasCtrl.criarTipo);
router.put('/pericias/tipos/:id',         autenticar, verificarPermissao('pericias','tipos','alterar'),   periciasCtrl.atualizarTipo);
router.delete('/pericias/tipos/:id',      autenticar, verificarPermissao('pericias','tipos','excluir'),   periciasCtrl.excluirTipo);
router.get('/pericias/relatorio-peritos', autenticar, verificarPermissao('relatorios','visualizar'), periciasCtrl.relatorioPeritos);
router.get('/pericias/reus-processo',     autenticar, verificarPermissao('pericias','visualizar'), periciasCtrl.reusDoProcesso);
router.get('/pericias/peritos-processo',  autenticar, verificarPermissao('pericias','visualizar'), periciasCtrl.peritosDoProcesso);
router.get('/pericias/busca-peritos',     autenticar, verificarPermissao('pericias','visualizar'), periciasCtrl.buscarPeritosParaAta);
router.get('/pericias/perito-endereco/:id', autenticar, verificarPermissao('pericias','visualizar'), periciasCtrl.enderecoDoPerito);
router.get('/pericias',                   autenticar, verificarPermissao('pericias','visualizar'), periciasCtrl.listar);
router.get('/pericias/:id',               autenticar, verificarPermissao('pericias','visualizar'), periciasCtrl.buscar);
router.get('/pericias/:id/historico',     autenticar, verificarPermissao('pericias','visualizar'), periciasCtrl.buscarHistorico);
router.post('/pericias',                  autenticar, verificarPermissao('pericias','cadastrar'),  periciasCtrl.criar);
router.put('/pericias/:id',               autenticar, verificarPermissao('pericias','alterar'),    periciasCtrl.atualizar);
router.put('/pericias/:id/realizada',     autenticar, verificarPermissao('pericias','alterar'),    periciasCtrl.marcarRealizada);
router.put('/pericias/:id/cancelar',      autenticar, verificarPermissao('pericias','alterar'),    periciasCtrl.cancelar);
router.put('/pericias/:id/remarcar',      autenticar, verificarPermissao('pericias','alterar'),    periciasCtrl.remarcar);
router.put('/pericias/:id/marcar-remarcada', autenticar, verificarPermissao('pericias','alterar'), periciasCtrl.marcarRemarcada);
router.get('/pericias/:id/comunicado/previa', autenticar, verificarPermissao('pericias','alterar'), periciasCtrl.previaComunicado);
router.post('/pericias/:id/comunicado',   autenticar, verificarPermissao('pericias','alterar'), periciasCtrl.enviarComunicado);
router.delete('/pericias/:id',            autenticar, verificarPermissao('pericias','excluir'),     periciasCtrl.excluir);

// ---- PUBLICAÇÕES (fonte atual: AASP) ----
// Rotas estáticas antes das com :id.
router.get('/publicacoes/aasp/status',    autenticar, verificarPermissao('publicacoes','visualizar'), publicacoesCtrl.statusAasp);
router.get('/publicacoes/cnj/status',     autenticar, verificarPermissao('publicacoes','visualizar'), publicacoesCtrl.statusCnj);
router.post('/publicacoes/cnj/importar',  autenticar, verificarPermissao('publicacoes','cadastrar'),  publicacoesCtrl.importarCnj);
router.get('/publicacoes/usuarios',       autenticar, verificarPermissao('publicacoes','visualizar'), publicacoesCtrl.usuariosParaDirecionar);
router.get('/publicacoes/ia-status',      autenticar, verificarPermissao('publicacoes','visualizar'), publicacoesCtrl.iaStatus);
router.get('/publicacoes/destinatarios-email', autenticar, verificarPermissao('publicacoes','visualizar'), publicacoesCtrl.destinatariosEmail);
router.get('/publicacoes',                autenticar, verificarPermissao('publicacoes','visualizar'), publicacoesCtrl.listar);
router.get('/publicacoes/:id/historico',  autenticar, verificarPermissao('publicacoes','visualizar'), publicacoesCtrl.historico);
router.get('/publicacoes/:id/atribuicoes', autenticar, verificarPermissao('publicacoes','cadastrar'), publicacoesCtrl.atribuicoesPub);
router.post('/publicacoes/:id/marcar-lida', autenticar, verificarPermissao('publicacoes','visualizar'), publicacoesCtrl.marcarLida);
router.post('/publicacoes/:id/sugestoes-ia', autenticar, verificarPermissao('publicacoes','visualizar'), sugestoesIaLimiter, publicacoesCtrl.sugestoesIa);
router.get('/publicacoes/:id',            autenticar, verificarPermissao('publicacoes','visualizar'), publicacoesCtrl.obter);
router.post('/publicacoes/importar',      autenticar, verificarPermissao('publicacoes','cadastrar'),  publicacoesCtrl.importar);
// Atribuir: só BUSCADOR (permissão de baixar = publicacoes/cadastrar). O corpo traz a
// lista COMPLETA de quem fica com a publicação; o backend adiciona/remove a diferença.
router.put('/publicacoes/:id/atribuir',    autenticar, verificarPermissao('publicacoes','cadastrar'), publicacoesCtrl.atribuir);
// Tratar / enviar por e-mail: a rota exige "visualizar"; o controller restringe
// o alcance individual. `alterar` não abre publicação para não-buscador.
router.put('/publicacoes/:id/tratar',     autenticar, verificarPermissao('publicacoes','visualizar'), publicacoesCtrl.tratar);
router.post('/publicacoes/:id/enviar-email', autenticar, verificarPermissao('publicacoes','visualizar'), publicacoesCtrl.enviarEmailPublicacao);
router.post('/publicacoes/excluir-lote',  autenticar, verificarPermissao('publicacoes','excluir'),    publicacoesCtrl.excluirLote);
router.delete('/publicacoes/:id',         autenticar, verificarPermissao('publicacoes','excluir'),    publicacoesCtrl.excluir);

// ---- PENDÊNCIAS DE DOCUMENTOS ----
// Clientes (PF/PJ) que devem documentos, com o processo suspenso aguardando.
// Rotas estáticas ANTES das com :id. Quem tem "visualizar" vê as de todos.
router.get('/pendencias-documento/tipos',        autenticar, verificarPermissao('pendencias','visualizar'), pendenciasDocCtrl.listarTipos);
router.post('/pendencias-documento/tipos',       autenticar, verificarPermissao('pendencias','tipos','cadastrar'), pendenciasDocCtrl.criarTipo);
router.put('/pendencias-documento/tipos/:id',    autenticar, verificarPermissao('pendencias','tipos','alterar'),   pendenciasDocCtrl.atualizarTipo);
router.delete('/pendencias-documento/tipos/:id', autenticar, verificarPermissao('pendencias','tipos','excluir'),   pendenciasDocCtrl.excluirTipo);
router.get('/pendencias-documento/usuarios',     autenticar, verificarPermissao('pendencias','visualizar'), pendenciasDocCtrl.listarUsuarios);
router.get('/pendencias-documento/clientes',     autenticar, verificarPermissao('pendencias','cadastrar'),  pendenciasDocCtrl.buscarClientes);
router.get('/pendencias-documento',              autenticar, verificarPermissao('pendencias','visualizar'), pendenciasDocCtrl.listar);
router.get('/pendencias-documento/:id',          autenticar, verificarPermissao('pendencias','visualizar'), pendenciasDocCtrl.buscar);
router.post('/pendencias-documento',             autenticar, verificarPermissao('pendencias','cadastrar'),  pendenciasDocCtrl.criar);
router.put('/pendencias-documento/:id/cancelar', autenticar, verificarPermissao('pendencias','alterar'),    pendenciasDocCtrl.cancelar);
router.put('/pendencias-documento/:id/itens/:itemId', autenticar, verificarPermissao('pendencias','alterar'), pendenciasDocCtrl.marcarItem);
router.put('/pendencias-documento/:id',          autenticar, verificarPermissao('pendencias','alterar'),    pendenciasDocCtrl.atualizar);
router.delete('/pendencias-documento/:id',       autenticar, verificarPermissao('pendencias','excluir'),    pendenciasDocCtrl.excluir);

// ---- CONFIGURAÇÕES (somente admin) ----
router.get('/configuracoes/escritorio',           autenticar, apenasAdmin, configuracaoCtrl.buscarEscritorio);
router.put('/configuracoes/escritorio',           autenticar, apenasAdmin, configuracaoCtrl.atualizarEscritorio);
router.get('/configuracoes/modelos-email-perito', autenticar, configuracaoCtrl.listarModelosEmailPerito);
router.put('/configuracoes/modelos-email-perito', autenticar, apenasAdmin, configuracaoCtrl.salvarModelosEmailPerito);
// Liga/desliga da CAIXA ALTA no nome do autor/réu nos documentos (somente admin)
router.get('/configuracoes/documentos-maiusculas', autenticar, apenasAdmin, configuracaoCtrl.buscarDocumentosMaiusculas);
router.put('/configuracoes/documentos-maiusculas', autenticar, apenasAdmin, configuracaoCtrl.salvarDocumentosMaiusculas);
router.post('/configuracoes/logo',                autenticar, apenasAdmin, configuracaoCtrl.uploadLogo, configuracaoCtrl.salvarLogo);
router.delete('/configuracoes/logo',              autenticar, apenasAdmin, configuracaoCtrl.removerLogo);
router.put('/configuracoes/setup-concluido',      autenticar, apenasAdmin, configuracaoCtrl.marcarSetupConcluido);
router.get('/configuracoes/feriados',             autenticar, configuracaoCtrl.listarFeriados);
router.post('/configuracoes/feriados',            autenticar, apenasAdmin, configuracaoCtrl.criarFeriado);
router.delete('/configuracoes/feriados/:id',      autenticar, apenasAdmin, configuracaoCtrl.excluirFeriado);
router.get('/configuracoes/usuarios',             autenticar, apenasAdmin, configuracaoCtrl.listarUsuarios);
router.post('/configuracoes/usuarios',            autenticar, apenasAdmin, configuracaoCtrl.criarUsuario);
router.put('/configuracoes/usuarios/:id',         autenticar, apenasAdmin, comIdNumerico(configuracaoCtrl.atualizarUsuario, 'Usuário não encontrado'));
router.put('/configuracoes/usuarios/:id/senha',      autenticar, apenasAdmin, comIdNumerico(configuracaoCtrl.redefinirSenhaAdmin, 'Usuário não encontrado'));
router.delete('/configuracoes/usuarios/:id',         autenticar, apenasAdmin, comIdNumerico(configuracaoCtrl.excluirUsuario, 'Usuário não encontrado'));
router.get('/configuracoes/usuarios/:id/historico',  autenticar, apenasAdmin, comIdNumerico(configuracaoCtrl.historicoUsuario, 'Usuário não encontrado'));
// Qualquer usuário logado vê o PRÓPRIO histórico (sem permissão especial — é sobre si mesmo);
// o controller trava o período nos últimos 10 dias, sem aceitar data_de/data_ate da URL.
router.get('/meu-historico', autenticar, configuracaoCtrl.meuHistorico);
router.get('/configuracoes/permissoes/:usuarioId', autenticar, apenasAdmin, comIdNumerico(configuracaoCtrl.buscarPermissoes, 'Usuário não encontrado', 'usuarioId'));
router.put('/configuracoes/permissoes/:usuarioId', autenticar, apenasAdmin, comIdNumerico(configuracaoCtrl.salvarPermissoes, 'Usuário não encontrado', 'usuarioId'));
router.get('/configuracoes/integracoes',          autenticar, apenasAdmin, configuracaoCtrl.buscarIntegracoes);
router.put('/configuracoes/integracoes/:modulo',  autenticar, apenasAdmin, configuracaoCtrl.salvarIntegracao);
router.get('/configuracoes/servidor-hora',        autenticar, apenasAdmin, configuracaoCtrl.horaServidor);

// ---- ETIQUETAS PESSOAIS (por usuário — cada um só mexe nas suas) ----
router.get('/etiquetas/definicoes/:modulo', autenticar, etiquetasCtrl.listarDefinicoes);
router.get('/etiquetas/uso/:modulo',        autenticar, etiquetasCtrl.listarSlotsEmUso);
router.put('/etiquetas/definicoes/:modulo', autenticar, etiquetasCtrl.salvarDefinicoes);
router.put('/etiquetas/marcar',             autenticar, etiquetasCtrl.marcar);

// ---- ETIQUETAS DO ESCRITÓRIO (catálogo só admin; aplicar exige permissão) ----
router.get('/etiquetas/escritorio/catalogo/:modulo', autenticar, etiquetasCtrl.listarCatalogo);
router.get('/etiquetas/escritorio/uso/:modulo',       autenticar, etiquetasCtrl.listarSlotsEmUsoEscritorio);
router.put('/etiquetas/escritorio/catalogo/:modulo', autenticar, apenasAdmin, etiquetasCtrl.salvarCatalogo);
router.put('/etiquetas/escritorio/marcar',           autenticar, etiquetasCtrl.marcarEscritorio);
router.get('/etiquetas/escritorio/acordo',          autenticar, etiquetasCtrl.buscarCorAcordo);                 // cor da etiqueta automática "Acordo"
router.put('/etiquetas/escritorio/acordo',          autenticar, apenasAdmin, etiquetasCtrl.salvarCorAcordo);
router.get('/etiquetas/escritorio/historico/:modulo/:registro_id', autenticar, etiquetasCtrl.historicoEscritorio);

// ---- RELATÓRIOS (rotas no arquivo próprio, para o index.js não crescer) ----
router.use(require('./relatorios'));

// ---- MANUTENÇÃO (somente SUPERUSUÁRIO, nivel 0) ----
router.post('/manutencao/limpar-dados-teste',     autenticar, apenasSuper, manutencaoCtrl.limparDadosTeste);

module.exports = router;
