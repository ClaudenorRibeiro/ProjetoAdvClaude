// ============================================================
// CLIENTE DA API — Instância axios com autenticação automática
// Todas as chamadas ao backend passam por aqui
// ============================================================

import axios from 'axios';

// Cria instância do axios apontando para o backend
export const api = axios.create({
  baseURL: '/api',
  timeout: 30000, // 30 segundos de timeout
  headers: { 'Content-Type': 'application/json' },
});

// Canal p/ avisar as OUTRAS abas do mesmo navegador quando a sessão morre aqui — sem isso,
// uma aba vizinha que ainda não tinha percebido continuava "emprestando" o token morto pra
// quem estava recarregando, e isso entrava num vai-e-volta de recarregamentos (tela piscando).
// Mesmo nome de canal usado no AuthContext (que também escuta esta mensagem).
const authChannel = 'BroadcastChannel' in window ? new BroadcastChannel('auth-sessao') : null;

// Interceptor de REQUEST — adiciona token JWT em toda requisição automaticamente
api.interceptors.request.use(
  config => {
    const token = sessionStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    // Para uploads (FormData), remove o Content-Type JSON padrão: assim o
    // navegador define automaticamente o multipart/form-data com o boundary correto.
    if (config.data instanceof FormData) {
      if (config.headers && typeof config.headers.delete === 'function') {
        config.headers.delete('Content-Type');
      } else if (config.headers) {
        delete config.headers['Content-Type'];
      }
    }
    return config;
  },
  error => Promise.reject(error)
);

// Interceptor de RESPONSE — trata erros globais (ex: token expirado)
api.interceptors.response.use(
  response => response,
  error => {
    if (error.response?.status === 401) {
      // Sessão encerrada porque o usuário entrou em outro dispositivo: guarda o aviso para
      // a tela de Login exibir (sobrevive ao reload, pois fica no sessionStorage da própria aba).
      if (error.response?.data?.codigo === 'SESSAO_ENCERRADA') {
        sessionStorage.setItem('avisoSessao',
          error.response.data.mensagem || 'Sua sessão foi aberta em outro dispositivo. Faça login novamente.');
      }
      // Token inválido ou expirado — redireciona para login
      sessionStorage.removeItem('token');
      sessionStorage.removeItem('usuario');
      // Avisa as abas vizinhas pra descartarem o login morto também (evita o vai-e-volta).
      authChannel?.postMessage({ tipo: 'SESSAO_INVALIDA' });
      // Só recarrega se ainda não estiver na tela de login (evita recarregar à toa).
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

// ============================================================
// FUNÇÕES DE AUTENTICAÇÃO
// ============================================================
export const authAPI = {
  infoPublica:    () => api.get('/public/info'),           // nome, logo, titulo_aba — sem autenticação
  login:          (dados) => api.post('/auth/login', dados),
  // Registra o logout. Recebe o token EXPLÍCITO no cabeçalho: o AuthContext limpa o sessionStorage
  // na hora (p/ evitar corrida se o usuário logar de novo em seguida), então o interceptor não teria
  // mais o token p/ anexar — por isso enviamos aqui direto.
  logout:         (dados, token) => api.post('/auth/logout', dados || {}, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined),
  verificar:      () => api.get('/auth/verificar'),
  criarAdmin:     (dados) => api.post('/auth/criar-admin', dados),
  esqueciSenha:   (dados) => api.post('/auth/esqueci-senha', dados),
  validarToken:   (token) => api.get(`/auth/validar-token/${token}`),
  redefinirSenha: (dados) => api.post('/auth/redefinir-senha', dados),
  trocarSenha:    (dados) => api.put('/auth/trocar-senha', dados),
  verificarSenha: (dados) => api.post('/auth/verificar-senha', dados),
  salvarCoresAgenda: (cores) => api.put('/auth/cores-agenda', { cores }), // cores=null restaura o padrão
  salvarCoresMenu:   (cores) => api.put('/auth/cores-menu',   { cores }), // cores=null restaura o padrão
  salvarCorLinha:     (cor)  => api.put('/auth/cor-linha',      { cor }),  // cor=null restaura o padrão
  salvarCorLinhaLida: (cor)  => api.put('/auth/cor-linha-lida', { cor }),  // cor=null restaura o padrão
  salvarGoogleAgenda: (dados) => api.put('/auth/google-agenda', dados),    // { ativo, email }
  salvarPublicacoesEscopo: (escopo) => api.put('/auth/publicacoes-escopo', { escopo }), // 'todas' | 'minhas'
};

// ============================================================
// ETIQUETAS (pessoais — por usuário, por módulo)
// ============================================================
export const etiquetasAPI = {
  // Pessoais (por usuário)
  definicoes:       (modulo) => api.get(`/etiquetas/definicoes/${modulo}`),
  emUso:            (modulo) => api.get(`/etiquetas/uso/${modulo}`), // slots já usados em algum registro (trava cor/exclusão)
  salvarDefinicoes: (modulo, definicoes) => api.put(`/etiquetas/definicoes/${modulo}`, { definicoes }),
  marcar:           (dados) => api.put('/etiquetas/marcar', dados), // { modulo, registro_id, slot }
  // Do escritório (compartilhadas)
  catalogo:         (modulo) => api.get(`/etiquetas/escritorio/catalogo/${modulo}`),
  emUsoEscritorio:  (modulo) => api.get(`/etiquetas/escritorio/uso/${modulo}`), // idem, para o catálogo
  salvarCatalogo:   (modulo, definicoes) => api.put(`/etiquetas/escritorio/catalogo/${modulo}`, { definicoes }),
  marcarEscritorio: (dados) => api.put('/etiquetas/escritorio/marcar', dados), // { modulo, registro_id, slot }
  historicoEscritorio: (modulo, registroId) => api.get(`/etiquetas/escritorio/historico/${modulo}/${registroId}`),
  corAcordo:        () => api.get('/etiquetas/escritorio/acordo'),                    // cor da etiqueta automática "Acordo"
  salvarCorAcordo:  (cor) => api.put('/etiquetas/escritorio/acordo', { cor }),         // só administrador; '' = cor padrão
};

// ============================================================
// DASHBOARD
// ============================================================
export const dashboardAPI = {
  buscarDados: (params) => api.get('/dashboard', { params }),
};

// ============================================================
// PESSOAS
// ============================================================
export const pessoasAPI = {
  // Físicas
  listarFisicas:   (params) => api.get('/pessoas/fisicas', { params }),
  buscarFisica:    (id) => api.get(`/pessoas/fisicas/${id}`),
  buscarJuridica:  (id) => api.get(`/pessoas/juridicas/${id}`),
  criarFisica:     (dados) => api.post('/pessoas/fisicas', dados),
  atualizarFisica: (id, dados) => api.put(`/pessoas/fisicas/${id}`, dados),
  excluirFisica:   (id) => api.delete(`/pessoas/fisicas/${id}`),
  // Anotações de atendimento. tipoPlural = 'fisicas' | 'juridicas'. dados = { descricao, tipo_pessoa }
  adicionarHistorico: (tipoPlural, id, dados) => api.post(`/pessoas/${tipoPlural}/${id}/historico`, dados),
  editarHistorico:    (histId, dados) => api.put(`/pessoas/historico/${histId}`, dados),
  excluirHistorico:   (histId) => api.delete(`/pessoas/historico/${histId}`),
  // Verifica se CPF já existe — retorna { existe: false } ou { existe: true, pessoa: { id, nome, cpf } }
  verificarCPF: (cpf) => api.get(`/pessoas/fisicas/cpf/${cpf}`),
  // Cria novo item em tabela auxiliar: tipo = 'generos' | 'estados_civis' | 'profissoes'
  criarAuxiliar: (tipo, dados) => api.post(`/pessoas/auxiliares/${tipo}`, dados),
  // Exportação para Excel (.xlsx) — respeita a busca atual; campos escolhidos na tela
  exportarFisicas:   (params) => api.get('/pessoas/fisicas/exportar',   { params, responseType: 'blob', timeout: 120000 }),
  exportarJuridicas: (params) => api.get('/pessoas/juridicas/exportar', { params, responseType: 'blob', timeout: 120000 }),
  // Jurídicas
  listarJuridicas:  (params) => api.get('/pessoas/juridicas', { params }),
  criarJuridica:    (dados) => api.post('/pessoas/juridicas', dados),
  atualizarJuridica:(id, dados) => api.put(`/pessoas/juridicas/${id}`, dados),
  excluirJuridica:  (id) => api.delete(`/pessoas/juridicas/${id}`),
  // Une cadastros duplicados de empresa: { principal_id, duplicados_ids: [...] }
  unificarJuridicas:(dados) => api.post('/pessoas/juridicas/unificar', dados),
  // Une cadastros duplicados de pessoa física: { principal_id, duplicados_ids: [...] }
  unificarFisicas:  (dados) => api.post('/pessoas/fisicas/unificar', dados),
  // Lista os processos de uma pessoa (tipo = 'fisicas' | 'juridicas') — ao clicar na "Qtde Proc"
  processosDaPessoa:(tipo, id) => api.get(`/pessoas/${tipo}/${id}/processos`),
  // Aniversariantes (clientes PF) — relatório e ação de parabenizar
  aniversariantes: (params) => api.get('/pessoas/aniversariantes', { params }),
  // Aniversariantes num período escolhido pelo usuário — diz o dia da semana e se caiu em fim de semana/feriado
  aniversariantesPeriodo: (params) => api.get('/pessoas/aniversariantes-periodo', { params }),
  parabenizar:     (id, dados) => api.post(`/pessoas/${id}/parabens`, dados),
  dadosParabens:   (id) => api.get(`/pessoas/${id}/parabens`),
  // Enviar e-mail avulso (mensagem digitada na hora) — { para, assunto, mensagem, tipo_pessoa?, pessoa_id? }
  enviarEmail:     (dados) => api.post('/pessoas/enviar-email', dados),
  // Registra no log que o usuário abriu o WhatsApp de uma pessoa — { telefone, tipo_pessoa?, pessoa_id? }
  registrarZap:    (dados) => api.post('/pessoas/registrar-zap', dados),
  // SMS (Comtele) — enviar { numero, mensagem, tipo_pessoa?, pessoa_id? } e saber se está ativo
  enviarSMS:       (dados) => api.post('/pessoas/enviar-sms', dados),
  smsAtivo:        () => api.get('/pessoas/sms-ativo'),
  // Auxiliares (estados civis, gêneros, profissões)
  auxiliares: () => api.get('/pessoas/auxiliares'),
};

// ============================================================
// CONTROLE → AUXILIARES
// ============================================================
export const controleAuxiliaresAPI = {
  listarProfissoes:    () => api.get('/controle/auxiliares/profissoes'),
  pessoasPorProfissao: (id) => api.get(`/controle/auxiliares/profissoes/${id}/pessoas`),
  criarProfissao:      (dados) => api.post('/controle/auxiliares/profissoes', dados),
  atualizarProfissao:  (id, dados) => api.put(`/controle/auxiliares/profissoes/${id}`, dados),
  excluirProfissao:    (id) => api.delete(`/controle/auxiliares/profissoes/${id}`),
};

// ============================================================
// PROCESSOS E PASTAS — Novo modelo (tblPasta + tblProc)
// ============================================================
export const processosAPI = {
  // Pastas
  listarPastas:      (params) => api.get('/processos/pastas', { params }),
  buscarPasta:       (id) => api.get(`/processos/pastas/${id}`),
  renumerarPasta:    (id, dados) => api.put(`/processos/pastas/${id}/renumerar`, dados),
  sugerirPasta:      () => api.get('/processos/sugerir-pasta'),
  checarPasta:       (numPasta) => api.get('/processos/pastas/checar', { params: { numPasta } }),
  apensoPorNumero:   (numero) => api.get('/processos/apenso-por-numero', { params: { numero } }),
  buscarPorNumero:   (q) => api.get('/processos/buscar', { params: { q } }),
  buscarPorId:       (id) => api.get(`/processos/${id}/basico`),
  // Processos
  criarProcesso:     (dados) => api.post('/processos', dados),
  atualizarProcesso: (id, dados) => api.put(`/processos/${id}`, dados),
  excluirProcesso:   (id, confirmarApensos = false) => api.delete(`/processos/${id}`, confirmarApensos ? { params: { confirmar_apensos: 1 } } : undefined),
  historicoProcesso: (id) => api.get(`/processos/${id}/historico`),
  // Auxiliares (leitura)
  auxiliares:        () => api.get('/processos/auxiliares'),
  // Relatório: processos parados (risco de prescrição). Sem `dias`, usa o valor configurado.
  processosParados:  (dias) => api.get('/processos/parados', { params: (dias != null && dias !== '') ? { dias } : {} }),
  // Auxiliares — CRUD completo (permissão por ação)
  criarForum:        (dados) => api.post('/processos/auxiliares/foruns', dados),
  atualizarForum:    (id, dados) => api.put(`/processos/auxiliares/foruns/${id}`, dados),
  excluirForum:      (id) => api.delete(`/processos/auxiliares/foruns/${id}`),
  criarVara:         (dados) => api.post('/processos/auxiliares/varas', dados),
  atualizarVara:     (id, dados) => api.put(`/processos/auxiliares/varas/${id}`, dados),
  excluirVara:       (id) => api.delete(`/processos/auxiliares/varas/${id}`),
  detalheVara:       (id) => api.get(`/processos/auxiliares/varas/${id}/detalhes`),
  criarTipo:         (dados) => api.post('/processos/auxiliares/tipos', dados),
  atualizarTipo:     (id, dados) => api.put(`/processos/auxiliares/tipos/${id}`, dados),
  excluirTipo:       (id) => api.delete(`/processos/auxiliares/tipos/${id}`),
  criarStatus:       (dados) => api.post('/processos/auxiliares/status', dados),
  atualizarStatus:   (id, dados) => api.put(`/processos/auxiliares/status/${id}`, dados),
  excluirStatus:     (id) => api.delete(`/processos/auxiliares/status/${id}`),
  criarInstancia:    (dados) => api.post('/processos/auxiliares/instancias', dados),
  atualizarInstancia:(id, dados) => api.put(`/processos/auxiliares/instancias/${id}`, dados),
  excluirInstancia:  (id) => api.delete(`/processos/auxiliares/instancias/${id}`),
  criarAssunto:      (dados) => api.post('/processos/auxiliares/assuntos', dados),
  atualizarAssunto:  (id, dados) => api.put(`/processos/auxiliares/assuntos/${id}`, dados),
  excluirAssunto:    (id) => api.delete(`/processos/auxiliares/assuntos/${id}`),
};

// ============================================================
// PRAZOS
// ============================================================
export const prazosAPI = {
  listar:           (params)    => api.get('/prazos', { params }),
  criar:            (dados)     => api.post('/prazos', dados),
  editar:           (id, dados) => api.put(`/prazos/${id}`, dados),
  excluir:          (id)        => api.delete(`/prazos/${id}`),
  mudarStatus:      (id, dados) => api.put(`/prazos/${id}/status`, dados),
  marcarFazendo:    (id)        => api.put(`/prazos/${id}/fazendo`),
  liberarFazendo:   (id)        => api.put(`/prazos/${id}/liberar-fazendo`),
  meusFazendo:      ()          => api.get('/prazos/meus-fazendo'),
  tipos:            ()          => api.get('/prazos/tipos'),
  usuariosFiltro:   ()          => api.get('/prazos/usuarios'),
  criarTipo:        (dados)     => api.post('/prazos/tipos', dados),
  editarTipo:       (id, dados) => api.put(`/prazos/tipos/${id}`, dados),
  excluirTipo:      (id)        => api.delete(`/prazos/tipos/${id}`),
  criarSubtipo:     (dados)     => api.post('/prazos/subtipos', dados),
  editarSubtipo:    (id, dados) => api.put(`/prazos/subtipos/${id}`, dados),
  excluirSubtipo:   (id)        => api.delete(`/prazos/subtipos/${id}`),
  vencemHoje:       ()          => api.get('/prazos/hoje'),
  // Calcula data final consultando o calendário real do banco (inclui feriados)
  calcularDataFinal: (data_inicio, quantidade, tipo_dias) =>
    api.get('/prazos/calcular', { params: { data_inicio, quantidade, tipo_dias } }),
  // Cálculo inverso: recebe a data final e devolve a quantidade de dias (inclui feriados)
  calcularDias: (data_inicio, data_final, tipo_dias) =>
    api.get('/prazos/calcular-dias', { params: { data_inicio, data_final, tipo_dias } }),
  // Histórico completo: criação + todas as mudanças de status
  historico: (id) => api.get(`/prazos/${id}/historico`),
};

// ============================================================
// VIGILÂNCIA DO PROCESSO — lembrete sem data que fica de olho num processo (ex.: Recurso adesivo)
// ============================================================
export const vigilanciasAPI = {
  listar:      (pastaId, todas) => api.get('/vigilancias', { params: { pasta_id: pastaId, ...(todas ? { todas: 1 } : {}) } }),
  criar:       (dados)     => api.post('/vigilancias', dados),
  editar:      (id, dados) => api.put(`/vigilancias/${id}`, dados),
  encerrar:    (id, motivo) => api.put(`/vigilancias/${id}/encerrar`, { motivo }),
  tipos:       ()          => api.get('/vigilancias/tipos'),
  criarTipo:   (dados)     => api.post('/vigilancias/tipos', dados),
  editarTipo:  (id, dados) => api.put(`/vigilancias/tipos/${id}`, dados),
  excluirTipo: (id)        => api.delete(`/vigilancias/tipos/${id}`),
};

// ============================================================
// NOTIFICAÇÕES
// ============================================================
export const notificacoesAPI = {
  listar:      () => api.get('/notificacoes'),
  listarTodas: () => api.get('/notificacoes/todas'),
  contagem:    () => api.get('/notificacoes/contagem'),
  marcarLidas: () => api.put('/notificacoes/marcar-lidas'),
};

// ============================================================
// AVISOS AOS CLIENTES (perícia, audiência, parabéns) — conferência antes de enviar
// ============================================================
export const avisosAPI = {
  listar:    () => api.get('/avisos'),
  contagem:  () => api.get('/avisos/contagem'),
  historico: () => api.get('/avisos/historico'),
  atualizar: () => api.post('/avisos/atualizar'),
  editar:    (id, dados) => api.put(`/avisos/${id}`, dados),
  enviar:    (id, dados) => api.post(`/avisos/${id}/enviar`, dados),
  descartar: (id, dados) => api.post(`/avisos/${id}/descartar`, dados || {}),
  darBaixa:  (ids) => api.post('/avisos/dar-baixa', { ids }),
};

// ============================================================
// TAREFAS
// ============================================================
export const tarefasAPI = {
  listar:   (params) => api.get('/tarefas', { params }),
  criar:    (dados) => api.post('/tarefas', dados),
  atualizar:(id, dados) => api.put(`/tarefas/${id}`, dados),
  concluir: (id) => api.put(`/tarefas/${id}/concluir`),
  reabrir:  (id) => api.put(`/tarefas/${id}/reabrir`),
  excluir:  (id) => api.delete(`/tarefas/${id}`),
  historico:(id) => api.get(`/tarefas/${id}/historico`),
};

// ============================================================
// AUDIÊNCIAS
// ============================================================
export const audienciasAPI = {
  listar:            (params) => api.get('/audiencias', { params }),
  buscar:            (id) => api.get(`/audiencias/${id}`),
  criar:             (dados) => api.post('/audiencias', dados),
  atualizar:         (id, dados) => api.put(`/audiencias/${id}`, dados),
  excluir:           (id) => api.delete(`/audiencias/${id}`),
  cancelar:          (id, dados) => api.put(`/audiencias/${id}/cancelar`, dados),
  remarcar:          (id, dados) => api.put(`/audiencias/${id}/remarcar`, dados),
  registrarAta:      (id, dados) => api.post(`/audiencias/${id}/ata`, dados),
  editarAta:         (id, dados) => api.put(`/audiencias/${id}/ata`, dados),   // corrige advogado/resumo/observações e acrescenta itens
  marcarAtaImpressa: (id) => api.put(`/audiencias/${id}/ata-impressa`),
  reverterStatus:    (id, dados) => api.put(`/audiencias/${id}/reverter`, dados),
  historico:         (id) => api.get(`/audiencias/${id}/historico`),
  detalhesAta:       (id) => api.get(`/audiencias/${id}/detalhes-ata`),
  advogados:         () => api.get('/audiencias/advogados'),
  // Partes do processo — para filtrar testemunhas inválidas
  partesProcesso:    (processoId) => api.get('/audiencias/partes-processo', { params: { processo_id: processoId } }),
  // Testemunhas — CRUD individual (gerenciamento independente da audiência)
  adicionarTestemunha: (audienciaId, dados) => api.post(`/audiencias/${audienciaId}/testemunhas`, dados),
  editarTestemunha:    (audienciaId, testId, dados) => api.put(`/audiencias/${audienciaId}/testemunhas/${testId}`, dados),
  excluirTestemunha:   (audienciaId, testId) => api.delete(`/audiencias/${audienciaId}/testemunhas/${testId}`),
  // Tipos
  tipos:             () => api.get('/audiencias/tipos'),
  criarTipo:         (dados) => api.post('/audiencias/tipos', dados),
  atualizarTipo:     (id, dados) => api.put(`/audiencias/tipos/${id}`, dados),
  excluirTipo:       (id) => api.delete(`/audiencias/tipos/${id}`),
  // Freelancers
  listarFreelas:     (q) => api.get('/audiencias/freelas', { params: { q } }),
  criarFreela:       (dados) => api.post('/audiencias/freelas', dados),
  atualizarFreela:   (id, dados) => api.put(`/audiencias/freelas/${id}`, dados),
  excluirFreela:     (id) => api.delete(`/audiencias/freelas/${id}`),
};

// ============================================================
// FINANCEIRO
// ============================================================
// Financeiro POR PROCESSO (reescrito 15/06): conta corrente + acordo parcelado + baixa
export const financeiroAPI = {
  // Conta corrente
  buscarConta:     (processoId, params) => api.get(`/financeiro/processo/${processoId}`, { params }),
  lancar:          (processoId, dados) => api.post(`/financeiro/processo/${processoId}/lancamento`, dados),
  editarLanc:      (id, dados) => api.put(`/financeiro/lancamento/${id}`, dados),
  excluirLanc:     (id) => api.delete(`/financeiro/lancamento/${id}`),
  // Acordo + parcelas
  listarAcordos:   (processoId) => api.get(`/financeiro/processo/${processoId}/acordos`),
  previaParcelas:  (dados) => api.post('/financeiro/acordo/previa', dados),
  criarAcordo:     (processoId, dados) => api.post(`/financeiro/processo/${processoId}/acordo`, dados),
  buscarAcordo:    (id) => api.get(`/financeiro/acordo/${id}`),
  beneficiariosProcesso: (processoId) => api.get(`/financeiro/processo/${processoId}/beneficiarios`),
  contasBeneficiario: (tipo, pessoaId) => api.get('/financeiro/beneficiario/contas', { params: { tipo, pessoa_id: pessoaId } }),
  criarContaBeneficiario: (tipo, pessoaId, dados) => api.post(`/financeiro/beneficiario/${tipo}/${pessoaId}/conta`, dados),
  contasEscritorio: () => api.get('/financeiro/contas-escritorio'),
  criarContaEscritorio: (dados) => api.post('/financeiro/contas-escritorio', dados),
  atualizarContaEscritorio: (id, dados) => api.put(`/financeiro/contas-escritorio/${id}`, dados),
  desativarContaEscritorio: (id) => api.delete(`/financeiro/contas-escritorio/${id}`),
  atualizarAcordo: (id, dados) => api.put(`/financeiro/acordo/${id}`, dados),
  excluirAcordo:   (id) => api.delete(`/financeiro/acordo/${id}`),
  cancelarAcordo:  (id, dados) => api.put(`/financeiro/acordo/${id}/cancelar`, dados),
  // Baixa
  pagarParcela:    (id, dados) => api.put(`/financeiro/parcela/${id}/pagar`, dados),
  desfazerParcela: (id) => api.put(`/financeiro/parcela/${id}/desfazer`),
  quitarAcordo:    (id, dados) => api.put(`/financeiro/acordo/${id}/quitar-tudo`, dados),
  // Multa por atraso da parcela
  lancarMulta:          (id, dados) => api.post(`/financeiro/parcela/${id}/multa`, dados),
  editarMulta:          (id, dados) => api.put(`/financeiro/parcela/${id}/multa`, dados),
  removerMulta:         (id) => api.delete(`/financeiro/parcela/${id}/multa`),
  receberMulta:         (id, dados) => api.put(`/financeiro/parcela/${id}/multa/receber`, dados),
  desfazerMulta:        (id) => api.put(`/financeiro/parcela/${id}/multa/desfazer`),
  registrarRepasseMulta:(id, dados) => api.put(`/financeiro/parcela/${id}/multa/repasse`, dados),
  desfazerRepasseMulta: (id, dados) => api.put(`/financeiro/parcela/${id}/multa/repasse/desfazer`, dados),
  // Histórico da parcela
  historicoParcela: (id) => api.get(`/financeiro/parcela/${id}/historico`),
  // Histórico do lançamento da conta corrente
  historicoLancamento: (id) => api.get(`/financeiro/lancamento/${id}/historico`),
  // Repasses ao cliente/parceiro (2º tempo) + worklist global
  atividade:          (params) => api.get('/financeiro/atividade', { params }),                 // quem fez o quê e quando (permissão Histórico)
  atividadeAcordo:    (acordoId, params) => api.get(`/financeiro/acordo/${acordoId}/historico`, { params }),
  repassesPendentes:  (processoId) => api.get('/financeiro/repasses-pendentes', { params: processoId ? { processo_id: processoId } : {} }),
  repassesConcluidos: (processoId) => api.get('/financeiro/repasses-concluidos', { params: processoId ? { processo_id: processoId } : {} }),
  // Consulta / relatório
  consultaFinanceiro: (params) => api.get('/financeiro/consulta', { params }),
  exportarConsulta:   (params) => api.get('/financeiro/consulta/exportar', { params, responseType: 'blob', timeout: 120000 }),
  registrarRepasse:   (id, dados) => api.put(`/financeiro/parcela/${id}/repasse`, dados),
  desfazerRepasse:    (id, dados) => api.put(`/financeiro/parcela/${id}/repasse/desfazer`, dados),
  // Formas de pagamento (cadastro no Controle + select do recebimento/repasse)
  formasPagamento:        () => api.get('/financeiro/formas-pagamento'),
  criarFormaPagamento:    (dados) => api.post('/financeiro/formas-pagamento', dados),
  atualizarFormaPagamento:(id, dados) => api.put(`/financeiro/formas-pagamento/${id}`, dados),
  excluirFormaPagamento:  (id) => api.delete(`/financeiro/formas-pagamento/${id}`),
  // Instituições financeiras (bancos) — cadastro no Controle + select das contas bancárias
  instituicoesFinanceiras:        () => api.get('/financeiro/instituicoes-financeiras'),
  criarInstituicaoFinanceira:     (dados) => api.post('/financeiro/instituicoes-financeiras', dados),
  atualizarInstituicaoFinanceira: (id, dados) => api.put(`/financeiro/instituicoes-financeiras/${id}`, dados),
  excluirInstituicaoFinanceira:   (id) => api.delete(`/financeiro/instituicoes-financeiras/${id}`),
  // Nota Fiscal (NFS-e)
  nfseSituacaoAtiva:  () => api.get('/financeiro/notas-fiscais/situacao-ativa'),
  nfseListar:         (params) => api.get('/financeiro/notas-fiscais', { params }),
  nfseEmitir:         (dados) => api.post('/financeiro/notas-fiscais', dados),
  nfseTentarNovamente:(id) => api.post(`/financeiro/notas-fiscais/${id}/tentar-novamente`),
  nfseBaixarXml:      (id) => api.get(`/financeiro/notas-fiscais/${id}/xml`, { responseType: 'blob' }),
  nfseBaixarPdf:      (id) => api.get(`/financeiro/notas-fiscais/${id}/pdf`, { responseType: 'blob' }),
  nfseExportarExcel:  (params) => api.get('/financeiro/notas-fiscais/exportar', { params, responseType: 'blob' }),
  nfseCancelar:       (id, dados) => api.post(`/financeiro/notas-fiscais/${id}/cancelar`, dados),
  nfseExcluir:        (id) => api.delete(`/financeiro/notas-fiscais/${id}`),
};

// ============================================================
// ANDAMENTO PROCESSUAL
// ============================================================
export const andamentoAPI = {
  listar:  (processoId) => api.get(`/andamento/${processoId}`),
  sincronizar: (processoId, config, corpo = {}) => api.post(`/andamento/${processoId}/sincronizar`, corpo, config),   // corpo { forcar: true } = botão "Atualizar DataJud" (ignora o limite de 1x por dia)
  criar:   (processoId, dados) => api.post(`/andamento/${processoId}`, dados),
  editar:  (id, dados) => api.put(`/andamento/${id}`, dados),
  excluir: (id) => api.delete(`/andamento/${id}`),
};

// Aviso diário de andamentos do DataJud: configuração (só administrador) e a tela "Novidades dos processos" (para onde o sino leva)
export const andamentosAvisosAPI = {
  ler:       () => api.get('/configuracoes/datajud-avisos'),
  salvar:    (dados) => api.put('/configuracoes/datajud-avisos', dados),
  novidades: () => api.get('/andamentos/novidades'),
};

// ============================================================
// DOCUMENTOS
// ============================================================
export const documentosAPI = {
  // Catálogo de variáveis (referência para montar o modelo no Word)
  catalogoVariaveis: () => api.get('/documentos/variaveis'),
  // Catálogo das variáveis POR PESSOA (modelos "Documento de partes")
  catalogoVariaveisPartes: () => api.get('/documentos/variaveis-partes'),
  // Modelos — listar (incluirInativos=true traz também os desativados, para a tela de gestão)
  listarModelos:    (incluirInativos = false) =>
    api.get('/documentos/modelos', { params: incluirInativos ? { incluir_inativos: 1 } : {} }),
  buscarModelo:     (id) => api.get(`/documentos/modelos/${id}`),
  baixarModelo:     (id) => api.get(`/documentos/modelos/${id}/arquivo`, { responseType: 'blob' }),
  // criar/atualizar recebem um FormData (campos + arquivo .docx)
  criarModelo:      (formData) => api.post('/documentos/modelos', formData),
  atualizarModelo:  (id, formData) => api.put(`/documentos/modelos/${id}`, formData),
  desativarModelo:  (id) => api.put(`/documentos/modelos/${id}/desativar`),
  reativarModelo:   (id) => api.put(`/documentos/modelos/${id}/reativar`),
  // Exclusão DEFINITIVA (apaga do banco + arquivo do S3; não dá para reativar)
  excluirModelo:    (id) => api.delete(`/documentos/modelos/${id}`),
  // Opções para o "destino" do modelo (tipos de audiência/perícia, subtipos de prazo)
  destinosOpcoes:   () => api.get('/documentos/destinos-opcoes'),
  // Geração de documentos a partir de uma âncora (audiência, processo, etc.)
  modelosParaGerar: (ancora, ancoraId, beneficiario, destinatarioTipo, destinatarioId) => api.get('/documentos/modelos-gerar', { params: { ancora, ancora_id: ancoraId, beneficiario, destinatario_tipo: destinatarioTipo, destinatario_id: destinatarioId } }),
  gerar:            (dados) => api.post('/documentos/gerar', dados, { responseType: 'blob' }),
  // Quem naturalmente recebe o documento (pessoa da âncora ou cliente do processo) — { nome, emails[], ... }
  destinatarioSugerido: (ancora_tipo, ancora_id) => api.get('/documentos/destinatario-sugerido', { params: { ancora_tipo, ancora_id } }),
  // Gera o documento e ENVIA por e-mail (anexado). Nada é salvo — só o log de comunicação.
  gerarEEnviar:     (dados) => api.post('/documentos/gerar-e-enviar', dados),
  // Geração de "Documento de partes" (vários autores × réus; sem âncora). Devolve blob (docx/pdf).
  gerarMultipessoas: (dados) => api.post('/documentos/gerar-multipessoas', dados, { responseType: 'blob' }),
  // Geração em LOTE (audiências/perícias):
  // 1) preparar: agrupa os selecionados por tipo e devolve os modelos disponíveis de cada grupo
  prepararLote:     (ancora_tipo, ancora_ids) => api.post('/documentos/lote/preparar', { ancora_tipo, ancora_ids }),
  // 2) gerar: devolve um ZIP. Timeout estendido (10 min) — um lote de PDFs pode levar minutos.
  gerarLote:        (dados) => api.post('/documentos/lote/gerar', dados, { responseType: 'blob', timeout: 600000 }),
  // Histórico de documentos gerados
  historico:        (params) => api.get('/documentos/historico', { params }),
};

// ============================================================
// PUBLICAÇÕES (fontes: AASP e CNJ/DJEN — telas separadas, mesmas ações)
// listar/atribuir/tratar/historico/excluir são compartilhados (por id da publicação);
// a fonte é distinguida pelo parâmetro `fonte` no listar e pelas rotas de importar/status.
// ============================================================
export const publicacoesAPI = {
  statusAasp:   () => api.get('/publicacoes/aasp/status'),
  statusCnj:    () => api.get('/publicacoes/cnj/status'),
  usuarios:     () => api.get('/publicacoes/usuarios'),
  destinatariosEmail: () => api.get('/publicacoes/destinatarios-email'),
  enviarEmail:  (id, dados) => api.post(`/publicacoes/${id}/enviar-email`, dados),
  listar:       (params) => api.get('/publicacoes', { params }),
  marcarLida:   (id) => api.post(`/publicacoes/${id}/marcar-lida`),
  importar:     (dados) => api.post('/publicacoes/importar', dados),
  importarCnj:  (dados) => api.post('/publicacoes/cnj/importar', dados),
  atribuir:     (id, dados) => api.put(`/publicacoes/${id}/atribuir`, dados),
  atribuicoes:  (id) => api.get(`/publicacoes/${id}/atribuicoes`),
  tratar:       (id, dados) => api.put(`/publicacoes/${id}/tratar`, dados),
  historico:    (id) => api.get(`/publicacoes/${id}/historico`),
  obter:        (id) => api.get(`/publicacoes/${id}`),   // leitura da publicação de origem
  iaStatus:     () => api.get('/publicacoes/ia-status'),          // { habilitada, provedor }
  sugestoesIa:  (id) => api.post(`/publicacoes/${id}/sugestoes-ia`), // { sugestoes, ia }
  excluir:      (id) => api.delete(`/publicacoes/${id}`),
  excluirLote:  (dados) => api.post('/publicacoes/excluir-lote', dados),
};

// ============================================================
// PERÍCIAS
// ============================================================
// ---- RELATÓRIOS (tela nova) ----
// exportar devolve um ARQUIVO (blob); o conteúdo nunca fica guardado no servidor.
export const relatoriosAPI = {
  catalogo:         () => api.get('/relatorios/catalogo'),
  listarModelos:    () => api.get('/relatorios/modelos'),
  criarModelo:      (dados) => api.post('/relatorios/modelos', dados),
  atualizarModelo:  (id, dados) => api.put(`/relatorios/modelos/${id}`, dados),
  excluirModelo:    (id) => api.delete(`/relatorios/modelos/${id}`),
  duplicarModelo:   (id) => api.post(`/relatorios/modelos/${id}/duplicar`),
  salvarPreferencias: (id, dados) => api.put(`/relatorios/modelos/${id}/preferencias`, dados),
  executar:         (dados) => api.post('/relatorios/executar', dados),
  exportar:         (dados) => api.post('/relatorios/exportar', dados, { responseType: 'blob', timeout: 120000 }),
  consultarCompartilhamento: (id) => api.get(`/relatorios/modelos/${id}/compartilhamento`),
  definirCompartilhamento:   (id, usuarios) => api.put(`/relatorios/modelos/${id}/compartilhamento`, { usuarios }),
  sairDoCompartilhamento:    (id) => api.delete(`/relatorios/modelos/${id}/compartilhado-comigo`),
  listarAgendamentos:      (modeloId) => api.get('/relatorios/agendamentos', { params: { modelo_id: modeloId } }),
  candidatosAgendamento:   (modeloId) => api.get('/relatorios/agendamentos/candidatos', { params: { modelo_id: modeloId } }),
  criarAgendamento:        (dados) => api.post('/relatorios/agendamentos', dados),
  atualizarAgendamento:    (id, dados) => api.put(`/relatorios/agendamentos/${id}`, dados),
  excluirAgendamento:      (id) => api.delete(`/relatorios/agendamentos/${id}`),
  testarAgendamento:       (id) => api.post(`/relatorios/agendamentos/${id}/testar`),
  instalarPadrao:   () => api.post('/relatorios/sistema/padrao', {}),
  obterLimites:     () => api.get('/relatorios/limites'),
  salvarLimites:    (dados) => api.put('/relatorios/limites', dados),
};

export const periciasAPI = {
  listar:            (params) => api.get('/pericias', { params }),
  relatorioPeritos:  (params) => api.get('/pericias/relatorio-peritos', { params }),
  buscar:            (id) => api.get(`/pericias/${id}`),
  criar:             (dados) => api.post('/pericias', dados),
  atualizar:         (id, dados) => api.put(`/pericias/${id}`, dados),
  tipos:             () => api.get('/pericias/tipos'),
  criarTipo:         (dados) => api.post('/pericias/tipos', dados),
  atualizarTipo:     (id, dados) => api.put(`/pericias/tipos/${id}`, dados),
  excluirTipo:       (id) => api.delete(`/pericias/tipos/${id}`),
  reusProcesso:      (processoId) => api.get('/pericias/reus-processo', { params: { processo_id: processoId } }),
  peritosProcesso:   (processoId) => api.get('/pericias/peritos-processo', { params: { processo_id: processoId } }),
  buscarPeritosAta:  (busca) => api.get('/pericias/busca-peritos', { params: { busca, limite: 10 } }),
  enderecoPerito:    (id) => api.get(`/pericias/perito-endereco/${id}`),
  marcarRealizada:   (id) => api.put(`/pericias/${id}/realizada`),
  cancelar:          (id, motivo) => api.put(`/pericias/${id}/cancelar`, { motivo }),
  remarcar:          (id, dados) => api.put(`/pericias/${id}/remarcar`, dados),
  marcarRemarcada:   (id, motivo) => api.put(`/pericias/${id}/marcar-remarcada`, { motivo }),
  excluir:           (id) => api.delete(`/pericias/${id}`),
  historico:         (id) => api.get(`/pericias/${id}/historico`),
  previaComunicado:  (id) => api.get(`/pericias/${id}/comunicado/previa`),   // e-mails como serão enviados (para confirmar antes)
  enviarComunicado:  (id) => api.post(`/pericias/${id}/comunicado`),
};

// ============================================================
// CONFIGURAÇÕES
// ============================================================
export const configuracaoAPI = {
  buscarEscritorio:    () => api.get('/configuracoes/escritorio'),
  atualizarEscritorio: (dados) => api.put('/configuracoes/escritorio', dados),
  modelosEmailPerito:  () => api.get('/configuracoes/modelos-email-perito'),
  salvarModelosEmailPerito: (modelos) => api.put('/configuracoes/modelos-email-perito', { modelos }),
  // Liga/desliga da CAIXA ALTA no nome do autor/réu nos documentos (admin)
  buscarDocumentosMaiusculas: () => api.get('/configuracoes/documentos-maiusculas'),
  salvarDocumentosMaiusculas: (ativo) => api.put('/configuracoes/documentos-maiusculas', { ativo }),
  salvarLogo:          (formData) => api.post('/configuracoes/logo', formData),   // envia a imagem (multipart)
  removerLogo:         () => api.delete('/configuracoes/logo'),
  concluirSetup:       () => api.put('/configuracoes/setup-concluido'),
  listarFeriados:      (params) => api.get('/configuracoes/feriados', { params }),
  criarFeriado:        (dados) => api.post('/configuracoes/feriados', dados),
  excluirFeriado:      (id) => api.delete(`/configuracoes/feriados/${id}`),
  listarUsuarios:      () => api.get('/configuracoes/usuarios'),
  criarUsuario:        (dados) => api.post('/configuracoes/usuarios', dados),
  atualizarUsuario:    (id, dados) => api.put(`/configuracoes/usuarios/${id}`, dados),
  redefinirSenhaAdmin: (id, dados) => api.put(`/configuracoes/usuarios/${id}/senha`, dados),
  excluirUsuario:      (id) => api.delete(`/configuracoes/usuarios/${id}`),
  historicoUsuario:    (id, params) => api.get(`/configuracoes/usuarios/${id}/historico`, { params }),
  meuHistorico:        () => api.get('/meu-historico'),
  buscarPermissoes:    (id) => api.get(`/configuracoes/permissoes/${id}`),
  salvarPermissoes:    (id, dados) => api.put(`/configuracoes/permissoes/${id}`, dados),
  buscarIntegracoes:   () => api.get('/configuracoes/integracoes'),
  salvarIntegracao:    (modulo, dados) => api.put(`/configuracoes/integracoes/${modulo}`, dados),
  horaServidor:        () => api.get('/configuracoes/servidor-hora'),
};

export const calendarioAPI = {
  verificarDiaUtil: (data) => api.get('/calendario/dia-util', { params: { data } }),
  calcularPeriodoUtil: (data, quantidade) => api.get('/calendario/periodo-util', { params: { data, quantidade } }),
};

// ============================================================
// PENDÊNCIAS DE DOCUMENTOS
// Clientes (PF/PJ) que devem documentos, com o processo suspenso aguardando.
// ============================================================
export const pendenciasDocAPI = {
  listar:      (params) => api.get('/pendencias-documento', { params }),
  buscar:      (id) => api.get(`/pendencias-documento/${id}`),
  criar:       (dados) => api.post('/pendencias-documento', dados),
  atualizar:   (id, dados) => api.put(`/pendencias-documento/${id}`, dados),
  marcarItem:  (id, itemId, recebido) => api.put(`/pendencias-documento/${id}/itens/${itemId}`, { recebido }),
  cancelar:    (id) => api.put(`/pendencias-documento/${id}/cancelar`),
  excluir:     (id) => api.delete(`/pendencias-documento/${id}`),
  usuarios:    () => api.get('/pendencias-documento/usuarios'),
  buscarClientes: (busca) => api.get('/pendencias-documento/clientes', { params: { busca } }),
  // Catálogo de tipos de documento (botão "…")
  tipos:       () => api.get('/pendencias-documento/tipos'),
  criarTipo:   (dados) => api.post('/pendencias-documento/tipos', dados),
  atualizarTipo: (id, dados) => api.put(`/pendencias-documento/tipos/${id}`, dados),
  excluirTipo: (id) => api.delete(`/pendencias-documento/tipos/${id}`),
};

// Manutenção do sistema — ações restritas ao superusuário
export const manutencaoAPI = {
  limparDadosTeste: (dados) => api.post('/manutencao/limpar-dados-teste', dados),
};

// ============================================================
// AGENDA — compromissos pessoais/avulsos
// ============================================================
export const agendaAPI = {
  listarCompromissos:   (params) => api.get('/agenda/compromissos', { params }),
  criarCompromisso:     (dados) => api.post('/agenda/compromissos', dados),
  atualizarCompromisso: (id, dados) => api.put(`/agenda/compromissos/${id}`, dados),
  excluirCompromisso:   (id) => api.delete(`/agenda/compromissos/${id}`),
  darBaixaCompromisso:  (id) => api.put(`/agenda/compromissos/${id}/baixa`),
  listarUsuarios:       () => api.get('/agenda/usuarios'),
};

export default api;
