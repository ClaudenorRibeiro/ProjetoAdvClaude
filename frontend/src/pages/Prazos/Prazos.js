// ============================================================
// PÁGINA DE PRAZOS
// ============================================================

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { prazosAPI, processosAPI } from '../../services/api';
import { dataParaIsoLocal, formatarData, formatarDataHora, labelStatusPrazo, corPrazo, toTitleCase, hojeLocal } from '../../utils/formatters';
import { toast } from 'react-toastify';
import MenuAcoes from '../../components/MenuAcoes';
import { useAuth } from '../../context/AuthContext';
import ModalLerPublicacao from '../../components/ModalLerPublicacao';
import ModalConfirmar from '../../components/ui/ModalConfirmar';
import ModalInfo from '../../components/ui/ModalInfo';
import NumeroProcessoCopiavel from '../../components/NumeroProcessoCopiavel';
import TempoFazendo from '../../components/TempoFazendo';
import { EtiquetaCelula, LegendaEtiquetasPessoais, itemEtiquetasSubmenu, useEtiquetasPessoais } from '../../components/Etiquetas';
import useEscFechar from '../../hooks/useEscFechar';
import SelectPesquisavel from '../../components/ui/SelectPesquisavel';
import SelectComCRUD from '../../components/ui/SelectComCRUD';
import CampoPesquisa from '../../components/ui/CampoPesquisa';
import PerguntaDasVigilancias from '../../components/PerguntaDasVigilancias';
import CabecalhoOrdenavel from '../../components/ui/CabecalhoOrdenavel';

// Status calculados pela data — concluido/cancelado são os únicos armazenados no banco
// 'fazendo' é filtro auxiliar que mostra prazos ativos com alguém fazendo
const STATUS_OPCOES = ['agendado','pendente','atrasado','fazendo','concluido','cancelado'];
const STATUS_COR = {
  agendado:  'badge-azul',
  pendente:  'badge-laranja',
  atrasado:  'badge-vermelho',
  concluido: 'badge-verde',
  cancelado: 'badge-cinza',
};

// Quantidade de dias calculada a partir das datas, em texto para o campo. Zero (nenhum dia útil entre
// início e final, ex.: os dois num domingo) fica VAZIO: a data final é que manda e "0" não é uma quantidade.
function textoQuantidade(n) {
  const q = Number(n);
  return Number.isInteger(q) && q > 0 ? String(q) : '';
}

// Aplica a máscara CNJ: 0000000-00.0000.0.00.0000
function mascaraCNJ(valor) {
  const n = valor.replace(/\D/g, '').substring(0, 20);
  let r = n.substring(0, 7);
  if (n.length > 7)  r += '-' + n.substring(7, 9);
  if (n.length > 9)  r += '.' + n.substring(9, 13);
  if (n.length > 13) r += '.' + n.substring(13, 14);
  if (n.length > 14) r += '.' + n.substring(14, 16);
  if (n.length > 16) r += '.' + n.substring(16, 20);
  return r;
}

// Retorna o label do status incluindo "Fazendo"
function labelStatus(s) {
  if (s === 'fazendo') return 'Fazendo';
  return labelStatusPrazo(s);
}

export default function Prazos() {
  const navigate = useNavigate();
  const { temPermissao, usuario, ehAdmin } = useAuth();
  // Pode ver prazos de todos: admin/super OU usuário com a permissão prazos.ver_todos.
  // Só esses veem o dropdown "Responsável"; os demais ficam restritos aos próprios + escritório.
  const podeVerTodos = ehAdmin || temPermissao('prazos.ver_todos', 'visualizar');
  const [lista, setLista]                   = useState([]);
  const { defs: etqDefs, marcar: marcarEtq } = useEtiquetasPessoais('prazos', lista, setLista);
  const [total, setTotal]                   = useState(0);
  // Padrão do filtro "Responsável" = usuário logado (vê os prazos dele + os do escritório).
  // usuario_id vazio ('') significa "Todos" — só disponível para quem pode ver todos.
  // busca: o campo "Pesquisar" (a frase inteira; o servidor procura em partes, título, nº do processo, pasta, descrição, tipo, responsável...).
  const [filtros, setFiltros]               = useState({ status: '', usuario_id: usuario?.id || '', busca: '', data_de: '', data_ate: '', mostrar_encerrados: false, pagina: 1 });
  const aplicarBusca = useCallback((termo) => setFiltros(f => ({ ...f, busca: termo, pagina: 1 })), []);
  const [usuarios, setUsuarios]             = useState([]); // lista de usuários para o dropdown de Responsável
  const [tipos, setTipos]                   = useState({ tipos: [], subtipos: [] });
  const [carregando, setCarregando]         = useState(false);
  const [modalAberto, setModalAberto]       = useState(false);
  const [prazoEditando, setPrazoEditando]   = useState(null);
  const [prazoEmLeitura, setPrazoEmLeitura] = useState(false); // true = abrir "Detalhes do Prazo" (somente leitura)
  const [prazoCancelando, setPrazoCancelando]   = useState(null);
  const [prazoHistorico, setPrazoHistorico]     = useState(null); // prazo selecionado para ver histórico
  const [prazoVerPub, setPrazoVerPub]           = useState(null); // publicacao_id p/ ler a publicação de origem
  const [confirmar, setConfirmar]               = useState(null);
  const [ordenacao, setOrdenacao]               = useState({ campo: '', direcao: '' }); // cabeçalho clicável

  const LIMITE = 100;

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const { data } = await prazosAPI.listar({ ...filtros, limite: LIMITE, ordenar: ordenacao.campo, direcao: ordenacao.direcao });
      if (data.ok) { setLista(data.dados.registros); setTotal(data.dados.total); }
    } catch { toast.error('Erro ao carregar prazos'); }
    finally { setCarregando(false); }
  }, [filtros, ordenacao]);

  // Clique no cabeçalho da coluna: 1º clique ordena crescente, 2º decrescente, 3º volta à ordem padrão.
  function alternarOrdenacao(campo) {
    setOrdenacao(atual => atual.campo !== campo
      ? { campo, direcao: 'ASC' }
      : atual.direcao === 'ASC' ? { campo, direcao: 'DESC' }
        : { campo: '', direcao: '' });
  }

  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => { prazosAPI.tipos().then(r => setTipos(r.data.dados)); }, []);

  // Lista de usuários do filtro "Responsável" — só carrega para quem pode ver todos
  useEffect(() => {
    if (podeVerTodos) {
      prazosAPI.usuariosFiltro().then(r => setUsuarios(r.data.dados)).catch(() => {});
    }
  }, [podeVerTodos]);

  // Marca o prazo como concluído (também libera o "Fazendo" automaticamente no backend)
  function concluirPrazo(id) {
    setConfirmar({
      titulo: 'Concluir Prazo',
      mensagem: 'Deseja marcar este prazo como Concluído? O status será atualizado para todos os usuários.',
      textoBotao: '✅ Concluir',
      tipo: 'sucesso',
      acao: async () => {
        await prazosAPI.mudarStatus(id, { status: 'concluido' });
        toast.success('Prazo concluído!');
        carregar();
      },
    });
  }

  async function fazerPrazo(p) {
    try {
      await prazosAPI.marcarFazendo(p.id);
      toast.success('Prazo marcado como "Fazendo"');
      carregar();
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao marcar prazo'); }
  }

  async function liberarFazendo(id) {
    try {
      await prazosAPI.liberarFazendo(id);
      toast.success('Prazo liberado');
      carregar();
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao liberar prazo'); }
  }

  // Muda filtro e volta para página 1 (exceto quando muda a própria página)
  function setFiltro(k, v) {
    setFiltros(f => ({ ...f, [k]: v, ...(k !== 'pagina' ? { pagina: 1 } : {}) }));
  }
  // "Vencimento de" sempre empurra o "Até" junto (mesmo padrão da tela Audiências) — o usuário pode depois mudar o "Até" à vontade.
  function setDataDeFiltro(v) {
    setFiltros(f => ({ ...f, data_de: v, data_ate: v, pagina: 1 }));
  }

  function confirmarExcluir(id) {
    setConfirmar({
      titulo: 'Excluir Prazo',
      mensagem: 'Este prazo será removido permanentemente. Esta ação não pode ser desfeita.',
      textoBotao: '🗑️ Excluir',
      tipo: 'perigo',
      acao: async () => {
        await prazosAPI.excluir(id);
        toast.success('Prazo excluído');
        carregar();
      },
    });
  }

  return (
    <div>
      {/* Filtros */}
      <div className="card" style={{marginBottom:'16px'}}>
        <div style={{display:'flex',gap:'12px',flexWrap:'wrap',alignItems:'flex-end'}}>
          <div className="form-group" style={{margin:0}}>
            <label className="form-label">Status</label>
            <select aria-label="Status" className="form-control" value={filtros.status} onChange={e=>setFiltro('status',e.target.value)}>
              <option value="">Todos</option>
              {STATUS_OPCOES.map(s => <option key={s} value={s}>{labelStatus(s)}</option>)}
            </select>
          </div>
          {podeVerTodos && (
            <div className="form-group" style={{margin:0}}>
              <label className="form-label">Responsável</label>
              <select aria-label="Responsável" className="form-control" value={filtros.usuario_id} onChange={e=>setFiltro('usuario_id', e.target.value)}>
                <option value="">Todos</option>
                {usuarios.map(u => <option key={u.id} value={u.id}>{u.nome}</option>)}
              </select>
            </div>
          )}
          <CampoPesquisa valor={filtros.busca} onChange={aplicarBusca} placeholder="Partes, processo, pasta, prazo, tipo..." />
          <div className="form-group" style={{margin:0}}>
            <label className="form-label">Vencimento de</label>
            <input aria-label="Vencimento de" type="date" className="form-control" value={filtros.data_de} onChange={e=>setDataDeFiltro(e.target.value)} />
          </div>
          <div className="form-group" style={{margin:0}}>
            <label className="form-label">Até</label>
            <input aria-label="Até" type="date" className="form-control" value={filtros.data_ate} onChange={e=>setFiltro('data_ate',e.target.value)} />
          </div>
          <label style={{margin:0, marginBottom:'7px', display:'flex', alignItems:'center', gap:'6px',
            cursor:'pointer', userSelect:'none'}}>
            <input type="checkbox" checked={filtros.mostrar_encerrados}
              onChange={e=>setFiltro('mostrar_encerrados', e.target.checked)} />
            <span style={{fontSize:'13px', color:'#475569'}}>Mostrar concluídos e cancelados</span>
          </label>
          <button className="btn btn-secondary" style={{marginBottom:'1px'}}
            onClick={() => { setFiltros({ status: '', usuario_id: usuario?.id || '', busca: '', data_de: '', data_ate: '', mostrar_encerrados: false, pagina: 1 }); }}>
            ✕ Limpar filtros
          </button>
          <button className="btn btn-primary" style={{marginBottom:'1px'}} onClick={() => setModalAberto(true)}>
            + Novo Prazo
          </button>
          <span style={{marginLeft:'auto',color:'#5b6472',fontSize:'13px',marginBottom:'1px'}}>
            {total} prazo(s)
          </span>
        </div>
      </div>

      <div className="card">
        <LegendaEtiquetasPessoais definicoes={etqDefs} filtroAtivo={filtros.etiqueta}
          onFiltrar={(slot) => setFiltros(f => ({ ...f, etiqueta: slot, pagina: 1 }))} />
        {carregando ? <div className="loading">Carregando...</div> : (
          <div className="tabela-wrapper" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
            <table className="tabela tabela-sticky">
              <thead>
                <tr>
                  <CabecalhoOrdenavel campo="processo" ordenacao={ordenacao} onOrdenar={alternarOrdenacao}>Processo</CabecalhoOrdenavel>
                  <CabecalhoOrdenavel campo="pasta" ordenacao={ordenacao} onOrdenar={alternarOrdenacao}>Pasta</CabecalhoOrdenavel>
                  <CabecalhoOrdenavel campo="prazo" ordenacao={ordenacao} onOrdenar={alternarOrdenacao}>Prazo</CabecalhoOrdenavel>
                  <CabecalhoOrdenavel campo="vencimento" ordenacao={ordenacao} onOrdenar={alternarOrdenacao}>Vencimento</CabecalhoOrdenavel>
                  <th>Dias</th>
                  <CabecalhoOrdenavel campo="responsavel" ordenacao={ordenacao} onOrdenar={alternarOrdenacao}>Responsável</CabecalhoOrdenavel>
                  <th>Quem faz</th>
                  <CabecalhoOrdenavel campo="status" ordenacao={ordenacao} onOrdenar={alternarOrdenacao}>Status</CabecalhoOrdenavel>
                  <th style={{ textAlign: 'center' }}>Etiq. Pessoal</th><th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {lista.map(p => {
                  const euFazendo     = p.fazendo_por === usuario?.id;
                  const outroFazendo  = p.fazendo_por && !euFazendo;
                  const ativo         = !['concluido','cancelado'].includes(p.status);
                  return (
                  <tr key={p.id} className={['concluido','cancelado'].includes(p.status) ? '' : corPrazo(p.dias_restantes)}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <NumeroProcessoCopiavel numero={p.processo_numero}
                        href={p.pasta_id ? `/processos/pasta/${p.pasta_id}` : undefined}
                        onAbrir={p.pasta_id ? () => navigate(`/processos/pasta/${p.pasta_id}`) : undefined} />
                    </td>
                    <td>
                      {p.descricao && (
                        <span aria-label="Este prazo tem uma descrição" title={p.descricao}
                          style={{ marginRight: 4 }}>📝</span>
                      )}
                      <span
                        style={{ color: '#2563eb', cursor: 'pointer', textDecoration: 'underline' }}
                        title="Ver detalhes do prazo"
                        onClick={() => { setPrazoEmLeitura(true); setPrazoEditando(p); }}>
                        {p.pasta_numero_fmt} — {p.pasta_titulo}
                      </span>
                    </td>
                    <td>{p.subtipo_nome || p.descricao || '—'}</td>
                    <td>{formatarData(p.data_vencimento)}</td>
                    <td>
                      {/* Prazo concluído ou cancelado não tem mais contagem de dias/atraso — mostra "—".
                          Só os prazos ativos (aberto/fazendo/pendente/agendado/atrasado) exibem dias restantes ou atraso. */}
                      {['concluido','cancelado'].includes(p.status)
                        ? <span>—</span>
                        : p.dias_restantes < 0
                          ? <span className="badge badge-vermelho">{Math.abs(p.dias_restantes)}d atraso</span>
                          : <span>{p.dias_restantes}d</span>
                      }
                    </td>
                    <td>{p.responsavel_nome || 'Escritório'}</td>
                    {/* Coluna "Quem faz" — mostra quem está fazendo ou vazio */}
                    <td>
                      {euFazendo && (
                        <span style={{
                          background:'#7c3aed',color:'#fff',borderRadius:'4px',
                          padding:'2px 7px',fontSize:'12px',fontWeight:600,whiteSpace:'nowrap'
                        }}>
                          ▶ Fazendo — {p.fazendo_por_nome}
                        </span>
                      )}
                      {outroFazendo && (
                        <span style={{
                          background:'#b45309',color:'#fff',borderRadius:'4px',
                          padding:'2px 7px',fontSize:'12px',fontWeight:600,whiteSpace:'nowrap'
                        }}>
                          ▶ {p.fazendo_por_nome}
                        </span>
                      )}
                      {!p.fazendo_por && '—'}
                      <TempoFazendo prazo={p} />
                    </td>
                    <td><span className={`badge ${STATUS_COR[p.status]}`}>{labelStatusPrazo(p.status)}</span></td>
                    <td style={{ textAlign: 'center' }}>
                      <EtiquetaCelula slot={p.etiqueta_pessoal} definicoes={etqDefs} />
                    </td>
                    <td>
                      {/* Todas as ações no menu "⋮". Fazer/Liberar/Concluir seguem as MESMAS regras
                          de antes: ninguém fazendo → Fazer; eu fazendo (ou outro fazendo e eu admin)
                          → Liberar; Concluir em qualquer um desses três casos. */}
                      <MenuAcoes itens={[
                        itemEtiquetasSubmenu({ definicoes: etqDefs, slotAtual: p.etiqueta_pessoal,
                          onMarcar: (slot) => marcarEtq(p.id, slot) }),
                        { label: 'Fazer', icone: '▶',
                          oculto: !(ativo && !p.fazendo_por),
                          onClick: () => fazerPrazo(p) },
                        { label: 'Liberar', icone: '◀',
                          oculto: !(ativo && (euFazendo || (outroFazendo && ehAdmin))),
                          onClick: () => liberarFazendo(p.id) },
                        { label: 'Concluir', icone: '✅',
                          oculto: !(ativo && (!p.fazendo_por || euFazendo || (outroFazendo && ehAdmin))),
                          onClick: () => concluirPrazo(p.id) },
                        { label: 'Gerar documento', icone: '📄',
                          oculto: !temPermissao('documentos','cadastrar') || !ativo,
                          gerarDoc: { ancoraTipo: 'prazo', ancoraId: p.id } },
                        { label: 'Cancelar', icone: '✖',
                          oculto: !ativo,
                          onClick: () => setPrazoCancelando(p) },
                        { label: 'Editar', icone: '✏️',
                          oculto: !(ativo && temPermissao('prazos','alterar') && (!outroFazendo || ehAdmin)),
                          onClick: () => { setPrazoEmLeitura(false); setPrazoEditando(p); } },
                        { label: 'Histórico', icone: '📋',
                          oculto: !temPermissao('prazos','historico'),
                          onClick: () => setPrazoHistorico(p) },
                        { label: 'Ver publicação de origem', icone: '📄',
                          oculto: !p.publicacao_id || !temPermissao('publicacoes','visualizar'),
                          onClick: () => setPrazoVerPub(p.publicacao_id) },
                        { label: 'Excluir', icone: '🗑️', perigo: true,
                          oculto: !(ativo && temPermissao('prazos','excluir') && (!outroFazendo || ehAdmin)),
                          onClick: () => confirmarExcluir(p.id) },
                      ]} />
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
            {lista.length === 0 && <p className="lista-vazia">Nenhum prazo encontrado</p>}
          </div>
        )}

        {/* Barra de paginação */}
        {total > LIMITE && (
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',
                       padding:'12px 4px 0',marginTop:'8px',borderTop:'1px solid #f1f5f9'}}>
            <button
              className="btn btn-secondary"
              disabled={filtros.pagina <= 1}
              onClick={() => setFiltro('pagina', filtros.pagina - 1)}
              style={{padding:'6px 16px',fontSize:'13px'}}>
              ◀ Anterior
            </button>

            <span style={{color:'#5b6472',fontSize:'13px'}}>
              Página <strong>{filtros.pagina}</strong> de <strong>{Math.ceil(total / LIMITE)}</strong>
              &nbsp;·&nbsp;{total} registro(s)
            </span>

            <button
              className="btn btn-secondary"
              disabled={filtros.pagina >= Math.ceil(total / LIMITE)}
              onClick={() => setFiltro('pagina', filtros.pagina + 1)}
              style={{padding:'6px 16px',fontSize:'13px'}}>
              Próximo ▶
            </button>
          </div>
        )}
      </div>

      {confirmar && <ModalConfirmar {...confirmar} onCancelar={() => setConfirmar(null)} />}
      {modalAberto     && <ModalNovoPrazo tipos={tipos} onFechar={(reload) => { setModalAberto(false);    if(reload) carregar(); }} />}
      {prazoEditando   && <ModalEditarPrazo prazo={prazoEditando} tipos={tipos} somenteLeitura={prazoEmLeitura}
        podeEditar={prazoEditando.status !== 'concluido' && prazoEditando.status !== 'cancelado'
          && temPermissao('prazos','alterar')
          && !(prazoEditando.fazendo_por && prazoEditando.fazendo_por !== usuario?.id && !ehAdmin)}
        onFechar={(reload) => { setPrazoEditando(null); setPrazoEmLeitura(false); if(reload) carregar(); }} />}
      {prazoCancelando && <ModalCancelarPrazo prazo={prazoCancelando} onFechar={(reload) => { setPrazoCancelando(null); if(reload) carregar(); }} />}
      {prazoHistorico  && <ModalHistoricoPrazo prazo={prazoHistorico} onFechar={() => setPrazoHistorico(null)} />}
      {prazoVerPub     && <ModalLerPublicacao publicacaoId={prazoVerPub} onFechar={() => setPrazoVerPub(null)} />}
    </div>
  );
}

// ============================================================
// MODAL DE CANCELAMENTO — Coleta o motivo antes de cancelar
// ============================================================
export function ModalCancelarPrazo({ prazo, onFechar }) {
  const [motivo, setMotivo]     = useState('');
  const [salvando, setSalvando] = useState(false);

  async function confirmar() {
    if (!motivo.trim()) return toast.error('Informe o motivo do cancelamento');
    setSalvando(true);
    try {
      await prazosAPI.mudarStatus(prazo.id, { status: 'cancelado', motivo_cancelamento: motivo.trim() });
      toast.success('Prazo cancelado');
      onFechar(true);
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao cancelar'); }
    finally { setSalvando(false); }
  }

  return (
    <div className="modal-overlay">
      <div className="modal-box modal-pequeno">
        <div className="modal-header">
          <h3>Cancelar Prazo</h3>
          <button className="modal-fechar" onClick={() => onFechar(false)}>✕</button>
        </div>
        <div className="modal-body">
          <p style={{marginBottom:'12px',color:'#555'}}>
            <strong>{prazo.subtipo_nome || prazo.descricao || 'Prazo'}</strong><br/>
            Vencimento: {formatarData(prazo.data_vencimento)}
          </p>
          <div className="form-group">
            <label className="form-label">Motivo do cancelamento *</label>
            <textarea aria-label="Motivo do cancelamento" className="form-control" rows={3} value={motivo}
              onChange={e => setMotivo(e.target.value)} maxLength={300}
              placeholder="Descreva o motivo..." style={{resize:'vertical'}} />
            <small style={{ color: '#5b6472' }}>{motivo.length}/300 caracteres</small>
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={() => onFechar(false)}>Voltar</button>
          <button className="btn btn-primary" onClick={confirmar} disabled={salvando}
            style={{background:'#6b7280'}}>
            {salvando ? 'Cancelando...' : 'Confirmar Cancelamento'}
          </button>
        </div>
      </div>
    </div>
  );
}

// processoInicial: { processo_id, numero, titulo } — quando vem da PastaDetalhe já preenchido
// buscaInicial: nº de processo para JÁ pesquisar a pasta (sem travar o campo) — usado quando o
//   prazo nasce de uma publicação e a pasta ainda precisa ser escolhida pelo usuário.
// publicacaoId: vínculo de origem (publicação que gerou o prazo).
// descricaoInicial / quantidadeInicial / tipoDiasInicial: pré-preenchimento vindo de
// uma SUGESTÃO da publicação (nº de dias + descrição; a data de início o usuário confere).
export function ModalNovoPrazo({ tipos, onFechar, processoInicial, buscaInicial, publicacaoId,
                                 descricaoInicial, quantidadeInicial, tipoDiasInicial,
                                 onSalvarRascunho, dataInicioInicial, pastaInicial, vigilanciaInicial }) {
  // ESC fecha esta janela — mas só quando ela é a mais acima (nunca fecha a de trás).
  const overlayRef = useEscFechar(() => onFechar(false));
  const [form, setForm]         = useState({
    tipo_dias: tipoDiasInicial || 'uteis',
    data_inicio: dataInicioInicial || hojeLocal(),
    ...(descricaoInicial ? { descricao: descricaoInicial } : {}),
    ...(quantidadeInicial ? { quantidade: String(quantidadeInicial) } : {}),
    ...(processoInicial ? { processo_id: processoInicial.processo_id, titulo: processoInicial.titulo } : {}),
  });
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso]       = useState(''); // faixa de aviso DENTRO do modal (erros de salvamento)
  const [info, setInfo]         = useState(null); // pequeno modal informativo p/ validações obrigatórias
  // o servidor pergunta se o prazo encerra a vigilância do processo (409, detalhes.codigo = PERGUNTAR_VIGILANCIAS)
  const [pergunta, setPergunta] = useState(null);
  // Refs dos campos obrigatórios — ao fechar o aviso, o foco vai para o campo que faltou
  const procRef        = useRef(null);
  const tipoWrapRef    = useRef(null);
  const subtipoWrapRef = useRef(null);
  const dataInicioRef  = useRef(null);
  const dataFinalRef   = useRef(null);
  // Avisar o criador (você) no sino quando o prazo for concluído. Este modal é só de CRIAÇÃO.
  const [notificarConclusao, setNotificarConclusao] = useState(false);
  // Guarda qual campo o usuário mexeu por último ('dias' ou 'data') para os dois cálculos
  // (dias→data e data→dias) não ficarem se recalculando em loop. Começa null: nada recalcula sozinho.
  // Se a sugestão já trouxe a quantidade de dias, começa em 'dias' para calcular a data final.
  const [modo, setModo] = useState(quantidadeInicial ? 'dias' : null);
  const [pastas, setPastas]         = useState([]);
  const [naoCadastrado, setNaoCadastrado] = useState(false); // pesquisou o número e não achou pasta
  const [buscaPasta, setBuscaPasta] = useState(processoInicial?.numero || buscaInicial || '');
  const [usuarios, setUsuarios]     = useState([]);
  // Cópia local de tipos/subtipos: começa com a prop e é recarregada ao cadastrar um item novo
  const [tiposLocal, setTiposLocal] = useState(tipos);

  const recarregarTipos = useCallback(async () => {
    const r = await prazosAPI.tipos();
    if (r.data.ok) setTiposLocal(r.data.dados);
  }, []);

  useEffect(() => {
    processosAPI.auxiliares().then(r => setUsuarios(r.data.dados.usuarios || []));
    recarregarTipos(); // garante a lista mais atual toda vez que o modal abre
    // Prazo vindo de publicação (sem pasta travada): pesquisa pelo número; se houver
    // uma única pasta, já vem selecionada; se houver várias, mostra as sugestões.
    if (!processoInicial && buscaInicial) preselecionarPorNumero(buscaInicial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recarregarTipos]);

  // CAMINHO DIAS → DATA: quando o usuário digita a Quantidade, calcula a data final.
  // Só roda se o último campo mexido foi 'dias' (evita brigar com o cálculo inverso).
  // 1) Cálculo local imediato (sem feriados) — resultado na hora
  // 2) Consulta banco — corrige com feriados se disponível
  useEffect(() => {
    if (modo !== 'dias') return;
    if (!form.data_inicio || !form.quantidade || parseInt(form.quantidade) <= 0) return;
    const qtd  = parseInt(form.quantidade);
    const data = new Date(form.data_inicio + 'T12:00:00');
    if (form.tipo_dias === 'corridos') {
      data.setDate(data.getDate() + qtd - 1);
    } else {
      const diaInicio = data.getDay();
      let contados = (diaInicio !== 0 && diaInicio !== 6) ? 1 : 0;
      while (contados < qtd) {
        data.setDate(data.getDate() + 1);
        const d = data.getDay();
        if (d !== 0 && d !== 6) contados++;
      }
    }
    setForm(f => ({ ...f, data_final: dataParaIsoLocal(data) }));
    // Resposta atrasada não pode sobrescrever o que a pessoa digitou depois: ao mudar qualquer campo, esta consulta deixa de valer.
    let vale = true;
    prazosAPI.calcularDataFinal(form.data_inicio, form.quantidade, form.tipo_dias)
      .then(r => { if (vale && r.data.ok) setForm(f => ({ ...f, data_final: r.data.dados.data_final })); })
      .catch(() => {});
    return () => { vale = false; };
  }, [modo, form.data_inicio, form.quantidade, form.tipo_dias]);

  // CAMINHO DATA → DIAS: quando o usuário digita a Data final, preenche a Quantidade (só referência).
  // A data final digitada é a que MANDA; aqui só contamos os dias entre início e final.
  useEffect(() => {
    if (modo !== 'data') return;
    if (!form.data_inicio || !form.data_final) return;
    const ini = new Date(form.data_inicio + 'T12:00:00');
    const fim = new Date(form.data_final  + 'T12:00:00');
    if (fim < ini) { setForm(f => ({ ...f, quantidade: '' })); return; } // final antes do início
    let qtd;
    if (form.tipo_dias === 'corridos') {
      qtd = Math.round((fim - ini) / 86400000) + 1; // inclui os dois extremos
    } else {
      qtd = 0;
      const d = new Date(ini);
      while (d <= fim) { const wd = d.getDay(); if (wd !== 0 && wd !== 6) qtd++; d.setDate(d.getDate() + 1); }
    }
    setForm(f => ({ ...f, quantidade: textoQuantidade(qtd) }));
    let vale = true; // resposta atrasada não sobrescreve o que a pessoa digitou depois
    prazosAPI.calcularDias(form.data_inicio, form.data_final, form.tipo_dias)
      .then(r => { if (vale && r.data.ok && r.data.dados.quantidade != null) setForm(f => ({ ...f, quantidade: textoQuantidade(r.data.dados.quantidade) })); })
      .catch(() => {});
    return () => { vale = false; };
  }, [modo, form.data_inicio, form.data_final, form.tipo_dias]);

  async function buscarPastas(termo) {
    if (termo.length < 2) { setPastas([]); setNaoCadastrado(false); return; }
    const { data } = await processosAPI.listarPastas({ busca: termo, limite: 10 });
    if (data.ok) {
      const regs = data.dados.registros || [];
      setPastas(regs);
      setNaoCadastrado(regs.length === 0); // pesquisou e não achou → processo não cadastrado
    }
  }

  // Vindo de publicação: pesquisa a pasta pelo número. Se achar UMA só, já seleciona
  // (resolvendo o processo, quando é único na pasta ou o número bate com o da publicação).
  // Se achar várias, mostra as sugestões. Se não achar nenhuma, marca "não cadastrado".
  async function preselecionarPorNumero(termo) {
    try {
      const { data } = await processosAPI.listarPastas({ busca: termo, limite: 10 });
      if (!data.ok) return;
      const regs = data.dados.registros || [];
      if (regs.length === 1) { await selecionarPasta(regs[0]); }
      else                   { setPastas(regs); setNaoCadastrado(regs.length === 0); }
    } catch {}
  }

  async function selecionarPasta(pasta) {
    const numFmt = String(pasta.numPasta).padStart(4, '0');
    setPastas([]);
    setNaoCadastrado(false);
    set('titulo', `${numFmt} — ${pasta.titulo_proc || ''}`);
    set('processo_id', '');
    try {
      const { data } = await processosAPI.buscarPasta(pasta.id);
      if (data.ok) {
        const procs = data.dados.processos || [];
        const cnj   = buscaPasta.replace(/\D/g, '');
        const match = procs.find(p => p.numProc?.replace(/\D/g, '') === cnj);
        if (match)               set('processo_id', match.id);
        else if (procs.length === 1) set('processo_id', procs[0].id);
      }
    } catch {}
  }

  function set(k, v) { setForm(f => ({...f, [k]: v})); }

  async function salvar(encerrarVigilancias) {
    // Validações obrigatórias: pequeno modal informativo; ao fechar, o foco vai para o campo que faltou.
    // (não repete quando já está respondendo a pergunta das vigilâncias — os campos já foram validados antes)
    if (encerrarVigilancias !== undefined) return salvarDeVerdade(encerrarVigilancias);
    if (!form.processo_id) return setInfo({
      titulo: naoCadastrado ? 'Processo não cadastrado' : 'Processo obrigatório',
      mensagem: naoCadastrado
        ? 'Processo não cadastrado no sistema. Cadastre o processo/pasta antes de criar o prazo — ou use Tarefa/Compromisso, que não dependem de processo.'
        : 'Selecione o processo: pesquise pelo número e escolha a pasta na lista.',
      focar: () => procRef.current?.focus() });
    if (!form.data_inicio)   return setInfo({ titulo: 'Data de início obrigatória', mensagem: 'Informe a data de início.', focar: () => dataInicioRef.current?.focus() });
    if (!form.tipo_prazo_id) return setInfo({ titulo: 'Tipo de prazo obrigatório', mensagem: 'Selecione o tipo de prazo.', focar: () => tipoWrapRef.current?.querySelector('select')?.focus() });
    if (!form.subtipo_id)    return setInfo({ titulo: 'Subtipo obrigatório', mensagem: 'Selecione o subtipo.', focar: () => subtipoWrapRef.current?.querySelector('select')?.focus() });
    if (!form.data_final)    return setInfo({ titulo: 'Data final obrigatória', mensagem: 'Informe a data final (ou a quantidade de dias).', focar: () => dataFinalRef.current?.focus() });
    // Quando aberto pelo registro de ATA, o prazo ainda é apenas um rascunho (nunca pergunta de vigilância: a ata não
    // passa por aqui para gravar).
    if (onSalvarRascunho) {
      setAviso('');
      onSalvarRascunho({ ...form, notificar_conclusao: (notificarConclusao && form.delegado_para) ? 1 : 0 });
      onFechar(false);
      return;
    }
    return salvarDeVerdade();
  }

  async function salvarDeVerdade(encerrarVigilancias) {
    setAviso('');
    setSalvando(true);
    try {
      await prazosAPI.criar({
        ...form, publicacao_id: publicacaoId || null,
        notificar_conclusao: (notificarConclusao && form.delegado_para) ? 1 : 0,
        ...(encerrarVigilancias === undefined ? {} : { encerrar_vigilancias: encerrarVigilancias }),
      });
      toast.success('Prazo criado com sucesso!');
      onFechar(true);
    } catch (err) {
      const resp = err.response?.data;
      if (err.response?.status === 409 && resp?.detalhes?.codigo === 'PERGUNTAR_VIGILANCIAS') {
        const lista = resp.detalhes.vigilancias;
        if (lista && lista.length > 0) { setPergunta(lista); setSalvando(false); return; }
      }
      setPergunta(null);
      setAviso(resp?.mensagem || 'Não foi possível criar o prazo.');
    } finally { setSalvando(false); }
  }

  const subtiposFiltrados = form.tipo_prazo_id
    ? tiposLocal.subtipos.filter(s => String(s.tipo_prazo_id) === String(form.tipo_prazo_id))
    : tiposLocal.subtipos;

  return (
    <>
    <div className="modal-overlay" ref={overlayRef}>
      <div className="modal-box modal-grande">
        <div className="modal-header">
          <h3>{onSalvarRascunho ? 'Cadastrar prazo da ata' : 'Novo Prazo'}</h3>
          <button className="modal-fechar" onClick={() => onFechar(false)}>✕</button>
        </div>
        <div className="modal-body">
          {pastaInicial && (
            <div style={{ marginBottom: '10px', fontSize: '17px', color: '#1e2a3a', fontWeight: 700 }}>
              {pastaInicial}
            </div>
          )}
          {aviso && (
            <div style={{ background:'#fff4e5', border:'1px solid #ffcf99', color:'#8a5300',
              padding:'8px 12px', borderRadius:'6px', fontSize:'13px', marginBottom:'12px' }}>
              {aviso}
            </div>
          )}
          <div className="form-group">
            <label className="form-label">Número do Processo *</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <input aria-label="Número do Processo" className="form-control" ref={procRef} placeholder="0000000-00.0000.0.00.0000"
                value={buscaPasta} maxLength={25}
                style={{ maxWidth: '260px', fontFamily: 'monospace', letterSpacing: '0.5px',
                         ...(processoInicial ? { background: '#f8fafc', cursor: 'default' } : {}) }}
                readOnly={!!processoInicial}
                onChange={processoInicial ? undefined : e => { const masked = mascaraCNJ(e.target.value); setBuscaPasta(masked); buscarPastas(masked); }} />
              {naoCadastrado && !form.processo_id && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px',
                  background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c',
                  fontWeight: 700, fontSize: '12px', padding: '6px 10px', borderRadius: '6px', whiteSpace: 'nowrap' }}>
                  ⚠️ PROCESSO NÃO CADASTRADO
                </span>
              )}
            </div>
            {pastas.length > 0 && (
              <div style={{border:'1px solid #ddd',borderRadius:'6px',marginTop:'4px',maxHeight:'140px',overflowY:'auto',background:'#fff',zIndex:10,position:'relative'}}>
                {pastas.map(p => (
                  <div key={p.id} style={{padding:'8px 12px',cursor:'pointer',borderBottom:'1px solid #f0f0f0'}}
                    onMouseDown={() => selecionarPasta(p)}>
                    <strong>{String(p.numPasta).padStart(4,'0')}</strong> — {p.titulo_proc || '—'}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="form-group">
            <label className="form-label">Titulo</label>
            <input aria-label="Titulo" className="form-control" value={form.titulo||''} readOnly style={{background:'#f8fafc', cursor:'default'}} />
          </div>
          <div className="grid-2">
            <div ref={tipoWrapRef}>
            <SelectComCRUD
              label="Tipo de prazo *"
              nomeEntidade="tipo de prazo"
              exemplo="Recurso"
              placeholder="— Todos os tipos —"
              value={form.tipo_prazo_id||''}
              onChange={v => set('tipo_prazo_id', v)}
              opcoes={tiposLocal.tipos}
              onCriar={async (nome) => {
                const { data } = await prazosAPI.criarTipo({ nome });
                await recarregarTipos();
                return data.dados.id;
              }}
              onEditar={async (id, nome) => {
                await prazosAPI.editarTipo(id, { nome });
                await recarregarTipos();
              }}
              onExcluir={async (id) => {
                await prazosAPI.excluirTipo(id);
                await recarregarTipos();
              }}
            />
            </div>
            <div ref={subtipoWrapRef}>
            <SelectComCRUD
              label="Subtipo *"
              nomeEntidade="subtipo"
              exemplo="Apelação"
              value={form.subtipo_id||''}
              onChange={v => set('subtipo_id', v)}
              opcoes={subtiposFiltrados}
              podeAdicionar={!!form.tipo_prazo_id}
              msgBloqueado="Selecione primeiro o tipo de prazo"
              onCriar={async (nome) => {
                const { data } = await prazosAPI.criarSubtipo({ nome, tipo_prazo_id: form.tipo_prazo_id });
                await recarregarTipos();
                return data.dados.id;
              }}
              onEditar={async (id, nome) => {
                await prazosAPI.editarSubtipo(id, { nome });
                await recarregarTipos();
              }}
              onExcluir={async (id) => {
                await prazosAPI.excluirSubtipo(id);
                await recarregarTipos();
              }}
            />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Descrição</label>
            <textarea aria-label="Descrição" className="form-control" rows={3} maxLength={1000} value={form.descricao||''}
              onChange={e=>set('descricao',e.target.value)}
              onBlur={()=>set('descricao', toTitleCase(form.descricao))}
              placeholder="Descrição adicional..." style={{ resize: 'vertical' }} />
          </div>
          <div className="grid-4">
            <div className="form-group">
              <label className="form-label">Data início *</label>
              <input aria-label="Data início" type="date" className="form-control" ref={dataInicioRef} value={form.data_inicio} onChange={e=>set('data_inicio',e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Quantidade de dias</label>
              <input aria-label="Quantidade de dias" type="number" className="form-control" value={form.quantidade||''} onChange={e=>{ set('quantidade',e.target.value); setModo('dias'); }} />
            </div>
            <div className="form-group">
              <label className="form-label">Tipo de dias</label>
              <select aria-label="Tipo de dias" className="form-control" value={form.tipo_dias} onChange={e=>set('tipo_dias',e.target.value)}>
                <option value="uteis">Dias úteis</option>
                <option value="corridos">Dias corridos</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Data final *</label>
              <input aria-label="Data final" type="date" className="form-control" ref={dataFinalRef} value={form.data_final||''} onChange={e=>{ set('data_final',e.target.value); setModo('data'); }} />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Delegar para</label>
            <SelectPesquisavel
              ariaLabel="Delegar para"
              className="form-control"
              value={form.delegado_para || ''}
              onChange={valor => { set('delegado_para', valor); if (!valor) setNotificarConclusao(false); }}
              opcoes={[{ value: '', label: 'Escritório (sem responsável)' }, ...usuarios.map(u => ({ value: u.id, label: u.nome }))]}
            />
          </div>
          {/* Aviso de conclusão: só faz sentido com um usuário responsável (não para "Escritório") */}
          <div className="form-group" style={{ marginTop: 4 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14,
                            cursor: form.delegado_para ? 'pointer' : 'not-allowed',
                            color: form.delegado_para ? '#111' : '#9ca3af' }}>
              <input type="checkbox" disabled={!form.delegado_para}
                checked={notificarConclusao && !!form.delegado_para}
                onChange={e => setNotificarConclusao(e.target.checked)} />
              🔔 Avisar-me quando este prazo for concluído
              {!form.delegado_para && <span style={{ fontSize: 12 }}>— disponível ao delegar para um usuário</span>}
            </label>
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={() => onFechar(false)}>Cancelar</button>
          <button className="btn btn-primary" onClick={() => salvar()} disabled={salvando}>
            {salvando ? 'Salvando...' : (onSalvarRascunho ? 'Adicionar à ata' : 'Salvar Prazo')}
          </button>
        </div>
      </div>
    </div>
    {pergunta && (
      <PerguntaDasVigilancias
        vigilancias={pergunta}
        sugerida={vigilanciaInicial}
        salvando={salvando}
        onResponder={(encerrar) => salvarDeVerdade(encerrar)}
        onVoltar={() => setPergunta(null)}
      />
    )}
    {info && (
      <div style={{ position: 'relative', zIndex: 2000 }}>
        <ModalInfo {...info} onFechar={() => { const f = info.focar; setInfo(null); if (f) setTimeout(f, 50); }} />
      </div>
    )}
    </>
  );
}

// ============================================================
// MODAL DE EDIÇÃO DE PRAZO
// ============================================================
export function ModalEditarPrazo({ prazo, tipos, onFechar, somenteLeitura = false, podeEditar = true }) {
  // Abre só para ver (Detalhes); o botão Editar libera os campos.
  const [leitura, setLeitura] = useState(somenteLeitura);
  const [form, setForm] = useState({
    subtipo_id:    String(prazo.subtipo_id   || ''),
    tipo_prazo_id: String(prazo.tipo_prazo_id || ''),
    descricao:     prazo.descricao  || '',
    data_inicio:   prazo.data_inicio ? prazo.data_inicio.split('T')[0] : '',
    quantidade:    prazo.quantidade || '',
    tipo_dias:     prazo.tipo_dias  || 'uteis',
    data_final:    prazo.data_vencimento ? prazo.data_vencimento.split('T')[0] : '',
    delegado_para: String(prazo.delegado_para || ''),
  });
  const [salvando, setSalvando] = useState(false);
  const [usuarios, setUsuarios] = useState([]);
  // Avisar o criador (você) no sino quando o prazo for concluído — pré-marcado com o valor salvo.
  const [notificarConclusao, setNotificarConclusao] = useState(!!prazo.notificar_conclusao);
  // Qual campo o usuário mexeu por último ('dias' ou 'data'). Começa null: ao ABRIR a edição,
  // nada recalcula sozinho — preserva a data final e a quantidade que já estavam gravadas.
  const [modo, setModo] = useState(null);
  // Cópia local de tipos/subtipos: começa com a prop e é recarregada ao cadastrar um item novo
  const [tiposLocal, setTiposLocal] = useState(tipos);
  // Avisos DENTRO do modal (padrão do sistema — nunca o toast do canto):
  // faixa laranja para erro vindo do servidor, ModalInfo para campo obrigatório em branco.
  const [aviso, setAviso] = useState('');
  const [info, setInfo]   = useState(null);

  const recarregarTipos = useCallback(async () => {
    const r = await prazosAPI.tipos();
    if (r.data.ok) setTiposLocal(r.data.dados);
  }, []);

  useEffect(() => {
    processosAPI.auxiliares().then(r => setUsuarios(r.data.dados.usuarios || []));
    recarregarTipos(); // garante a lista mais atual toda vez que o modal abre
  }, [recarregarTipos]);

  // CAMINHO DIAS → DATA (só quando o usuário mexeu na Quantidade)
  useEffect(() => {
    if (modo !== 'dias') return;
    if (!form.data_inicio || !form.quantidade || parseInt(form.quantidade) <= 0) return;
    const qtd  = parseInt(form.quantidade);
    const data = new Date(form.data_inicio + 'T12:00:00');
    if (form.tipo_dias === 'corridos') {
      data.setDate(data.getDate() + qtd - 1);
    } else {
      const diaInicio = data.getDay();
      let contados = (diaInicio !== 0 && diaInicio !== 6) ? 1 : 0;
      while (contados < qtd) { data.setDate(data.getDate() + 1); const d = data.getDay(); if (d !== 0 && d !== 6) contados++; }
    }
    setForm(f => ({ ...f, data_final: dataParaIsoLocal(data) }));
    // Resposta atrasada não pode sobrescrever o que a pessoa digitou depois: ao mudar qualquer campo, esta consulta deixa de valer.
    let vale = true;
    prazosAPI.calcularDataFinal(form.data_inicio, form.quantidade, form.tipo_dias)
      .then(r => { if (vale && r.data.ok) setForm(f => ({ ...f, data_final: r.data.dados.data_final })); })
      .catch(() => {});
    return () => { vale = false; };
  }, [modo, form.data_inicio, form.quantidade, form.tipo_dias]);

  // CAMINHO DATA → DIAS (só quando o usuário mexeu na Data final; a data digitada é a que MANDA)
  useEffect(() => {
    if (modo !== 'data') return;
    if (!form.data_inicio || !form.data_final) return;
    const ini = new Date(form.data_inicio + 'T12:00:00');
    const fim = new Date(form.data_final  + 'T12:00:00');
    if (fim < ini) { setForm(f => ({ ...f, quantidade: '' })); return; }
    let qtd;
    if (form.tipo_dias === 'corridos') {
      qtd = Math.round((fim - ini) / 86400000) + 1;
    } else {
      qtd = 0;
      const d = new Date(ini);
      while (d <= fim) { const wd = d.getDay(); if (wd !== 0 && wd !== 6) qtd++; d.setDate(d.getDate() + 1); }
    }
    setForm(f => ({ ...f, quantidade: textoQuantidade(qtd) }));
    let vale = true; // resposta atrasada não sobrescreve o que a pessoa digitou depois
    prazosAPI.calcularDias(form.data_inicio, form.data_final, form.tipo_dias)
      .then(r => { if (vale && r.data.ok && r.data.dados.quantidade != null) setForm(f => ({ ...f, quantidade: textoQuantidade(r.data.dados.quantidade) })); })
      .catch(() => {});
    return () => { vale = false; };
  }, [modo, form.data_inicio, form.data_final, form.tipo_dias]);

  function set(k, v) { setForm(f => ({...f, [k]: v})); }

  async function salvar() {
    if (!form.data_inicio)   return setInfo({ titulo: 'Data de início obrigatória', mensagem: 'Informe a data de início.' });
    if (!form.tipo_prazo_id) return setInfo({ titulo: 'Tipo de prazo obrigatório', mensagem: 'Selecione o tipo de prazo.' });
    if (!form.subtipo_id)    return setInfo({ titulo: 'Subtipo obrigatório', mensagem: 'Selecione o subtipo.' });
    if (!form.data_final)    return setInfo({ titulo: 'Data final obrigatória', mensagem: 'Informe a data final (ou a quantidade de dias).' });
    setAviso('');
    setSalvando(true);
    try {
      await prazosAPI.editar(prazo.id, { ...form, notificar_conclusao: (notificarConclusao && form.delegado_para) ? 1 : 0 });
      toast.success('Prazo atualizado!');
      onFechar(true);
    } catch (err) { setAviso(err.response?.data?.mensagem || 'Não foi possível salvar as alterações do prazo.'); }
    finally { setSalvando(false); }
  }

  const subtiposFiltrados = form.tipo_prazo_id
    ? tiposLocal.subtipos.filter(s => String(s.tipo_prazo_id) === String(form.tipo_prazo_id))
    : tiposLocal.subtipos;

  return (
    <>
    <div className="modal-overlay">
      <div className={`modal-box modal-grande ${leitura ? 'modal-leitura' : ''}`}>
        <div className="modal-header">
          <h3>{leitura ? 'Detalhes do Prazo' : 'Editar Prazo'}</h3>
          <button className="modal-fechar" onClick={() => onFechar(false)}>✕</button>
        </div>
        <div className="modal-body" tabIndex={leitura ? 0 : undefined}>
          {aviso && (
            <div style={{ background:'#fff4e5', border:'1px solid #ffcf99', color:'#8a5300',
              padding:'8px 12px', borderRadius:'6px', fontSize:'13px', marginBottom:'12px' }}>
              {aviso}
            </div>
          )}
          <fieldset disabled={leitura} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Processo</label>
              <input aria-label="Processo" className="form-control" value={prazo.processo_numero || '—'} readOnly
                style={{background:'#f8fafc', cursor:'default', fontFamily:'monospace'}} />
            </div>
            <div className="form-group">
              <label className="form-label">Pasta</label>
              <input aria-label="Pasta" className="form-control" value={`${prazo.pasta_numero_fmt} — ${prazo.pasta_titulo}`} readOnly
                style={{background:'#f8fafc', cursor:'default'}} />
            </div>
          </div>
          <div className="grid-2">
            <SelectComCRUD
              label="Tipo de prazo *"
              nomeEntidade="tipo de prazo"
              exemplo="Recurso"
              value={form.tipo_prazo_id}
              onChange={v => set('tipo_prazo_id', v)}
              opcoes={tiposLocal.tipos}
              onCriar={async (nome) => {
                const { data } = await prazosAPI.criarTipo({ nome });
                await recarregarTipos();
                return data.dados.id;
              }}
              onEditar={async (id, nome) => {
                await prazosAPI.editarTipo(id, { nome });
                await recarregarTipos();
              }}
              onExcluir={async (id) => {
                await prazosAPI.excluirTipo(id);
                await recarregarTipos();
              }}
            />
            <SelectComCRUD
              label="Subtipo *"
              nomeEntidade="subtipo"
              exemplo="Apelação"
              value={form.subtipo_id}
              onChange={v => set('subtipo_id', v)}
              opcoes={subtiposFiltrados}
              podeAdicionar={!!form.tipo_prazo_id}
              msgBloqueado="Selecione primeiro o tipo de prazo"
              onCriar={async (nome) => {
                const { data } = await prazosAPI.criarSubtipo({ nome, tipo_prazo_id: form.tipo_prazo_id });
                await recarregarTipos();
                return data.dados.id;
              }}
              onEditar={async (id, nome) => {
                await prazosAPI.editarSubtipo(id, { nome });
                await recarregarTipos();
              }}
              onExcluir={async (id) => {
                await prazosAPI.excluirSubtipo(id);
                await recarregarTipos();
              }}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Descrição</label>
            <textarea aria-label="Descrição" className="form-control" rows={3} maxLength={1000} value={form.descricao}
              onChange={e=>set('descricao',e.target.value)}
              onBlur={() => set('descricao', toTitleCase(form.descricao))}
              placeholder="Descrição adicional..." style={{ resize: 'vertical' }} />
          </div>
          <div className="grid-4">
            <div className="form-group">
              <label className="form-label">Data início *</label>
              <input aria-label="Data início" type="date" className="form-control" value={form.data_inicio} onChange={e=>set('data_inicio',e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Quantidade de dias</label>
              <input aria-label="Quantidade de dias" type="number" className="form-control" value={form.quantidade} onChange={e=>{ set('quantidade',e.target.value); setModo('dias'); }} />
            </div>
            <div className="form-group">
              <label className="form-label">Tipo de dias</label>
              <select aria-label="Tipo de dias" className="form-control" value={form.tipo_dias} onChange={e=>set('tipo_dias',e.target.value)}>
                <option value="uteis">Dias úteis</option>
                <option value="corridos">Dias corridos</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Data final *</label>
              <input aria-label="Data final" type="date" className="form-control" value={form.data_final||''} onChange={e=>{ set('data_final',e.target.value); setModo('data'); }} />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Delegar para</label>
            <SelectPesquisavel
              ariaLabel="Delegar para"
              className="form-control"
              value={form.delegado_para}
              onChange={valor => { set('delegado_para', valor); if (!valor) setNotificarConclusao(false); }}
              opcoes={[{ value: '', label: 'Escritório (sem responsável)' }, ...usuarios.map(u => ({ value: u.id, label: u.nome }))]}
            />
          </div>
          {/* Aviso de conclusão: só faz sentido com um usuário responsável (não para "Escritório") */}
          <div className="form-group" style={{ marginTop: 4 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14,
                            cursor: form.delegado_para ? 'pointer' : 'not-allowed',
                            color: form.delegado_para ? '#111' : '#9ca3af' }}>
              <input type="checkbox" disabled={!form.delegado_para}
                checked={notificarConclusao && !!form.delegado_para}
                onChange={e => setNotificarConclusao(e.target.checked)} />
              🔔 Avisar-me quando este prazo for concluído
              {!form.delegado_para && <span style={{ fontSize: 12 }}>— disponível ao delegar para um usuário</span>}
            </label>
          </div>
          </fieldset>
        </div>
        <div className="modal-footer">
          {leitura ? (
            <>
              <button className="btn btn-secondary" onClick={() => onFechar(false)}>Fechar</button>
              {podeEditar && <button className="btn btn-primary" onClick={() => setLeitura(false)}>Editar</button>}
            </>
          ) : (
            <>
              <button className="btn btn-secondary" onClick={() => onFechar(false)}>Cancelar</button>
              <button className="btn btn-primary" onClick={salvar} disabled={salvando}>
                {salvando ? 'Salvando...' : 'Salvar Alterações'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
    {info && (
      <div style={{ position: 'relative', zIndex: 2000 }}>
        <ModalInfo {...info} onFechar={() => setInfo(null)} />
      </div>
    )}
    </>
  );
}

// ============================================================
// MODAL DE HISTÓRICO — Linha do tempo completa de um prazo
// Exibe criação, mudanças de status, conclusão e cancelamento
// ============================================================
function ModalHistoricoPrazo({ prazo, onFechar }) {
  const { temPermissao } = useAuth();
  const [historico, setHistorico] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [verPub, setVerPub] = useState(false); // ler a publicação de origem

  useEffect(() => {
    prazosAPI.historico(prazo.id)
      .then(r => { if (r.data.ok) setHistorico(r.data.dados); })
      .catch(() => toast.error('Erro ao carregar histórico'))
      .finally(() => setCarregando(false));
  }, [prazo.id]);

  // Fecha com Escape
  useEffect(() => {
    function handleKey(e) { if (e.key === 'Escape') onFechar(); }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onFechar]);

  // Mapeamento de ícone por tipo de evento para exibição visual
  const corEvento = {
    criacao:  '#0ea5e9',
    status:   '#64748b',
    concluido:'#16a34a',
    cancelado:'#6b7280',
  };

  function corDoEvento(evento) {
    if (evento.descricao?.includes('concluído') || evento.descricao?.includes('Concluído')) return '#16a34a';
    if (evento.descricao?.includes('cancelado') || evento.descricao?.includes('Cancelado')) return '#6b7280';
    if (evento.tipo === 'criacao') return '#0ea5e9';
    return '#64748b';
  }

  return (
    <>
    <div className="modal-overlay">
      <div className="modal-box modal-grande">
        <div className="modal-header">
          <h3>📋 Histórico do Prazo</h3>
          <button className="modal-fechar" onClick={onFechar}>✕</button>
        </div>
        <div className="modal-body">
          {/* Identificação do prazo */}
          <p style={{marginBottom:'20px',color:'#555',fontWeight:600}}>
            {prazo.subtipo_nome || prazo.descricao || `Prazo #${prazo.id}`}
            <span style={{fontWeight:400,color:'#5b6472',marginLeft:'8px'}}>
              — Vencimento: {formatarData(prazo.data_vencimento)}
            </span>
          </p>

          {carregando && <p style={{color:'#5b6472',textAlign:'center',padding:'24px'}}>Carregando...</p>}

          {!carregando && historico && (
            <div style={{position:'relative'}}>
              {/* Linha vertical da timeline */}
              <div style={{
                position:'absolute', left:'19px', top:'8px',
                bottom:'8px', width:'2px', background:'#e2e8f0'
              }} />

              {historico.eventos.map((ev, i) => (
                <div key={i} style={{
                  display:'flex', gap:'16px', alignItems:'flex-start',
                  marginBottom:'20px', position:'relative'
                }}>
                  {/* Bolinha colorida na linha do tempo */}
                  <div style={{
                    width:'40px', height:'40px', borderRadius:'50%', flexShrink:0,
                    background: corDoEvento(ev),
                    display:'flex', alignItems:'center', justifyContent:'center',
                    fontSize:'16px', zIndex:1, boxShadow:'0 0 0 3px #fff'
                  }}>
                    {ev.icone}
                  </div>

                  {/* Conteúdo do evento */}
                  <div style={{
                    flex:1, background:'#f8fafc', borderRadius:'8px',
                    padding:'10px 14px', border:'1px solid #e2e8f0'
                  }}>
                    <div style={{display:'flex', justifyContent:'space-between', alignItems:'flex-start', flexWrap:'wrap', gap:'4px'}}>
                      <strong style={{fontSize:'14px', color:'#1e293b'}}>{ev.descricao}</strong>
                      <span style={{fontSize:'15px', color:'#334155', fontWeight:500, whiteSpace:'nowrap'}}>
                        {ev.data ? formatarDataHora(ev.data) : '—'}
                      </span>
                    </div>
                    <div style={{fontSize:'13px', color:'#5b6472', marginTop:'2px'}}>
                      👤 {ev.usuario}
                    </div>
                    {ev.observacao && (
                      <div style={{
                        marginTop:'6px', fontSize:'13px', color:'#475569',
                        background:'#fff', borderRadius:'4px', padding:'6px 10px',
                        borderLeft:'3px solid #cbd5e1'
                      }}>
                        {ev.observacao}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {historico.eventos.length === 0 && (
                <p className="lista-vazia">Nenhum evento registrado</p>
              )}
            </div>
          )}
        </div>
        <div className="modal-footer">
          {prazo.publicacao_id && temPermissao('publicacoes','visualizar') && (
            <button className="btn btn-outline" onClick={() => setVerPub(true)}>📄 Ver publicação de origem</button>
          )}
          <button className="btn btn-secondary" style={{ marginLeft: 'auto' }} onClick={onFechar}>Fechar</button>
        </div>
      </div>
    </div>
    {verPub && <ModalLerPublicacao publicacaoId={prazo.publicacao_id} onFechar={() => setVerPub(false)} />}
    </>
  );
}
