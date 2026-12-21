// ============================================================
// PÁGINA DE PERÍCIAS
// Fluxo espelhado na audiência: status (agendada/realizada/cancelada/remarcada),
// cancelar, remarcar, histórico. Endereço estruturado (CEP), responsável e
// perito vindo do processo. NÃO tem "registrar ata".
// ============================================================

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { periciasAPI, processosAPI, pessoasAPI, audienciasAPI, authAPI, calendarioAPI } from '../../services/api';
import { formatarData, formatarDataHora, hojeLocal, toTitleCase, mascaraCNJ, mascaraTelefone, truncarTituloProcesso, audienciaJaPassou } from '../../utils/formatters';
import { toast } from 'react-toastify';
import ModalConfirmar from '../../components/ui/ModalConfirmar';
import ModalGerarLote from '../../components/GerarLote';
import MenuAcoes from '../../components/MenuAcoes';
import { useAuth } from '../../context/AuthContext';
import { EtiquetaCelula, LegendaEtiquetasPessoais, itemEtiquetasSubmenu, useEtiquetasPessoais } from '../../components/Etiquetas';
import { ModalPessoa } from '../Pessoas/Pessoas';
import { ModalNovoFreela } from '../Audiencias/Audiencias';
import useEscFechar from '../../hooks/useEscFechar';
import SelectPesquisavel from '../../components/ui/SelectPesquisavel';
import NumeroProcessoCopiavel from '../../components/NumeroProcessoCopiavel';
import CabecalhoOrdenavel from '../../components/ui/CabecalhoOrdenavel';
import CampoPesquisa from '../../components/ui/CampoPesquisa';
import useComunicadoPericia from '../../components/ComunicadoPericia';

// Cor/label do badge conforme o status
function badgeStatus(status) {
  switch (status) {
    case 'realizada': return { cls: 'badge-verde',    txt: 'Realizada' };
    case 'cancelada': return { cls: 'badge-vermelho',  txt: 'Cancelada' };
    case 'remarcada': return { cls: 'badge-amarelo',   txt: 'Remarcada' };
    case 'aguardando_data': return { cls: 'badge-laranja', txt: 'Aguardando data' };
    default:          return { cls: 'badge-azul',      txt: 'Agendada' };
  }
}

function chavePessoaLocal(item) {
  return `${item.tipo_pessoa}:${item.pessoa_id}`;
}

function enderecoResumo(item) {
  const linha1 = [item.logradouro, item.numero].filter(Boolean).join(', ');
  const cidadeUf = [item.cidade, item.estado].filter(Boolean).join('/');
  return [linha1, item.complemento, item.bairro, cidadeUf, item.cep].filter(Boolean).join(' - ');
}

// Endereço do PERITO como local da perícia: copiado para os campos do local manual (a perícia guarda o endereço próprio, como qualquer local manual).
const CAMPOS_LOCAL_MANUAL = ['local', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'estado'];
function localDoPerito(end) {
  if (!end) return null;
  const digitos = String(end.cep || '').replace(/\D/g, '');
  return {
    local: '',   // o local é só o endereço (sem nome de referência)
    cep: digitos.length === 8 ? digitos.replace(/(\d{5})(\d)/, '$1-$2') : (end.cep || ''),
    logradouro: end.logradouro || '', numero: end.numero || '', complemento: end.complemento || '',
    bairro: end.bairro || '', cidade: end.cidade || '', estado: end.estado || '',
  };
}
function localManualIgual(form, alvo) {
  return !!alvo && CAMPOS_LOCAL_MANUAL.every(c => String(form[c] || '').trim() === String(alvo[c] || '').trim());
}

function temEnderecoManual(form) {
  return ['local', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'estado']
    .some(campo => form[campo] && String(form[campo]).trim());
}

export default function Pericias() {
  const navigate = useNavigate();
  const { temPermissao } = useAuth();
  const [lista, setLista]         = useState([]);
  const { defs: etqDefs, marcar: marcarEtq } = useEtiquetasPessoais('pericias', lista, setLista);
  const [total, setTotal]         = useState(0);
  const [filtros, setFiltros]     = useState({ status: '', data_de: '', data_ate: '', busca: '', pagina: 1 });
  const [tipos, setTipos]         = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [modalAberto, setModalAberto] = useState(false);
  const [modalLeitura, setModalLeitura] = useState(false);
  const [editando, setEditando]   = useState(null);
  // Modais de ação
  const [cancelando, setCancelando] = useState(null);  // perícia a cancelar
  const [remarcando, setRemarcando] = useState(null);  // perícia a remarcar
  const [marcandoRemarcada, setMarcandoRemarcada] = useState(null); // perícia a marcar só como remarcada
  const [historicoDe, setHistoricoDe] = useState(null); // perícia p/ ver histórico
  const [confirmar, setConfirmar]   = useState(null);   // { titulo, mensagem, acao, ... }
  // Seleção para geração em lote (IDs das perícias marcadas) + modal do lote
  const [selecionados, setSelecionados] = useState(() => new Set());
  const [loteAberto, setLoteAberto] = useState(false);
  const podeLote = temPermissao('documentos', 'cadastrar'); // quem pode gerar documentos
  const [ordenacao, setOrdenacao] = useState({ campo: '', direcao: '' }); // cabeçalho clicável

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const { data } = await periciasAPI.listar({ ...filtros, limite: 30, ordenar: ordenacao.campo, direcao: ordenacao.direcao });
      if (data.ok) { setLista(data.dados.registros); setTotal(data.dados.total); }
      setSelecionados(new Set()); // troca de página/filtro zera a seleção (evita IDs de outra página)
    } catch { toast.error('Erro ao carregar perícias'); }
    finally { setCarregando(false); }
  }, [filtros, ordenacao]);

  // Clique no cabeçalho da coluna: 1º clique ordena crescente, 2º decrescente, 3º volta à ordem padrão.
  function alternarOrdenacao(campo) {
    setOrdenacao(atual => atual.campo !== campo
      ? { campo, direcao: 'ASC' }
      : atual.direcao === 'ASC' ? { campo, direcao: 'DESC' }
        : { campo: '', direcao: '' });
  }

  // Só perícias agendadas podem entrar no lote (mesma regra do botão "Gerar Doc" individual).
  const elegivelLote = (p) => p.status === 'agendada' || !p.status;
  const idsElegiveis = lista.filter(elegivelLote).map(p => p.id);
  const todosSelecionados = idsElegiveis.length > 0 && idsElegiveis.every(id => selecionados.has(id));

  function alternarSelecao(id) {
    setSelecionados(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }
  function alternarTodos() {
    setSelecionados(s => {
      const n = new Set(s);
      if (todosSelecionados) idsElegiveis.forEach(id => n.delete(id));
      else idsElegiveis.forEach(id => n.add(id));
      return n;
    });
  }

  useEffect(() => { carregar(); }, [carregar]);
  // Comunicar cliente / Reenviar comunicado: abre a janela com Para, Assunto e Mensagem; só "Enviar" dispara o e-mail
  const { pedirComunicado, janelaComunicado } = useComunicadoPericia(() => carregar());
  useEffect(() => {
    periciasAPI.tipos().then(r => { if (r.data.ok) setTipos(r.data.dados); });
  }, []);

  // Abre a edição com a perícia COMPLETA. A linha da lista (listar) não traz o endereço
  // estruturado nem o responsável; sem eles, salvar gravaria NULL e apagaria esses dados.
  async function abrirEdicao(p, leitura = false) {
    try {
      const { data } = await periciasAPI.buscar(p.id);
      if (data.ok) { setEditando(data.dados); setModalLeitura(leitura); setModalAberto(true); }
      else toast.error('Erro ao carregar perícia');
    } catch { toast.error('Erro ao carregar perícia'); }
  }

  // Marca como realizada (com confirmação)
  function pedirMarcarRealizada(p) {
    setConfirmar({
      titulo: 'Marcar como realizada',
      mensagem: `Confirma que a perícia do processo ${p.processo_numero || ''} foi realizada?`,
      textoBotao: 'Marcar como realizada',
      tipo: 'aviso',
      acao: async () => {
        try {
          await periciasAPI.marcarRealizada(p.id);
          toast.success('Perícia marcada como realizada');
          carregar();
        } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao atualizar'); }
      },
    });
  }

  // Excluir (com confirmação)
  function pedirExcluir(p) {
    setConfirmar({
      titulo: 'Excluir perícia',
      mensagem: `Tem certeza que deseja excluir esta perícia? Esta ação não pode ser desfeita.`,
      textoBotao: 'Excluir',
      tipo: 'perigo',
      acao: async () => {
        try {
          await periciasAPI.excluir(p.id);
          toast.success('Perícia excluída');
          carregar();
        } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao excluir'); }
      },
    });
  }

  function setFiltro(k, v) { setFiltros(f => ({...f, [k]: v, pagina: 1})); }
  // "Data de" sempre empurra o "Até" junto (mesmo padrão da tela Audiências) — o usuário pode depois mudar o "Até" à vontade.
  function setDataDeFiltro(v) { setFiltros(f => ({...f, data_de: v, data_ate: v, pagina: 1})); }
  const aplicarBusca = useCallback((termo) => setFiltros(f => ({ ...f, busca: termo, pagina: 1 })), []);

  return (
    <div>
      {/* Filtros */}
      <div className="card" style={{marginBottom:'16px'}}>
        <div style={{display:'flex',gap:'12px',flexWrap:'wrap',alignItems:'flex-end'}}>
          <div className="form-group" style={{margin:0}}>
            <label className="form-label">Status</label>
            <select aria-label="Status" className="form-control" value={filtros.status} onChange={e => setFiltro('status', e.target.value)}>
              <option value="">Todos</option>
              <option value="aguardando_data">Aguardando data</option>
              <option value="agendada">Agendada</option>
              <option value="realizada">Realizada</option>
              <option value="cancelada">Cancelada</option>
              <option value="remarcada">Remarcada</option>
            </select>
          </div>
          <div className="form-group" style={{margin:0}}>
            <label className="form-label">Data de</label>
            <input aria-label="Data de" type="date" className="form-control" value={filtros.data_de}
              onChange={e => setDataDeFiltro(e.target.value)} />
          </div>
          <div className="form-group" style={{margin:0}}>
            <label className="form-label">Até</label>
            <input aria-label="Até" type="date" className="form-control" value={filtros.data_ate}
              onChange={e => setFiltro('data_ate', e.target.value)} />
          </div>
          <CampoPesquisa valor={filtros.busca} onChange={aplicarBusca} placeholder="Partes, processo, pasta, tipo, perito, local..." />
          <button className="btn btn-primary" style={{marginBottom:'1px'}}
            onClick={() => { setEditando(null); setModalAberto(true); }}>
            + Nova Perícia
          </button>
          {/* Geração em lote — só para quem pode gerar documentos; habilita ao marcar perícias */}
          {podeLote && (
            <button className="btn btn-outline" style={{marginBottom:'1px'}}
              disabled={selecionados.size === 0}
              onClick={() => setLoteAberto(true)}>
              📄 Gerar em lote{selecionados.size ? ` (${selecionados.size})` : ''}
            </button>
          )}
          <span style={{marginLeft:'auto',color:'#5b6472',fontSize:'13px',marginBottom:'1px'}}>
            {total} perícia(s)
          </span>
        </div>
      </div>

      <div className="card">
        <LegendaEtiquetasPessoais definicoes={etqDefs} filtroAtivo={filtros.etiqueta}
          onFiltrar={(slot) => setFiltro('etiqueta', slot)} />
        {carregando ? <div className="loading">Carregando...</div> : (
          <div className="tabela-wrapper" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
            <table className="tabela tabela-sticky">
              <thead>
                <tr>
                  {podeLote && (
                    <th style={{width:'32px'}}>
                      {/* Marca/desmarca todas as perícias elegíveis da página */}
                      <input type="checkbox" checked={todosSelecionados}
                        onChange={alternarTodos} disabled={idsElegiveis.length === 0}
                        aria-label="Selecionar todas (agendadas)" title="Selecionar todas (agendadas)" />
                    </th>
                  )}
                  <CabecalhoOrdenavel campo="processo" ordenacao={ordenacao} onOrdenar={alternarOrdenacao}>Processo</CabecalhoOrdenavel>
                  <CabecalhoOrdenavel campo="pasta" ordenacao={ordenacao} onOrdenar={alternarOrdenacao}>Pasta</CabecalhoOrdenavel>
                  <CabecalhoOrdenavel campo="tipo" ordenacao={ordenacao} onOrdenar={alternarOrdenacao}>Tipo</CabecalhoOrdenavel>
                  <CabecalhoOrdenavel campo="data_hora" ordenacao={ordenacao} onOrdenar={alternarOrdenacao}>Data / Hora</CabecalhoOrdenavel>
                  <CabecalhoOrdenavel campo="perito" ordenacao={ordenacao} onOrdenar={alternarOrdenacao}>Perito</CabecalhoOrdenavel>
                  <CabecalhoOrdenavel campo="responsavel" ordenacao={ordenacao} onOrdenar={alternarOrdenacao}>Responsável</CabecalhoOrdenavel>
                  <CabecalhoOrdenavel campo="status" ordenacao={ordenacao} onOrdenar={alternarOrdenacao}>Status</CabecalhoOrdenavel>
                  <th style={{ textAlign: 'center' }}>Etiq. Pessoal</th><th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {lista.map(p => {
                  const bg = badgeStatus(p.status);
                  const agendada = p.status === 'agendada' || !p.status;
                  const aguardandoData = p.status === 'aguardando_data';
                  const historico = p.status === 'cancelada' || p.status === 'remarcada';
                  return (
                    <tr key={p.id}>
                      {podeLote && (
                        <td>
                          {/* Caixinha só nas perícias elegíveis (agendadas) */}
                          {elegivelLote(p) && (
                            <input type="checkbox" aria-label="Selecionar esta perícia" checked={selecionados.has(p.id)}
                              onChange={() => alternarSelecao(p.id)} />
                          )}
                        </td>
                      )}
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {p.processo_numero && p.pasta_id
                          ? <NumeroProcessoCopiavel numero={p.processo_numero}
                            href={`/processos/pasta/${p.pasta_id}`}
                            onAbrir={() => navigate(`/processos/pasta/${p.pasta_id}`)} />
                          : (p.processo_numero || '—')}
                      </td>
                      <td style={{maxWidth:'220px',overflow:'hidden',whiteSpace:'nowrap'}} title={p.pasta_titulo || ''}>
                        {/* Formato padrão do sistema: "0010 — Título" */}
                        {p.pasta_numero || p.pasta_titulo
                          ? <span
                            style={{ color: '#2563eb', cursor: 'pointer', textDecoration: 'underline', fontSize: '14px' }}
                            onClick={() => abrirEdicao(p, true)}>
                            {p.pasta_numero
                              ? `${String(p.pasta_numero).padStart(4,'0')} — ${p.pasta_titulo ? truncarTituloProcesso(p.pasta_titulo) : ''}`
                              : truncarTituloProcesso(p.pasta_titulo)}
                          </span>
                          : '—'}
                      </td>
                      <td>{p.tipo_nome || '—'}</td>
                      <td>
                        <strong>{p.data ? formatarData(p.data) : 'Aguardando data'}</strong>
                        {p.hora && <div style={{fontSize:'12px',color:'#5b6472'}}>{p.hora.slice(0,5)}</div>}
                      </td>
                      <td>{p.perito_nome || '—'}</td>
                      <td>{p.responsavel_nome || '—'}</td>
                      <td><span className={`badge ${bg.cls}`}>{bg.txt}</span></td>
                      <td style={{ textAlign: 'center' }}>
                        <EtiquetaCelula slot={p.etiqueta_pessoal} definicoes={etqDefs} />
                      </td>
                      <td>
                          <MenuAcoes itens={[
                            itemEtiquetasSubmenu({ definicoes: etqDefs, slotAtual: p.etiqueta_pessoal,
                              onMarcar: (slot) => marcarEtq(p.id, slot) }),
                            // Marcar realizada — só quando agendada E a data/hora já chegou
                            { label: 'Marcar realizada', icone: '✅', oculto: !(agendada && audienciaJaPassou(p.data, p.hora)), onClick: () => pedirMarcarRealizada(p) },
                            { label: 'Gerar documento', icone: '📄', oculto: !temPermissao('documentos','cadastrar') || !(agendada || aguardandoData), gerarDoc: { ancoraTipo: 'pericia', ancoraId: p.id } },
                            { label: aguardandoData ? 'Informar data' : 'Editar', icone: '✏️', oculto: !(agendada || aguardandoData), onClick: () => abrirEdicao(p, false) },
                            { label: 'Remarcar', icone: '🔁', oculto: !agendada, onClick: () => setRemarcando(p) },
                            { label: 'Marcar como remarcada', icone: '↪️', oculto: !agendada, onClick: () => setMarcandoRemarcada(p) },
                            { label: 'Cancelar', icone: '✖', oculto: !agendada, onClick: () => setCancelando(p) },
                            { label: p.comunicado_enviado ? 'Reenviar comunicado' : 'Comunicar cliente', icone: '✉', oculto: !agendada, onClick: () => pedirComunicado(p.id, !!p.comunicado_enviado) },
                            { label: 'Histórico', icone: '📋', onClick: () => setHistoricoDe(p) },
                            { label: 'Excluir', icone: '🗑️', perigo: true, oculto: !!historico, onClick: () => pedirExcluir(p) },
                          ]} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {lista.length === 0 && <p className="lista-vazia">Nenhuma perícia encontrada</p>}
          </div>
        )}

        {Math.ceil(total/30) > 1 && (
          <div style={{display:'flex',gap:'8px',marginTop:'16px',justifyContent:'center'}}>
            <button className="btn btn-outline" disabled={filtros.pagina===1}
              onClick={() => setFiltros(f => ({...f, pagina: f.pagina-1}))}>← Anterior</button>
            <span style={{padding:'8px 12px',fontSize:'13px'}}>Página {filtros.pagina}</span>
            <button className="btn btn-outline"
              onClick={() => setFiltros(f => ({...f, pagina: f.pagina+1}))}>Próxima →</button>
          </div>
        )}
      </div>

      {modalAberto && (
        <ModalPericia tipos={tipos} pericia={editando}
          somenteLeitura={modalLeitura}
          podeEditar={temPermissao('pericias','alterar') && (editando?.status === 'agendada' || !editando?.status || editando?.status === 'aguardando_data')}
          onTiposChange={() => periciasAPI.tipos().then(r => { if (r.data.ok) setTipos(r.data.dados); })}
          onFechar={(reload) => { setModalAberto(false); setModalLeitura(false); if(reload) carregar(); }} />
      )}
      {cancelando && (
        <ModalCancelar pericia={cancelando}
          onFechar={(reload) => { setCancelando(null); if(reload) carregar(); }} />
      )}
      {remarcando && (
        <ModalRemarcar pericia={remarcando}
          onFechar={(reload) => { setRemarcando(null); if(reload) carregar(); }} />
      )}
      {marcandoRemarcada && (
        <ModalMarcarRemarcada pericia={marcandoRemarcada}
          onFechar={(reload) => { setMarcandoRemarcada(null); if(reload) carregar(); }} />
      )}
      {historicoDe && (
        <ModalHistorico pericia={historicoDe} onFechar={() => setHistoricoDe(null)} />
      )}
      {confirmar && (
        <ModalConfirmar {...confirmar} onCancelar={() => setConfirmar(null)} />
      )}
      {janelaComunicado}
      {loteAberto && (
        <ModalGerarLote ancoraTipo="pericia" ancoraIds={[...selecionados]}
          onFechar={() => setLoteAberto(false)} />
      )}
    </div>
  );
}

// ============================================================
// MODAL: NOVA / EDITAR PERÍCIA
// ============================================================
// processoInicial (opcional): { processo_id, processo_numero, pasta_titulo } — quando o modal é
// aberto já dentro de um processo (ex.: aba Perícias da pasta), pré-seleciona o processo e dispensa
// a busca de pasta. Default undefined => comportamento idêntico ao da tela de Perícias.
// dataInicial / horaInicial: pré-preenchimento vindo de uma SUGESTÃO da publicação.
export function ModalPericia({ tipos, pericia, processoInicial, dataInicial, horaInicial, onTiposChange, onFechar, somenteLeitura = false, podeEditar = true }) {
  // Abre só para ver (Detalhes); o botão Editar libera os campos.
  const [leitura, setLeitura] = useState(somenteLeitura);
  const overlayRef = useEscFechar(() => onFechar(false)); // ESC fecha esta janela (só quando é a de cima)
  const { temPermissao } = useAuth();
  // Mostra o botão "..." de gerenciar tipos só para quem pode cadastrar/alterar tipos.
  // `temPermissao` só aceita (módulo, ação); submódulo usa chave composta 'pericias.tipos'
  // (mesmo bug encontrado em Audiencias.js na auditoria 02/09, item 14 — a chamada com 3
  // argumentos nunca batia, então só admin/super viam o botão).
  const podeTipos = temPermissao('pericias.tipos', 'cadastrar') || temPermissao('pericias.tipos', 'alterar');
  const [modalTipos, setModalTipos] = useState(false);
  // Inicializa o form. Em edição/aba-da-pasta já vem com processo_id e o título do processo.
  const [form, setForm]       = useState(
    pericia ? { ...pericia, titulo: pericia.pasta_titulo || '' }
    : processoInicial ? {
        processo_id: processoInicial.processo_id,
        titulo: processoInicial.pasta_titulo || '',
        ...(dataInicial ? { data: dataInicial } : {}),
        ...(horaInicial ? { hora: horaInicial } : {}),
      }
    : {}
  );
  const [salvando, setSalvando] = useState(false);
  const [pastas, setPastas]   = useState([]);
  const [reusProcesso, setReusProcesso] = useState([]);
  const [locaisReus, setLocaisReus] = useState(pericia?.locais_reus || []);
  const [localManualAtivo, setLocalManualAtivo] = useState(() => temEnderecoManual(pericia || {}));
  // Campo "Número do Processo" (CNJ) — mesmo padrão do Novo Prazo. Em edição/aba já vem preenchido.
  const [buscaProc, setBuscaProc] = useState(pericia?.processo_numero || processoInicial?.processo_numero || '');
  const [buscandoCep, setBuscandoCep] = useState(false);
  // Perito: lista do processo + busca avulsa (fallback)
  const [peritosProc, setPeritosProc] = useState([]);
  const [peritosBusca, setPeritosBusca] = useState([]);
  const [buscaPerito, setBuscaPerito] = useState(pericia?.perito_nome || '');
  const [enderecoPerito, setEnderecoPerito] = useState(null);   // endereço do perito escolhido (para sugerir o consultório como local)
  const copiaPeritoRef = useRef(null);                          // último endereço de perito copiado para o local manual
  // Selects de pessoas
  const [usuarios, setUsuarios] = useState([]);
  const [advogados, setAdvogados] = useState([]);
  const [auxiliares, setAuxiliares] = useState({ profissoes: [] });
  const [modalPeritoRapido, setModalPeritoRapido] = useState(false);
  const [modalAssistenteFreela, setModalAssistenteFreela] = useState(false);
  const [avisoPericia, setAvisoPericia] = useState('');
  const [reuPendenteSelecionado, setReuPendenteSelecionado] = useState('');
  const [modalCadastroReu, setModalCadastroReu] = useState(null);
  // Confirmação de dia não útil com senha
  const [senhaDiaUtil, setSenhaDiaUtil] = useState(null);
  // Aviso "já existe perícia agendada deste tipo" → { existentes: [{id,data,hora}], obs_auditoria }
  const [periciaJaAgendada, setPericiaJaAgendada] = useState(null);
  // Confirmação "salvar sem perito" (perito não é obrigatório, mas exige confirmação explícita)
  const [confirmarSemPerito, setConfirmarSemPerito] = useState(false);

  useEffect(() => {
    processosAPI.auxiliares().then(r => {
      if (r.data.ok) setUsuarios(r.data.dados.usuarios || []);
    });
    audienciasAPI.advogados().then(r => {
      if (r.data.ok) setAdvogados(r.data.dados || []);
    });
    pessoasAPI.auxiliares().then(r => {
      if (r.data.ok) setAuxiliares(r.data.dados || { profissoes: [] });
    }).catch(() => {});
    // Na edição, já carrega os peritos do processo e o valor do responsável.
    // Quando aberto a partir de um processo (processoInicial), também já carrega os peritos.
    if (pericia?.processo_id) {
      carregarPeritosProcesso(pericia.processo_id);
      carregarReusProcesso(pericia.processo_id);
    }
    else if (processoInicial?.processo_id) {
      carregarPeritosProcesso(processoInicial.processo_id);
      carregarReusProcesso(processoInicial.processo_id);
    }
    if (pericia?.responsavel_valor) setForm(f => ({ ...f, responsavel_id: pericia.responsavel_valor }));
    if (pericia?.assistente_tecnico_valor) setForm(f => ({ ...f, assistente_tecnico_id: pericia.assistente_tecnico_valor }));
  }, []); // eslint-disable-line

  async function carregarReusProcesso(processoId) {
    try {
      const { data } = await periciasAPI.reusProcesso(processoId);
      if (data.ok) {
        const dados = data.dados || [];
        setReusProcesso(dados);
        return dados;
      }
    } catch { /* ignora */ }
    return [];
  }

  const reusPendentesEndereco = reusProcesso.filter(r => r.endereco_incompleto);
  const reuPendenteEscolhido =
    reusPendentesEndereco.find(r => chavePessoaLocal(r) === reuPendenteSelecionado)
    || reusPendentesEndereco[0]
    || null;

  useEffect(() => {
    if (reusPendentesEndereco.length === 0) {
      if (reuPendenteSelecionado) setReuPendenteSelecionado('');
      return;
    }
    if (!reuPendenteSelecionado || !reusPendentesEndereco.some(r => chavePessoaLocal(r) === reuPendenteSelecionado)) {
      setReuPendenteSelecionado(chavePessoaLocal(reusPendentesEndereco[0]));
    }
  }, [reusProcesso]); // eslint-disable-line

  async function carregarPeritosProcesso(processoId) {
    try {
      const { data } = await periciasAPI.peritosProcesso(processoId);
      if (data.ok) setPeritosProc(data.dados);
    } catch { /* ignora */ }
  }

  // Busca pastas/processos pelo número (ou parte) do CNJ — autocomplete do campo "Número do Processo"
  async function buscarPastas(termo) {
    if (termo.length < 2) return setPastas([]);
    const { data } = await processosAPI.listarPastas({ busca: termo, limite: 10 });
    if (data.ok) setPastas(data.dados.registros);
  }

  // Ao escolher um item do autocomplete: preenche o Título (somente leitura), preenche o
  // "Número do Processo" COMPLETO (num_proc do item), resolve o processo_id e carrega os peritos.
  async function selecionarPasta(pasta) {
    const numFmt = String(pasta.numPasta).padStart(4, '0');
    setPastas([]);
    set('titulo', `${numFmt} — ${pasta.titulo_proc || ''}`);
    set('processo_id', '');
    setPeritosProc([]);
    setReusProcesso([]);
    setLocaisReus([]);
    // num_proc = número do processo representativo da pasta (vem completo do backend)
    if (pasta.num_proc) setBuscaProc(pasta.num_proc);
    try {
      const { data } = await processosAPI.buscarPasta(pasta.id);
      if (data.ok) {
        const procs = data.dados.processos || [];
        const soDigitos = s => (s || '').replace(/\D/g, '');
        // 1º) tenta casar exatamente o que foi digitado; 2º) o processo representativo (num_proc);
        // 3º) se a pasta só tem um processo, usa ele.
        const match = procs.find(p => soDigitos(p.numProc) === soDigitos(buscaProc))
                   || procs.find(p => soDigitos(p.numProc) === soDigitos(pasta.num_proc))
                   || (procs.length === 1 ? procs[0] : null);
        if (match) {
          set('processo_id', match.id);
          setBuscaProc(match.numProc || pasta.num_proc || '');   // garante o CNJ completo no campo
          carregarPeritosProcesso(match.id);                      // peritos do processo selecionado
          carregarReusProcesso(match.id);                          // réus disponíveis como local da perícia
        }
      }
    } catch {}
  }

  async function buscarPeritos(termo) {
    if (termo.length < 2) { setPeritosBusca([]); return; }
    const { data } = await pessoasAPI.listarFisicas({ busca: termo, limite: 10, selecao: 1, somente_peritos: 1 });
    if (data.ok) setPeritosBusca(data.dados.registros);
  }

  // Busca endereço por CEP (ViaCEP) — mesmo padrão do cadastro de pessoas
  async function buscarCep(cep) {
    const nums = (cep || '').replace(/\D/g, '');
    if (nums.length !== 8) return;
    setBuscandoCep(true);
    try {
      const r = await fetch(`https://viacep.com.br/ws/${nums}/json/`);
      const d = await r.json();
      if (!d.erro) {
        setForm(f => ({
          ...f,
          logradouro: toTitleCase(d.logradouro || ''),
          bairro:     toTitleCase(d.bairro     || ''),
          cidade:     toTitleCase(d.localidade || ''),
          estado:     d.uf || '',
        }));
      }
    } catch { /* ignora erro de rede */ }
    finally { setBuscandoCep(false); }
  }

  function set(k, v) { setForm(f => ({...f, [k]: v})); }

  // Busca o endereço do perito escolhido (para a opção "Endereço do perito" na lista de locais).
  useEffect(() => {
    if (!form.perito_id) { setEnderecoPerito(null); return undefined; }
    let vivo = true;
    periciasAPI.enderecoPerito(form.perito_id)
      .then(r => { if (vivo) setEnderecoPerito(r.data.ok ? r.data.dados : null); })
      .catch(() => { if (vivo) setEnderecoPerito(null); });
    return () => { vivo = false; };
  }, [form.perito_id]);

  const usandoEnderecoPerito = localManualAtivo && localManualIgual(form, localDoPerito(enderecoPerito));

  function limparLocalManual() {
    setForm(f => ({ ...f, ...Object.fromEntries(CAMPOS_LOCAL_MANUAL.map(c => [c, ''])) }));
    setLocalManualAtivo(false);
  }

  function alternarEnderecoPerito() {
    if (usandoEnderecoPerito) return;
    if (!enderecoPerito || enderecoPerito.endereco_incompleto) return;
    if (temEnderecoManual(form)) {
      setAvisoPericia('O endereço digitado já está preenchido. Apague-o antes de usar o endereço do perito.');
      return;
    }
    const copia = localDoPerito(enderecoPerito);
    copiaPeritoRef.current = copia;
    setLocaisReus([]);
    setAvisoPericia('');
    setForm(f => ({ ...f, ...copia }));
    setLocalManualAtivo(true);
  }

  function selecionarPerito(id, nome) {
    // Trocou o perito: se o local manual ainda é a cópia do endereço do perito anterior, sai junto (não fica o consultório do perito errado).
    if (String(id) !== String(form.perito_id || '') && localManualIgual(form, copiaPeritoRef.current)) { limparLocalManual(); copiaPeritoRef.current = null; }
    set('perito_tipo', 'fisica');
    set('perito_id', id);
    setBuscaPerito(nome);
    setPeritosBusca([]);
  }

  function alternarLocalReu(reu) {
    const chave = chavePessoaLocal(reu);
    // Uma perícia acontece em UM só lugar: escolher um réu troca qualquer outra escolha (outro réu, perito ou endereço digitado).
    if (reu.endereco_incompleto) {
      setAvisoPericia(`O réu "${reu.nome}" está sem endereço completo. Atualize o cadastro antes de usar como local.`);
      return;
    }
    if (locaisReus.some(x => chavePessoaLocal(x) === chave)) return;
    setAvisoPericia('');
    if (localManualAtivo) { limparLocalManual(); copiaPeritoRef.current = null; }
    setLocaisReus([{ tipo_pessoa: reu.tipo_pessoa, pessoa_id: reu.pessoa_id, nome: reu.nome }]);
  }

  function escolherEnderecoDigitado() {
    if (usandoEnderecoPerito) { limparLocalManual(); copiaPeritoRef.current = null; }
    setAvisoPericia('');
    setLocaisReus([]);
    setLocalManualAtivo(true);
  }

  function abrirCadastroReuPendente() {
    if (!reuPendenteEscolhido) return;
    setModalCadastroReu({
      tipo: reuPendenteEscolhido.tipo_pessoa === 'juridica' ? 'juridicas' : 'fisicas',
      pessoa: {
        id: reuPendenteEscolhido.pessoa_id,
        nome: reuPendenteEscolhido.nome,
        razao_social: reuPendenteEscolhido.nome,
      },
    });
  }

  async function fecharCadastroReuPendente(recarregar) {
    const editado = modalCadastroReu;
    setModalCadastroReu(null);
    if (!recarregar || !form.processo_id) return;

    const atualizados = await carregarReusProcesso(form.processo_id);
    const pendentes = atualizados.filter(r => r.endereco_incompleto);
    const chaveEditado = editado?.pessoa
      ? `${editado.tipo === 'juridicas' ? 'juridica' : 'fisica'}:${editado.pessoa.id}`
      : '';
    const proximo = pendentes.find(r => chavePessoaLocal(r) !== chaveEditado) || pendentes[0] || null;

    setReuPendenteSelecionado(proximo ? chavePessoaLocal(proximo) : '');
    setAvisoPericia(
      proximo
        ? 'Cadastro atualizado. Ainda existe réu com endereço pendente.'
        : 'Cadastro atualizado. Todos os réus já estão com endereço completo.'
    );
  }

  async function salvar(confirmadoSemPerito = false) {
    if (!form.processo_id) return toast.error('Número do processo é obrigatório');
    if (!form.data)        return toast.error('Data é obrigatória');
    if (locaisReus.length === 0 && !temEnderecoManual(form)) {
      setAvisoPericia('Informe pelo menos um local para a perícia');
      return;
    }
    if (localManualAtivo && !temEnderecoManual(form)) {
      setAvisoPericia('Preencha o endereço digitado ou escolha outro local');
      return;
    }
    if (locaisReus.length > 1 || (locaisReus.length > 0 && localManualAtivo && temEnderecoManual(form))) {
      setAvisoPericia('A perícia só pode ter um local. Escolha apenas um endereço (réu, perito ou endereço digitado).');
      return;
    }
    setAvisoPericia('');

    // Perito não é obrigatório, mas sem ele exige confirmação explícita do usuário.
    if (!form.perito_id && !confirmadoSemPerito) {
      setConfirmarSemPerito(true);
      return;
    }

    // Regra (15/06): agendar perícia com data retroativa, fim de semana, feriado ou fora do
    // horário de expediente (08:00–18:00) SÓ é permitido com confirmação por senha do usuário.
    const motivos = [];   // o que será mostrado na confirmação
    const obs     = [];   // o que será gravado na auditoria

    // 1) Data retroativa (anterior a hoje)
    const hoje = hojeLocal();
    if (form.data < hoje) {
      const dataFmt = formatarData(form.data);
      motivos.push(`data retroativa (${dataFmt})`);
      obs.push(`data retroativa confirmada com senha (${dataFmt})`);
    }
    // 2) Fora do horário de expediente (08:00–18:00) — só checa se a hora foi informada
    if (form.hora) {
      const h = parseInt(String(form.hora).split(':')[0], 10);
      if (h < 8 || h >= 18) {
        const horaFmt = String(form.hora).slice(0, 5);
        motivos.push(`fora do horário de expediente (${horaFmt})`);
        obs.push(`horário fora do expediente confirmado com senha (${horaFmt})`);
      }
    }
    // 3) Fim de semana / feriado (calendário do sistema)
    try {
      const { data: cal } = await calendarioAPI.verificarDiaUtil(form.data);
      if (cal.ok && !cal.dados.dia_util) {
        const desc = cal.dados.descricao || 'dia não útil';
        motivos.push(desc);
        obs.push(`dia não útil (${desc}) confirmado com senha`);
      }
    } catch { /* se a verificação de calendário falhar, não bloqueia por esse motivo */ }

    // Qualquer condição incomum → exige a senha do usuário antes de salvar
    if (motivos.length > 0) {
      setSenhaDiaUtil({
        descricao: `Esta perícia será agendada com: ${motivos.join('; ')}.`,
        obs: obs.join('; '),
      });
      return;
    }

    await executarSalvar(null);
  }

  // `extra` (só na criação): { remarcar_pericia_id, motivo_remarcacao } ou { confirmar_nova: true }
  async function executarSalvar(obs_auditoria, extra = {}) {
    setSalvando(true);
    let payload = null;
    try {
      payload = {
        ...form,
        responsavel_id: form.responsavel_id || null,
        locais_reus: locaisReus.map(r => ({ tipo_pessoa: r.tipo_pessoa, pessoa_id: r.pessoa_id })),
        obs_auditoria
      };
      if (!localManualAtivo) {
        ['local', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'estado'].forEach(campo => {
          payload[campo] = null;
        });
      }
      if (pericia?.id) {
        await periciasAPI.atualizar(pericia.id, payload);
        toast.success('Perícia atualizada!');
      } else {
        await periciasAPI.criar({ ...payload, ...extra });
        toast.success(extra.remarcar_pericia_id ? 'Perícia remarcada e nova perícia criada!' : 'Perícia criada!');
      }
      onFechar(true);
    } catch (err) {
      const d = err.response?.data;
      // Já existe perícia agendada do mesmo tipo neste processo → pergunta se é remarcação.
      if (err.response?.status === 409 && d?.detalhes?.codigo === 'PERICIA_AGENDADA_EXISTENTE') {
        setPericiaJaAgendada({ existentes: d.detalhes.pericias || [], obs_auditoria });
      } else {
        toast.error(d?.mensagem || 'Erro ao salvar');
      }
    }
    finally { setSalvando(false); }
  }

  return (
    <div className="modal-overlay" ref={overlayRef}>
      <div className={`modal-box modal-grande ${leitura ? 'modal-leitura' : ''}`}>
        <div className="modal-header">
          <h3>{leitura ? 'Detalhes da Perícia' : pericia ? 'Editar Perícia' : 'Nova Perícia'}</h3>
          <button className="modal-fechar" onClick={() => onFechar(false)}>✕</button>
        </div>
        <div className="modal-body" tabIndex={leitura ? 0 : undefined}>
          <fieldset disabled={leitura} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          {/* Número do Processo (CNJ) — mesmo padrão do Novo Prazo. Quando aberto pela aba da
              pasta (processoInicial), o processo é fixo e o campo fica somente leitura. */}
          <div className="form-group">
            <label className="form-label">Número do Processo *</label>
            <input aria-label="Número do Processo" className="form-control" placeholder="0000000-00.0000.0.00.0000"
              value={buscaProc} maxLength={25}
              style={{ maxWidth: '260px', fontFamily: 'monospace', letterSpacing: '0.5px',
                       ...(processoInicial ? { background: '#f8fafc', cursor: 'default' } : {}) }}
              readOnly={!!processoInicial}
              onChange={processoInicial ? undefined : e => {
                const masked = mascaraCNJ(e.target.value);
                setBuscaProc(masked);
                set('processo_id', '');   // limpa seleção anterior até casar de novo
                buscarPastas(masked);
              }} />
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
            <label className="form-label">Título</label>
            <input aria-label="Título" className="form-control" value={form.titulo||''} readOnly
              style={{background:'#f8fafc', cursor:'default'}} />
          </div>

          {avisoPericia && (
            <div style={{background:'#fff7ed',border:'1px solid #fed7aa',borderRadius:8,padding:10,marginBottom:12,color:'#9a3412'}}>
              {avisoPericia}
            </div>
          )}

          <div className="grid-3">
            <div className="form-group">
              <label className="form-label">Tipo de perícia</label>
              <div style={{display:'flex',gap:'6px'}}>
                <SelectPesquisavel
                  ariaLabel="Tipo de perícia"
                  className="form-control"
                  value={form.tipo_pericia_id || ''}
                  onChange={valor => set('tipo_pericia_id', valor)}
                  opcoes={[{ value: '', label: '— Selecione —' }, ...tipos.map(t => ({ value: t.id, label: t.nome }))]}
                />
                {podeTipos && (
                  <button type="button" title="Gerenciar tipos"
                    style={{padding:'0 10px',border:'1px solid #ddd',borderRadius:'6px',background:'#f8fafc',cursor:'pointer',fontSize:'16px',whiteSpace:'nowrap'}}
                    onClick={() => setModalTipos(true)}>…</button>
                )}
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Data *</label>
              <input aria-label="Data" type="date" className="form-control" value={form.data ? String(form.data).slice(0,10) : ''}
                onChange={e => set('data', e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Hora</label>
              <input aria-label="Hora" type="time" className="form-control" value={form.hora ? String(form.hora).slice(0,5) : ''}
                onChange={e => set('hora', e.target.value)} />
            </div>
          </div>

          {/* Perito — pessoa física cuja profissão começa com "Perícia" */}
          <div className="form-group">
            <label className="form-label">Perito</label>
            {peritosProc.length > 0 ? (
              <SelectPesquisavel
                ariaLabel="Perito"
                className="form-control"
                value={form.perito_id ? `fisica:${form.perito_id}` : ''}
                onChange={valor => {
                  if (!valor) { selecionarPerito('', ''); return; }
                  const [tp, pid] = valor.split(':');
                  const sel = peritosProc.find(x => x.tipo_pessoa === tp && String(x.pessoa_id) === pid);
                  selecionarPerito(pid, sel ? sel.nome : '');
                }}
                opcoes={[{ value: '', label: '— Selecione um perito do processo —' }, ...peritosProc.map(x => ({ value: `${x.tipo_pessoa}:${x.pessoa_id}`, label: `${x.nome}${x.telefone ? ` · ${x.telefone}` : ''}${x.email ? ` · ${x.email}` : ''}` }))]}
              />
            ) : (
              <small style={{color:'#5b6472'}}>
                Nenhum perito vinculado a este processo. Busque abaixo ou cadastre pelo botão "...".
              </small>
            )}
            {/* Busca avulsa (caso o perito ainda não esteja no processo) */}
            <div style={{display:'flex',gap:'8px',marginTop:'8px'}}>
              <div style={{flex:1,position:'relative'}}>
                <input className="form-control" placeholder="Buscar perito por nome, telefone ou e-mail..."
                  value={buscaPerito}
                  onChange={e => { setBuscaPerito(e.target.value); buscarPeritos(e.target.value); }} />
                {peritosBusca.length > 0 && (
                  <div style={{position:'absolute',top:'100%',left:0,right:0,background:'#fff',border:'1px solid #ddd',borderRadius:'6px',zIndex:20,maxHeight:'130px',overflowY:'auto',boxShadow:'0 4px 12px rgba(0,0,0,0.1)'}}>
                    {peritosBusca.map(p => (
                      <div key={p.id} style={{padding:'8px 12px',cursor:'pointer',borderBottom:'1px solid #f0f0f0'}}
                        onClick={() => selecionarPerito(p.id, p.nome)}>
                        <strong>{p.nome}</strong>
                        <small style={{display:'block',color:'#5b6472'}}>
                          {p.telefone ? `Tel: ${p.telefone}` : 'Sem telefone principal'}
                          {p.email ? ` · ${p.email}` : ''}
                        </small>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <button type="button" title="Cadastrar perito"
                style={{padding:'0 12px',border:'1px solid #ddd',borderRadius:'6px',background:'#f8fafc',cursor:'pointer',fontSize:'18px'}}
                onClick={() => setModalPeritoRapido(true)}>…</button>
            </div>
          </div>

          {/* Locais da perícia — réus do processo + local manual opcional */}
          <div className="form-group">
            <label className="form-label">Onde será realizada a perícia? *</label>
            {reusPendentesEndereco.length > 0 && (
              <div style={{background:'#fff7ed',border:'1px solid #fed7aa',borderRadius:8,padding:10,marginBottom:10,color:'#9a3412'}}>
                <div style={{fontWeight:700,marginBottom:6}}>
                  {reusPendentesEndereco.length === 1
                    ? 'Existe 1 réu sem endereço completo.'
                    : `Existem ${reusPendentesEndereco.length} réus sem endereço completo.`}
                </div>
                <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
                  <select aria-label="Réu sem endereço completo" className="form-control" style={{maxWidth:420}}
                    value={reuPendenteEscolhido ? chavePessoaLocal(reuPendenteEscolhido) : ''}
                    onChange={e => setReuPendenteSelecionado(e.target.value)}>
                    {reusPendentesEndereco.map(r => (
                      <option key={chavePessoaLocal(r)} value={chavePessoaLocal(r)}>{r.nome}</option>
                    ))}
                  </select>
                  <button type="button" className="btn btn-outline" onClick={abrirCadastroReuPendente}>
                    Abrir cadastro do réu selecionado
                  </button>
                </div>
                <small style={{display:'block',marginTop:6,color:'#b45309'}}>
                  Complete o endereço no cadastro da pessoa. Depois de salvar, esta lista será atualizada aqui.
                </small>
              </div>
            )}
            {reusProcesso.length > 0 ? (
              <div style={{border:'1px solid #e5e7eb',borderRadius:8,padding:10,background:'#fbfdff'}}>
                {reusProcesso.map(r => {
                  const marcado = locaisReus.some(x => chavePessoaLocal(x) === chavePessoaLocal(r));
                  return (
                    <label key={chavePessoaLocal(r)} style={{display:'block',padding:'8px 4px',borderBottom:'1px solid #eef2f7'}}>
                      <input type="radio" name="local-pericia" checked={marcado} disabled={r.endereco_incompleto}
                        onChange={() => alternarLocalReu(r)} style={{marginRight:8}} />
                      <strong>{r.nome}</strong>
                      <small style={{display:'block',marginLeft:24,color:r.endereco_incompleto ? '#b45309' : '#5b6472'}}>
                        {r.endereco_incompleto
                          ? 'Endereço incompleto — edite o cadastro deste réu antes de usar como local.'
                          : enderecoResumo(r)}
                        {r.telefone ? ` · Tel: ${r.telefone}` : ''}
                      </small>
                    </label>
                  );
                })}
              </div>
            ) : (
              <small style={{color:'#5b6472'}}>Nenhum réu carregado para este processo.</small>
            )}
            {/* Endereço do PERITO (consultório): opção de local ao escolher o perito; copia o endereço para o local manual (editável) */}
            {form.perito_id && enderecoPerito && (
              <div style={{border:'1px solid #e5e7eb',borderRadius:8,padding:10,background:'#fbfdff',marginTop:10}}>
                <label style={{display:'block',padding:'4px'}}>
                  <input type="radio" name="local-pericia" checked={usandoEnderecoPerito} disabled={enderecoPerito.endereco_incompleto}
                    onChange={alternarEnderecoPerito} style={{marginRight:8}} />
                  <strong>Endereço do perito — {enderecoPerito.nome}</strong>
                  <small style={{display:'block',marginLeft:24,color:enderecoPerito.endereco_incompleto ? '#b45309' : '#5b6472'}}>
                    {enderecoPerito.endereco_incompleto
                      ? 'Endereço incompleto — complete o cadastro do perito antes de usar como local.'
                      : enderecoPerito.endereco_completo}
                  </small>
                </label>
              </div>
            )}
          </div>

          <div className="form-group">
            <label style={{display:'flex',alignItems:'center',gap:8,cursor:'pointer'}}>
              <input type="radio" name="local-pericia" checked={localManualAtivo && !usandoEnderecoPerito} onChange={escolherEnderecoDigitado} />
              <span>Digitar outro endereço</span>
            </label>
          </div>

          {localManualAtivo && !usandoEnderecoPerito && (
            <>
              <div className="form-group">
                <label className="form-label">Nome/Referência do local</label>
                <input aria-label="Nome/Referência do local" className="form-control" value={form.local||''}
                  onChange={e => set('local', e.target.value)}
                  onBlur={() => set('local', toTitleCase(form.local))}
                  placeholder="Ex: IML Central, Consultório Dr. Fulano, Canteiro de obra..." />
              </div>

              {/* Endereço estruturado (CEP → ViaCEP).
                  autoComplete="off" em todos: impede o navegador de tratar como endereço pessoal
                  e oferecer "salvar endereço" (vale em qualquer micro/navegador, sem config local). */}
              <div className="grid-3">
                <div className="form-group">
                  <label className="form-label">CEP {buscandoCep && <small style={{color:'#2563eb'}}>(buscando...)</small>}</label>
                  <input className="form-control" autoComplete="off" value={form.cep||''}
                    onChange={e => {
                      const v = e.target.value.replace(/\D/g,'').slice(0,8);
                      const fmt = v.length > 5 ? v.replace(/(\d{5})(\d)/,'$1-$2') : v;
                      set('cep', fmt);
                      if (v.length === 8) buscarCep(v);
                    }}
                    placeholder="00000-000" maxLength={9} />
                </div>
                <div className="form-group" style={{gridColumn:'span 2'}}>
                  <label className="form-label">Logradouro</label>
                  <input aria-label="Logradouro" className="form-control" autoComplete="off" value={form.logradouro||''}
                    onChange={e => set('logradouro', e.target.value)} />
                </div>
              </div>
              <div className="grid-3">
                <div className="form-group">
                  <label className="form-label">Número</label>
                  <input aria-label="Número" className="form-control" autoComplete="off" value={form.numero||''}
                    onChange={e => set('numero', e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">Complemento</label>
                  <input aria-label="Complemento" className="form-control" autoComplete="off" value={form.complemento||''}
                    onChange={e => set('complemento', e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">Bairro</label>
                  <input aria-label="Bairro" className="form-control" autoComplete="off" value={form.bairro||''}
                    onChange={e => set('bairro', e.target.value)} />
                </div>
              </div>
              <div className="grid-3">
                <div className="form-group" style={{gridColumn:'span 2'}}>
                  <label className="form-label">Cidade</label>
                  <input aria-label="Cidade" className="form-control" autoComplete="off" value={form.cidade||''}
                    onChange={e => set('cidade', e.target.value)} />
                </div>
                <div className="form-group">
                  <label className="form-label">Estado</label>
                  <input aria-label="Estado" className="form-control" autoComplete="off" value={form.estado||''}
                    onChange={e => set('estado', e.target.value)} placeholder="SP" maxLength={2} />
                </div>
              </div>
            </>
          )}


          {/* Responsável + Assistente técnico */}
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Responsável pela condução</label>
              <SelectPesquisavel
                ariaLabel="Responsável pela condução"
                className="form-control"
                value={form.responsavel_id || ''}
                onChange={valor => set('responsavel_id', valor)}
                opcoes={[{ value: '', label: 'Escritório' }, ...advogados.map(a => ({ value: `${a.origem}:${a.id}`, label: `${a.nome}${a.origem === 'freela' ? ' (freelancer)' : ''}` }))]}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Assistente técnico</label>
              <div style={{ display: 'flex', gap: '6px' }}>
                <SelectPesquisavel ariaLabel="Assistente técnico" className="form-control"
                  value={form.assistente_tecnico_id || ''} onChange={valor => set('assistente_tecnico_id', valor)}
                  opcoes={[{ value: '', label: '— Não definido —' }, ...usuarios.map(u => ({ value: `usuario:${u.id}`, label: u.nome })), ...advogados.filter(a => a.origem === 'freela').map(a => ({ value: `freela:${a.id}`, label: `${a.nome} (freelancer)` }))]} />
                <button type="button" title="Cadastrar freelancer" className="btn btn-outline" style={{ padding: '0 10px' }} onClick={() => setModalAssistenteFreela(true)}>…</button>
              </div>
            </div>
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
              <button className="btn btn-primary" onClick={() => salvar()} disabled={salvando}>
                {salvando ? 'Salvando...' : 'Salvar'}
              </button>
            </>
          )}
        </div>
      </div>

      {modalPeritoRapido && (
        <ModalCadastroPeritoRapido
          profissoes={auxiliares.profissoes || []}
          onFechar={() => setModalPeritoRapido(false)}
          onSalvo={(novo) => {
            selecionarPerito(novo.id, novo.nome);
            setModalPeritoRapido(false);
          }}
        />
      )}
      {modalAssistenteFreela && (
        <ModalNovoFreela titulo="Novo Freelancer — Assistente técnico" exigirProfissao profissoes={auxiliares.profissoes || []}
          onFechar={() => setModalAssistenteFreela(false)}
          onSalvo={async (novoId) => {
            const r = await audienciasAPI.advogados();
            if (r.data.ok) setAdvogados(r.data.dados || []);
            set('assistente_tecnico_id', `freela:${novoId}`);
            setModalAssistenteFreela(false);
          }} />
      )}

      {modalCadastroReu && (
        <ModalPessoa
          tipo={modalCadastroReu.tipo}
          pessoa={modalCadastroReu.pessoa}
          onFechar={fecharCadastroReuPendente}
        />
      )}

      {/* Confirmação "salvar sem perito" */}
      {confirmarSemPerito && (
        <ModalConfirmar
          titulo="Perícia sem perito"
          mensagem="Esta perícia será cadastrada sem os dados do perito. Deseja continuar?"
          textoBotao="Sim, continuar"
          tipo="aviso"
          acao={async () => { setConfirmarSemPerito(false); await salvar(true); }}
          onCancelar={() => setConfirmarSemPerito(false)}
        />
      )}

      {/* Confirmação de dia não útil com senha */}
      {senhaDiaUtil && (
        <ModalConfirmarSenhaDiaUtil
          descricao={senhaDiaUtil.descricao}
          onCancelar={() => setSenhaDiaUtil(null)}
          onConfirmar={async () => { const obs = senhaDiaUtil.obs; setSenhaDiaUtil(null); await executarSalvar(obs); }}
        />
      )}

      {/* Já existe perícia agendada do mesmo tipo neste processo → é remarcação? */}
      {periciaJaAgendada && (
        <ModalPericiaJaAgendada
          existentes={periciaJaAgendada.existentes}
          salvando={salvando}
          onVoltar={() => setPericiaJaAgendada(null)}
          onNaoERemarcacao={async () => { const obs = periciaJaAgendada.obs_auditoria; setPericiaJaAgendada(null); await executarSalvar(obs, { confirmar_nova: true }); }}
          onRemarcacao={async (idAntiga, motivo) => { const obs = periciaJaAgendada.obs_auditoria; setPericiaJaAgendada(null); await executarSalvar(obs, { remarcar_pericia_id: idAntiga, motivo_remarcacao: motivo }); }}
        />
      )}

      {/* Gerenciar tipos de perícia (cadastrar/editar/excluir) — abre por cima */}
      {modalTipos && (
        <ModalGerenciarTipos
          onFechar={() => setModalTipos(false)}
          onAtualizar={onTiposChange}
        />
      )}
    </div>
  );
}

function ModalCadastroPeritoRapido({ profissoes, onFechar, onSalvo }) {
  const overlayRef = useEscFechar(onFechar);
  const peritoProfissoes = (profissoes || []).filter(p => String(p.nome || '').toLowerCase().startsWith('perícia'));
  const [form, setForm] = useState({
    nome: '',
    cpf: '',
    profissao_id: peritoProfissoes[0]?.id || '',
    telefone: '',
    email: '',
    observacoes: '',
  });
  const [salvando, setSalvando] = useState(false);
  const [duplicados, setDuplicados] = useState([]);
  const [confirmarDuplicado, setConfirmarDuplicado] = useState(false);
  const [aviso, setAviso] = useState('');

  function set(k, v) { setForm(f => ({ ...f, [k]: v })); }

  async function salvar() {
    if (!form.nome.trim()) {
      setAviso('Nome do perito é obrigatório');
      return;
    }
    if (!form.profissao_id) {
      setAviso('Cadastre ou selecione uma profissão que comece com "Perícia"');
      return;
    }

    if (!form.cpf && !confirmarDuplicado) {
      try {
        const { data } = await pessoasAPI.listarFisicas({ busca: form.nome.trim(), limite: 5, selecao: 1, somente_peritos: 1 });
        const encontrados = data.ok ? (data.dados.registros || []) : [];
        if (encontrados.length > 0) {
          setDuplicados(encontrados);
          setConfirmarDuplicado(true);
          return;
        }
      } catch { /* se a checagem falhar, deixa seguir para o backend validar */ }
    }

    setSalvando(true);
    try {
      const payload = {
        nome: toTitleCase(form.nome.trim()),
        cpf: form.cpf || null,
        profissao_id: form.profissao_id,
        observacoes: form.observacoes || null,
        telefones: form.telefone ? [{ numero: form.telefone, tipo: 'Celular', principal: true }] : [],
        emails: form.email ? [{ email: form.email, principal: true }] : [],
      };
      const { data } = await pessoasAPI.criarFisica(payload);
      if (data.ok) {
        onSalvo({ id: data.dados.id, nome: payload.nome });
      }
    } catch (err) {
      setAviso(err.response?.data?.mensagem || 'Erro ao cadastrar perito');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="modal-overlay" ref={overlayRef}>
      <div className="modal-box">
        <div className="modal-header">
          <h3>Cadastrar perito</h3>
          <button className="modal-fechar" onClick={onFechar}>✕</button>
        </div>
        <div className="modal-body">
          {aviso && (
            <div style={{background:'#fff7ed',border:'1px solid #fed7aa',borderRadius:8,padding:10,marginBottom:12,color:'#9a3412'}}>
              {aviso}
            </div>
          )}
          <div className="form-group">
            <label className="form-label">Nome *</label>
            <input aria-label="Nome" className="form-control" value={form.nome}
              onChange={e => { set('nome', e.target.value); setConfirmarDuplicado(false); setDuplicados([]); }}
              onBlur={() => set('nome', toTitleCase(form.nome))}
              autoFocus />
          </div>
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">CPF (opcional)</label>
              <input aria-label="CPF (opcional)" className="form-control" value={form.cpf}
                onChange={e => set('cpf', e.target.value)} placeholder="Pode ficar em branco" />
            </div>
            <div className="form-group">
              <label className="form-label">Profissão *</label>
              <SelectPesquisavel ariaLabel="Profissão" className="form-control" value={form.profissao_id}
                onChange={valor => set('profissao_id', valor)}
                opcoes={peritoProfissoes.map(p => ({ value: p.id, label: p.nome }))} />
              {peritoProfissoes.length === 0 && (
                <small style={{color:'#b45309'}}>Nenhuma profissão iniciando com "Perícia" encontrada no cadastro.</small>
              )}
            </div>
          </div>
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Telefone principal</label>
              <input aria-label="Telefone principal" className="form-control" value={form.telefone}
                onChange={e => set('telefone', mascaraTelefone(e.target.value))} placeholder="(11) 99999-9999" />
            </div>
            <div className="form-group">
              <label className="form-label">E-mail principal</label>
              <input aria-label="E-mail principal" className="form-control" type="email" value={form.email}
                onChange={e => set('email', e.target.value)} />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Observações</label>
            <textarea aria-label="Observações" className="form-control" rows={3} value={form.observacoes}
              onChange={e => set('observacoes', e.target.value)} />
          </div>
          {duplicados.length > 0 && (
            <div style={{background:'#fff7ed',border:'1px solid #fed7aa',borderRadius:8,padding:10,fontSize:13,color:'#9a3412'}}>
              Já existe perito parecido. Confira antes de cadastrar outro:
              <ul style={{margin:'6px 0 0 18px'}}>
                {duplicados.map(d => <li key={d.id}>{d.nome}{d.telefone ? ` — ${d.telefone}` : ''}</li>)}
              </ul>
              Se for outro perito mesmo, clique novamente em salvar.
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onFechar}>Cancelar</button>
          <button className="btn btn-primary" onClick={salvar} disabled={salvando}>
            {salvando ? 'Salvando...' : (confirmarDuplicado ? 'Salvar mesmo assim' : 'Salvar')}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// MODAL: GERENCIAR TIPOS DE PERÍCIA (cadastrar / editar / excluir)
// Espelha o gerenciador de tipos da Audiência. Exclusão é soft-delete e
// bloqueada no backend se o tipo estiver em uso por alguma perícia.
// ============================================================
function ModalGerenciarTipos({ onFechar, onAtualizar }) {
  const [tipos, setTipos]       = useState([]);
  const [novoNome, setNovoNome] = useState('');
  const [editando, setEditando] = useState(null); // { id, nome }
  const [salvando, setSalvando] = useState(false);

  useEffect(() => { carregar(); }, []);

  async function carregar() {
    const { data } = await periciasAPI.tipos();
    if (data.ok) setTipos(data.dados);
  }

  async function adicionar() {
    if (!novoNome.trim()) return toast.error('Digite o nome do tipo');
    setSalvando(true);
    try {
      await periciasAPI.criarTipo({ nome: novoNome.trim() });
      setNovoNome('');
      await carregar();
      onAtualizar && onAtualizar();
      toast.success('Tipo adicionado');
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao adicionar'); }
    finally { setSalvando(false); }
  }

  async function salvarEdicao() {
    if (!editando?.nome.trim()) return toast.error('Nome não pode ser vazio');
    setSalvando(true);
    try {
      await periciasAPI.atualizarTipo(editando.id, { nome: editando.nome.trim() });
      setEditando(null);
      await carregar();
      onAtualizar && onAtualizar();
      toast.success('Tipo atualizado');
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao atualizar'); }
    finally { setSalvando(false); }
  }

  async function excluir(id) {
    setSalvando(true);
    try {
      await periciasAPI.excluirTipo(id);
      await carregar();
      onAtualizar && onAtualizar();
      toast.success('Tipo removido');
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Tipo em uso — não pode ser removido'); }
    finally { setSalvando(false); }
  }

  return (
    <div className="modal-overlay" style={{zIndex:200}}>
      <div className="modal-box" style={{maxWidth:'420px'}}>
        <div className="modal-header">
          <h3>Tipos de Perícia</h3>
          <button className="modal-fechar" onClick={onFechar}>✕</button>
        </div>
        <div className="modal-body">
          {/* Adicionar novo tipo */}
          <div style={{display:'flex',gap:'8px',marginBottom:'16px'}}>
            <input className="form-control" placeholder="Novo tipo..."
              value={novoNome}
              onChange={e => setNovoNome(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && adicionar()} />
            <button className="btn btn-primary" onClick={adicionar} disabled={salvando}
              style={{whiteSpace:'nowrap'}}>+ Adicionar</button>
          </div>

          {/* Lista de tipos */}
          {tipos.length === 0
            ? <p className="lista-vazia">Nenhum tipo cadastrado</p>
            : tipos.map(t => (
              <div key={t.id} style={{display:'flex',alignItems:'center',gap:'8px',padding:'7px 0',borderBottom:'1px solid #f0f0f0'}}>
                {editando?.id === t.id ? (
                  <>
                    <input className="form-control" value={editando.nome}
                      onChange={e => setEditando(ed => ({...ed, nome: e.target.value}))}
                      onKeyDown={e => e.key === 'Enter' && salvarEdicao()}
                      autoFocus style={{flex:1}} />
                    <button className="btn btn-primary" onClick={salvarEdicao} disabled={salvando}
                      style={{padding:'4px 10px',fontSize:'12px'}}>✓</button>
                    <button className="btn btn-secondary" onClick={() => setEditando(null)}
                      style={{padding:'4px 10px',fontSize:'12px'}}>✕</button>
                  </>
                ) : (
                  <>
                    <span style={{flex:1,fontSize:'14px'}}>{t.nome}</span>
                    <button onClick={() => setEditando({ id: t.id, nome: t.nome })}
                      style={{background:'none',border:'none',cursor:'pointer',fontSize:'15px',color:'#2563eb'}}
                      title="Editar">✏️</button>
                    <button onClick={() => excluir(t.id)} disabled={salvando}
                      style={{background:'none',border:'none',cursor:'pointer',fontSize:'15px',color:'#dc2626'}}
                      title="Remover">🗑️</button>
                  </>
                )}
              </div>
            ))
          }
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onFechar}>Fechar</button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// MODAL: JÁ EXISTE PERÍCIA AGENDADA DO MESMO TIPO NO PROCESSO
// Pergunta se a nova é uma remarcação. Sim → pede o motivo e a antiga vira "Remarcada"
// junto com o salvamento da nova; Não → salva como perícia adicional.
// ============================================================
function ModalPericiaJaAgendada({ existentes, salvando, onVoltar, onNaoERemarcacao, onRemarcacao }) {
  const [remarcando, setRemarcando] = useState(false);
  const [idAntiga, setIdAntiga] = useState(existentes[0]?.id);
  const [motivo, setMotivo] = useState('');

  function confirmarRemarcacao() {
    if (!motivo.trim()) return toast.error('Informe o motivo da remarcação');
    onRemarcacao(idAntiga, motivo.trim());
  }

  const rotulo = e => `${formatarData(e.data)}${e.hora ? ` ${e.hora}` : ''}`;

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal-box" style={{ maxWidth: '480px' }}>
        <div className="modal-header">
          <h3>Já existe perícia agendada</h3>
          <button className="modal-fechar" onClick={onVoltar}>✕</button>
        </div>
        <div className="modal-body">
          <p style={{ fontSize: '14px', marginBottom: '12px' }}>
            {existentes.length === 1
              ? <>Este processo já tem uma perícia deste tipo agendada para <strong>{rotulo(existentes[0])}</strong>.</>
              : 'Este processo já tem perícias deste tipo agendadas:'}
            {' '}Esta nova perícia é uma <strong>remarcação</strong>?
          </p>
          {existentes.length > 1 && (
            <div className="form-group">
              {existentes.map(e => (
                <label key={e.id} style={{ display: 'block', fontSize: '14px', marginBottom: '4px' }}>
                  <input type="radio" name="pericia-antiga" checked={idAntiga === e.id}
                    onChange={() => setIdAntiga(e.id)} /> {rotulo(e)}
                </label>
              ))}
            </div>
          )}
          {remarcando && (
            <div className="form-group">
              <label className="form-label">Motivo da remarcação *</label>
              <textarea aria-label="Motivo da remarcação" className="form-control" rows={3} value={motivo} autoFocus
                onChange={e => setMotivo(e.target.value)} placeholder="Descreva o motivo..." />
              <small style={{ color: '#6b7280' }}>
                A perícia antiga ficará como <strong>Remarcada</strong> quando a nova for salva.
              </small>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onVoltar} disabled={salvando}>Voltar</button>
          {!remarcando ? (
            <>
              <button className="btn btn-outline" onClick={onNaoERemarcacao} disabled={salvando}>Não, é outra perícia</button>
              <button className="btn btn-primary" onClick={() => setRemarcando(true)} disabled={salvando}>Sim, é remarcação</button>
            </>
          ) : (
            <button className="btn btn-primary" onClick={confirmarRemarcacao} disabled={salvando}>
              {salvando ? 'Salvando...' : 'Confirmar remarcação'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================
// MODAL: CANCELAR PERÍCIA (motivo)
// ============================================================
export function ModalCancelar({ pericia, onFechar }) {
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function confirmar() {
    if (!motivo.trim()) return toast.error('Informe o motivo do cancelamento');
    setSalvando(true);
    try {
      await periciasAPI.cancelar(pericia.id, motivo.trim());
      toast.success('Perícia cancelada');
      onFechar(true);
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao cancelar'); }
    finally { setSalvando(false); }
  }

  return (
    <div className="modal-overlay">
      <div className="modal-box" style={{maxWidth:'480px'}}>
        <div className="modal-header">
          <h3>Cancelar Perícia</h3>
          <button className="modal-fechar" onClick={() => onFechar(false)}>✕</button>
        </div>
        <div className="modal-body">
          <div className="form-group">
            <label className="form-label">Motivo do cancelamento *</label>
            <textarea aria-label="Motivo do cancelamento" className="form-control" rows={3} value={motivo}
              onChange={e => setMotivo(e.target.value)} autoFocus
              placeholder="Descreva o motivo..." />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={() => onFechar(false)}>Voltar</button>
          <button className="btn btn-danger" onClick={confirmar} disabled={salvando}>
            {salvando ? 'Cancelando...' : 'Cancelar perícia'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// MODAL: REMARCAR PERÍCIA (nova data/hora + motivo, valida dia útil)
// ============================================================
export function ModalRemarcar({ pericia, onFechar }) {
  const [dados, setDados] = useState({ nova_data: '', nova_hora: pericia.hora ? String(pericia.hora).slice(0,5) : '', motivo: '' });
  const [salvando, setSalvando] = useState(false);
  const [senhaDiaUtil, setSenhaDiaUtil] = useState(null);

  function set(k, v) { setDados(d => ({...d, [k]: v})); }

  async function confirmar() {
    if (!dados.nova_data)     return toast.error('Informe a nova data');
    if (!dados.motivo.trim()) return toast.error('Informe o motivo da remarcação');

    // Mesma regra do cadastro: data retroativa, fim de semana, feriado ou fora de 08–18h → senha.
    const motivos = [];
    const hoje = hojeLocal();
    if (dados.nova_data < hoje) {
      motivos.push(`data retroativa (${formatarData(dados.nova_data)})`);
    }
    if (dados.nova_hora) {
      const h = parseInt(String(dados.nova_hora).split(':')[0], 10);
      if (h < 8 || h >= 18) motivos.push(`fora do horário de expediente (${String(dados.nova_hora).slice(0,5)})`);
    }
    try {
      const { data: cal } = await calendarioAPI.verificarDiaUtil(dados.nova_data);
      if (cal.ok && !cal.dados.dia_util) motivos.push(cal.dados.descricao || 'dia não útil');
    } catch { /* se falhar, não bloqueia por esse motivo */ }

    if (motivos.length > 0) {
      setSenhaDiaUtil({ descricao: `Esta perícia será remarcada com: ${motivos.join('; ')}.` });
      return;
    }

    await executar();
  }

  async function executar() {
    setSalvando(true);
    try {
      await periciasAPI.remarcar(pericia.id, {
        motivo: dados.motivo.trim(),
        nova_data: dados.nova_data,
        nova_hora: dados.nova_hora || null,
      });
      toast.success('Perícia remarcada');
      onFechar(true);
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao remarcar'); }
    finally { setSalvando(false); }
  }

  return (
    <div className="modal-overlay">
      <div className="modal-box" style={{maxWidth:'480px'}}>
        <div className="modal-header">
          <h3>Remarcar Perícia</h3>
          <button className="modal-fechar" onClick={() => onFechar(false)}>✕</button>
        </div>
        <div className="modal-body">
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Nova data *</label>
              <input aria-label="Nova data" type="date" className="form-control" value={dados.nova_data}
                onChange={e => set('nova_data', e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Nova hora</label>
              <input aria-label="Nova hora" type="time" className="form-control" value={dados.nova_hora}
                onChange={e => set('nova_hora', e.target.value)} />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Motivo da remarcação *</label>
            <textarea aria-label="Motivo da remarcação" className="form-control" rows={3} value={dados.motivo}
              onChange={e => set('motivo', e.target.value)} placeholder="Descreva o motivo..." />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={() => onFechar(false)}>Voltar</button>
          <button className="btn btn-primary" onClick={confirmar} disabled={salvando}>
            {salvando ? 'Remarcando...' : 'Remarcar'}
          </button>
        </div>
      </div>

      {senhaDiaUtil && (
        <ModalConfirmarSenhaDiaUtil
          descricao={senhaDiaUtil.descricao}
          onCancelar={() => setSenhaDiaUtil(null)}
          onConfirmar={async () => { setSenhaDiaUtil(null); await executar(); }}
        />
      )}
    </div>
  );
}

// ============================================================
// MODAL: MARCAR COMO REMARCADA (só troca o status, com motivo — não cria perícia nova)
// Para quando a nova perícia já foi cadastrada à mão.
// ============================================================
export function ModalMarcarRemarcada({ pericia, onFechar }) {
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function confirmar() {
    if (!motivo.trim()) return toast.error('Informe o motivo da remarcação');
    setSalvando(true);
    try {
      await periciasAPI.marcarRemarcada(pericia.id, motivo.trim());
      toast.success('Perícia marcada como remarcada');
      onFechar(true);
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao marcar como remarcada'); }
    finally { setSalvando(false); }
  }

  return (
    <div className="modal-overlay">
      <div className="modal-box" style={{maxWidth:'480px'}}>
        <div className="modal-header">
          <h3>Marcar como remarcada</h3>
          <button className="modal-fechar" onClick={() => onFechar(false)}>✕</button>
        </div>
        <div className="modal-body">
          <p style={{ fontSize: '13px', color: '#6b7280', marginBottom: '12px' }}>
            Esta perícia ficará como <strong>Remarcada</strong> e sairá da agenda. <strong>Nenhuma perícia nova
            é criada</strong> — use quando a nova já foi cadastrada.
          </p>
          <div className="form-group">
            <label className="form-label">Motivo da remarcação *</label>
            <textarea aria-label="Motivo da remarcação" className="form-control" rows={3} value={motivo} autoFocus
              onChange={e => setMotivo(e.target.value)} placeholder="Descreva o motivo..." />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={() => onFechar(false)}>Voltar</button>
          <button className="btn btn-primary" onClick={confirmar} disabled={salvando}>
            {salvando ? 'Salvando...' : 'Marcar como remarcada'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// MODAL: HISTÓRICO DA PERÍCIA (auditoria)
// ============================================================
// Nome que o usuário entende para cada campo gravado no histórico (o que não está aqui aparece como veio).
const ROTULO_CAMPO_HISTORICO = {
  tipo_pericia_id: 'Tipo', perito_id: 'Perito', responsavel_id: 'Responsável', assistente_tecnico_id: 'Assistente técnico',
  data: 'Data', hora: 'Hora', local: 'Local', cep: 'CEP', logradouro: 'Logradouro', numero: 'Número', complemento: 'Complemento',
  bairro: 'Bairro', cidade: 'Cidade', estado: 'Estado', locais_reus: 'Réus como local',
};

export function ModalHistorico({ pericia, onFechar }) {
  const [registros, setRegistros] = useState([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    periciasAPI.historico(pericia.id)
      .then(r => { if (r.data.ok) setRegistros(r.data.dados); })
      .catch(() => toast.error('Erro ao carregar histórico'))
      .finally(() => setCarregando(false));
  }, [pericia.id]);

  return (
    <div className="modal-overlay">
      <div className="modal-box" style={{maxWidth:'560px'}}>
        <div className="modal-header">
          <h3>Histórico da Perícia</h3>
          <button className="modal-fechar" onClick={onFechar}>✕</button>
        </div>
        <div className="modal-body">
          {carregando ? <div className="loading">Carregando...</div> : (
            registros.length === 0 ? <p className="lista-vazia">Nenhum registro de histórico</p> : (
              <div className="tabela-wrapper">
                <table className="tabela">
                  <thead><tr><th>Quando</th><th>Campo</th><th>De</th><th>Para</th><th>Usuário</th></tr></thead>
                  <tbody>
                    {registros.map(r => (
                      <tr key={r.id}>
                        {/* alterado_em é DATETIME completo — formata data+hora juntos (mesmo padrão do histórico de audiência) */}
                        <td style={{whiteSpace:'nowrap'}}>
                          {r.alterado_em ? formatarDataHora(r.alterado_em) : '—'}
                        </td>
                        <td>{ROTULO_CAMPO_HISTORICO[r.campo_alterado] || r.campo_alterado}</td>
                        <td>{r.valor_anterior || '—'}</td>
                        <td>{r.valor_novo || '—'}</td>
                        <td>{r.usuario_nome || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onFechar}>Fechar</button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// MODAL: confirmação de senha para agendar em dia não útil
// ============================================================
function ModalConfirmarSenhaDiaUtil({ descricao, onCancelar, onConfirmar }) {
  const [senha, setSenha] = useState('');
  const [confirmando, setConfirmando] = useState(false);

  async function confirmar() {
    if (!senha) return toast.error('Digite sua senha para confirmar');
    setConfirmando(true);
    try {
      const { data } = await authAPI.verificarSenha({ senha });
      if (data.ok) await onConfirmar();
    } catch (err) {
      toast.error(err.response?.data?.mensagem || 'Senha incorreta');
    } finally {
      setConfirmando(false);
    }
  }

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal-box" style={{ maxWidth: '420px' }}>
        <div className="modal-header">
          <h3>⚠️ Confirmação por senha</h3>
          <button className="modal-fechar" onClick={onCancelar}>✕</button>
        </div>
        <div className="modal-body">
          <p style={{ marginBottom: '16px', color: '#555', fontSize: '14px' }}>
            <strong>{descricao}</strong> Para prosseguir, confirme sua identidade digitando sua senha:
          </p>
          <div className="form-group">
            <label className="form-label">Sua senha *</label>
            <input aria-label="Sua senha" type="password" className="form-control" value={senha}
              onChange={e => setSenha(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && confirmar()}
              autoFocus autoComplete="current-password" />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onCancelar}>Cancelar</button>
          <button className="btn btn-danger" onClick={confirmar} disabled={confirmando}>
            {confirmando ? 'Verificando...' : 'Confirmar'}
          </button>
        </div>
      </div>
    </div>
  );
}
