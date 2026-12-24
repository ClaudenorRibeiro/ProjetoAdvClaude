// ============================================================
// PÁGINA FINANCEIRA (reescrita 15/06/2026 — POR PROCESSO)
// Fluxo: busca pasta -> escolhe processo -> conta corrente (entradas/saídas com saldo)
//        + acordos parcelados (modal-tabela editável) + baixa de parcela (vira entrada).
// ============================================================

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { financeiroAPI, processosAPI, pessoasAPI } from '../../services/api';
import { formatarData, formatarDataHora, formatarMoeda, formatarNumeroPasta, toTitleCase, mascaraMoeda, numeroParaMascaraMoeda, parseMoeda, hojeLocal, mascaraDocumento, formatarContaBancaria, truncarTituloProcesso } from '../../utils/formatters';
import { toast } from 'react-toastify';
import { useAuth } from '../../context/AuthContext';
import ModalConfirmar from '../../components/ui/ModalConfirmar';
import ModalInfo from '../../components/ui/ModalInfo';
import MenuAcoes from '../../components/MenuAcoes';
import { ModalGerar } from '../../components/GerarDocumento';
import { clientesDoProcesso, clienteUnico, destinoClienteDaParcela, contaEscritorioPadrao, formaUnica, destinoSugerido } from './destinoPadrao';
import AtividadeFinanceiro, { ModalHistoricoAcordo } from './AtividadeFinanceiro';
import NotasFiscais from './NotasFiscais';
import { baixarXmlNota, baixarPdfNota, tentarNovamenteNota, excluirNota, ModalCancelarNotaFiscal } from './acoesNotaFiscal';
import { rotuloTipoAcordo, rotuloCurtoTipoAcordo } from './tipoAcordo';
import { recalcularParcelasAoEditarBruto, soNumeroParcelas } from '../../utils/acordoParcelas';

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

// Helpers de cálculo da parcela. Os campos de moeda (valor_bruto, honor_valor fixo, parceria_valor fixo)
// ficam no state como STRING mascarada ("1.000,00"); por isso lemos sempre via parseMoeda.
// Os valores calculados (honorário em %, líquido, parceria em %) são derivados na renderização — não
// são guardados no state, evitando conflito com os campos editáveis.
function honorDaParcela(p) {
  const bruto = parseMoeda(p.valor_bruto);
  if (p.honor_tipo === 'sem') return 0;
  if (p.honor_tipo === 'fixo') return Math.min(parseMoeda(p.honor_valor), bruto);
  return round2(Math.min(bruto * (Number(p.honor_percentual) || 0) / 100, bruto));
}
function liquidoDaParcela(p) {
  return round2(parseMoeda(p.valor_bruto) - honorDaParcela(p));
}
// Soma dos valores de TODOS os parceiros da parcela (p.parcerias: [{tipo, percentual, valor}, ...]).
function somaParceriasParcela(p) {
  const honor = honorDaParcela(p);
  return round2((p.parcerias || []).reduce((soma, pp) => {
    const v = pp.tipo === 'fixo' ? parseMoeda(pp.valor) : round2(honor * (Number(pp.percentual) || 0) / 100);
    return soma + v;
  }, 0));
}

// Ajuste automático das datas das parcelas, usado ao editar uma data na mão (ModalAcordo).
// Mesma regra usada na geração (backend): mensal soma 1 mês de calendário, quinzenal soma 15
// dias corridos, semanal sempre cai no dia da semana escolhido (1=segunda ... 5=sexta).
function somarDiasData(dataIso, n) {
  const [y, m, d] = String(dataIso).slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}
function somarMesesData(dataIso, n) {
  const [y, m, d] = String(dataIso).slice(0, 10).split('-').map(Number);
  const base = new Date(y, (m - 1) + n, 1);
  const ultimoDia = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  const dia = Math.min(d, ultimoDia);
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}
// Próxima ocorrência do dia da semana alvo que seja ESTRITAMENTE depois da data dada (nunca igual/antes).
function proximoDiaSemanaEstrito(dataIso, diaAlvo) {
  const candidato = somarDiasData(dataIso, 1);
  const [y, m, d] = candidato.split('-').map(Number);
  const atual = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const diff = (Number(diaAlvo) - atual + 7) % 7;
  return somarDiasData(candidato, diff);
}
// Ajusta uma data pro dia da semana escolhido: se já cair nele, mantém; senão avança pro próximo.
function ajustarAoDiaSemana(dataIso, diaAlvo) {
  const [y, m, d] = String(dataIso).slice(0, 10).split('-').map(Number);
  const atual = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  if (atual === Number(diaAlvo)) return dataIso;
  return proximoDiaSemanaEstrito(somarDiasData(dataIso, -1), diaAlvo);
}
function proximaDataParcela(dataAnterior, intervaloTipo, intervaloDiaSemana) {
  if (intervaloTipo === 'quinzenal') return somarDiasData(dataAnterior, 15);
  if (intervaloTipo === 'semanal') return proximoDiaSemanaEstrito(dataAnterior, intervaloDiaSemana);
  return somarMesesData(dataAnterior, 1); // 'mensal' (padrão)
}

// Agrupamento do "Saldo" do extrato (coluna que só aparece na última linha de cada grupo).
// Datas são comparadas pelo prefixo YYYY-MM-DD (sem hora/fuso) para não variar por timezone.
function dataIsoDia(valor) {
  const m = String(valor || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[0] : null;
}
function diasDesdeEpoca(iso) {
  const [ano, mes, dia] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(ano, mes - 1, dia) / 86400000);
}
// 'diario': cada data é seu próprio grupo. 'semanal'/'mensal': blocos fixos de 7/30 dias
// corridos, contados a partir da data do PRIMEIRO lançamento do extrato (não é semana/mês
// de calendário, e o bloco não muda dependendo de quando a tela é aberta).
function grupoSaldo(dataLancamento, dataAncora, periodo) {
  const iso = dataIsoDia(dataLancamento);
  if (!iso) return null;
  if (periodo === 'diario') return iso;
  const isoAncora = dataIsoDia(dataAncora);
  if (!isoAncora) return iso;
  const tamanhoBloco = periodo === 'semanal' ? 7 : 30;
  return Math.floor((diasDesdeEpoca(iso) - diasDesdeEpoca(isoAncora)) / tamanhoBloco);
}

export default function Financeiro() {
  const { temPermissao } = useAuth();
  const podeCadastrar = temPermissao('financeiro', 'cadastrar');
  const podeAlterar   = temPermissao('financeiro', 'alterar');
  const podeExcluir   = temPermissao('financeiro', 'excluir');
  const podeRepassar  = temPermissao('financeiro.repasses', 'alterar');   // fazer e desfazer repasses (permissão própria)
  const podeVerAtividade = temPermissao('financeiro', 'historico');       // aba Atividade: quem fez o quê e quando
  const podeVerNfse = temPermissao('notas_fiscais', 'visualizar');
  const podeEmitirNfse = temPermissao('notas_fiscais', 'cadastrar');
  const [nfseConfig, setNfseConfig] = useState(null); // null = ainda não carregou; { ativo, aliquotaSimplesModo, ... }
  useEffect(() => { financeiroAPI.nfseSituacaoAtiva().then(({ data }) => { if (data.ok) setNfseConfig(data.dados); }).catch(() => {}); }, []);
  const nfseAtiva = !!nfseConfig?.ativo;

  const [pastas, setPastas]         = useState([]);
  const [buscaPasta, setBuscaPasta] = useState('');
  const [pastaSel, setPastaSel]     = useState(null);
  const [processos, setProcessos]   = useState([]);
  const [processoId, setProcessoId] = useState('');

  const [conta, setConta]           = useState(null);   // { lancamentos, saldo_total }
  const [acordos, setAcordos]       = useState([]);
  const [carregando, setCarregando] = useState(false);

  const [modalLancamento, setModalLancamento] = useState(false);
  const [lancEditando, setLancEditando]       = useState(null);
  const [histLancamento, setHistLancamento]   = useState(null); // lançamento c/ histórico aberto
  const [modalAcordo, setModalAcordo]         = useState(false);
  const [acordoEditando, setAcordoEditando]   = useState(null);
  const [confirmar, setConfirmar]             = useState(null);
  const [aba, setAba] = useState('processo');   // 'processo' (por processo) | 'repasses' (worklist global)
  const [acordoTipoNovo, setAcordoTipoNovo] = useState('acordo'); // tipo ao criar: 'acordo' | 'alvara' | 'avulso'
  // Guarda contra resposta desatualizada: trocar de processo rápido pode fazer a busca do
  // processo anterior responder DEPOIS da do processo novo e sobrescrever a tela com o
  // saldo/acordos errados (auditoria 23/09).
  const carregarSeqRef = useRef(0);

  async function buscarPastas(termo) {
    if (termo.length < 2) return setPastas([]);
    // apenasComFinanceiro: só o Financeiro liga esse filtro — traz só pastas com algum
    // processo que já teve lançamento/acordo/alvará. As outras telas que reaproveitam esta
    // mesma busca (Perícias, Prazos, Processos, Relatórios, Tarefas) não mandam este
    // parâmetro e continuam vendo todas as pastas, normalmente.
    const { data } = await processosAPI.listarPastas({ busca: termo, limite: 10, apenasComFinanceiro: 1 });
    if (data.ok) setPastas(data.dados.registros);
  }

  async function selecionarPasta(p) {
    setPastas([]);
    setBuscaPasta(`${formatarNumeroPasta(p.numPasta)} — ${p.titulo_proc || ''}`);
    setPastaSel(p);
    setProcessoId('');
    setConta(null);
    setAcordos([]);
    try {
      const { data } = await processosAPI.buscarPasta(p.id);
      if (data.ok) setProcessos(data.dados.processos || []);
    } catch { setProcessos([]); }
  }

  // "✕ Mudar Pasta ou Processo": volta a aba "Por processo" ao estado inicial, sem precisar
  // recarregar a tela nem sair e voltar pelo menu.
  function trocarPastaProcesso() {
    setPastas([]);
    setBuscaPasta('');
    setPastaSel(null);
    setProcessos([]);
    setProcessoId('');
    setConta(null);
    setAcordos([]);
  }

  const carregar = useCallback(async () => {
    if (!processoId) return;
    const minhaSeq = ++carregarSeqRef.current;
    setCarregando(true);
    try {
      const [c, a] = await Promise.all([
        financeiroAPI.buscarConta(processoId, {}),
        financeiroAPI.listarAcordos(processoId),
      ]);
      if (minhaSeq !== carregarSeqRef.current) return; // já saiu outra busca depois desta (trocou de processo)
      if (c.data.ok) setConta(c.data.dados);
      if (a.data.ok) setAcordos(a.data.dados);
    } catch { toast.error('Erro ao carregar financeiro'); }
    finally { if (minhaSeq === carregarSeqRef.current) setCarregando(false); }
  }, [processoId]);

  useEffect(() => { carregar(); }, [carregar]);

  function excluirLancamento(l) {
    setConfirmar({
      titulo: 'Excluir lançamento',
      mensagem: 'Este lançamento será removido permanentemente. Esta ação não pode ser desfeita.',
      textoBotao: 'Excluir', tipo: 'perigo',
      acao: async () => {
        try { await financeiroAPI.excluirLanc(l.id); toast.success('Lançamento removido'); carregar(); }
        catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao excluir'); }
      },
    });
  }

  function excluirAcordo(a) {
    setConfirmar({
      titulo: 'Excluir acordo',
      mensagem: 'O acordo e todas as parcelas serão removidos. Esta ação não pode ser desfeita.',
      textoBotao: 'Excluir', tipo: 'perigo',
      acao: async () => {
        try { await financeiroAPI.excluirAcordo(a.id); toast.success('Acordo excluído'); carregar(); }
        catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao excluir'); }
      },
    });
  }

  const processoSel = processos.find(p => String(p.id) === String(processoId)) || null;

  return (
    <div>
      {/* Abas: financeiro por processo | repasses pendentes (worklist global) */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <button className={`btn ${aba === 'processo' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setAba('processo')}>
          Por processo
        </button>
        <button className={`btn ${aba === 'repasses' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setAba('repasses')}>
          Repasses pendentes
        </button>
        <button className={`btn ${aba === 'consulta' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setAba('consulta')}>
          Consulta
        </button>
        {podeVerAtividade && (
          <button className={`btn ${aba === 'atividade' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setAba('atividade')}>
            Atividade
          </button>
        )}
        {nfseAtiva && podeVerNfse && (
          <button className={`btn ${aba === 'notasFiscais' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setAba('notasFiscais')}>
            Notas Fiscais
          </button>
        )}
      </div>

      {aba === 'repasses' && <RepassesView podeAlterar={podeRepassar} onMudou={carregar} />}
      {aba === 'consulta' && <ConsultaFinanceiro />}
      {aba === 'atividade' && podeVerAtividade && <AtividadeFinanceiro />}
      {aba === 'notasFiscais' && nfseAtiva && podeVerNfse && <NotasFiscais />}

      {aba === 'processo' && (<>
      {/* Seleção pasta -> processo */}
      <div className="card" style={{ marginBottom: '16px' }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div className="form-group" style={{ margin: 0, flex: 1, minWidth: '260px', maxWidth: '420px', position: 'relative' }}>
            <label className="form-label">Pasta</label>
            <input aria-label="Pasta" className="form-control" placeholder="Buscar pasta pelo título ou número..."
              value={buscaPasta}
              onChange={e => { setBuscaPasta(e.target.value); buscarPastas(e.target.value); }} />
            {pastas.length > 0 && (
              <div style={{ border: '1px solid #ddd', borderRadius: '6px', marginTop: '4px', maxHeight: '160px', overflowY: 'auto', background: '#fff', position: 'absolute', zIndex: 10, left: 0, right: 0 }}>
                {pastas.map(p => (
                  <div key={p.id} style={{ padding: '8px 12px', cursor: 'pointer', borderBottom: '1px solid #f0f0f0' }}
                    onMouseDown={() => selecionarPasta(p)}>
                    <strong>{formatarNumeroPasta(p.numPasta)}</strong> — {p.titulo_proc || '—'}
                  </div>
                ))}
              </div>
            )}
          </div>
          {pastaSel && (
            <div className="form-group" style={{ margin: 0, minWidth: '240px' }}>
              <label className="form-label">Processo</label>
              <select aria-label="Processo" className="form-control" value={processoId} onChange={e => setProcessoId(e.target.value)}>
                <option value="">— Selecione o processo —</option>
                {processos.map(p => <option key={p.id} value={p.id}>{p.numProc || `#${p.id}`}</option>)}
              </select>
            </div>
          )}
          {pastaSel && (
            <button className="btn btn-outline" onClick={trocarPastaProcesso} title="Limpa a pasta e o processo escolhidos">
              ✕ Mudar Pasta ou Processo
            </button>
          )}
          {processoId && (
            <div style={{ display: 'flex', gap: '8px' }}>
              {podeCadastrar && (
                <button className="btn btn-outline" onClick={() => { setLancEditando(null); setModalLancamento(true); }}>
                  + Lançamento
                </button>
              )}
              {podeCadastrar && (
                <button className="btn btn-primary" onClick={() => { setAcordoEditando(null); setAcordoTipoNovo('acordo'); setModalAcordo(true); }}>
                  + Novo Acordo
                </button>
              )}
              {podeCadastrar && (
                <button className="btn btn-primary" onClick={() => { setAcordoEditando(null); setAcordoTipoNovo('alvara'); setModalAcordo(true); }}>
                  + Novo Alvará
                </button>
              )}
              {podeCadastrar && (
                <button className="btn btn-primary" onClick={() => { setAcordoEditando(null); setAcordoTipoNovo('avulso'); setModalAcordo(true); }}>
                  + Recebimento Avulso
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {!processoId && (
        <div className="card"><p className="lista-vazia">Selecione uma pasta e um processo para ver o financeiro</p></div>
      )}

      {processoId && carregando && <div className="card"><div className="loading">Carregando...</div></div>}

      {processoId && !carregando && conta && (
        <>
          {/* ===== ACORDOS ===== */}
          {acordos.length > 0 && (
            <div className="card" style={{ marginBottom: '16px' }}>
              <h3 style={{ marginTop: 0 }}>Acordos, Alvarás e Recebimentos Avulsos</h3>
              {acordos.map(a => (
                <AcordoBloco key={a.id} acordo={a}
                  podeAlterar={podeAlterar} podeExcluir={podeExcluir}
                  onEditar={() => { setAcordoEditando(a.id); setModalAcordo(true); }}
                  onExcluir={() => excluirAcordo(a)}
                  onMudou={carregar}
                  numProc={processoSel?.numProc} nfseAtiva={nfseAtiva} podeEmitirNfse={podeEmitirNfse} nfseConfig={nfseConfig} />
              ))}
            </div>
          )}

          {/* ===== EXTRATO (conta corrente) ===== */}
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0 }}>Conta corrente {processoSel ? `— ${processoSel.numProc || ''}` : ''}</h3>
              <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                <div style={{ fontSize: '12px', color: '#5b6472' }}>Saldo</div>
                <strong style={{ fontSize: '20px', color: (conta.saldo_total || 0) >= 0 ? '#047857' : '#dc2626' }}>
                  {formatarMoeda(conta.saldo_total || 0)}
                </strong>
              </div>
            </div>
            <ExtratoContaCorrente conta={conta} podeAlterar={podeAlterar} podeExcluir={podeExcluir}
              onEditar={l => { setLancEditando(l); setModalLancamento(true); }}
              onHistorico={setHistLancamento}
              onExcluir={excluirLancamento} />
          </div>
        </>
      )}
      </>)}

      {confirmar && <ModalConfirmar {...confirmar} onCancelar={() => setConfirmar(null)} />}
      {modalLancamento && processoId && (
        <ModalLancamento processoId={processoId} lancamento={lancEditando}
          onFechar={(reload) => { setModalLancamento(false); setLancEditando(null); if (reload) carregar(); }} />
      )}
      {modalAcordo && processoId && (
        <ModalAcordo processoId={processoId} acordoId={acordoEditando} tipo={acordoTipoNovo}
          onFechar={(reload) => { setModalAcordo(false); setAcordoEditando(null); if (reload) carregar(); }} />
      )}
      {histLancamento && (
        <ModalHistoricoLancamento lancamento={histLancamento} onFechar={() => setHistLancamento(null)} />
      )}
    </div>
  );
}

// Extrato da conta corrente do processo (Diário/Semanal/Mensal + tabela Data, Descrição, Tipo, Entrada, Saída, Saldo, Ações).
// Peça ÚNICA: usada na tela Financeiro (Por processo) e na aba Financeiro da pasta, para as duas mostrarem o mesmo extrato.
// O agrupamento da coluna Saldo ('diario' | 'semanal' | 'mensal') é escolhido aqui dentro.
export function ExtratoContaCorrente({ conta, podeAlterar, podeExcluir, onEditar, onHistorico, onExcluir }) {
  const [periodoSaldo, setPeriodoSaldo] = useState('diario');
  const lista = conta.lancamentos || [];
  const dataAncora = lista[0]?.data;
  return (
    <>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        {[['diario', 'Diário'], ['semanal', 'Semanal'], ['mensal', 'Mensal']].map(([chave, nome]) => (
          <button key={chave} className={`btn ${periodoSaldo === chave ? 'btn-primary' : 'btn-outline'}`} style={{ fontSize: 12, padding: '4px 10px' }}
            onClick={() => setPeriodoSaldo(chave)}>{nome}</button>
        ))}
      </div>
      <div className="tabela-wrapper" tabIndex={0} role="region" aria-label="Lançamentos da conta corrente">
        <table className="tabela">
          <thead>
            <tr>
              <th>Data</th><th>Descrição</th><th>Tipo</th>
              <th style={{ textAlign: 'right' }}>Entrada</th>
              <th style={{ textAlign: 'right' }}>Saída</th>
              <th style={{ textAlign: 'right' }}>Saldo</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((l, i) => {
              const ehAcordo = l.origem !== 'manual';
              const grupoAtual = grupoSaldo(l.data, dataAncora, periodoSaldo);
              const grupoProximo = i + 1 < lista.length ? grupoSaldo(lista[i + 1].data, dataAncora, periodoSaldo) : null;
              const ultimoDoGrupo = grupoProximo === null || grupoProximo !== grupoAtual;
              return (
                <tr key={l.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatarData(l.data)}</td>
                  <td>{l.descricao}</td>
                  <td>
                    <span className={`badge ${l.tipo === 'entrada' ? 'badge-verde' : 'badge-vermelho'}`}>
                      {l.tipo === 'entrada' ? 'Entrada' : 'Saída'}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }} className="valor-positivo">
                    {l.tipo === 'entrada' ? `+${formatarMoeda(l.valor)}` : ''}
                  </td>
                  <td style={{ textAlign: 'right' }} className="valor-negativo">
                    {l.tipo === 'saida' ? `−${formatarMoeda(l.valor)}` : ''}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: ultimoDoGrupo ? 600 : 400 }}>
                    {ultimoDoGrupo && (
                      <span style={{ color: (l.saldo_acumulado || 0) >= 0 ? '#047857' : '#dc2626' }}>
                        {formatarMoeda(l.saldo_acumulado)}
                      </span>
                    )}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {ehAcordo ? (
                      <span style={{ fontSize: '11px', color: '#5b6472' }}>(parcela de acordo)</span>
                    ) : (
                      <MenuAcoes itens={[
                        { label: 'Editar', icone: '✏️', oculto: !podeAlterar, onClick: () => onEditar(l) },
                        { label: 'Histórico', icone: '📋', onClick: () => onHistorico(l) },
                        { label: 'Excluir', icone: '🗑️', perigo: true, oculto: !podeExcluir, onClick: () => onExcluir(l) },
                      ]} />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {lista.length === 0 && <p className="lista-vazia">Nenhum lançamento neste processo</p>}
      </div>
    </>
  );
}

// ============================================================
// REPASSES PENDENTES — worklist global (parcelas recebidas do réu que
// ainda falta repassar ao cliente e/ou ao parceiro). Cada pendência vira
// uma linha (uma parcela com cliente E parceiro pendentes gera 2 linhas).
// ============================================================
// Pendentes: uma linha por repasse que ainda FALTA (cliente e/ou parceiro), da parcela OU da
// multa dela. Prefixa a key com a origem: parcela e multa podem ter o MESMO id (id da multa
// devolvido pelo backend é o id da própria parcela — é 1 multa por parcela).
export function montarPendentes(parcelas) {
  const out = [];
  for (const p of parcelas) {
    const origem = p.origem || 'parcela';
    if (Number(p.valor_liquido) > 0 && !p.repasse_cliente_em)
      out.push({ key: `c${origem}${p.id}`, parcela: p, tipo: 'cliente', beneficiario: 'Cliente', valor: p.valor_liquido, origem });
    for (const pp of (p.parcerias_pendentes || []))
      out.push({ key: `p${origem}${p.id}_${pp.id}`, parcela: p, tipo: 'parceiro', parceriaId: pp.id,
                 pessoaTipo: pp.pessoa_tipo, pessoaId: pp.pessoa_id, beneficiario: pp.nome || 'Parceiro', valor: pp.valor, origem });
  }
  return out;
}

// Concluídos: uma linha por repasse JÁ FEITO (com data, forma e quem fez), da parcela OU da multa.
// Pode haver mais de um parceiro por parcela/multa — cada um vira a sua própria linha.
export function montarConcluidos(parcelas) {
  const out = [];
  for (const p of parcelas) {
    const origem = p.origem || 'parcela';
    if (p.repasse_cliente_em)
      out.push({ key: `c${origem}${p.id}`, parcela: p, tipo: 'cliente', beneficiario: 'Cliente', valor: p.valor_liquido,
                 data: p.repasse_cliente_em, forma: p.repasse_cliente_forma_nome, quem: p.repasse_cliente_por_nome,
                 observacao: p.repasse_cliente_observacao, origem });
    for (const pp of (p.parcerias_feitas || []))
      out.push({ key: `p${origem}${p.id}_${pp.id}`, parcela: p, tipo: 'parceiro', parceriaId: pp.id,
                 pessoaTipo: pp.pessoa_tipo, pessoaId: pp.pessoa_id, beneficiario: pp.nome || 'Parceiro', valor: pp.valor,
                 data: pp.repasse_em, forma: pp.repasse_forma_nome, quem: pp.repasse_por_nome,
                 observacao: pp.repasse_observacao, origem });
  }
  return out;
}

// `processoId`: na aba Financeiro da pasta a lista mostra SÓ os repasses desse processo (sem as colunas Processo/Pasta e sem moldura própria);
// sem ele é a tela geral. `subInicial` = 'pendentes' | 'concluidos'. `versao`: quando quem usa a lista muda (ex.: repasse feito pelo menu da parcela), sobe o número e a lista recarrega.
export function RepassesView({ podeAlterar, onMudou, processoId, subInicial = 'pendentes', versao = 0 }) {
  const embutido = !!processoId;
  const { temPermissao } = useAuth();
  const [sub, setSub] = useState(subInicial);         // 'pendentes' | 'concluidos'
  const [pendentes, setPendentes] = useState(null);
  const [concluidos, setConcluidos] = useState(null);
  const [repassando, setRepassando] = useState(null);   // linha aguardando o modal de repasse
  const [historicoDe, setHistoricoDe] = useState(null); // parcela com histórico aberto

  const carregar = useCallback(async () => {
    try {
      const [pend, conc] = await Promise.all([financeiroAPI.repassesPendentes(processoId), financeiroAPI.repassesConcluidos(processoId)]);
      if (pend.data.ok) setPendentes(montarPendentes(pend.data.dados));
      if (conc.data.ok) setConcluidos(montarConcluidos(conc.data.dados));
    } catch { toast.error('Erro ao carregar repasses'); setPendentes([]); setConcluidos([]); }
  }, [processoId]);
  useEffect(() => { carregar(); }, [carregar, versao]);
  // Dentro da pasta, quem usa a lista recarrega tudo (inclusive esta lista, pela `versao`); na tela geral a lista recarrega a si mesma.
  const aposMudar = async () => { if (embutido) await onMudou?.(); else await Promise.all([carregar(), onMudou?.()]); };

  async function confirmarRepasse(dados) {
    try {
      const corpo = { tipo: repassando.tipo, ...dados, ...(repassando.tipo === 'parceiro' ? { parceria_id: repassando.parceriaId } : {}) };
      if (repassando.origem === 'multa') await financeiroAPI.registrarRepasseMulta(repassando.parcela.id, corpo);
      else await financeiroAPI.registrarRepasse(repassando.parcela.id, corpo);
      toast.success('Repasse registrado'); setRepassando(null);
      await aposMudar();
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao repassar'); }
  }
  async function desfazerRepasse(l) {
    try {
      const corpo = { tipo: l.tipo, ...(l.tipo === 'parceiro' ? { parceria_id: l.parceriaId } : {}) };
      if (l.origem === 'multa') await financeiroAPI.desfazerRepasseMulta(l.parcela.id, corpo);
      else await financeiroAPI.desfazerRepasse(l.parcela.id, corpo);
      toast.success('Repasse desfeito');
      await aposMudar();
    }
    catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao desfazer repasse'); }
  }

  // Células comuns de identificação do processo/pasta/parcela
  const colProc = (p) => (
    <>
      {!embutido && <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{p.numProc || '—'}</td>}
      {!embutido && (
        <td style={{ fontSize: 12, color: '#555', maxWidth: 220, overflow: 'hidden', whiteSpace: 'nowrap' }} title={p.NomeTituloProc || ''}>
          {formatarNumeroPasta(p.numPasta)} — {p.NomeTituloProc ? truncarTituloProcesso(p.NomeTituloProc) : '—'}
        </td>
      )}
      <td style={{ whiteSpace: 'nowrap' }}>{rotuloCurtoTipoAcordo(p.acordo_tipo)} {p.numero_acordo} · parc {p.numero}/{p.total_parcelas}</td>
    </>
  );

  if (pendentes === null || concluidos === null)
    return <div className={embutido ? undefined : 'card'}><div className="loading">Carregando...</div></div>;

  return (
    <div className={embutido ? undefined : 'card'} data-testid={embutido ? 'repasses-do-processo' : undefined}
      style={embutido ? { marginBottom: '16px' } : undefined}>
      {embutido ? <strong style={{ display: 'block', marginBottom: '8px' }}>Repasses deste processo</strong> : <h3 style={{ marginTop: 0 }}>Repasses</h3>}
      {/* Sub-abas: pendentes (falta repassar) | concluídos (já repassados) */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button className={`btn ${sub === 'pendentes' ? 'btn-primary' : 'btn-outline'}`} style={{ fontSize: 12, padding: '4px 10px' }}
          onClick={() => setSub('pendentes')}>Pendentes ({pendentes.length})</button>
        <button className={`btn ${sub === 'concluidos' ? 'btn-primary' : 'btn-outline'}`} style={{ fontSize: 12, padding: '4px 10px' }}
          onClick={() => setSub('concluidos')}>Concluídos ({concluidos.length})</button>
      </div>

      {/* ----- PENDENTES ----- */}
      {sub === 'pendentes' && (
        pendentes.length === 0 ? <p className="lista-vazia">Nenhum repasse pendente. 🎉</p> : (
          <div className="tabela-wrapper" tabIndex={0} role="region" aria-label="Repasses pendentes">
            <table className="tabela">
              <thead>
                <tr>
                  <th>Recebido em</th>{!embutido && <th>Processo</th>}{!embutido && <th>Pasta</th>}<th>Parcela</th>
                  <th>Repassar para</th><th style={{ textAlign: 'right' }}>Valor</th><th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {pendentes.map(l => (
                  <tr key={l.key}>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatarData(l.parcela.recebido_em)}</td>
                    {colProc(l.parcela)}
                    <td>
                      <span className={`badge ${l.tipo === 'cliente' ? 'badge-azul' : 'badge-roxo'}`}>
                        {l.tipo === 'cliente' ? 'Cliente' : `Parceiro: ${l.beneficiario}`}{l.origem === 'multa' ? ' (multa)' : ''}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>{formatarMoeda(l.valor)}</td>
                    <td>
                      <MenuAcoes itens={[
                        { label: 'Repassar', icone: '💸',
                          oculto: !podeAlterar,
                          onClick: () => setRepassando(l) },
                      ]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* ----- CONCLUÍDOS ----- */}
      {sub === 'concluidos' && (
        concluidos.length === 0 ? <p className="lista-vazia">Nenhum repasse concluído ainda.</p> : (
          <div className="tabela-wrapper" tabIndex={0} role="region" aria-label="Repasses concluídos">
            <table className="tabela">
              <thead>
                <tr>
                  <th>Repassado em</th>{!embutido && <th>Processo</th>}{!embutido && <th>Pasta</th>}<th>Parcela</th>
                  <th>Beneficiário</th><th style={{ textAlign: 'right' }}>Valor</th>
                  <th>Forma</th><th>Observação</th><th>Quem fez</th><th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {concluidos.map(l => (
                  <tr key={l.key}>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatarData(l.data)}</td>
                    {colProc(l.parcela)}
                    <td>
                      <span className={`badge ${l.tipo === 'cliente' ? 'badge-azul' : 'badge-roxo'}`}>
                        {l.tipo === 'cliente' ? 'Cliente' : `Parceiro: ${l.beneficiario}`}{l.origem === 'multa' ? ' (multa)' : ''}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>{formatarMoeda(l.valor)}</td>
                    <td>{l.forma || '—'}</td>
                    <td style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={l.observacao || ''}>{l.observacao || '—'}</td>
                    <td>{l.quem || '—'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <MenuAcoes itens={[
                        // Recibo de multa fica fora por enquanto (o modelo de recibo usa os valores
                        // da parcela, não os da multa — geraria um recibo com o valor errado).
                        { label: 'Recibo', icone: '📄',
                          oculto: l.origem === 'multa' || !temPermissao('documentos','cadastrar'),
                          gerarDoc: { ancoraTipo: 'pagamento', ancoraId: l.parcela.id, beneficiario: l.tipo } },
                        { label: 'Histórico', icone: '📋',
                          onClick: () => setHistoricoDe(l.parcela) },
                        { label: 'Desfazer', icone: '↩️',
                          oculto: !podeAlterar,
                          onClick: () => desfazerRepasse(l) },
                      ]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {repassando && (
        <ModalRepasse linha={repassando} onCancelar={() => setRepassando(null)} onConfirmar={confirmarRepasse} />
      )}
      {historicoDe && (
        <ModalHistoricoParcela parcela={historicoDe} onFechar={() => setHistoricoDe(null)} />
      )}
    </div>
  );
}

// ============================================================
// MODAL: registrar repasse (data + forma de pagamento) ao cliente ou parceiro
// ============================================================
function ModalRepasse({ linha, onCancelar, onConfirmar }) {
  const [data, setData] = useState(hojeLocal());
  const [formaId, setFormaId] = useState('');
  const [formas, setFormas] = useState([]);
  const [salvando, setSalvando] = useState(false);
  const [contasEscritorio, setContasEscritorio] = useState([]);
  const [contaEscritorioId, setContaEscritorioId] = useState('');
  const p = linha.parcela;
  // Cliente: o que a parcela já tem; sem isso, o padrão do acordo (pessoa e conta juntas). Parceiro: o da parceria.
  const padraoCliente = linha.tipo === 'cliente' ? destinoClienteDaParcela(p) : null;
  const inicialTipo = linha.tipo === 'parceiro' ? linha.pessoaTipo : padraoCliente?.tipo;
  const inicialPessoa = linha.tipo === 'parceiro' ? linha.pessoaId : padraoCliente?.pessoaId;
  const [beneficiarios, setBeneficiarios] = useState([]);
  const [destinoTipo, setDestinoTipo] = useState(inicialTipo || '');
  const [destinoPessoa, setDestinoPessoa] = useState(inicialPessoa || '');
  const [contasDestino, setContasDestino] = useState([]);
  const [contaDestinoId, setContaDestinoId] = useState(linha.tipo === 'cliente' ? (padraoCliente?.contaId || '') : '');
  const [tipoDestino, setTipoDestino] = useState('bancaria');
  const [emMaosPorFaltaDeConta, setEmMaosPorFaltaDeConta] = useState(false); // "em mãos" foi sugerido porque a pessoa não tem conta
  // A sugestão automática (conta principal ou "em mãos") só vale enquanto a pessoa NÃO mexeu no destino/conta: se a lista de
  // contas chegar atrasada (máquina ou rede lenta), ela nunca desfaz uma escolha já feita.
  const destinoManualRef = useRef(false);
  const [observacao, setObservacao] = useState('');
  const [modalNovaConta, setModalNovaConta] = useState(false);
  const [info, setInfo] = useState(null);
  const { temPermissao } = useAuth();
  const formasCompativeis = formas.filter(f => f.uso_permitido === 'ambos' || f.uso_permitido === (tipoDestino === 'em_maos' ? 'especie' : 'financeira'));
  // Guarda contra resposta desatualizada: trocar de beneficiário rápido pode fazer a lista de
  // contas de um beneficiário anterior chegar DEPOIS e ficar exibida como se fosse do atual
  // — risco real de escolher a conta bancária da pessoa errada num repasse (auditoria 23/09).
  const contasDestinoSeqRef = useRef(0);
  const dataRef = useRef(null);
  const contaEscritorioRef = useRef(null);
  const beneficiarioRef = useRef(null);
  const contaDestinoRef = useRef(null);
  const formaRef = useRef(null);

  useEffect(() => {
    financeiroAPI.formasPagamento()
      .then(({ data }) => { if (data.ok) setFormas(data.dados); })
      .catch(() => toast.error('Erro ao carregar formas de pagamento'));
  }, []);

  useEffect(() => {
    financeiroAPI.contasEscritorio().then(({ data }) => {
      if (data.ok) {
        setContasEscritorio(data.dados);
        // Sugere a conta principal do escritório; sem principal, o caixa em espécie (se houver um só) — dinheiro em mãos.
        setContaEscritorioId(atual => atual || contaEscritorioPadrao(data.dados));
      }
    }).catch(() => toast.error('Erro ao carregar contas do escritório'));
    if (linha.tipo === 'cliente') {
      // A lista traz quem é do lado do cliente; com um cliente só (e nenhum escolhido ainda), ele já vem escolhido.
      financeiroAPI.beneficiariosProcesso(p.processo_id).then(({ data }) => {
        if (!data.ok) return;
        setBeneficiarios(data.dados);
        if (!inicialPessoa) {
          const unico = clienteUnico(clientesDoProcesso(data.dados));
          if (unico) { setDestinoTipo(unico.tipo); setDestinoPessoa(String(unico.id)); }
        }
      }).catch(() => toast.error('Erro ao carregar beneficiários do processo'));
    }
  }, []);
  // Forma de pagamento: com uma só compatível, ela já vem escolhida (a pessoa ainda pode trocar).
  useEffect(() => {
    if (!formaId) { const unica = formaUnica(formasCompativeis); if (unica) setFormaId(String(unica)); }
  }, [formas, tipoDestino, formaId]);
  useEffect(() => {
    const minhaSeq = ++contasDestinoSeqRef.current;
    if (!destinoTipo || !destinoPessoa) { setContasDestino([]); return; }
    financeiroAPI.contasBeneficiario(destinoTipo, destinoPessoa)
      .then(({ data }) => {
        if (minhaSeq !== contasDestinoSeqRef.current) return; // já trocou de beneficiário depois desta busca
        if (data.ok) {
          setContasDestino(data.dados);
          if (destinoManualRef.current) return;
          // Conta já definida (se ainda existir) > conta principal > Dinheiro em espécie — em mãos.
          const sugerido = destinoSugerido(data.dados, contaDestinoId);
          setContaDestinoId(sugerido.contaId ? String(sugerido.contaId) : '');
          setTipoDestino(sugerido.tipo);
          setFormaId('');   // a forma depende do tipo de destino; a única compatível volta sozinha
          setEmMaosPorFaltaDeConta(sugerido.porFaltaDeConta);
        }
      })
      .catch(() => toast.error('Erro ao carregar contas do beneficiário'));
  }, [destinoTipo, destinoPessoa]);

  async function confirmar() {
    if (!data) return setInfo({ titulo: 'Data obrigatória', mensagem: 'Informe a data do repasse.', focar: () => dataRef.current?.focus() });
    if (!contaEscritorioId) return setInfo({ titulo: 'Conta de saída obrigatória', mensagem: 'Selecione de qual conta ou caixa do escritório o dinheiro vai sair.', focar: () => contaEscritorioRef.current?.focus() });
    if (!destinoTipo || !destinoPessoa) return setInfo({ titulo: 'Beneficiário obrigatório', mensagem: 'Selecione o beneficiário do repasse.', focar: () => beneficiarioRef.current?.focus() });
    if (tipoDestino === 'bancaria' && !contaDestinoId) return setInfo({ titulo: 'Conta do beneficiário obrigatória', mensagem: 'Selecione a conta bancária do beneficiário, ou cadastre uma nova.', focar: () => contaDestinoRef.current?.focus() });
    if (!formaId) return setInfo({ titulo: 'Forma de pagamento obrigatória', mensagem: 'Informe a forma do repasse.', focar: () => formaRef.current?.focus() });
    setSalvando(true);
    await onConfirmar({ data, forma_id: parseInt(formaId, 10), conta_financeira_id: Number(contaEscritorioId),
      beneficiario_tipo: destinoTipo, beneficiario_id: Number(destinoPessoa),
      conta_bancaria_id: tipoDestino === 'bancaria' ? Number(contaDestinoId) : null, destino_tipo: tipoDestino, observacao });
    setSalvando(false);
  }

  const destino = linha.tipo === 'cliente' ? 'cliente' : `parceiro (${linha.beneficiario})`;
  const podeCadastrarConta = temPermissao('financeiro', 'alterar') && temPermissao('pessoas', 'alterar');

  async function aoCadastrarConta(contaId) {
    try {
      const { data } = await financeiroAPI.contasBeneficiario(destinoTipo, destinoPessoa);
      if (data.ok) {
        setContasDestino(data.dados);
        setContaDestinoId(String(contaId));
      }
      setModalNovaConta(false);
      toast.success('Conta cadastrada e selecionada para este repasse.');
    } catch { toast.error('A conta foi cadastrada, mas não foi possível recarregar a lista.'); }
  }

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal-box" style={{ maxWidth: '420px' }}>
        <div className="modal-header">
          <h3>Repassar ao {destino}</h3>
          <button className="modal-fechar" onClick={onCancelar}>✕</button>
        </div>
        <div className="modal-body">
          <div className="form-group">
            <label className="form-label">Data do repasse *</label>
            <input aria-label="Data do repasse" ref={dataRef} type="date" className="form-control" value={data}
              onChange={e => setData(e.target.value)} autoFocus />
          </div>
          <div className="form-group">
            <label className="form-label">Conta ou caixa de saída *</label>
            <select aria-label="Conta ou caixa de saída" ref={contaEscritorioRef} className="form-control" value={contaEscritorioId} onChange={e => { setContaEscritorioId(e.target.value); setFormaId(''); }}>
              <option value="">Selecione a conta ou caixa...</option>
              {contasEscritorio.map(c => <option key={c.id} value={c.id}>{c.instituicao_nome ? `${c.instituicao_nome} — ${c.nome}` : c.nome}</option>)}
            </select>
          </div>
          {linha.tipo === 'cliente' && (
            <div className="form-group"><label className="form-label">Beneficiário *</label>
              <select aria-label="Beneficiário" ref={beneficiarioRef} className="form-control" value={destinoPessoa ? `${destinoTipo}:${destinoPessoa}` : ''} onChange={e => { const [t, id] = e.target.value.split(':'); destinoManualRef.current = false; setDestinoTipo(t || ''); setDestinoPessoa(id || ''); setContaDestinoId(''); }}>
                <option value="">Selecione...</option>{clientesDoProcesso(beneficiarios, destinoPessoa ? { tipo: destinoTipo, id: destinoPessoa } : null).map(b => <option key={`${b.tipo}:${b.id}`} value={`${b.tipo}:${b.id}`}>{b.nome}</option>)}
              </select></div>
          )}
          <div className="form-group"><label className="form-label">Destino do repasse *</label>
            <select aria-label="Destino do repasse" className="form-control" value={tipoDestino} onChange={e => { destinoManualRef.current = true; setTipoDestino(e.target.value); setFormaId(''); setEmMaosPorFaltaDeConta(false); }}>
              <option value="bancaria">Conta bancária</option>
              <option value="em_maos">Dinheiro em espécie — em mãos</option>
            </select>
            {emMaosPorFaltaDeConta && tipoDestino === 'em_maos' && (
              <small style={{ color: '#5b6472' }}>Este beneficiário não tem conta principal cadastrada: sugerido “Dinheiro em espécie — em mãos”. Você pode trocar.</small>
            )}
          </div>
          {tipoDestino === 'bancaria' ? (
            <div className="form-group"><label className="form-label">Conta do beneficiário *</label>
              <select aria-label="Conta do beneficiário" ref={contaDestinoRef} className="form-control" value={contaDestinoId} onChange={e => { destinoManualRef.current = true; setContaDestinoId(e.target.value); }}>
                <option value="">Selecione...</option>{contasDestino.map(c => <option key={c.id} value={c.id}>{c.instituicao_nome} — {formatarContaBancaria(c, { titular: true })}</option>)}
              </select>
              {podeCadastrarConta && destinoTipo && destinoPessoa && (
                <button type="button" className="btn btn-outline" style={{ marginTop: 8, fontSize: 12, padding: '4px 8px' }} onClick={() => setModalNovaConta(true)}>
                  + Cadastrar conta do beneficiário
                </button>
              )}
            </div>
          ) : (
            <p style={{ marginTop: 0, color: '#6b7280', fontSize: 13 }}>
              O valor será entregue pessoalmente ao beneficiário. Não será usada nenhuma instituição financeira ou conta bancária de destino.
            </p>
          )}
          <div className="form-group">
            <label className="form-label">Forma do repasse *</label>
            <select aria-label="Forma do repasse" ref={formaRef} className="form-control" value={formaId} onChange={e => setFormaId(e.target.value)}>
              <option value="">Selecione...</option>
              {formasCompativeis.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
            </select>
            {formas.length === 0 && (
              <small style={{ color: '#b45309' }}>
                Nenhuma forma cadastrada. Cadastre em Controle → Formas de pagamento.
              </small>
            )}
          </div>
          <div className="form-group">
            <label className="form-label">Observação do repasse (opcional)</label>
            <textarea aria-label="Observação do repasse (opcional)" className="form-control" rows="3" maxLength={1000} value={observacao}
              onChange={e => setObservacao(e.target.value)} placeholder="Anotações gerais sobre este repasse" />
          </div>
          <p style={{ color: '#6b7280', fontSize: '13px' }}>
            Valor: <strong>{formatarMoeda(linha.valor)}</strong>
          </p>
        </div>
      <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onCancelar}>Cancelar</button>
          <button className="btn btn-primary" onClick={confirmar} disabled={salvando}>
            {salvando ? 'Salvando...' : 'Confirmar repasse'}
          </button>
        </div>
      </div>
      {modalNovaConta && (
        <ModalNovaContaBeneficiario tipo={destinoTipo} pessoaId={destinoPessoa} nome={linha.beneficiario || 'beneficiário'}
          onFechar={() => setModalNovaConta(false)} onSalva={aoCadastrarConta} />
      )}
      {info && (
        <ModalInfo {...info} zIndex={1200}
          onFechar={() => { const f = info.focar; setInfo(null); if (f) setTimeout(f, 50); }} />
      )}
    </div>
  );
}

// Cadastro concentrado no fluxo de repasse: cria somente uma conta, sem tocar em
// telefones, e-mails ou demais dados da ficha do beneficiário.
function ModalNovaContaBeneficiario({ tipo, pessoaId, nome, onFechar, onSalva }) {
  const [instituicoes, setInstituicoes] = useState([]);
  const [salvando, setSalvando] = useState(false);
  const [form, setForm] = useState({ instituicao_financeira_id: '', tipo_conta: 'corrente', agencia: '', numero: '', digito: '', chave_pix: '', conta_terceiro: false, titular: '', documento_titular: '', observacao: '', principal: false });
  const [confirmarDigito, setConfirmarDigito] = useState(null);
  const set = (campo, valor) => setForm(f => ({ ...f, [campo]: valor }));

  useEffect(() => {
    financeiroAPI.instituicoesFinanceiras().then(({ data }) => { if (data.ok) setInstituicoes(data.dados); })
      .catch(() => toast.error('Erro ao carregar instituições financeiras'));
  }, []);

  async function salvar(digitoConfirmado = false) {
    if (!form.instituicao_financeira_id) return toast.error('Escolha a instituição financeira.');
    if (form.conta_terceiro && (!form.titular.trim() || !form.documento_titular.replace(/\D/g, ''))) {
      return toast.error('Informe o titular e o CPF/CNPJ da conta de terceiro.');
    }
    const digito = form.digito.trim();
    if (digito.length > 2 && !digitoConfirmado) {
      setConfirmarDigito({
        titulo: 'Confirmar dígito da conta',
        mensagem: `O dígito informado (${digito}) tem ${digito.length} caracteres. Normalmente ele possui até 2. Deseja cadastrar mesmo assim?`,
        textoBotao: 'Cadastrar mesmo assim',
        tipo: 'aviso',
        acao: () => salvar(true),
      });
      return;
    }
    setSalvando(true);
    try {
      const { data } = await financeiroAPI.criarContaBeneficiario(tipo, pessoaId, { ...form, instituicao_financeira_id: Number(form.instituicao_financeira_id) });
      if (data.ok) onSalva(data.dados.id);
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao cadastrar a conta.'); }
    finally { setSalvando(false); }
  }

  return (
    <div className="modal-overlay" style={{ zIndex: 1200 }}>
      <div className="modal-box" style={{ maxWidth: 560 }}>
        <div className="modal-header"><h3>Nova conta de {nome}</h3><button className="modal-fechar" onClick={onFechar}>✕</button></div>
        <div className="modal-body">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <div className="form-group" style={{ flex: 2, minWidth: 220 }}><label className="form-label">Instituição financeira *</label>
              <select aria-label="Instituição financeira" className="form-control" value={form.instituicao_financeira_id} onChange={e => set('instituicao_financeira_id', e.target.value)}><option value="">Selecione...</option>{instituicoes.map(i => <option key={i.id} value={i.id}>{i.nome}</option>)}</select></div>
            <div className="form-group" style={{ flex: 1, minWidth: 130 }}><label className="form-label">Tipo</label>
              <select aria-label="Tipo" className="form-control" value={form.tipo_conta} onChange={e => set('tipo_conta', e.target.value)}><option value="corrente">Corrente</option><option value="poupanca">Poupança</option></select></div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <div className="form-group" style={{ flex: 1, minWidth: 100 }}><label className="form-label">Agência</label><input aria-label="Agência" className="form-control" value={form.agencia} onChange={e => set('agencia', e.target.value)} /></div>
            <div className="form-group" style={{ flex: 2, minWidth: 130 }}><label className="form-label">Conta</label><input aria-label="Conta" className="form-control" value={form.numero} onChange={e => set('numero', e.target.value)} /></div>
            <div className="form-group" style={{ width: 80 }}><label className="form-label">Dígito</label><input aria-label="Dígito" className="form-control" maxLength={4} value={form.digito} onChange={e => set('digito', e.target.value)} /></div>
          </div>
          <div className="form-group"><label className="form-label">Chave PIX</label><input aria-label="Chave PIX" className="form-control" value={form.chave_pix} onChange={e => set('chave_pix', e.target.value)} /></div>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, marginBottom: 10 }}><input type="checkbox" checked={form.conta_terceiro} onChange={e => set('conta_terceiro', e.target.checked)} />Conta de outra pessoa (autorização)</label>
          {form.conta_terceiro && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <div className="form-group" style={{ flex: 2, minWidth: 210 }}><label className="form-label">Titular *</label><input aria-label="Titular" className="form-control" value={form.titular} onChange={e => set('titular', e.target.value)} /></div>
            <div className="form-group" style={{ flex: 1, minWidth: 150 }}><label className="form-label">CPF/CNPJ *</label><input aria-label="CPF/CNPJ" className="form-control" value={form.documento_titular} onChange={e => set('documento_titular', mascaraDocumento(e.target.value))} /></div>
          </div>}
          <div className="form-group"><label className="form-label">Observação da conta (opcional)</label><textarea aria-label="Observação da conta (opcional)" className="form-control" rows="2" maxLength={1000} value={form.observacao} onChange={e => set('observacao', e.target.value)} /></div>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}><input type="checkbox" checked={form.principal} onChange={e => set('principal', e.target.checked)} />Definir como conta principal</label>
        </div>
        <div className="modal-footer"><button className="btn btn-secondary" onClick={onFechar}>Cancelar</button><button className="btn btn-primary" disabled={salvando} onClick={() => salvar()}>{salvando ? 'Salvando...' : 'Cadastrar conta'}</button></div>
      </div>
      {confirmarDigito && <ModalConfirmar {...confirmarDigito} onCancelar={() => setConfirmarDigito(null)} />}
    </div>
  );
}

// ============================================================
// CONSULTA / RELATÓRIO do financeiro — busca de parcelas por múltiplos filtros + totais + Excel
// ============================================================
const CONSULTA_POR_PAGINA = 50;
const FILTRO_CONSULTA_VAZIO = {
  venc_de: '', venc_ate: '', valor_campo: 'liquido', valor_de: '', valor_ate: '',
  autor: '', reu: '', num_processo: '', pasta: '', parceiro: '', status: '', origem: '', numero_parcela: '',
};

function ConsultaFinanceiro() {
  const [filtros, setFiltros]     = useState(FILTRO_CONSULTA_VAZIO);   // formulário
  const [aplicados, setAplicados] = useState(FILTRO_CONSULTA_VAZIO);   // o que está de fato aplicado na busca
  const [pagina, setPagina]       = useState(1);
  const [dados, setDados]         = useState(null);                    // { registros, total, totais }
  const [carregando, setCarregando] = useState(false);
  const [exportando, setExportando] = useState(false);

  const totalPaginas = dados ? Math.max(1, Math.ceil(dados.total / CONSULTA_POR_PAGINA)) : 1;
  const setF = (k, v) => setFiltros(f => ({ ...f, [k]: v }));

  // Converte os filtros do formulário em params do backend (moeda mascarada -> número; vazios viram undefined)
  const paramsBackend = useCallback((f) => ({
    venc_de: f.venc_de || undefined, venc_ate: f.venc_ate || undefined,
    valor_campo: (f.valor_de || f.valor_ate) ? f.valor_campo : undefined,
    valor_de: f.valor_de ? parseMoeda(f.valor_de) : undefined,
    valor_ate: f.valor_ate ? parseMoeda(f.valor_ate) : undefined,
    autor: f.autor || undefined, reu: f.reu || undefined,
    num_processo: f.num_processo || undefined, pasta: f.pasta || undefined,
    parceiro: f.parceiro || undefined, status: f.status || undefined, origem: f.origem || undefined,
    numero_parcela: f.numero_parcela || undefined,
  }), []);

  const carregar = useCallback(() => {
    setCarregando(true);
    financeiroAPI.consultaFinanceiro({ ...paramsBackend(aplicados), pagina, limite: CONSULTA_POR_PAGINA })
      .then(({ data }) => { if (data.ok) setDados(data.dados); })
      .catch(() => toast.error('Erro ao consultar'))
      .finally(() => setCarregando(false));
  }, [aplicados, pagina, paramsBackend]);
  useEffect(() => { carregar(); }, [carregar]);

  function pesquisar() { setAplicados(filtros); setPagina(1); }
  function limpar() { setFiltros(FILTRO_CONSULTA_VAZIO); setAplicados(FILTRO_CONSULTA_VAZIO); setPagina(1); }

  // Atalhos de período (preenchem as datas e já aplicam a busca)
  const fmtISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function aplicarPeriodo(de, ate) {
    const novos = { ...filtros, venc_de: de, venc_ate: ate };
    setFiltros(novos); setAplicados(novos); setPagina(1);
  }
  function periodoHoje() { const h = hojeLocal(); aplicarPeriodo(h, h); }
  function periodoSemana() {
    const h = new Date(); const dia = h.getDay(); const diff = dia === 0 ? -6 : 1 - dia; // segunda-feira
    const seg = new Date(h); seg.setDate(h.getDate() + diff);
    const dom = new Date(seg); dom.setDate(seg.getDate() + 6);
    aplicarPeriodo(fmtISO(seg), fmtISO(dom));
  }
  function periodoMes() {
    const h = new Date();
    aplicarPeriodo(fmtISO(new Date(h.getFullYear(), h.getMonth(), 1)), fmtISO(new Date(h.getFullYear(), h.getMonth() + 1, 0)));
  }

  async function exportar() {
    setExportando(true);
    try {
      const resp = await financeiroAPI.exportarConsulta(paramsBackend(aplicados));
      const url = URL.createObjectURL(new Blob([resp.data], { type: resp.headers['content-type'] }));
      const cd = resp.headers['content-disposition'] || '';
      const m = cd.match(/filename="(.+?)"/);
      const link = document.createElement('a');
      link.href = url; link.download = m ? m[1] : 'Consulta financeira.xlsx'; link.click();
      URL.revokeObjectURL(url);
    } catch { toast.error('Erro ao exportar'); }
    finally { setExportando(false); }
  }

  const totais = dados?.totais;
  const labelStatus = s => s === 'pago' ? 'Recebida' : s === 'cancelada' ? 'Cancelada' : 'Pendente';

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>Consulta do financeiro</h3>

      {/* Atalhos de período */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <button className="btn btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} onClick={periodoHoje}>Hoje</button>
        <button className="btn btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} onClick={periodoSemana}>Esta semana</button>
        <button className="btn btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} onClick={periodoMes}>Este mês</button>
      </div>

      {/* Filtros */}
      <div className="grid-3" style={{ gap: 10, marginBottom: 10 }}>
        <div className="form-group"><label className="form-label">Vencimento de</label>
          <input aria-label="Vencimento de" type="date" className="form-control" value={filtros.venc_de} onChange={e => setF('venc_de', e.target.value)} /></div>
        <div className="form-group"><label className="form-label">Vencimento até</label>
          <input aria-label="Vencimento até" type="date" className="form-control" value={filtros.venc_ate} onChange={e => setF('venc_ate', e.target.value)} /></div>
        <div className="form-group"><label className="form-label">Status</label>
          <select aria-label="Status" className="form-control" value={filtros.status} onChange={e => setF('status', e.target.value)}>
            <option value="">Todos</option><option value="pendente">Pendente</option>
            <option value="pago">Recebida</option><option value="cancelada">Cancelada</option>
          </select></div>
        <div className="form-group"><label className="form-label">Origem</label>
          <select aria-label="Origem" className="form-control" value={filtros.origem} onChange={e => setF('origem', e.target.value)}>
            <option value="">Todas as parcelas</option><option value="acordo">Acordo</option><option value="alvara">Alvará</option>
            <option value="avulso">Recebimento avulso</option><option value="multa">Multa por atraso</option>
          </select></div>
        <div className="form-group"><label className="form-label">Valor — campo</label>
          <select aria-label="Valor — campo" className="form-control" value={filtros.valor_campo} onChange={e => setF('valor_campo', e.target.value)}>
            <option value="bruto">Bruto</option><option value="liquido">Líquido</option><option value="honorario">Honorário</option>
          </select></div>
        <div className="form-group"><label className="form-label">Valor de</label>
          <input aria-label="Valor de" className="form-control" value={filtros.valor_de} onChange={e => setF('valor_de', mascaraMoeda(e.target.value))} placeholder="0,00" /></div>
        <div className="form-group"><label className="form-label">Valor até</label>
          <input aria-label="Valor até" className="form-control" value={filtros.valor_ate} onChange={e => setF('valor_ate', mascaraMoeda(e.target.value))} placeholder="0,00" /></div>
        <div className="form-group"><label className="form-label">Autor</label>
          <input aria-label="Autor" className="form-control" value={filtros.autor} onChange={e => setF('autor', e.target.value)} placeholder="Nome do autor" /></div>
        <div className="form-group"><label className="form-label">Réu</label>
          <input aria-label="Réu" className="form-control" value={filtros.reu} onChange={e => setF('reu', e.target.value)} placeholder="Nome do réu" /></div>
        <div className="form-group"><label className="form-label">Parceiro</label>
          <input aria-label="Parceiro" className="form-control" value={filtros.parceiro} onChange={e => setF('parceiro', e.target.value)} placeholder="Nome do parceiro" /></div>
        <div className="form-group"><label className="form-label">Nº do processo</label>
          <input aria-label="Nº do processo" className="form-control" value={filtros.num_processo} onChange={e => setF('num_processo', e.target.value)} placeholder="Parte do número" /></div>
        <div className="form-group"><label className="form-label">Pasta (número)</label>
          <input aria-label="Pasta (número)" className="form-control" value={filtros.pasta} onChange={e => setF('pasta', e.target.value)} placeholder="Ex.: 6" /></div>
        <div className="form-group"><label className="form-label">Nº da parcela</label>
          <input aria-label="Nº da parcela" type="number" min="1" step="1" className="form-control" value={filtros.numero_parcela}
            onChange={e => setF('numero_parcela', e.target.value)} placeholder="Ex.: 1 (1ª ou única)" /></div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        <button className="btn btn-primary" onClick={pesquisar}>Pesquisar</button>
        <button className="btn btn-secondary" onClick={limpar}>Limpar</button>
        <button className="btn btn-outline" onClick={exportar} disabled={exportando || !dados || dados.total === 0} style={{ marginLeft: 'auto' }}>
          {exportando ? 'Exportando...' : '⬇ Exportar Excel'}
        </button>
      </div>

      {/* Totais (sobre todo o conjunto filtrado) */}
      {totais && (
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', padding: '10px 12px', background: '#f8fafc', borderRadius: 6, marginBottom: 12, fontSize: 13 }}>
          <span>Bruto: <strong>{formatarMoeda(totais.bruto)}</strong></span>
          <span>Honorário: <strong>{formatarMoeda(totais.honorario)}</strong></span>
          <span>Líquido: <strong>{formatarMoeda(totais.liquido)}</strong></span>
          <span>Parceria: <strong>{formatarMoeda(totais.parceria)}</strong></span>
          <span style={{ marginLeft: 'auto', color: '#6b7280' }}>{dados.total} {aplicados.origem === 'multa' ? 'multa(s)' : 'parcela(s)'}</span>
        </div>
      )}

      {/* Resultado */}
      {carregando ? <div className="loading">Carregando...</div> : !dados ? null : (
        dados.registros.length === 0 ? <p className="lista-vazia">{aplicados.origem === 'multa' ? 'Nenhuma multa encontrada para os filtros.' : 'Nenhuma parcela encontrada para os filtros.'}</p> : (
          <div className="tabela-wrapper" tabIndex={0} role="region" aria-label="Resultado da consulta">
            <table className="tabela">
              <thead>
                <tr>
                  <th>Pasta</th><th>Processo</th><th>Partes</th><th>Origem</th><th>Parc</th><th>Vencimento</th>
                  <th style={{ textAlign: 'right' }}>Bruto</th><th style={{ textAlign: 'right' }}>Honorário</th>
                  <th style={{ textAlign: 'right' }}>Líquido</th><th>Parceria</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {dados.registros.map(r => (
                  <tr key={r.id}>
                    <td>{formatarNumeroPasta(r.numPasta)}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{r.numProc || '—'}</td>
                    <td style={{ fontSize: 12, color: '#555', maxWidth: 240, overflow: 'hidden', whiteSpace: 'nowrap' }} title={r.NomeTituloProc || ''}>{r.NomeTituloProc ? truncarTituloProcesso(r.NomeTituloProc) : '—'}</td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{r.linha_tipo === 'multa' ? 'Multa — ' : ''}{rotuloCurtoTipoAcordo(r.acordo_tipo)} {r.numero_acordo}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{r.numero}/{r.total_parcelas}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatarData(r.vencimento)}</td>
                    <td style={{ textAlign: 'right' }}>{formatarMoeda(r.valor_bruto)}</td>
                    <td style={{ textAlign: 'right' }}>{formatarMoeda(r.honor_valor)}</td>
                    <td style={{ textAlign: 'right' }}>{formatarMoeda(r.valor_liquido)}</td>
                    <td style={{ fontSize: 12 }}>{r.parceria_nome ? `${r.parceria_nome}${r.parceria_valor ? ' · ' + formatarMoeda(r.parceria_valor) : ''}` : '—'}</td>
                    <td><span className={`badge ${r.status === 'pago' ? 'badge-verde' : r.status === 'cancelada' ? 'badge-vermelho' : 'badge-azul'}`}>{labelStatus(r.status)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* Paginação */}
      {dados && dados.total > CONSULTA_POR_PAGINA && (
        <div style={{ display: 'flex', gap: 8, marginTop: 16, justifyContent: 'center', alignItems: 'center' }}>
          <button className="btn btn-outline" disabled={pagina === 1 || carregando} onClick={() => setPagina(p => p - 1)}>← Anterior</button>
          <span style={{ padding: '8px 12px', fontSize: 13 }}>Página {pagina} de {totalPaginas} · {dados.total} registros</span>
          <button className="btn btn-outline" disabled={pagina >= totalPaginas || carregando} onClick={() => setPagina(p => p + 1)}>Próxima →</button>
        </div>
      )}
    </div>
  );
}

// ============================================================
// MODAL: histórico de um lançamento da conta corrente (criado / editado)
// ============================================================
export function ModalHistoricoLancamento({ lancamento, onFechar }) {
  const [registros, setRegistros] = useState([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    financeiroAPI.historicoLancamento(lancamento.id)
      .then(r => { if (r.data.ok) setRegistros(r.data.dados); })
      .catch(() => toast.error('Erro ao carregar histórico'))
      .finally(() => setCarregando(false));
  }, [lancamento.id]);

  const LABEL_ACAO = { 'criado': 'Criado', 'editado': 'Editado' };

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal-box" style={{ maxWidth: '620px' }}>
        <div className="modal-header">
          <h3>Histórico do lançamento</h3>
          <button className="modal-fechar" onClick={onFechar}>✕</button>
        </div>
        <div className="modal-body">
          <p style={{ color: '#6b7280', fontSize: '13px', marginTop: 0 }}>{lancamento.descricao}</p>
          {carregando ? <div className="loading">Carregando...</div> : (
            registros.length === 0 ? <p className="lista-vazia">Nenhum registro</p> : (
              <div className="tabela-wrapper" tabIndex={0} role="region" aria-label="Histórico do lançamento">
                <table className="tabela">
                  <thead><tr><th>Quando</th><th>Evento</th><th>Campo</th><th>De</th><th>Para</th><th>Usuário</th></tr></thead>
                  <tbody>
                    {registros.map(r => (
                      <tr key={r.id}>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatarDataHora(r.criado_em)}</td>
                        <td>{LABEL_ACAO[r.acao] || r.acao}</td>
                        <td>{r.campo_alterado || '—'}</td>
                        <td>{r.acao === 'editado' ? (r.valor_anterior || '—') : '—'}</td>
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
// BLOCO DE UM ACORDO (resumo + parcelas, com baixa)
// ============================================================
export function AcordoBloco({ acordo, podeAlterar, podeExcluir, onEditar, onExcluir, onMudou, onAbrirRepasses, numProc, nfseAtiva, podeEmitirNfse, nfseConfig }) {
  const { temPermissao } = useAuth();
  const podeRepassar = temPermissao('financeiro.repasses', 'alterar');   // repasse tem permissão própria (não depende de Alterar)
  const [historicoAcordo, setHistoricoAcordo] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [parcelas, setParcelas] = useState(null);
  const [recebendo, setRecebendo] = useState(null); // parcela aguardando a data do recebimento
  const [historicoDe, setHistoricoDe] = useState(null); // parcela com histórico aberto
  const [cancelando, setCancelando] = useState(false); // modal de cancelar acordo (pede motivo)
  const [recibosAcordo, setRecibosAcordo] = useState(false);
  const [repassandoParcela, setRepassandoParcela] = useState(null); // { parcela, tipo, ... } aguardando a janela de repasse desta parcela
  const [multaEditando, setMultaEditando] = useState(null); // parcela lançando/editando a multa
  const [recebendoMulta, setRecebendoMulta] = useState(null); // parcela aguardando a data do recebimento da multa
  const [confirmar, setConfirmar] = useState(null); // confirmação genérica (ex.: remover multa)
  const [quitandoTudo, setQuitandoTudo] = useState(null); // parcelas pendentes aguardando a janela "Quitar tudo"
  const [notaFiscalDe, setNotaFiscalDe] = useState(null); // { parcela, multa: bool } — abre o modal de emissão de nota fiscal
  const [cancelandoNotaFiscal, setCancelandoNotaFiscal] = useState(null); // nota fiscal em cancelamento (pede motivo)
  const [excluindoNotaFiscal, setExcluindoNotaFiscal] = useState(null);   // nota fiscal com erro a excluir (confirmação)
  const cancelado = acordo.status === 'cancelado';
  const tipoLabel = rotuloTipoAcordo(acordo.tipo);
  const semHonorario = acordo.tipo === 'avulso';   // recebimento avulso: todo o valor é do escritório (sem honorário, líquido nem multa)

  // Cada pendência é { tipo: 'cliente' } ou { tipo: 'parceiro', parceria }  — pode haver mais de um parceiro.
  function cicloDaParcela(p) {
    if (p.status !== 'pago') return null;
    const pendencias = [];
    if (Number(p.valor_liquido) > 0 && !p.repasse_cliente_em) pendencias.push({ tipo: 'cliente' });
    for (const pp of (p.parcerias || [])) {
      if (Number(pp.valor) > 0 && !pp.repasse_em) pendencias.push({ tipo: 'parceiro', parceria: pp });
    }
    return pendencias;
  }

  // Repasses que ainda faltam da MULTA recebida desta parcela (só os que a multa habilitou).
  function cicloDaMulta(m) {
    if (!m || m.status !== 'pago') return null;
    const pendencias = [];
    if (m.repasse_cliente_habilitado && Number(m.valor_liquido) > 0 && !m.repasse_cliente_em) pendencias.push({ tipo: 'cliente' });
    if (m.repasse_parceiro_habilitado) {
      for (const pp of (m.parcerias || [])) {
        if (pp.habilitado && Number(pp.valor) > 0 && !pp.repasse_em) pendencias.push({ tipo: 'parceiro', parceria: pp });
      }
    }
    return pendencias;
  }

  // Depois de qualquer ação sobre a nota fiscal (gerar, cancelar, tentar de novo, excluir):
  // mesmo padrão já usado em toda ação que muda a parcela/multa neste arquivo — fecha o
  // acordo e descarta as parcelas em memória, forçando buscar de novo na próxima abertura.
  function recarregarAposNotaFiscal() {
    setParcelas(null);
    setAberto(false);
  }

  // Item de menu da nota fiscal de uma parcela/multa: "Gerar nota fiscal" quando não existe
  // nenhuma nota ATIVA (nenhuma, ou só uma já cancelada — libera gerar outra, ver item 41 do
  // histórico); "Nota Fiscal" com submenu (baixar/cancelar/tentar de novo/excluir) quando já
  // existe uma ativa — mesmas regras de visibilidade por status já usadas em NotasFiscais.js.
  function itemNotaFiscal(p, multa) {
    const origem = multa ? p.multa : p;
    if (!(nfseAtiva && podeEmitirNfse && origem && origem.status === 'pago')) return null;
    const nf = origem.notaFiscal;
    if (!nf) {
      return { label: 'Gerar nota fiscal', icone: '🧾', onClick: () => setNotaFiscalDe({ parcela: p, multa }) };
    }
    return {
      label: 'Nota Fiscal', icone: '🧾',
      submenu: [
        { label: 'Baixar XML', icone: '📄', oculto: nf.status !== 'emitida', onClick: () => baixarXmlNota(nf) },
        { label: 'Baixar PDF', icone: '🧾', oculto: nf.status !== 'emitida', onClick: () => baixarPdfNota(nf) },
        { label: 'Tentar novamente', icone: '🔁', oculto: nf.status !== 'erro', onClick: () => tentarNovamenteNota(nf, { onSucesso: recarregarAposNotaFiscal }) },
        { label: 'Cancelar nota fiscal', icone: '🚫', oculto: nf.status !== 'emitida', onClick: () => setCancelandoNotaFiscal(nf) },
        { label: 'Excluir', icone: '🗑️', perigo: true, oculto: nf.status !== 'erro', onClick: () => setExcluindoNotaFiscal(nf) },
      ],
    };
  }

  async function abrir() {
    if (!aberto && !parcelas) {
      try { const { data } = await financeiroAPI.buscarAcordo(acordo.id); if (data.ok) setParcelas(data.dados.parcelas); }
      catch { toast.error('Erro ao carregar parcelas'); }
    }
    setAberto(a => !a);
  }

  // "Quitar tudo": busca as parcelas pendentes de novo (dados completos, inclusive parceria) e abre a janela.
  async function abrirQuitarTudo() {
    try {
      const { data } = await financeiroAPI.buscarAcordo(acordo.id);
      if (!data.ok) return toast.error('Erro ao carregar parcelas');
      const pendentes = data.dados.parcelas.filter(p => p.status === 'pendente');
      if (!pendentes.length) return toast.info('Não há parcelas pendentes para quitar.');
      setQuitandoTudo(pendentes);
    } catch { toast.error('Erro ao carregar parcelas'); }
  }
  async function confirmarQuitarTudo(payload) {
    try {
      await financeiroAPI.quitarAcordo(acordo.id, payload);
      toast.success('Acordo quitado'); setQuitandoTudo(null); setParcelas(null); setAberto(false); onMudou();
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao quitar o acordo'); }
  }

  // Registra o recebimento do réu (data + forma de pagamento + identificação no extrato).
  // `dados` = { recebido_em, recebimento_forma_id, recebimento_identificacao }
  async function pagar(p, dados) {
    try {
      await financeiroAPI.pagarParcela(p.id, dados);
      toast.success('Recebimento registrado'); setRecebendo(null); setParcelas(null); setAberto(false); onMudou();
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao receber'); }
  }
  async function desfazer(p) {
    try { await financeiroAPI.desfazerParcela(p.id); toast.success('Recebimento desfeito'); setParcelas(null); setAberto(false); onMudou(); }
    catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao desfazer'); }
  }
  // (O desfazer de repasse fica na aba Repasses → Concluídos, não na linha da parcela.)

  // Repasse DESTA parcela direto do menu dela (a aba "Repasses pendentes" continua igual): reaproveita a mesma janela (ModalRepasse)
  // e a mesma chamada. `tipo` = 'cliente' ou 'parceiro'. A parcela do acordo não traz o processo; a janela precisa dele para listar os beneficiários.
  function pedirRepasse(p) {
    setRepassandoParcela({
      key: `cliente-${p.id}`, origem: 'parcela', tipo: 'cliente',
      beneficiario: 'Cliente', valor: p.valor_liquido,
      // O cliente padrão do acordo vai junto: parcela sem cliente próprio (ex.: já recebida antes de o cliente ser definido) usa o do acordo.
      parcela: { ...p, processo_id: acordo.processo_id, acordo_cliente_tipo: acordo.beneficiario_cliente_tipo,
        acordo_cliente_id: acordo.beneficiario_cliente_id, acordo_cliente_conta_id: acordo.beneficiario_cliente_conta_id },
    });
  }
  // Repasse a UM parceiro desta parcela (pode haver vários; `pp` identifica qual).
  function pedirRepasseParceiro(p, pp) {
    setRepassandoParcela({
      key: `parceiro-${pp.id}`, origem: 'parcela', tipo: 'parceiro', parceriaId: pp.id,
      pessoaTipo: pp.pessoa_tipo, pessoaId: pp.pessoa_id,
      beneficiario: pp.nome || 'Parceiro', valor: pp.valor,
      parcela: { ...p, processo_id: acordo.processo_id },
    });
  }
  // Repasse da MULTA desta parcela ao cliente (mesma janela; os valores já feitos são os da multa, como na lista de Repasses).
  function pedirRepasseMulta(p) {
    const m = p.multa;
    setRepassandoParcela({
      key: `multa-cliente-${p.id}`, origem: 'multa', tipo: 'cliente',
      beneficiario: 'Cliente', valor: m.valor_liquido,
      parcela: { ...p, valor_liquido: m.valor_liquido, recebido_em: m.recebido_em,
        // cliente da multa: o que ela já tem; sem isso, o da própria parcela (pessoa e conta andam juntas), depois o padrão do acordo
        ...(m.repasse_cliente_pessoa_id
          ? { repasse_cliente_tipo: m.repasse_cliente_tipo, repasse_cliente_pessoa_id: m.repasse_cliente_pessoa_id, repasse_cliente_conta_id: m.repasse_cliente_conta_id }
          : { repasse_cliente_tipo: p.repasse_cliente_tipo, repasse_cliente_pessoa_id: p.repasse_cliente_pessoa_id, repasse_cliente_conta_id: p.repasse_cliente_conta_id }),
        repasse_cliente_em: m.repasse_cliente_em,
        processo_id: acordo.processo_id, acordo_cliente_tipo: acordo.beneficiario_cliente_tipo,
        acordo_cliente_id: acordo.beneficiario_cliente_id, acordo_cliente_conta_id: acordo.beneficiario_cliente_conta_id },
    });
  }
  // Repasse da MULTA desta parcela a UM parceiro (pode haver vários; `pp` identifica qual).
  function pedirRepasseMultaParceiro(p, pp) {
    setRepassandoParcela({
      key: `multa-parceiro-${pp.id}`, origem: 'multa', tipo: 'parceiro', parceriaId: pp.id,
      pessoaTipo: pp.pessoa_tipo, pessoaId: pp.pessoa_id,
      beneficiario: pp.nome || 'Parceiro', valor: pp.valor,
      parcela: { ...p, processo_id: acordo.processo_id },
    });
  }
  async function confirmarRepasseDaParcela(dados) {
    try {
      const corpo = { tipo: repassandoParcela.tipo, ...dados, ...(repassandoParcela.tipo === 'parceiro' ? { parceria_id: repassandoParcela.parceriaId } : {}) };
      if (repassandoParcela.origem === 'multa') await financeiroAPI.registrarRepasseMulta(repassandoParcela.parcela.id, corpo);
      else await financeiroAPI.registrarRepasse(repassandoParcela.parcela.id, corpo);
      toast.success('Repasse registrado'); setRepassandoParcela(null); setParcelas(null); setAberto(false); onMudou();
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao repassar'); }
  }

  // Multa por atraso desta parcela: lançar/editar (mesmo modal), remover, receber, desfazer.
  // Ainda não recebida: fica "lançada" e não mexe na conta corrente. "Receber multa" é o
  // único passo que gera lançamento — só então o "Receber" da parcela principal libera.
  async function salvarMulta(p, dados) {
    try {
      if (p.multa) await financeiroAPI.editarMulta(p.id, dados);
      else await financeiroAPI.lancarMulta(p.id, dados);
      toast.success(p.multa ? 'Multa atualizada' : 'Multa lançada'); setMultaEditando(null); setParcelas(null); setAberto(false); onMudou();
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao salvar a multa'); }
  }
  async function removerMultaDaParcela(p) {
    try { await financeiroAPI.removerMulta(p.id); toast.success('Multa removida'); setParcelas(null); setAberto(false); onMudou(); }
    catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao remover a multa'); }
  }
  async function receberMulta(p, dados) {
    try {
      await financeiroAPI.receberMulta(p.id, dados);
      toast.success('Multa recebida'); setRecebendoMulta(null); setParcelas(null); setAberto(false); onMudou();
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao receber a multa'); }
  }
  // "Desfazer recebimento da multa": com repasse da multa já feito, só explica (e abre a lista de Repasses da pasta, se houver).
  function pedirDesfazerMulta(p) {
    if (p.multa.repasse_cliente_em || (p.multa.parcerias || []).some(pp => pp.repasse_em)) {
      if (onAbrirRepasses) { toast.info("Desfaça os repasses da multa em 'Repasses' (aberto abaixo) antes de desfazer o recebimento dela."); onAbrirRepasses(); return; }
      toast.info("Desfaça os repasses da multa na aba 'Repasses' antes de desfazer o recebimento dela.");
      return;
    }
    desfazerMulta(p);
  }
  async function desfazerMulta(p) {
    try { await financeiroAPI.desfazerMulta(p.id); toast.success('Recebimento da multa desfeito'); setParcelas(null); setAberto(false); onMudou(); }
    catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao desfazer o recebimento da multa'); }
  }
  // Cancela o acordo (parcelas pendentes viram canceladas; pagas permanecem). Definitivo.
  async function cancelar(motivo) {
    try {
      await financeiroAPI.cancelarAcordo(acordo.id, { motivo });
      toast.success(`${tipoLabel} cancelado`); setCancelando(false); setParcelas(null); setAberto(false); onMudou();
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao cancelar'); }
  }

  return (
    <div style={{ border: '1px solid #e5e7eb', borderRadius: '8px', padding: '12px', marginBottom: '10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        <button className="btn btn-outline" style={{ fontSize: '12px', padding: '4px 10px' }} onClick={abrir}>
          {aberto ? '▼' : '▶'} Parcelas
        </button>
        <strong>{formatarMoeda(acordo.valor_total)}</strong>
        {cancelado && <span className="badge badge-vermelho">Cancelado</span>}
        <span style={{ color: '#6b7280', fontSize: '13px' }}>
          {acordo.parcelas_pagas}/{acordo.total_parcelas_real} parcelas pagas · recebido {formatarMoeda(acordo.total_recebido || 0)}
          {acordo.numero_acordo != null && ` - ${tipoLabel} ${acordo.numero_acordo}`}
        </span>
        {acordo.descricao && <span style={{ color: '#6b7280', fontSize: '13px' }}>· {acordo.descricao}</span>}
        {acordo.reus_nomes && <span style={{ color: '#6b7280', fontSize: '13px' }}>· Com: {acordo.reus_nomes}</span>}
        {acordo.conta_financeira_nome && (
          <span style={{ color: '#6b7280', fontSize: '13px' }}>
            · Conta: {acordo.conta_financeira_instituicao ? `${acordo.conta_financeira_instituicao} — ${acordo.conta_financeira_nome}` : acordo.conta_financeira_nome}
          </span>
        )}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: '6px' }}>
          {/* Acordo cancelado vira registro permanente: sem Editar/Excluir/Cancelar */}
          {!cancelado && podeAlterar && podeRepassar && acordo.parcelas_pagas < acordo.total_parcelas_real && (
            <button className="btn btn-primary" style={{ fontSize: '11px', padding: '3px 8px' }} onClick={abrirQuitarTudo}>Quitar tudo</button>
          )}
          {!cancelado && podeAlterar && <button className="btn btn-outline" style={{ fontSize: '11px', padding: '3px 8px' }} onClick={onEditar}>Editar</button>}
          {!cancelado && podeAlterar && (
            <button className="btn btn-outline" style={{ fontSize: '11px', padding: '3px 8px', color: '#b45309', borderColor: '#d97706' }}
              onClick={() => setCancelando(true)}>Cancelar</button>
          )}
          {!cancelado && podeExcluir && <button className="btn btn-danger" style={{ fontSize: '11px', padding: '3px 8px' }} onClick={onExcluir}>Excluir</button>}
          {temPermissao('financeiro', 'historico') && <button className="btn btn-outline" style={{ fontSize: '11px', padding: '3px 8px' }} onClick={() => setHistoricoAcordo(true)}>Histórico</button>}
          {temPermissao('documentos', 'cadastrar') && <button className="btn btn-outline" style={{ fontSize: '11px', padding: '3px 8px' }} onClick={() => setRecibosAcordo(true)}>Recibos</button>}
        </div>
      </div>

      {aberto && parcelas && (
        <div className="tabela-wrapper" tabIndex={0} role="region" aria-label="Parcelas do acordo" style={{ marginTop: '10px' }}>
          <table className="tabela">
            <thead>
              <tr>
                <th>#</th><th>Vencimento</th>
                <th style={{ textAlign: 'right' }}>Bruto</th>
                {!semHonorario && <th style={{ textAlign: 'right' }}>Honorário</th>}
                {!semHonorario && <th style={{ textAlign: 'right' }}>Líquido</th>}
                <th>Parceria</th><th>Obs</th><th>Status</th><th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {parcelas.map(p => (
                <React.Fragment key={p.id}>
                <tr>
                  <td>{p.numero}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatarData(p.vencimento)}</td>
                  <td style={{ textAlign: 'right' }}>{formatarMoeda(p.valor_bruto)}</td>
                  {!semHonorario && <td style={{ textAlign: 'right' }}>
                    {p.honor_tipo === 'sem' ? '—' : formatarMoeda(p.honor_valor)}
                    {p.honor_tipo === 'percent' && p.honor_percentual != null && <span style={{ color: '#5b6472', fontSize: 11 }}> ({p.honor_percentual}%)</span>}
                    {p.honor_tipo === 'fixo' && <span style={{ color: '#5b6472', fontSize: 11 }}> (Fixo)</span>}
                  </td>}
                  {!semHonorario && <td style={{ textAlign: 'right' }}>{formatarMoeda(p.valor_liquido)}</td>}
                  <td>{(p.parcerias || []).length
                    ? p.parcerias.map(pp => `${pp.nome || 'Parceiro'}${pp.valor ? ' · ' + formatarMoeda(pp.valor) : ''}`).join(', ')
                    : '—'}</td>
                  <td style={{ maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={p.observacao || ''}>
                    {p.observacao || '—'}
                  </td>
                  <td>
                    <span className={`badge ${p.status === 'pago' ? 'badge-verde' : p.status === 'cancelada' ? 'badge-vermelho' : 'badge-azul'}`}
                      title={p.status === 'pago' && p.recebimento_forma_nome ? `Forma: ${p.recebimento_forma_nome}${p.recebimento_identificacao ? ' · ' + p.recebimento_identificacao : ''}` : ''}>
                      {p.status === 'pago' ? `Recebida ${p.recebido_em ? formatarData(p.recebido_em) : ''}`
                        : p.status === 'cancelada' ? 'Cancelada' : 'Pendente'}
                    </span>
                    {p.status === 'pago' && (
                      <div style={{ fontSize: 10, color: '#047857', marginTop: 2 }}>
                        {p.repasse_cliente_em ? <div>✓ Cliente {formatarData(p.repasse_cliente_em)}</div>
                          : Number(p.valor_liquido) > 0 && <div style={{ color: '#b45309' }}>○ Falta repassar ao cliente</div>}
                        {(p.parcerias || []).map(pp => (
                          <div key={pp.id}>{pp.repasse_em ? `✓ ${pp.nome || 'Parceiro'} ${formatarData(pp.repasse_em)}`
                            : Number(pp.valor) > 0 && <span style={{ color: '#b45309' }}>○ Falta repassar a {pp.nome || 'parceiro'}</span>}</div>
                        ))}
                        {cicloDaParcela(p)?.length === 0 && <div style={{ color: '#047857', fontWeight: 600 }}>✓ Ciclo concluído</div>}
                      </div>
                    )}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <MenuAcoes itens={[
                      // Pendente recebe; recebida desfaz (bloqueado se houver repasse); cancelada não tem ação
                      { label: 'Receber', icone: '💰',
                        oculto: !(podeAlterar && p.status === 'pendente'),
                        onClick: () => setRecebendo(p) },
                      { label: 'Desfazer recebimento', icone: '↩️',
                        oculto: !(podeAlterar && p.status === 'pago'),
                        // Continua visível com repasse pendente para poder explicar o porquê do bloqueio.
                        // A multa é independente da parcela: não trava o desfazer.
                        onClick: () => {
                          if (p.repasse_cliente_em || (p.parcerias || []).some(pp => pp.repasse_em)) {
                            if (onAbrirRepasses) { toast.info("Desfaça os repasses em 'Repasses' (aberto abaixo) antes de desfazer o recebimento."); onAbrirRepasses(); return; }
                            toast.info("Desfaça os repasses na aba 'Repasses' antes de desfazer o recebimento.");
                            return;
                          }
                          desfazer(p);
                        } },
                      // Multa por atraso: só pode ser LANÇADA enquanto a parcela ainda não foi recebida.
                      // Uma vez lançada, parcela e multa são INDEPENDENTES: cada uma é recebida e desfeita
                      // sozinha, em qualquer ordem (a empresa pode pagar uma antes da outra).
                      // Repasse desta parcela: só recebida e com repasse pendente. Um só pendente → abre direto; cliente E parceiro → submenu.
                      { label: `Repassar ao ${cicloDaParcela(p)?.[0]?.tipo === 'parceiro' ? `parceiro: ${cicloDaParcela(p)[0].parceria.nome || 'Parceiro'}` : 'cliente'}`, icone: '💸',
                        oculto: !(podeRepassar && cicloDaParcela(p)?.length === 1),
                        onClick: () => (cicloDaParcela(p)[0].tipo === 'cliente' ? pedirRepasse(p) : pedirRepasseParceiro(p, cicloDaParcela(p)[0].parceria)) },
                      { label: 'Repassar', icone: '💸',
                        oculto: !(podeRepassar && cicloDaParcela(p)?.length > 1),
                        submenu: (cicloDaParcela(p) || []).map(c => c.tipo === 'cliente'
                          ? { label: 'Repassar ao cliente', icone: '💸', onClick: () => pedirRepasse(p) }
                          : { label: `Repassar ao parceiro: ${c.parceria.nome || 'Parceiro'}`, icone: '💸', onClick: () => pedirRepasseParceiro(p, c.parceria) }) },
                      { label: 'Lançar multa', icone: '⚠️',
                        oculto: !(podeAlterar && p.status === 'pendente' && !p.multa && !semHonorario),
                        onClick: () => setMultaEditando(p) },
                      { label: 'Multa', icone: '⚠️',
                        oculto: !(podeAlterar && p.multa && p.multa.status === 'pendente'),
                        submenu: [
                          { label: 'Editar multa', icone: '✏️', onClick: () => setMultaEditando(p) },
                          { label: 'Receber multa', icone: '💰', onClick: () => setRecebendoMulta(p) },
                          { label: 'Remover multa', icone: '🗑️', perigo: true,
                            onClick: () => setConfirmar({
                              titulo: 'Remover multa', mensagem: 'A multa lançada nesta parcela será removida. Esta ação não pode ser desfeita.',
                              textoBotao: 'Remover', tipo: 'perigo', acao: () => removerMultaDaParcela(p),
                            }) },
                        ] },
                      { label: 'Desfazer recebimento da multa', icone: '↩️',
                        oculto: !(podeAlterar && p.multa && p.multa.status === 'pago'),
                        onClick: () => pedirDesfazerMulta(p) },
                      { label: 'Histórico', icone: '📋', onClick: () => setHistoricoDe(p) },
                      itemNotaFiscal(p, false),
                      { label: 'Recibo', icone: '📄',
                        submenu: [
                          { label: 'Recibo — Cliente', icone: '📄',
                            oculto: !(temPermissao('documentos','cadastrar') && p.repasse_cliente_em && !semHonorario),
                            gerarDoc: { ancoraTipo: 'pagamento', ancoraId: p.id, beneficiario: 'cliente' } },
                          { label: 'Recibo — Recebimento', icone: '📄',
                            // Recebimento avulso: o escritório recebeu direto do contratante (sem repasse a cliente nenhum).
                            oculto: !(temPermissao('documentos','cadastrar') && semHonorario && p.status === 'pago'),
                            gerarDoc: { ancoraTipo: 'pagamento', ancoraId: p.id, beneficiario: 'avulso' } },
                          ...(p.parcerias || []).filter(pp => pp.repasse_em).map(pp => ({
                            label: `Recibo — Parceiro: ${pp.nome || 'Parceiro'}`, icone: '📄',
                            oculto: !temPermissao('documentos', 'cadastrar'),
                            gerarDoc: { ancoraTipo: 'pagamento', ancoraId: p.id, beneficiario: 'parceiro', destinatarioTipo: pp.pessoa_tipo, destinatarioId: pp.pessoa_id },
                          })),
                        ] },
                    ]} />
                  </td>
                </tr>
                {p.multa && (
                  <tr style={{ background: '#fffbeb' }}>
                    <td style={{ textAlign: 'center' }} title="Multa por atraso desta parcela">⚠️</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span style={{ fontSize: 11, fontWeight: 600, color: '#92400e' }}>Multa ·</span>{' '}
                      {formatarData(p.multa.vencimento)}
                    </td>
                    <td style={{ textAlign: 'right' }}>{formatarMoeda(p.multa.valor_bruto)}</td>
                    <td style={{ textAlign: 'right' }}>
                      {p.multa.honor_tipo === 'sem' ? '—' : formatarMoeda(p.multa.honor_valor)}
                      {p.multa.honor_tipo === 'percent' && p.multa.honor_percentual != null && <span style={{ color: '#5b6472', fontSize: 11 }}> ({p.multa.honor_percentual}%)</span>}
                      {p.multa.honor_tipo === 'fixo' && <span style={{ color: '#5b6472', fontSize: 11 }}> (Fixo)</span>}
                    </td>
                    <td style={{ textAlign: 'right' }}>{formatarMoeda(p.multa.valor_liquido)}</td>
                    <td>{(p.multa.parcerias || []).length
                      ? p.multa.parcerias.map(pp => `${pp.nome || 'Parceiro'}${pp.valor ? ' · ' + formatarMoeda(pp.valor) : ''}`).join(', ')
                      : '—'}</td>
                    <td style={{ maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={p.multa.percentual_juiz != null ? `Percentual fixado pelo juiz: ${p.multa.percentual_juiz}%` : ''}>
                      {p.multa.percentual_juiz != null ? `${p.multa.percentual_juiz}% (juiz)` : '—'}
                    </td>
                    <td>
                      <span className={`badge ${p.multa.status === 'pago' ? 'badge-verde' : 'badge-laranja'}`}
                        title={p.multa.status === 'pago' && p.multa.recebimento_forma_nome ? `Forma: ${p.multa.recebimento_forma_nome}${p.multa.recebimento_identificacao ? ' · ' + p.multa.recebimento_identificacao : ''}` : ''}>
                        {p.multa.status === 'pago' ? `Multa recebida ${p.multa.recebido_em ? formatarData(p.multa.recebido_em) : ''}` : 'Multa pendente'}
                      </span>
                      {p.multa.status === 'pago' && (
                        <div style={{ fontSize: 10, color: '#047857', marginTop: 2 }}>
                          {p.multa.repasse_cliente_habilitado ? (p.multa.repasse_cliente_em ? <div>✓ Cliente {formatarData(p.multa.repasse_cliente_em)}</div>
                            : <div style={{ color: '#b45309' }}>○ Falta repassar ao cliente</div>) : null}
                          {p.multa.repasse_parceiro_habilitado && (p.multa.parcerias || []).filter(pp => pp.habilitado).map(pp => (
                            <div key={pp.id}>{pp.repasse_em ? `✓ ${pp.nome || 'Parceiro'} ${formatarData(pp.repasse_em)}`
                              : Number(pp.valor) > 0 && <span style={{ color: '#b45309' }}>○ Falta repassar a {pp.nome || 'parceiro'}</span>}</div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <MenuAcoes itens={[
                        { label: 'Receber multa', icone: '💰',
                          oculto: !(podeAlterar && p.multa.status === 'pendente'),
                          onClick: () => setRecebendoMulta(p) },
                        { label: `Repassar ao ${cicloDaMulta(p.multa)?.[0]?.tipo === 'parceiro' ? `parceiro: ${cicloDaMulta(p.multa)[0].parceria.nome || 'Parceiro'}` : 'cliente'}`, icone: '💸',
                          oculto: !(podeRepassar && cicloDaMulta(p.multa)?.length === 1),
                          onClick: () => (cicloDaMulta(p.multa)[0].tipo === 'cliente' ? pedirRepasseMulta(p) : pedirRepasseMultaParceiro(p, cicloDaMulta(p.multa)[0].parceria)) },
                        { label: 'Repassar', icone: '💸',
                          oculto: !(podeRepassar && cicloDaMulta(p.multa)?.length > 1),
                          submenu: (cicloDaMulta(p.multa) || []).map(c => c.tipo === 'cliente'
                            ? { label: 'Repassar ao cliente', icone: '💸', onClick: () => pedirRepasseMulta(p) }
                            : { label: `Repassar ao parceiro: ${c.parceria.nome || 'Parceiro'}`, icone: '💸', onClick: () => pedirRepasseMultaParceiro(p, c.parceria) }) },
                        { label: 'Desfazer recebimento da multa', icone: '↩️',
                          oculto: !(podeAlterar && p.multa.status === 'pago'),
                          onClick: () => pedirDesfazerMulta(p) },
                        itemNotaFiscal(p, true),
                      ]} />
                    </td>
                  </tr>
                )}
                </React.Fragment>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 'bold', borderTop: '2px solid #e5e7eb' }}>
                <td colSpan={2} style={{ textAlign: 'right' }}>Total</td>
                <td style={{ textAlign: 'right' }}>{formatarMoeda(round2(parcelas.reduce((s, p) => s + Number(p.valor_bruto || 0), 0)))}</td>
                {!semHonorario && <td style={{ textAlign: 'right' }}>{formatarMoeda(round2(parcelas.reduce((s, p) => s + Number(p.honor_valor || 0), 0)))}</td>}
                {!semHonorario && <td style={{ textAlign: 'right' }}>{formatarMoeda(round2(parcelas.reduce((s, p) => s + Number(p.valor_liquido || 0), 0)))}</td>}
                <td>{formatarMoeda(round2(parcelas.reduce((s, p) => s + (p.parcerias || []).reduce((s2, pp) => s2 + Number(pp.valor || 0), 0), 0)))}</td>
                <td colSpan={3}></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {quitandoTudo && (
        <ModalQuitarAcordo parcelasPendentes={quitandoTudo}
          onCancelar={() => setQuitandoTudo(null)}
          onConfirmar={confirmarQuitarTudo} />
      )}
      {/* Pergunta a data do recebimento antes de dar a baixa (default hoje) */}
      {recebendo && (
        <ModalReceberParcela parcela={recebendo} contaPadrao={acordo.conta_financeira_id}
          onCancelar={() => setRecebendo(null)}
          onConfirmar={(dados) => pagar(recebendo, dados)} />
      )}
      {historicoDe && (
        <ModalHistoricoParcela parcela={historicoDe} onFechar={() => setHistoricoDe(null)} />
      )}
      {repassandoParcela && (
        <ModalRepasse linha={repassandoParcela} onCancelar={() => setRepassandoParcela(null)} onConfirmar={confirmarRepasseDaParcela} />
      )}
      {cancelando && (
        <ModalCancelarAcordo onCancelar={() => setCancelando(false)} onConfirmar={cancelar} />
      )}
      {recibosAcordo && <ModalRecibosAcordo acordoId={acordo.id} onFechar={() => setRecibosAcordo(false)} />}
      {historicoAcordo && <ModalHistoricoAcordo acordo={acordo} onFechar={() => setHistoricoAcordo(false)} />}
      {multaEditando && (
        <ModalMulta parcela={multaEditando}
          onCancelar={() => setMultaEditando(null)}
          onConfirmar={(dados) => salvarMulta(multaEditando, dados)} />
      )}
      {recebendoMulta && (
        <ModalReceberParcela parcela={recebendoMulta} titulo={`Receber multa da parcela ${recebendoMulta.numero}`} valorExibido={recebendoMulta.multa?.valor_bruto}
          contaPadrao={acordo.conta_financeira_id}
          onCancelar={() => setRecebendoMulta(null)}
          onConfirmar={(dados) => receberMulta(recebendoMulta, dados)} />
      )}
      {notaFiscalDe && nfseConfig && (
        <ModalEmitirNotaFiscal dados={notaFiscalDe} acordo={acordo} numProc={numProc} nfseConfig={nfseConfig}
          onCancelar={() => setNotaFiscalDe(null)}
          onConfirmar={() => { setNotaFiscalDe(null); recarregarAposNotaFiscal(); }} />
      )}
      {cancelandoNotaFiscal && (
        <ModalCancelarNotaFiscal nota={cancelandoNotaFiscal} onFechar={() => setCancelandoNotaFiscal(null)}
          onCancelada={() => { setCancelandoNotaFiscal(null); recarregarAposNotaFiscal(); }} />
      )}
      {excluindoNotaFiscal && (
        <ModalConfirmar
          titulo="Excluir nota fiscal"
          mensagem="Esta nota ainda está com erro (nunca chegou a ser autorizada pelo governo) — excluir não tem consequência fiscal."
          textoBotao="Excluir"
          acao={() => excluirNota(excluindoNotaFiscal, { onSucesso: () => { setExcluindoNotaFiscal(null); recarregarAposNotaFiscal(); } })}
          onCancelar={() => setExcluindoNotaFiscal(null)}
        />
      )}
      {confirmar && <ModalConfirmar {...confirmar} onCancelar={() => setConfirmar(null)} />}
    </div>
  );
}

// Recibos consolidados nunca misturam destinatários: cada opção reúne somente os
// repasses concluídos da mesma pessoa dentro deste acordo.
function ModalRecibosAcordo({ acordoId, onFechar }) {
  const [parcelas, setParcelas] = useState(null);
  const [escolhido, setEscolhido] = useState(null);

  useEffect(() => {
    financeiroAPI.buscarAcordo(acordoId)
      .then(({ data }) => { if (data.ok) setParcelas(data.dados.parcelas || []); })
      .catch(() => { toast.error('Erro ao carregar os repasses do acordo'); setParcelas([]); });
  }, [acordoId]);

  function nomeDoSnapshot(texto, fallback) {
    try { return JSON.parse(texto || '{}').titular || fallback; } catch { return fallback; }
  }

  const destinatarios = (() => {
    const mapa = new Map();
    for (const p of parcelas || []) {
      const adicionar = (tipoRecibo, pessoaTipo, pessoaId, nome) => {
        if (!pessoaTipo || !pessoaId) return;
        const chave = `${tipoRecibo}:${pessoaTipo}:${pessoaId}`;
        const atual = mapa.get(chave) || { tipoRecibo, pessoaTipo, pessoaId, nome: nome || (tipoRecibo === 'cliente' ? 'Cliente' : 'Parceiro'), quantidade: 0 };
        atual.quantidade += 1;
        mapa.set(chave, atual);
      };
      if (p.repasse_cliente_em) adicionar('cliente', p.repasse_cliente_tipo, p.repasse_cliente_pessoa_id,
        nomeDoSnapshot(p.repasse_cliente_destino_snapshot, 'Cliente'));
      for (const pp of (p.parcerias || [])) {
        if (pp.repasse_em) adicionar('parceiro', pp.pessoa_tipo, pp.pessoa_id, pp.nome);
      }
    }
    return [...mapa.values()];
  })();

  if (escolhido) return <ModalGerar ancoraTipo="acordo" ancoraId={acordoId}
    beneficiario={escolhido.tipoRecibo} destinatarioTipo={escolhido.pessoaTipo} destinatarioId={escolhido.pessoaId}
    onFechar={() => setEscolhido(null)} />;

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal-box" style={{ maxWidth: 520 }}>
        <div className="modal-header"><h3>Recibos do acordo</h3><button className="modal-fechar" onClick={onFechar}>✕</button></div>
        <div className="modal-body">
          <p style={{ color: '#6b7280', fontSize: 13, marginTop: 0 }}>Escolha o destinatário. O recibo reunirá somente os repasses já concluídos para essa pessoa.</p>
          {parcelas === null ? <div className="loading">Carregando...</div>
            : destinatarios.length === 0 ? <p className="lista-vazia">Ainda não há repasses concluídos neste acordo.</p>
            : destinatarios.map(d => <button key={`${d.tipoRecibo}:${d.pessoaTipo}:${d.pessoaId}`} className="btn btn-outline"
              style={{ width: '100%', marginBottom: 8, textAlign: 'left' }} onClick={() => setEscolhido(d)}>
              📄 Recibo consolidado — {d.tipoRecibo === 'cliente' ? 'Cliente' : 'Parceiro'}: {d.nome} ({d.quantidade} parcela{d.quantidade === 1 ? '' : 's'})
            </button>)}
        </div>
        <div className="modal-footer"><button className="btn btn-secondary" onClick={onFechar}>Fechar</button></div>
      </div>
    </div>
  );
}

// ============================================================
// MODAL: cancelar acordo (pede o motivo). Definitivo — só as parcelas pendentes são canceladas.
// ============================================================
function ModalCancelarAcordo({ onCancelar, onConfirmar }) {
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function confirmar() {
    if (!motivo.trim()) return toast.error('Informe o motivo do cancelamento');
    setSalvando(true);
    await onConfirmar(motivo.trim());
    setSalvando(false);
  }

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal-box" style={{ maxWidth: '480px' }}>
        <div className="modal-header">
          <h3>Cancelar acordo</h3>
          <button className="modal-fechar" onClick={onCancelar}>✕</button>
        </div>
        <div className="modal-body">
          <p style={{ color: '#6b7280', fontSize: '13px', marginTop: 0 }}>
            As parcelas <strong>pendentes</strong> serão canceladas (as já recebidas permanecem). O acordo vira
            um registro permanente. Esta ação não pode ser desfeita.
          </p>
          <div className="form-group">
            <label className="form-label">Motivo do cancelamento *</label>
            <textarea aria-label="Motivo do cancelamento" className="form-control" rows={3} value={motivo}
              onChange={e => setMotivo(e.target.value)} autoFocus
              placeholder="Ex: cliente refez o acordo / réu renegociou..." />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onCancelar}>Voltar</button>
          <button className="btn btn-danger" onClick={confirmar} disabled={salvando}>
            {salvando ? 'Cancelando...' : 'Cancelar acordo'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// MODAL: histórico de uma parcela (criada / editada / recebida / desfeita)
// ============================================================
function ModalHistoricoParcela({ parcela, onFechar }) {
  const [registros, setRegistros] = useState([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    financeiroAPI.historicoParcela(parcela.id)
      .then(r => { if (r.data.ok) setRegistros(r.data.dados); })
      .catch(() => toast.error('Erro ao carregar histórico'))
      .finally(() => setCarregando(false));
  }, [parcela.id]);

  const LABEL_ACAO = {
    'criada': 'Criada', 'editada': 'Editada', 'recebida': 'Recebida', 'recebimento-desfeito': 'Recebimento desfeito', 'cancelada': 'Cancelada',
    'repasse-cliente': 'Repasse ao cliente', 'repasse-parceiro': 'Repasse ao parceiro',
    'repasse-cliente-desfeito': 'Repasse ao cliente desfeito', 'repasse-parceiro-desfeito': 'Repasse ao parceiro desfeito',
    'multa-lancada': 'Multa lançada', 'multa-editada': 'Multa editada', 'multa-removida': 'Multa removida',
    'multa-recebida': 'Multa recebida', 'multa-recebimento-desfeito': 'Recebimento da multa desfeito',
    'multa-rep-cliente': 'Repasse da multa ao cliente', 'multa-rep-parceiro': 'Repasse da multa ao parceiro',
    'multa-rep-cliente-desfeito': 'Repasse da multa ao cliente desfeito', 'multa-rep-parceiro-desfeito': 'Repasse da multa ao parceiro desfeito',
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal-box" style={{ maxWidth: '640px' }}>
        <div className="modal-header">
          <h3>Histórico da parcela {parcela.numero}</h3>
          <button className="modal-fechar" onClick={onFechar}>✕</button>
        </div>
        <div className="modal-body">
          {carregando ? <div className="loading">Carregando...</div> : (
            registros.length === 0 ? <p className="lista-vazia">Nenhum registro</p> : (
              <div className="tabela-wrapper" tabIndex={0} role="region" aria-label="Histórico da parcela">
                <table className="tabela">
                  <thead><tr><th>Quando</th><th>Evento</th><th>Campo</th><th>De</th><th>Para</th><th>Usuário</th></tr></thead>
                  <tbody>
                    {registros.map(r => (
                      <tr key={r.id}>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatarDataHora(r.criado_em)}</td>
                        <td>{LABEL_ACAO[r.acao] || r.acao}</td>
                        <td>{r.campo_alterado || '—'}</td>
                        <td>{r.acao === 'editada' ? (r.valor_anterior || '—') : '—'}</td>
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
// MODAL: data do recebimento de uma parcela
// ============================================================
function ModalReceberParcela({ parcela, onCancelar, onConfirmar, titulo, valorExibido, contaPadrao }) {
  const [data, setData] = useState(hojeLocal());          // data em que o réu pagou (default hoje)
  const [formaId, setFormaId] = useState('');             // forma de pagamento do recebimento
  const [identificacao, setIdentificacao] = useState(''); // identificação no extrato bancário
  const [formas, setFormas] = useState([]);               // formas cadastradas (Controle)
  const [salvando, setSalvando] = useState(false);
  const [contasEscritorio, setContasEscritorio] = useState([]);
  const [contaEscritorioId, setContaEscritorioId] = useState('');
  const contaRecebimento = contasEscritorio.find(c => Number(c.id) === Number(contaEscritorioId));
  const formasCompativeis = formas.filter(f => !contaRecebimento || f.uso_permitido === 'ambos' || f.uso_permitido === (contaRecebimento.tipo === 'especie' ? 'especie' : 'financeira'));

  // Carrega as formas de pagamento ativas para o select
  useEffect(() => {
    financeiroAPI.formasPagamento()
      .then(({ data }) => { if (data.ok) setFormas(data.dados); })
      .catch(() => toast.error('Erro ao carregar formas de pagamento'));
  }, []);
  useEffect(() => {
    // Sugere a conta informada no cadastro do acordo (se houver); senão a principal do escritório,
    // ou, sem principal, o caixa em espécie (se houver um só) — dinheiro em mãos.
    financeiroAPI.contasEscritorio().then(({ data }) => {
      if (data.ok) { setContasEscritorio(data.dados); setContaEscritorioId(atual => atual || String(contaPadrao || '') || contaEscritorioPadrao(data.dados)); }
    }).catch(() => toast.error('Erro ao carregar contas do escritório'));
  }, []);
  // Forma de recebimento: com uma só compatível com a conta escolhida, ela já vem escolhida.
  useEffect(() => {
    if (contaRecebimento && !formaId) { const unica = formaUnica(formasCompativeis); if (unica) setFormaId(String(unica)); }
  }, [formas, contaEscritorioId, formaId]);

  async function confirmar() {
    if (!data) return toast.error('Informe a data do recebimento');
    if (!contaEscritorioId) return toast.error('Informe a conta ou caixa de recebimento');
    if (!formaId) return toast.error('Informe a forma de recebimento');
    setSalvando(true);
    await onConfirmar({
      recebido_em: data,
      recebimento_forma_id: parseInt(formaId, 10),
      recebimento_identificacao: identificacao.trim() || null,
      recebimento_conta_financeira_id: Number(contaEscritorioId),
    });
    setSalvando(false);
  }

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal-box" style={{ maxWidth: '420px' }}>
        <div className="modal-header">
          <h3>{titulo || `Receber parcela ${parcela.numero}`}</h3>
          <button className="modal-fechar" onClick={onCancelar}>✕</button>
        </div>
        <div className="modal-body">
          <div className="form-group">
            <label className="form-label">Data do recebimento *</label>
            <input aria-label="Data do recebimento" type="date" className="form-control" value={data}
              onChange={e => setData(e.target.value)} autoFocus />
          </div>
          <div className="form-group">
            <label className="form-label">Conta ou caixa de recebimento *</label>
            <select aria-label="Conta ou caixa de recebimento" className="form-control" value={contaEscritorioId} onChange={e => { setContaEscritorioId(e.target.value); setFormaId(''); }}>
              <option value="">Selecione a conta ou caixa...</option>
              {contasEscritorio.map(c => <option key={c.id} value={c.id}>{c.instituicao_nome ? `${c.instituicao_nome} — ${c.nome}` : c.nome}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Forma de recebimento *</label>
            <select aria-label="Forma de recebimento" className="form-control" value={formaId} onChange={e => setFormaId(e.target.value)}>
              <option value="">Selecione...</option>
              {formasCompativeis.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
            </select>
            {formas.length === 0 && (
              <small style={{ color: '#b45309' }}>
                Nenhuma forma cadastrada. Cadastre em Controle → Formas de pagamento.
              </small>
            )}
          </div>
          <div className="form-group">
            <label className="form-label">Identificação no extrato</label>
            <input aria-label="Identificação no extrato" type="text" className="form-control" value={identificacao}
              placeholder="Ex.: PIX, nº do depósito/cheque, TED..."
              onChange={e => setIdentificacao(e.target.value)} />
          </div>
          <p style={{ color: '#6b7280', fontSize: '13px' }}>
            Valor: <strong>{formatarMoeda(valorExibido ?? parcela.valor_bruto)}</strong>
          </p>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onCancelar}>Cancelar</button>
          <button className="btn btn-primary" onClick={confirmar} disabled={salvando}>
            {salvando ? 'Salvando...' : 'Confirmar recebimento'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// MODAL: "Gerar nota fiscal" (NFS-e) — valor/descrição/tomador vêm pré-preenchidos (do
// honorário da parcela/multa e do cliente do acordo) mas sempre editáveis; alíquota do
// Simples Nacional e retenção de ISS só aparecem aqui se o admin configurou "perguntar
// na hora" para aquele campo (ver Configurações → Nota Fiscal) — senão usam o valor fixo
// direto, sem perguntar nada.
// ============================================================
function ModalEmitirNotaFiscal({ dados, acordo, numProc, nfseConfig, onCancelar, onConfirmar }) {
  const { parcela: p, multa } = dados;
  const alvo = multa ? p.multa : p;
  const [valor, setValor] = useState(numeroParaMascaraMoeda(alvo.honor_valor));
  const percentualTxt = alvo.honor_tipo === 'percent' && alvo.honor_percentual != null ? `${alvo.honor_percentual}% ` : '';
  const [descricao, setDescricao] = useState(
    `HONORÁRIOS ADVOCATÍCIOS NO IMPORTE DE ${percentualTxt}REFERENTE ${acordo.descricao || rotuloTipoAcordo(acordo.tipo)} NO PROCESSO ${numProc || ''}`.trim()
  );
  const [clientes, setClientes] = useState([]);
  const [tomador, setTomador] = useState(
    acordo.beneficiario_cliente_tipo && acordo.beneficiario_cliente_id
      ? `${acordo.beneficiario_cliente_tipo}:${acordo.beneficiario_cliente_id}` : ''
  );
  const [aliquota, setAliquota] = useState(nfseConfig.aliquotaSimplesValor != null ? String(nfseConfig.aliquotaSimplesValor) : '');
  const [retencao, setRetencao] = useState(!!nfseConfig.retencaoIssFixo);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    financeiroAPI.beneficiariosProcesso(acordo.processo_id)
      .then(({ data }) => { if (data.ok) setClientes(clientesDoProcesso(data.dados)); })
      .catch(() => toast.error('Erro ao carregar os clientes do processo'));
  }, [acordo.processo_id]);

  async function confirmar() {
    const [tomadorTipo, tomadorPessoaId] = tomador.split(':');
    if (!tomadorTipo || !tomadorPessoaId) return toast.error('Escolha o tomador (cliente) da nota.');
    const valorNum = parseMoeda(valor);
    if (!(valorNum > 0)) return toast.error('Informe um valor válido.');
    if (!descricao.trim()) return toast.error('Informe a descrição do serviço.');
    setEnviando(true);
    try {
      await financeiroAPI.nfseEmitir({
        origemTipo: multa ? 'multa' : 'parcela',
        origemId: multa ? p.multa.id : p.id,
        valor: valorNum, descricao: descricao.trim(),
        tomadorTipo, tomadorPessoaId,
        aliquotaSimples: nfseConfig.aliquotaSimplesModo === 'perguntar' ? parseFloat(String(aliquota).replace(',', '.')) : undefined,
        retencaoIss: nfseConfig.retencaoIssModo === 'perguntar' ? retencao : undefined,
      });
      toast.success('Emissão da nota fiscal iniciada — acompanhe em "Notas Fiscais".');
      onConfirmar();
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao gerar a nota fiscal'); }
    finally { setEnviando(false); }
  }

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal-box" style={{ maxWidth: '480px' }}>
        <div className="modal-header">
          <h3>Gerar nota fiscal</h3>
          <button className="modal-fechar" onClick={onCancelar}>✕</button>
        </div>
        <div className="modal-body">
          <div className="form-group">
            <label className="form-label">Tomador (cliente) *</label>
            <select aria-label="Tomador (cliente)" className="form-control" value={tomador} onChange={e => setTomador(e.target.value)}>
              <option value="">Selecione...</option>
              {clientes.map(c => <option key={`${c.tipo}:${c.id}`} value={`${c.tipo}:${c.id}`}>{c.nome}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Valor *</label>
            <input aria-label="Valor" className="form-control" value={valor} onChange={e => setValor(mascaraMoeda(e.target.value))} />
          </div>
          <div className="form-group">
            <label className="form-label">Descrição do serviço *</label>
            <textarea aria-label="Descrição do serviço" className="form-control" rows={3} maxLength={500}
              value={descricao} onChange={e => setDescricao(e.target.value)} />
          </div>
          {nfseConfig.aliquotaSimplesModo === 'perguntar' && (
            <div className="form-group">
              <label className="form-label">Alíquota do Simples Nacional (%) *</label>
              <input aria-label="Alíquota do Simples Nacional" className="form-control" value={aliquota} onChange={e => setAliquota(e.target.value)} />
            </div>
          )}
          {nfseConfig.retencaoIssModo === 'perguntar' && (
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 8 }}>
              <input type="checkbox" checked={retencao} onChange={e => setRetencao(e.target.checked)} />
              Houve retenção de ISS pelo tomador
            </label>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onCancelar}>Cancelar</button>
          <button className="btn btn-primary" onClick={confirmar} disabled={enviando}>
            {enviando ? 'Enviando...' : 'Emitir'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// MODAL: "Quitar tudo" — recebe de uma vez TODAS as parcelas pendentes do acordo (ex.: o réu
// antecipa o que falta) e já repassa ao cliente (conta já configurada) e a cada parceiro
// diferente envolvido (conta escolhida aqui). Multa fica de fora — continua manual.
// ============================================================
function ModalQuitarAcordo({ parcelasPendentes, onCancelar, onConfirmar }) {
  const [data, setData] = useState(hojeLocal());
  const [formaId, setFormaId] = useState('');
  const [formas, setFormas] = useState([]);
  const [contasEscritorio, setContasEscritorio] = useState([]);
  const [contaEscritorioId, setContaEscritorioId] = useState('');
  const [salvando, setSalvando] = useState(false);
  // Um bloco por PARCEIRO DIFERENTE envolvido nas parcelas pendentes (não por parcela).
  const parceiros = [];
  const vistos = new Set();
  for (const p of parcelasPendentes) {
    for (const pp of (p.parcerias || [])) {
      if (Number(pp.valor) > 0) {
        const chave = `${pp.pessoa_tipo}:${pp.pessoa_id}`;
        if (!vistos.has(chave)) { vistos.add(chave); parceiros.push({ chave, tipo: pp.pessoa_tipo, pessoa_id: pp.pessoa_id, nome: pp.nome || 'Parceiro' }); }
      }
    }
  }
  // destinos[chave] = { tipoDestino: 'bancaria'|'em_maos', contaId, contas: [...] }
  const [destinos, setDestinos] = useState({});
  const totalBruto = parcelasPendentes.reduce((s, p) => s + (Number(p.valor_bruto) || 0), 0);

  useEffect(() => {
    financeiroAPI.formasPagamento().then(({ data }) => { if (data.ok) setFormas(data.dados); })
      .catch(() => toast.error('Erro ao carregar formas de pagamento'));
    financeiroAPI.contasEscritorio().then(({ data }) => {
      if (data.ok) { setContasEscritorio(data.dados); setContaEscritorioId(atual => atual || contaEscritorioPadrao(data.dados)); }
    }).catch(() => toast.error('Erro ao carregar contas do escritório'));
  }, []);
  // Carrega as contas de cada parceiro e já sugere a principal (ou "em mãos", sem conta).
  useEffect(() => {
    parceiros.forEach(pz => {
      financeiroAPI.contasBeneficiario(pz.tipo, pz.pessoa_id).then(({ data }) => {
        if (!data.ok) return;
        const sugerido = destinoSugerido(data.dados, '');
        setDestinos(d => (d[pz.chave] ? d : { ...d, [pz.chave]: { tipoDestino: sugerido.tipo, contaId: sugerido.contaId ? String(sugerido.contaId) : '', contas: data.dados } }));
      }).catch(() => toast.error(`Erro ao carregar contas de ${pz.nome}`));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const contaRecebimento = contasEscritorio.find(c => Number(c.id) === Number(contaEscritorioId));
  const formasCompativeis = formas.filter(f => !contaRecebimento || f.uso_permitido === 'ambos' || f.uso_permitido === (contaRecebimento.tipo === 'especie' ? 'especie' : 'financeira'));
  useEffect(() => {
    if (contaRecebimento && !formaId) { const unica = formaUnica(formasCompativeis); if (unica) setFormaId(String(unica)); }
  }, [formas, contaEscritorioId, formaId]); // eslint-disable-line react-hooks/exhaustive-deps

  function setDestinoParceiro(chave, campo, valor) {
    setDestinos(d => ({ ...d, [chave]: { ...d[chave], [campo]: valor } }));
  }

  async function confirmar() {
    if (!data) return toast.error('Informe a data do recebimento');
    if (!contaEscritorioId) return toast.error('Informe a conta ou caixa de recebimento');
    if (!formaId) return toast.error('Informe a forma de pagamento');
    for (const pz of parceiros) {
      const d = destinos[pz.chave];
      if (!d) return toast.error(`Aguarde carregar as contas de ${pz.nome}`);
      if (d.tipoDestino === 'bancaria' && !d.contaId) return toast.error(`Selecione a conta bancária de ${pz.nome} (ou "Em mãos")`);
    }
    setSalvando(true);
    try {
      await onConfirmar({
        recebido_em: data, recebimento_forma_id: parseInt(formaId, 10), recebimento_conta_financeira_id: Number(contaEscritorioId),
        parceiros: parceiros.map(pz => ({
          tipo: pz.tipo, pessoa_id: pz.pessoa_id,
          destino_tipo: destinos[pz.chave].tipoDestino,
          conta_bancaria_id: destinos[pz.chave].tipoDestino === 'bancaria' ? Number(destinos[pz.chave].contaId) : null,
        })),
      });
    } finally { setSalvando(false); }
  }

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal-box" style={{ maxWidth: '460px' }}>
        <div className="modal-header">
          <h3>Quitar tudo</h3>
          <button className="modal-fechar" onClick={onCancelar}>✕</button>
        </div>
        <div className="modal-body">
          <p style={{ color: '#5b6472', fontSize: 13 }}>
            Vai dar baixa em <strong>{parcelasPendentes.length}</strong> parcela(s) pendente(s), total <strong>{formatarMoeda(totalBruto)}</strong>,
            e já repassar ao cliente e a cada parceiro envolvido. A multa por atraso (se houver) não entra aqui.
          </p>
          <div className="form-group">
            <label className="form-label">Data do recebimento *</label>
            <input aria-label="Data do recebimento" type="date" className="form-control" value={data}
              onChange={e => setData(e.target.value)} autoFocus />
          </div>
          <div className="form-group">
            <label className="form-label">Conta ou caixa de recebimento *</label>
            <select aria-label="Conta ou caixa de recebimento" className="form-control" value={contaEscritorioId} onChange={e => { setContaEscritorioId(e.target.value); setFormaId(''); }}>
              <option value="">Selecione a conta ou caixa...</option>
              {contasEscritorio.map(c => <option key={c.id} value={c.id}>{c.instituicao_nome ? `${c.instituicao_nome} — ${c.nome}` : c.nome}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Forma de pagamento *</label>
            <select aria-label="Forma de pagamento" className="form-control" value={formaId} onChange={e => setFormaId(e.target.value)}>
              <option value="">Selecione...</option>
              {formasCompativeis.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
            </select>
          </div>
          {parceiros.map(pz => {
            const d = destinos[pz.chave];
            return (
              <div key={pz.chave} style={{ border: '1px solid #e5e7eb', borderRadius: 8, padding: 10, marginTop: 10 }}>
                <strong style={{ fontSize: 13 }}>Repasse ao parceiro — {pz.nome}</strong>
                <div className="grid-2" style={{ gap: 8, marginTop: 6 }}>
                  <div className="form-group">
                    <label className="form-label">Destino *</label>
                    <select aria-label={`Destino do repasse de ${pz.nome}`} className="form-control" value={d?.tipoDestino || 'bancaria'}
                      onChange={e => setDestinoParceiro(pz.chave, 'tipoDestino', e.target.value)}>
                      <option value="bancaria">Conta bancária</option>
                      <option value="em_maos">Dinheiro em espécie — em mãos</option>
                    </select>
                  </div>
                  {d?.tipoDestino !== 'em_maos' && (
                    <div className="form-group">
                      <label className="form-label">Conta *</label>
                      <select aria-label={`Conta de ${pz.nome}`} className="form-control" value={d?.contaId || ''}
                        onChange={e => setDestinoParceiro(pz.chave, 'contaId', e.target.value)}>
                        <option value="">Selecione...</option>
                        {(d?.contas || []).map(c => <option key={c.id} value={c.id}>{c.instituicao_nome} — {formatarContaBancaria(c, { titular: true })}</option>)}
                      </select>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onCancelar}>Cancelar</button>
          <button className="btn btn-primary" onClick={confirmar} disabled={salvando}>
            {salvando ? 'Quitando...' : 'Quitar tudo'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// MODAL: lançar/editar a multa por atraso de uma parcela.
// O percentual e os checkboxes de repasse vêm pré-preenchidos (do cadastro do acordo, na
// 1ª vez; da própria multa, ao editar) mas continuam editáveis. Honorário/parceria da multa
// são calculados pelo backend com o MESMO honor_tipo/percentual e parceria já desta parcela.
// ============================================================
function ModalMulta({ parcela, onCancelar, onConfirmar }) {
  const multa = parcela.multa;
  const [percentualJuiz, setPercentualJuiz] = useState(multa?.percentual_juiz ?? parcela.multa_percentual ?? '');
  // Sem multa existente mas com percentual padrão do acordo: já calcula o valor (mesma
  // fórmula do onChangePercentual), pra não nascer com o % preenchido e o valor em branco.
  const [valorBruto, setValorBruto] = useState(() => {
    if (multa) return numeroParaMascaraMoeda(multa.valor_bruto);
    const pct = Number(parcela.multa_percentual);
    if (pct > 0) return numeroParaMascaraMoeda(Number(parcela.valor_bruto) * pct / 100);
    return '';
  });
  const [vencimento, setVencimento] = useState(multa ? String(multa.vencimento).slice(0, 10) : hojeLocal());
  const [repasseCliente, setRepasseCliente] = useState(!!multa?.repasse_cliente_habilitado);
  const [repasseParceiro, setRepasseParceiro] = useState(!!multa?.repasse_parceiro_habilitado);
  const [salvando, setSalvando] = useState(false);
  const temParceiro = !!(parcela.parcerias && parcela.parcerias.length);

  // % preenche o valor automaticamente (base = valor bruto da própria parcela); editar o
  // valor na mão zera o % e o valor digitado passa a prevalecer.
  function onChangePercentual(e) {
    const texto = e.target.value;
    setPercentualJuiz(texto);
    const pct = parseFloat(texto.replace(',', '.'));
    if (texto !== '' && !isNaN(pct) && pct > 0) {
      setValorBruto(numeroParaMascaraMoeda(Number(parcela.valor_bruto) * pct / 100));
    }
  }
  function onChangeValor(e) {
    setValorBruto(mascaraMoeda(e.target.value));
    setPercentualJuiz('');
  }

  async function confirmar() {
    if (parseMoeda(valorBruto) <= 0) return toast.error('Informe o valor da multa');
    if (!vencimento) return toast.error('Informe a data em que a multa deve ser paga');
    setSalvando(true);
    await onConfirmar({
      percentual_juiz: percentualJuiz === '' ? null : Number(percentualJuiz),
      valor_bruto: parseMoeda(valorBruto), vencimento,
      repasse_cliente_habilitado: repasseCliente,
      repasse_parceiro_habilitado: temParceiro ? repasseParceiro : false,
    });
    setSalvando(false);
  }

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal-box" style={{ maxWidth: '440px' }}>
        <div className="modal-header">
          <h3>{multa ? 'Editar multa' : 'Lançar multa'} — parcela {parcela.numero}</h3>
          <button className="modal-fechar" onClick={onCancelar}>✕</button>
        </div>
        <div className="modal-body">
          <div className="grid-2" style={{ gap: '12px' }}>
            <div className="form-group">
              <label className="form-label">Percentual da multa (%)</label>
              <input aria-label="Percentual da multa (%)" type="number" step="0.01" min="0" className="form-control" value={percentualJuiz}
                onChange={onChangePercentual} placeholder="Ex: 10" autoFocus />
            </div>
            <div className="form-group">
              <label className="form-label">Valor da multa (R$) *</label>
              <input aria-label="Valor da multa (R$)" type="text" inputMode="numeric" className="form-control" value={valorBruto}
                onChange={onChangeValor} placeholder="0,00" />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Data em que a multa deve ser paga *</label>
            <input aria-label="Data em que a multa deve ser paga" type="date" className="form-control" value={vencimento} onChange={e => setVencimento(e.target.value)} />
          </div>
          <p style={{ color: '#6b7280', fontSize: '13px', marginTop: 0 }}>
            O escritório sempre fica com o honorário desta multa. Marque abaixo só se parte dela também for repassada.
          </p>
          <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <input type="checkbox" id="multaRepCliente" checked={repasseCliente} onChange={e => setRepasseCliente(e.target.checked)} />
            <label htmlFor="multaRepCliente" style={{ margin: 0 }}>Repasse ao cliente</label>
          </div>
          {temParceiro && (
            <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input type="checkbox" id="multaRepParceiro" checked={repasseParceiro} onChange={e => setRepasseParceiro(e.target.checked)} />
              <label htmlFor="multaRepParceiro" style={{ margin: 0 }}>Repasse ao(s) parceiro(s){parcela.parcerias?.length ? ` (${parcela.parcerias.map(pp => pp.nome).join(', ')})` : ''}</label>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onCancelar}>Cancelar</button>
          <button className="btn btn-primary" onClick={confirmar} disabled={salvando}>
            {salvando ? 'Salvando...' : 'Salvar multa'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// MODAL: LANÇAMENTO (entrada / saída) — manual
// ============================================================
export function ModalLancamento({ processoId, lancamento, onFechar }) {
  const [form, setForm] = useState(lancamento
    ? { tipo: lancamento.tipo, data: String(lancamento.data).slice(0, 10), descricao: lancamento.descricao, valor: numeroParaMascaraMoeda(lancamento.valor) }
    : { tipo: 'saida', data: hojeLocal(), valor: '' });
  const [salvando, setSalvando] = useState(false);
  function set(k, v) { setForm(f => ({ ...f, [k]: v })); }

  async function salvar() {
    if (!form.descricao || !String(form.descricao).trim()) return toast.error('Descrição é obrigatória');
    const valorNum = parseMoeda(form.valor);
    if (valorNum <= 0) return toast.error('Valor deve ser maior que zero');
    setSalvando(true);
    const payload = { ...form, valor: valorNum };
    try {
      if (lancamento) await financeiroAPI.editarLanc(lancamento.id, payload);
      else await financeiroAPI.lancar(processoId, payload);
      toast.success(lancamento ? 'Lançamento atualizado!' : 'Lançamento registrado!');
      onFechar(true);
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao salvar'); }
    finally { setSalvando(false); }
  }

  return (
    <div className="modal-overlay">
      <div className="modal-box modal-pequeno">
        <div className="modal-header">
          <h3>{lancamento ? 'Editar Lançamento' : 'Novo Lançamento'}</h3>
          <button className="modal-fechar" onClick={() => onFechar(false)}>✕</button>
        </div>
        <div className="modal-body">
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Tipo *</label>
              <select aria-label="Tipo" className="form-control" value={form.tipo} onChange={e => set('tipo', e.target.value)}>
                <option value="entrada">Entrada</option>
                <option value="saida">Saída</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Data *</label>
              <input aria-label="Data" type="date" className="form-control" value={form.data} onChange={e => set('data', e.target.value)} />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Descrição *</label>
            <input aria-label="Descrição" className="form-control" autoComplete="off" value={form.descricao || ''}
              onChange={e => set('descricao', e.target.value)}
              onBlur={() => set('descricao', toTitleCase(form.descricao))}
              placeholder="Ex: Cartório, gasolina, adiantamento ao cliente..." />
          </div>
          <div className="form-group">
            <label className="form-label">Valor (R$) *</label>
            <input aria-label="Valor (R$)" type="text" inputMode="numeric" className="form-control" value={form.valor || ''}
              onChange={e => set('valor', mascaraMoeda(e.target.value))} placeholder="0,00" />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={() => onFechar(false)}>Cancelar</button>
          <button className="btn btn-primary" onClick={salvar} disabled={salvando}>
            {salvando ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// MODAL: ACORDO — gera a tabela de parcelas, edita linha a linha, salva
// ============================================================
export function ModalAcordo({ processoId, acordoId, tipo, onFechar, descricaoInicial }) {
  const { temPermissao } = useAuth();
  const podeCadastrarContaBeneficiario = temPermissao('financeiro', 'alterar') && temPermissao('pessoas', 'alterar');
  const [tipoAcordo, setTipoAcordo] = useState(tipo || 'acordo'); // 'acordo' | 'alvara'
  const tipoLabel = rotuloTipoAcordo(tipoAcordo);
  const avulso = tipoAcordo === 'avulso';   // recebimento avulso: tudo é do escritório (honorário 100%), sem cliente beneficiário e sem multa
  // descricaoInicial: pré-preenche a descrição (usado quando o acordo é aberto a partir do "Registrar Ata")
  const [cab, setCab] = useState({ descricao: descricaoInicial || '', valor_total: '', qtd_parcelas: '', data_primeira: '', honor_percentual: 30, multa_percentual: '', intervalo_tipo: 'mensal', intervalo_dia_semana: '' });
  const [parcelas, setParcelas] = useState([]);
  const [gerando, setGerando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [parceriaRow, setParceriaRow] = useState(null); // índice da parcela editando parceria
  const [parceriaAcordo, setParceriaAcordo] = useState(null); // parceria aplicada a TODAS as parcelas
  const [modalParcAcordo, setModalParcAcordo] = useState(false);
  const [confirmar, setConfirmar] = useState(null); // confirmação (ex.: total do acordo mudou)
  const [beneficiarios, setBeneficiarios] = useState([]);
  const [beneficiarioTipo, setBeneficiarioTipo] = useState('');
  const [beneficiarioId, setBeneficiarioId] = useState('');
  const [contasBeneficiario, setContasBeneficiario] = useState([]);
  const [contaBeneficiarioId, setContaBeneficiarioId] = useState('');
  const [modalNovaContaBeneficiario, setModalNovaContaBeneficiario] = useState(false);
  // Réus marcados neste acordo (só informativo; só aparece a lista quando o processo tem mais de um réu).
  const [reusSelecionados, setReusSelecionados] = useState(() => new Set());
  // Conta do ESCRITÓRIO onde o réu deve pagar/depositar (informativo; pré-preenche o recebimento de cada parcela).
  const [contasEscritorioAcordo, setContasEscritorioAcordo] = useState([]);
  const [contaFinanceiraId, setContaFinanceiraId] = useState('');
  // Mesma guarda contra resposta desatualizada usada em ModalRepasse: trocar de beneficiário
  // rápido não pode deixar a conta bancária de outra pessoa selecionada (auditoria 23/09).
  const contasBeneficiarioSeqRef = useRef(0);

  const beneficiarioIdRef = useRef('');
  beneficiarioIdRef.current = beneficiarioId;   // lido quando a lista de clientes chega: nunca troca quem a pessoa já escolheu
  const beneficiarioSelecionado = beneficiarios.find(b => b.tipo === beneficiarioTipo && String(b.id) === String(beneficiarioId));

  useEffect(() => {
    // Acordo NOVO com um cliente só no processo: ele já vem como cliente padrão (com dois ou mais, quem escolhe é o usuário).
    financeiroAPI.beneficiariosProcesso(processoId).then(({ data }) => {
      if (!data.ok) return;
      setBeneficiarios(data.dados);
      if (!acordoId && !beneficiarioIdRef.current) {
        const unico = clienteUnico(clientesDoProcesso(data.dados));
        if (unico) { setBeneficiarioTipo(unico.tipo); setBeneficiarioId(String(unico.id)); }
      }
    }).catch(() => toast.error('Erro ao carregar pessoas vinculadas ao processo'));
  }, [processoId]);
  useEffect(() => {
    // Sugere a conta principal do escritório; em edição, o valor já salvo (carregado abaixo) prevalece.
    financeiroAPI.contasEscritorio().then(({ data }) => {
      if (data.ok) { setContasEscritorioAcordo(data.dados); if (!acordoId) setContaFinanceiraId(atual => atual || contaEscritorioPadrao(data.dados)); }
    }).catch(() => toast.error('Erro ao carregar contas do escritório'));
  }, [acordoId]);
  useEffect(() => {
    const minhaSeq = ++contasBeneficiarioSeqRef.current;
    if (!beneficiarioTipo || !beneficiarioId) { setContasBeneficiario([]); return; }
    financeiroAPI.contasBeneficiario(beneficiarioTipo, beneficiarioId).then(({ data }) => {
      if (minhaSeq !== contasBeneficiarioSeqRef.current) return; // já trocou de beneficiário depois desta busca
      if (data.ok) { setContasBeneficiario(data.dados); if (!contaBeneficiarioId) setContaBeneficiarioId(data.dados.find(c => c.principal)?.id || ''); }
    }).catch(() => toast.error('Erro ao carregar contas do beneficiário'));
  }, [beneficiarioTipo, beneficiarioId]);

  async function aoCadastrarContaBeneficiario(novaContaId) {
    try {
      const { data } = await financeiroAPI.contasBeneficiario(beneficiarioTipo, beneficiarioId);
      if (data.ok) {
        setContasBeneficiario(data.dados);
        setContaBeneficiarioId(String(novaContaId));
      }
      setModalNovaContaBeneficiario(false);
      toast.success('Conta cadastrada e definida como padrão do acordo.');
    } catch {
      toast.error('A conta foi cadastrada, mas não foi possível atualizar a lista agora.');
    }
  }

  // Edição: carrega o acordo existente
  useEffect(() => {
    if (!acordoId) return;
    financeiroAPI.buscarAcordo(acordoId).then(({ data }) => {
      if (data.ok) {
        setTipoAcordo(data.dados.tipo || 'acordo');
        setBeneficiarioTipo(data.dados.beneficiario_cliente_tipo || '');
        setBeneficiarioId(data.dados.beneficiario_cliente_id || '');
        setContaBeneficiarioId(data.dados.beneficiario_cliente_conta_id || '');
        setContaFinanceiraId(data.dados.conta_financeira_id || '');
        setReusSelecionados(new Set((data.dados.reus || []).map(r => `${r.tipo_pessoa}:${r.pessoa_id}`)));
        setCab({
          descricao: data.dados.descricao || '', valor_total: numeroParaMascaraMoeda(data.dados.valor_total),
          qtd_parcelas: soNumeroParcelas(data.dados.qtd_parcelas), data_primeira: String(data.dados.data_primeira).slice(0, 10),
          honor_percentual: 30, multa_percentual: '',
          intervalo_tipo: data.dados.intervalo_tipo || 'mensal', intervalo_dia_semana: data.dados.intervalo_dia_semana || '',
        });
        setParcelas(data.dados.parcelas.map(p => ({
          ...p,
          vencimento: String(p.vencimento).slice(0, 10),
          valor_bruto: numeroParaMascaraMoeda(p.valor_bruto),
          honor_valor: p.honor_tipo === 'fixo' ? numeroParaMascaraMoeda(p.honor_valor) : '',
          parcerias: (p.parcerias || []).map(pp => ({ ...pp, valor: pp.tipo === 'fixo' ? numeroParaMascaraMoeda(pp.valor) : pp.valor })),
        })));
      }
    }).catch(() => toast.error('Erro ao carregar acordo'));
  }, [acordoId]);

  function setC(k, v) { setCab(c => ({ ...c, [k]: v })); }
  const reusDoProcesso = beneficiarios.filter(b => b.reu);
  function alternarReu(chave) {
    setReusSelecionados(s => { const novo = new Set(s); novo.has(chave) ? novo.delete(chave) : novo.add(chave); return novo; });
  }

  function gerar() {
    if (parseMoeda(cab.valor_total) <= 0) return toast.error('Informe o valor total');
    if (!cab.qtd_parcelas || Number(cab.qtd_parcelas) < 1) return toast.error('Informe a quantidade de parcelas');
    if (!cab.data_primeira) return toast.error('Informe a data da primeira parcela');
    if (cab.intervalo_tipo === 'semanal' && !cab.intervalo_dia_semana) return toast.error('Escolha o dia da semana das parcelas');

    // Avisa se a 1ª parcela está com data retroativa (antes de hoje)
    const hoje = hojeLocal();
    if (cab.data_primeira < hoje) {
      setConfirmar({
        titulo: 'Data retroativa',
        mensagem: `A 1ª parcela está com data anterior a hoje (${formatarData(cab.data_primeira)}). Deseja gerar as parcelas mesmo assim?`,
        textoBotao: 'Sim, gerar',
        tipo: 'aviso',
        acao: executarGerar,
      });
      return;
    }
    executarGerar();
  }

  async function executarGerar() {
    setGerando(true);
    try {
      const { data } = await financeiroAPI.previaParcelas({
        valor_total: parseMoeda(cab.valor_total), qtd_parcelas: cab.qtd_parcelas,
        data_primeira: cab.data_primeira, honor_percentual: avulso ? 100 : cab.honor_percentual, multa_percentual: avulso ? '' : cab.multa_percentual,
        tipo: tipoAcordo,
        intervalo_tipo: cab.intervalo_tipo, intervalo_dia_semana: cab.intervalo_tipo === 'semanal' ? cab.intervalo_dia_semana : undefined,
      });
      // backend devolve números → converte campos de moeda p/ string mascarada nos inputs
      if (data.ok) setParcelas(data.dados.parcelas.map(p => ({
        ...p,
        valor_bruto: numeroParaMascaraMoeda(p.valor_bruto),
        honor_valor: p.honor_tipo === 'fixo' ? numeroParaMascaraMoeda(p.honor_valor) : '',
        parcerias: [],
        ...(parceriaAcordo || {}),   // se houver parceria do acordo, já aplica em todas (lista de parceiros)
      })));
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao gerar parcelas'); }
    finally { setGerando(false); }
  }

  // Atualiza um campo da parcela (sem recálculo: os valores derivados são computados na renderização)
  function setParc(i, campo, valor) {
    setParcelas(arr => arr.map((p, idx) => idx === i ? { ...p, [campo]: valor } : p));
  }

  // Editar a data de UMA parcela ajusta sozinho as PRÓXIMAS (nunca as anteriores), encadeando
  // pelo intervalo escolhido no acordo (mensal/quinzenal/semanal). Parcela já recebida não muda,
  // mas sua data continua valendo como referência para continuar a conta nas de depois dela.
  function setVencimento(i, novaDataBruta) {
    if (!novaDataBruta) { setParc(i, 'vencimento', novaDataBruta); return; }
    const semanal = cab.intervalo_tipo === 'semanal';
    const novaData = semanal ? ajustarAoDiaSemana(novaDataBruta, cab.intervalo_dia_semana) : novaDataBruta;
    setParcelas(arr => {
      let ancora = novaData;
      return arr.map((p, idx) => {
        if (idx < i) return p;
        if (idx === i) return { ...p, vencimento: novaData };
        if (p.status === 'pago') { ancora = p.vencimento; return p; }
        ancora = proximaDataParcela(ancora, cab.intervalo_tipo, cab.intervalo_dia_semana);
        return { ...p, vencimento: ancora };
      });
    });
  }

  // Edição manual do Bruto de UMA parcela: o valor total do acordo é soberano.
  // As demais parcelas ainda livres (não recebidas e não editadas na mão) se reajustam para a
  // soma bater com o total (função pura, com teste próprio, em utils/acordoParcelas.js).
  function setBrutoManual(i, valorMascarado) {
    const valorTotal = parseMoeda(cab.valor_total);
    setParcelas(arr => {
      const resultado = recalcularParcelasAoEditarBruto(arr, valorTotal, i, valorMascarado);
      if (resultado.erro) {
        toast.error(`O valor da parcela não pode ultrapassar o valor total do acordo (${formatarMoeda(valorTotal)}).`);
        return arr; // mantém como estava, descarta a digitação
      }
      return resultado.parcelas;
    });
  }

  function aplicarParceria(i, dados) {
    setParcelas(arr => arr.map((p, idx) => idx === i ? { ...p, ...dados } : p));
    setParceriaRow(null);
  }

  // Parceria do ACORDO INTEIRO: aplica (ou limpa) a mesma parceria em todas as parcelas
  // Parcela já recebida NÃO muda (a divisão do dinheiro que já entrou fica como está): vale só para as demais.
  function aplicarParceriaAcordo(dados) {
    setParceriaAcordo(dados.parcerias?.length ? dados : null);
    setParcelas(arr => arr.map(p => (p.status === 'pago' ? p : { ...p, ...dados })));
    setModalParcAcordo(false);
  }

  const somaBruto = parcelas.reduce((s, p) => s + parseMoeda(p.valor_bruto), 0);
  const temParcelasRecebidas = parcelas.some(p => p.status === 'pago');

  function salvar() {
    if (!parcelas.length) return toast.error('Gere as parcelas primeiro');
    if (cab.intervalo_tipo === 'semanal' && !cab.intervalo_dia_semana) return toast.error('Escolha o dia da semana das parcelas');
    // Trava (A): honorário fixo não pode passar do bruto da parcela
    const excede = parcelas.find(p => p.honor_tipo === 'fixo' && parseMoeda(p.honor_valor) > parseMoeda(p.valor_bruto));
    if (excede) return toast.error(`Parcela ${excede.numero}: o honorário (${formatarMoeda(parseMoeda(excede.honor_valor))}) não pode ser maior que o bruto (${formatarMoeda(parseMoeda(excede.valor_bruto))}).`);

    // Se a soma das parcelas ficou diferente do valor total informado, confirma antes de salvar
    const totalInformado = round2(parseMoeda(cab.valor_total));
    const totalParcelas = round2(somaBruto);
    if (totalInformado !== totalParcelas) {
      setConfirmar({
        titulo: 'Total do acordo alterado',
        mensagem: `Esta alteração muda o valor total do acordo: de ${formatarMoeda(totalInformado)} passará a ${formatarMoeda(totalParcelas)}. Confirma?`,
        textoBotao: 'Sim, salvar',
        tipo: 'aviso',
        acao: executarSalvar,
      });
      return;
    }
    executarSalvar();
  }

  async function executarSalvar() {
    setSalvando(true);
    // Converte os campos de moeda mascarados de volta p/ número (o backend recalcula honor/líquido/parceria)
    const parcelasNum = parcelas.map(p => ({
      ...p,
      valor_bruto: parseMoeda(p.valor_bruto),
      honor_percentual: p.honor_tipo === 'percent' ? (Number(p.honor_percentual) || 0) : null,
      honor_valor: p.honor_tipo === 'fixo' ? parseMoeda(p.honor_valor) : 0,
      parcerias: (p.parcerias || []).map(pp => ({
        pessoa_tipo: pp.pessoa_tipo, pessoa_id: pp.pessoa_id, tipo: pp.tipo,
        percentual: pp.tipo === 'percent' ? (Number(pp.percentual) || 0) : null,
        valor: pp.tipo === 'fixo' ? parseMoeda(pp.valor) : null,
      })),
    }));
    const payload = {
      tipo: tipoAcordo,
      descricao: cab.descricao || null, valor_total: round2(somaBruto),
      qtd_parcelas: parcelasNum.length, data_primeira: parcelasNum[0].vencimento, parcelas: parcelasNum,
      beneficiario_cliente_tipo: avulso ? null : (beneficiarioTipo || null), beneficiario_cliente_id: avulso ? null : (beneficiarioId || null),
      beneficiario_cliente_conta_id: avulso ? null : (contaBeneficiarioId || null),
      conta_financeira_id: contaFinanceiraId || null,
      intervalo_tipo: cab.intervalo_tipo, intervalo_dia_semana: cab.intervalo_tipo === 'semanal' ? cab.intervalo_dia_semana : null,
      reus: [...reusSelecionados].map(chave => { const [tipo, id] = chave.split(':'); return { tipo, pessoa_id: Number(id) }; }),
    };
    try {
      if (acordoId) await financeiroAPI.atualizarAcordo(acordoId, payload);
      else await financeiroAPI.criarAcordo(processoId, payload);
      toast.success(acordoId ? `${tipoLabel} atualizado!` : `${tipoLabel} criado!`);
      onFechar(true);
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao salvar acordo'); }
    finally { setSalvando(false); }
  }

  return (
    <div className="modal-overlay">
      <div className="modal-box modal-grande" style={{ maxWidth: '1100px' }}>
        <div className="modal-header">
          <h3>{acordoId ? `Editar ${tipoLabel}` : `Novo ${tipoLabel}`}</h3>
          <button className="modal-fechar" onClick={() => onFechar(false)}>✕</button>
        </div>
        <div className="modal-body">
          {/* Cabeçalho: dados do acordo + gerar */}
          <div className="grid-4" style={{ gap: '12px' }}>
            <div className="form-group">
              <label className="form-label">Valor total (R$) *</label>
              <input aria-label="Valor total (R$)" type="text" inputMode="numeric" className="form-control" value={cab.valor_total}
                onChange={e => setC('valor_total', mascaraMoeda(e.target.value))} placeholder="0,00" />
            </div>
            <div className="form-group">
              <label className="form-label">Nº de parcelas *</label>
              <input aria-label="Nº de parcelas" type="text" inputMode="numeric" autoComplete="off" className="form-control" value={cab.qtd_parcelas}
                onChange={e => setC('qtd_parcelas', soNumeroParcelas(e.target.value))} placeholder="Ex: 25" />
            </div>
            <div className="form-group">
              <label className="form-label">1ª parcela *</label>
              <input aria-label="1ª parcela" type="date" className="form-control" value={cab.data_primeira}
                onChange={e => setC('data_primeira', e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Intervalo das parcelas</label>
              <select aria-label="Intervalo das parcelas" className="form-control" value={cab.intervalo_tipo}
                onChange={e => setC('intervalo_tipo', e.target.value)}>
                <option value="mensal">Mensal</option>
                <option value="quinzenal">Quinzenal</option>
                <option value="semanal">Semanal</option>
              </select>
            </div>
            {cab.intervalo_tipo === 'semanal' && <div className="form-group">
              <label className="form-label">Dia da semana *</label>
              <select aria-label="Dia da semana" className="form-control" value={cab.intervalo_dia_semana}
                onChange={e => setC('intervalo_dia_semana', e.target.value)}>
                <option value="">— Escolha —</option>
                <option value="1">Segunda</option>
                <option value="2">Terça</option>
                <option value="3">Quarta</option>
                <option value="4">Quinta</option>
                <option value="5">Sexta</option>
              </select>
            </div>}
            {!avulso && <div className="form-group">
              <label className="form-label">Honorário padrão (%)</label>
              <input aria-label="Honorário padrão (%)" type="number" step="0.01" min="0" max="100" className="form-control" value={cab.honor_percentual}
                onChange={e => setC('honor_percentual', e.target.value)} />
            </div>}
            {!avulso && <div className="form-group">
              <label className="form-label">Multa fixada pelo juiz (%)</label>
              <input aria-label="Multa fixada pelo juiz (%)" type="number" step="0.01" min="0" className="form-control" value={cab.multa_percentual}
                onChange={e => setC('multa_percentual', e.target.value)} placeholder="Ex: 10 (opcional)" />
              <small style={{ color: '#5b6472', fontSize: 12 }}>Só fica guardada: não lança multa nenhuma. Preenche a janela "Lançar multa" das parcelas.</small>
            </div>}
          </div>
          <div className="form-group">
            <label className="form-label">Descrição (opcional)</label>
            <input aria-label="Descrição (opcional)" className="form-control" autoComplete="off" value={cab.descricao}
              onChange={e => setC('descricao', e.target.value)} placeholder={avulso ? 'Ex: Honorários combinados à parte' : 'Ex: Acordo trabalhista homologado'} />
          </div>
          <div className="form-group">
            <label className="form-label">Conta de recebimento (opcional)</label>
            <select aria-label="Conta de recebimento (opcional)" className="form-control" value={contaFinanceiraId}
              onChange={e => setContaFinanceiraId(e.target.value)}>
              <option value="">— Não informar agora —</option>
              {contasEscritorioAcordo.map(c => <option key={c.id} value={c.id}>{c.instituicao_nome ? `${c.instituicao_nome} — ${c.nome}` : c.nome}</option>)}
            </select>
            <small style={{ color: '#5b6472', fontSize: 12 }}>Em qual conta do escritório o réu deve pagar/depositar. Só avisa; pré-preenche (mas não trava) a conta ao lançar o recebimento de cada parcela.</small>
          </div>
          {reusDoProcesso.length > 1 && (
            <div className="form-group">
              <label className="form-label">Réus deste {tipoLabel.toLowerCase()} (opcional)</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {reusDoProcesso.map(r => {
                  const chave = `${r.tipo}:${r.id}`;
                  return (
                    <label key={chave} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                      <input type="checkbox" checked={reusSelecionados.has(chave)} onChange={() => alternarReu(chave)} />
                      {r.nome}
                    </label>
                  );
                })}
              </div>
              <small style={{ color: '#5b6472', fontSize: 12 }}>Processo com mais de um réu: marque quem está neste {tipoLabel.toLowerCase()} (só informativo — não marcar nenhum vale pra todos).</small>
            </div>
          )}
          {!avulso && <div className="grid-2" style={{ gap: '12px' }}>
            <div className="form-group"><label className="form-label">Beneficiário padrão das parcelas</label>
              <select aria-label="Beneficiário padrão das parcelas" className="form-control" value={beneficiarioId ? `${beneficiarioTipo}:${beneficiarioId}` : ''}
                onChange={e => { const [t, id] = e.target.value.split(':'); setBeneficiarioTipo(t || ''); setBeneficiarioId(id || ''); setContaBeneficiarioId(''); }}>
                <option value="">Definir depois, no repasse</option>
                {clientesDoProcesso(beneficiarios, beneficiarioId ? { tipo: beneficiarioTipo, id: beneficiarioId } : null).map(b => <option key={`${b.tipo}:${b.id}`} value={`${b.tipo}:${b.id}`}>{b.nome}</option>)}
              </select></div>
            <div className="form-group"><label className="form-label">Conta padrão do beneficiário</label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <select aria-label="Conta padrão do beneficiário" className="form-control" value={contaBeneficiarioId} disabled={!beneficiarioId} onChange={e => setContaBeneficiarioId(e.target.value)}>
                  <option value="">Dinheiro em espécie — em mãos (ou a conta principal, se houver)</option>
                  {contasBeneficiario.map(c => <option key={c.id} value={c.id}>{c.instituicao_nome} — {formatarContaBancaria(c, { titular: true })}</option>)}
                </select>
                {podeCadastrarContaBeneficiario && <button type="button" className="btn btn-outline" title={beneficiarioId ? 'Cadastrar conta do beneficiário' : 'Selecione primeiro o beneficiário'}
                  disabled={!beneficiarioId} onClick={() => setModalNovaContaBeneficiario(true)} style={{ minWidth: '42px', padding: '0 10px' }}>...</button>}
              </div></div>
          </div>}
          <button className="btn btn-outline" onClick={gerar} disabled={gerando || temParcelasRecebidas}
            title={temParcelasRecebidas ? 'Não é possível regenerar parcelas após um recebimento.' : ''} style={{ marginBottom: '12px' }}>
            {gerando ? 'Gerando...' : (parcelas.length ? '↻ Regerar parcelas' : 'Gerar parcelas')}
          </button>
          {/* Parceria de TODO o acordo — aplica a mesma parceria em todas as parcelas */}
          <button type="button" className="btn btn-outline" style={{ marginBottom: '12px', marginLeft: '8px' }}
            onClick={() => setModalParcAcordo(true)}
            title={temParcelasRecebidas ? 'Vale só para as parcelas ainda não recebidas. As já recebidas não mudam.' : ''}>
            {parceriaAcordo?.parcerias?.length ? `👥 Parceria do ${avulso ? 'recebimento' : 'acordo'}: ${parceriaAcordo.parcerias.map(pp => pp.nome).join(', ')}` : '+ Parceria do acordo (todas as parcelas)'}
          </button>
          {parcelas.length > 0 && (
            <span style={{ marginLeft: '12px', color: '#6b7280', fontSize: '13px' }}>
              Soma bruta: <strong>{formatarMoeda(somaBruto)}</strong>
            </span>
          )}

          {/* Tabela editável */}
          {parcelas.length > 0 && (
            <div className="tabela-wrapper" tabIndex={0} role="region" aria-label="Parcelas do acordo em edição" style={{ marginTop: '8px' }}>
              <table className="tabela" style={{ fontSize: '13px' }}>
                <thead>
                  <tr>
                    <th>#</th><th>Vencimento</th><th>Bruto</th>{!avulso && <><th>Honor.</th>
                    <th>%/Valor</th><th>Honorário</th><th>Líquido</th></>}<th>Parceria</th><th>Obs</th>
                  </tr>
                </thead>
                <tbody>
                  {parcelas.map((p, i) => {
                    const parcelaRecebida = p.status === 'pago';
                    return (
                    <tr key={i} style={parcelaRecebida ? { background: '#eff6ff' } : undefined}>
                      <td>{p.numero || i + 1}{parcelaRecebida && <span title="Parcela recebida: não pode ser alterada" style={{ marginLeft: 5 }}>🔒</span>}</td>
                      <td>
                        <input aria-label={`Vencimento da parcela ${p.numero || i + 1}`} type="date" className="form-control" style={{ minWidth: '140px', padding: '4px 6px' }}
                          value={p.vencimento} disabled={parcelaRecebida} onChange={e => setVencimento(i, e.target.value)} />
                      </td>
                      <td>
                        <input aria-label={`Valor bruto da parcela ${p.numero || i + 1}`} type="text" inputMode="numeric" className="form-control" style={{ width: '110px', padding: '4px 6px' }}
                          title={p._brutoManual ? 'Valor editado na mão: as outras parcelas se ajustam para fechar o total.' : ''}
                          value={p.valor_bruto} disabled={parcelaRecebida} onChange={e => setBrutoManual(i, mascaraMoeda(e.target.value))} />
                      </td>
                      {!avulso && (<>
                      <td>
                        <select aria-label={`Tipo do honorário da parcela ${p.numero || i + 1}`} className="form-control" style={{ width: '90px', padding: '4px 6px' }}
                          value={p.honor_tipo} disabled={parcelaRecebida} onChange={e => setParc(i, 'honor_tipo', e.target.value)}>
                          <option value="percent">%</option>
                          <option value="fixo">Fixo</option>
                          <option value="sem">Sem</option>
                        </select>
                      </td>
                      <td>
                        {p.honor_tipo === 'percent' && (
                          <input aria-label={`Percentual do honorário da parcela ${p.numero || i + 1}`} type="number" step="0.01" className="form-control" style={{ width: '70px', padding: '4px 6px' }}
                            value={p.honor_percentual ?? ''} disabled={parcelaRecebida} onChange={e => setParc(i, 'honor_percentual', e.target.value)} />
                        )}
                        {p.honor_tipo === 'fixo' && (
                          <>
                            <input aria-label={`Valor fixo do honorário da parcela ${p.numero || i + 1}`} type="text" inputMode="numeric"
                              className={`form-control ${parseMoeda(p.honor_valor) > parseMoeda(p.valor_bruto) ? 'is-invalid' : ''}`}
                              style={{ width: '100px', padding: '4px 6px' }}
                              value={p.honor_valor ?? ''} disabled={parcelaRecebida} onChange={e => setParc(i, 'honor_valor', mascaraMoeda(e.target.value))} />
                            {parseMoeda(p.honor_valor) > parseMoeda(p.valor_bruto) && (
                              <div style={{ color: '#dc2626', fontSize: 10, marginTop: 2 }}>
                                Máx. {formatarMoeda(parseMoeda(p.valor_bruto))} (não passa do bruto)
                              </div>
                            )}
                          </>
                        )}
                        {p.honor_tipo === 'sem' && <span style={{ color: '#5b6472' }}>—</span>}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatarMoeda(honorDaParcela(p))}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatarMoeda(liquidoDaParcela(p))}</td>
                      </>)}
                      <td>
                        {(p.parcerias || []).length
                          ? <button className="btn btn-outline" title={`${p.parcerias.map(pp => pp.nome).join(', ')} · ${formatarMoeda(somaParceriasParcela(p))}`}
                              style={{ fontSize: '11px', padding: '2px 6px', maxWidth: '150px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'inline-block', verticalAlign: 'middle' }}
                              disabled={parcelaRecebida} onClick={() => setParceriaRow(i)}>{p.parcerias.map(pp => pp.nome).join(', ')} · {formatarMoeda(somaParceriasParcela(p))}</button>
                          : <button className="btn btn-outline" style={{ fontSize: '11px', padding: '2px 6px', whiteSpace: 'nowrap' }}
                              disabled={parcelaRecebida} onClick={() => setParceriaRow(i)}>+ parceria</button>}
                      </td>
                      <td>
                        <input aria-label={`Observação da parcela ${p.numero || i + 1}`} className="form-control" style={{ width: '120px', padding: '4px 6px' }}
                          value={p.observacao || ''} disabled={parcelaRecebida} onChange={e => setParc(i, 'observacao', e.target.value)} />
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={() => onFechar(false)}>Cancelar</button>
          <button className="btn btn-primary" onClick={salvar} disabled={salvando || !parcelas.length}>
            {salvando ? 'Salvando...' : (acordoId ? 'Salvar alterações' : `Salvar ${tipoLabel.toLowerCase()}`)}
          </button>
        </div>
      </div>

      {/* Sub-modal: definir parceria de uma parcela */}
      {parceriaRow !== null && (
        <ModalParceriaParcela avulso={avulso} parcela={parcelas[parceriaRow]}
          onCancelar={() => setParceriaRow(null)}
          onAplicar={(dados) => aplicarParceria(parceriaRow, dados)} />
      )}
      {modalParcAcordo && (
        <ModalParceriaParcela avulso={avulso} parcela={parceriaAcordo || {}} titulo={temParcelasRecebidas ? 'Parceria do acordo (parcelas ainda não recebidas)' : 'Parceria do acordo (todas as parcelas)'}
          onCancelar={() => setModalParcAcordo(false)}
          onAplicar={aplicarParceriaAcordo} />
      )}
      {modalNovaContaBeneficiario && beneficiarioId && (
        <ModalNovaContaBeneficiario tipo={beneficiarioTipo} pessoaId={beneficiarioId} nome={beneficiarioSelecionado?.nome || 'beneficiário'}
          onFechar={() => setModalNovaContaBeneficiario(false)} onSalva={aoCadastrarContaBeneficiario} />
      )}
      {confirmar && <ModalConfirmar {...confirmar} onCancelar={() => setConfirmar(null)} />}
    </div>
  );
}

// ============================================================
// SUB-MODAL: parceria de uma parcela (pessoa + % do honorário ou valor fixo)
// ============================================================
function ModalParceriaParcela({ parcela, onCancelar, onAplicar, titulo = 'Parceria da parcela', avulso = false }) {
  // Lista de parceiros já aplicados (zero, um ou vários). `pp.valor` de tipo fixo já chega
  // mascarado (string) de quem monta `parcela` — nunca remascarar aqui.
  const [lista, setLista] = useState(() => (parcela.parcerias || []).map(pp => ({ ...pp })));
  const [tipoPessoa, setTipoPessoa] = useState('fisica');
  const [busca, setBusca] = useState('');
  const [resultados, setResultados] = useState([]);
  const [sel, setSel] = useState(null);
  const [tipo, setTipo] = useState('percent');
  const [percentual, setPercentual] = useState(50);
  const [valorFixo, setValorFixo] = useState('');

  async function buscar(termo) {
    if (termo.length < 2) { setResultados([]); return; }
    const fn = tipoPessoa === 'fisica' ? pessoasAPI.listarFisicas : pessoasAPI.listarJuridicas;
    const { data } = await fn({ busca: termo, limite: 8 });
    if (data.ok) setResultados(data.dados.registros);
  }

  function adicionar() {
    if (!sel) return toast.error('Selecione o parceiro');
    if (lista.some(pp => pp.pessoa_tipo === sel.tipo && Number(pp.pessoa_id) === Number(sel.id))) {
      return toast.error('Este parceiro já está na lista.');
    }
    setLista(l => [...l, {
      pessoa_tipo: sel.tipo, pessoa_id: sel.id, nome: sel.nome, tipo,
      percentual: tipo === 'percent' ? Number(percentual) || 0 : null,
      valor: tipo === 'fixo' ? valorFixo : null,   // string mascarada; parse no cálculo/salvar
    }]);
    setSel(null); setBusca(''); setResultados([]); setTipo('percent'); setPercentual(50); setValorFixo('');
  }
  function remover(idx) {
    setLista(l => l.filter((_, i) => i !== idx));
  }
  function aplicar() {
    onAplicar({ parcerias: lista });
  }

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal-box" style={{ maxWidth: '480px' }}>
        <div className="modal-header">
          <h3>{titulo}</h3>
          <button className="modal-fechar" onClick={onCancelar}>✕</button>
        </div>
        <div className="modal-body">
          <p style={{ color: '#6b7280', fontSize: '13px', marginTop: 0 }}>{avulso ? <>A parceria incide sobre o <strong>valor</strong> desta parcela (no recebimento avulso, todo o valor é do escritório).</> : <>A parceria incide sobre o <strong>honorário</strong> desta parcela.</>} Pode haver mais de um parceiro.</p>

          {lista.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              {lista.map((pp, idx) => (
                <div key={`${pp.pessoa_tipo}:${pp.pessoa_id}`} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', border: '1px solid #e5e7eb', borderRadius: 6, marginBottom: 6 }}>
                  <div style={{ flex: 1, fontSize: 13 }}>
                    <strong>{pp.nome || 'Parceiro'}</strong> — {pp.tipo === 'fixo' ? `${formatarMoeda(parseMoeda(pp.valor))} (fixo)` : `${pp.percentual}%`}
                  </div>
                  <button type="button" className="btn btn-danger" style={{ fontSize: 11, padding: '2px 8px' }} onClick={() => remover(idx)}>Remover</button>
                </div>
              ))}
            </div>
          )}

          <strong style={{ fontSize: 13 }}>Adicionar parceiro</strong>
          <div style={{ display: 'flex', gap: '8px', marginTop: '6px', marginBottom: '8px' }}>
            <select aria-label="Tipo de pessoa do parceiro" className="form-control" style={{ maxWidth: '130px' }} value={tipoPessoa}
              onChange={e => { setTipoPessoa(e.target.value); setResultados([]); }}>
              <option value="fisica">Física</option>
              <option value="juridica">Jurídica</option>
            </select>
            <div style={{ flex: 1, position: 'relative' }}>
              <input aria-label="Buscar parceiro" className="form-control" autoComplete="off" placeholder="Buscar parceiro..."
                value={busca} onChange={e => { setBusca(e.target.value); setSel(null); buscar(e.target.value); }} />
              {resultados.length > 0 && (
                <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: '#fff', border: '1px solid #ddd', borderRadius: '6px', zIndex: 20, maxHeight: '130px', overflowY: 'auto' }}>
                  {resultados.map(r => (
                    <div key={r.id} style={{ padding: '8px 12px', cursor: 'pointer', borderBottom: '1px solid #f0f0f0' }}
                      onMouseDown={() => { setSel({ id: r.id, tipo: tipoPessoa, nome: r.nome || r.razao_social }); setBusca(r.nome || r.razao_social); setResultados([]); }}>
                      {r.nome || r.razao_social}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          {sel && <p style={{ fontSize: '13px' }}>Selecionado: <strong>{sel.nome}</strong></p>}
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Forma</label>
              <select aria-label="Forma" className="form-control" value={tipo} onChange={e => setTipo(e.target.value)}>
                <option value="percent">{avulso ? '% do valor' : '% do honorário'}</option>
                <option value="fixo">Valor fixo</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">{tipo === 'percent' ? 'Percentual (%)' : 'Valor (R$)'}</label>
              {tipo === 'percent'
                ? <input aria-label="Percentual (%)" type="number" step="0.01" min="0" max="100" className="form-control" value={percentual} onChange={e => setPercentual(e.target.value)} />
                : <input aria-label="Valor (R$)" type="text" inputMode="numeric" className="form-control" value={valorFixo} onChange={e => setValorFixo(mascaraMoeda(e.target.value))} placeholder="0,00" />}
            </div>
          </div>
          <button type="button" className="btn btn-outline" style={{ marginTop: '8px' }} onClick={adicionar}>+ Adicionar parceiro à lista</button>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onCancelar}>Cancelar</button>
          <button className="btn btn-primary" onClick={aplicar}>Aplicar</button>
        </div>
      </div>
    </div>
  );
}
