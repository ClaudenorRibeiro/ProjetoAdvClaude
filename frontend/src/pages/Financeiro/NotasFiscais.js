// ============================================================
// ABA "NOTAS FISCAIS" DO FINANCEIRO — lista as notas (NFS-e) emitidas/em
// tentativa, com filtro de período, exportação em Excel e download do XML/PDF
// de uma nota já emitida. Só aparece se a Nota Fiscal estiver ativada em
// Configurações (ver Financeiro.js) — aqui não precisa checar de novo.
// ============================================================

import React, { useState, useEffect, useCallback } from 'react';
import { financeiroAPI } from '../../services/api';
import { formatarData, formatarMoeda, hojeLocal } from '../../utils/formatters';
import { toast } from 'react-toastify';
import MenuAcoes from '../../components/MenuAcoes';
import ModalConfirmar from '../../components/ui/ModalConfirmar';

// Com responseType:'blob', uma resposta de erro também vem como Blob (não
// JSON direto) — precisa ler o texto pra achar a mensagem real do backend
// (mesmo padrão já usado em Relatorios/novo/Resultado.js).
async function mensagemDoBlob(err) {
  try { return (JSON.parse(await err.response.data.text()) || {}).mensagem || null; } catch { return null; }
}

const STATUS_LABEL = {
  pendente: 'Pendente', enviando: 'Enviando...', emitida: 'Emitida', erro: 'Erro',
  cancelamento_pendente: 'Cancelando...', cancelada: 'Cancelada',
};
const STATUS_COR = {
  pendente: 'badge-azul', enviando: 'badge-azul', emitida: 'badge-verde', erro: 'badge-vermelho',
  cancelamento_pendente: 'badge-azul', cancelada: 'badge-cinza',
};
// Motivo do cancelamento oficial junto ao governo — domínio fixo do evento "Cancelamento de NFS-e".
const MOTIVOS_CANCELAMENTO = [
  { valor: 1, label: 'Erro na emissão' },
  { valor: 2, label: 'Serviço não prestado' },
  { valor: 9, label: 'Outros' },
];

export default function NotasFiscais() {
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [status, setStatus] = useState('');
  const [notas, setNotas] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [cancelando, setCancelando] = useState(null); // nota em cancelamento (abre o modal de motivo)
  const [excluindo, setExcluindo] = useState(null);    // nota com erro a excluir (abre a confirmação)

  const buscar = useCallback(async () => {
    setCarregando(true);
    try {
      const { data } = await financeiroAPI.nfseListar({ de: de || undefined, ate: ate || undefined, status: status || undefined });
      if (data.ok) setNotas(data.dados);
    } catch { toast.error('Erro ao carregar as notas fiscais'); }
    finally { setCarregando(false); }
  }, [de, ate, status]);

  useEffect(() => { buscar(); }, [buscar]);

  async function tentarNovamente(nota) {
    try {
      await financeiroAPI.nfseTentarNovamente(nota.id);
      toast.success('Nova tentativa realizada.');
      buscar();
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao tentar novamente'); }
  }

  async function excluir(nota) {
    try {
      await financeiroAPI.nfseExcluir(nota.id);
      toast.success('Nota excluída.');
      setExcluindo(null);
      buscar();
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao excluir a nota'); }
  }

  async function baixarXml(nota) {
    try {
      const resp = await financeiroAPI.nfseBaixarXml(nota.id);
      const url = URL.createObjectURL(new Blob([resp.data], { type: 'application/xml' }));
      const link = document.createElement('a');
      link.href = url; link.download = `nfse-${nota.numero_nfse || nota.id}.xml`; link.click();
      URL.revokeObjectURL(url);
    } catch (err) { toast.error(await mensagemDoBlob(err) || 'Erro ao baixar o XML'); }
  }

  async function baixarPdf(nota) {
    try {
      const resp = await financeiroAPI.nfseBaixarPdf(nota.id);
      const url = URL.createObjectURL(new Blob([resp.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url; link.download = `nfse-${nota.numero_nfse || nota.id}.pdf`; link.click();
      URL.revokeObjectURL(url);
    } catch (err) { toast.error(await mensagemDoBlob(err) || 'Erro ao baixar o PDF'); }
  }

  async function exportar() {
    setExportando(true);
    try {
      const resp = await financeiroAPI.nfseExportarExcel({ de: de || undefined, ate: ate || undefined });
      const url = URL.createObjectURL(new Blob([resp.data], { type: resp.headers['content-type'] }));
      const link = document.createElement('a');
      link.href = url; link.download = 'notas-fiscais.xlsx'; link.click();
      URL.revokeObjectURL(url);
    } catch { toast.error('Erro ao exportar'); }
    finally { setExportando(false); }
  }

  return (
    <div className="card">
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 16 }}>
        <div className="form-group" style={{ margin: 0 }}>
          <label className="form-label">De</label>
          <input aria-label="De" type="date" className="form-control" value={de} max={ate || hojeLocal()} onChange={e => setDe(e.target.value)} />
        </div>
        <div className="form-group" style={{ margin: 0 }}>
          <label className="form-label">Até</label>
          <input aria-label="Até" type="date" className="form-control" value={ate} min={de || undefined} onChange={e => setAte(e.target.value)} />
        </div>
        <div className="form-group" style={{ margin: 0 }}>
          <label className="form-label">Status</label>
          <select aria-label="Status" className="form-control" value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">Todos</option>
            <option value="pendente">Pendente</option>
            <option value="enviando">Enviando</option>
            <option value="emitida">Emitida</option>
            <option value="erro">Erro</option>
            <option value="cancelada">Cancelada</option>
          </select>
        </div>
        <button className="btn btn-primary" onClick={buscar} disabled={carregando}>Filtrar</button>
        <button className="btn btn-outline" onClick={exportar} disabled={exportando || !notas.length}>
          {exportando ? 'Exportando...' : 'Exportar Excel'}
        </button>
      </div>

      {carregando ? (
        <div className="loading">Carregando...</div>
      ) : !notas.length ? (
        <p style={{ color: '#5b6472' }}>Nenhuma nota fiscal encontrada.</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Data</th><th>Cliente</th><th style={{ textAlign: 'right' }}>Valor</th>
              <th>Status</th><th>Nº NFS-e</th><th></th>
            </tr>
          </thead>
          <tbody>
            {notas.map(n => (
              <tr key={n.id}>
                <td>{formatarData(n.criado_em)}</td>
                <td>{n.tomador_nome || '—'}</td>
                <td style={{ textAlign: 'right' }}>{formatarMoeda(n.valor)}</td>
                <td>
                  <span className={`badge ${STATUS_COR[n.status] || 'badge-azul'}`} title={n.mensagem_erro || ''}>
                    {STATUS_LABEL[n.status] || n.status}
                  </span>
                </td>
                <td>{n.numero_nfse || '—'}</td>
                <td>
                  <MenuAcoes itens={[
                    { label: 'Baixar XML', icone: '📄', oculto: !['emitida', 'cancelada'].includes(n.status), onClick: () => baixarXml(n) },
                    { label: 'Baixar PDF', icone: '🧾', oculto: !['emitida', 'cancelada'].includes(n.status), onClick: () => baixarPdf(n) },
                    { label: 'Tentar novamente', icone: '🔁', oculto: n.status !== 'erro', onClick: () => tentarNovamente(n) },
                    { label: 'Cancelar nota fiscal', icone: '🚫', oculto: n.status !== 'emitida', onClick: () => setCancelando(n) },
                    { label: 'Excluir', icone: '🗑️', perigo: true, oculto: n.status !== 'erro',
                      onClick: () => setExcluindo(n) },
                  ]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {cancelando && (
        <ModalCancelarNotaFiscal nota={cancelando} onFechar={() => setCancelando(null)} onCancelada={() => { setCancelando(null); buscar(); }} />
      )}
      {excluindo && (
        <ModalConfirmar
          titulo="Excluir nota fiscal"
          mensagem="Esta nota ainda está com erro (nunca chegou a ser autorizada pelo governo) — excluir não tem consequência fiscal."
          textoBotao="Excluir"
          acao={() => excluir(excluindo)}
          onCancelar={() => setExcluindo(null)}
        />
      )}
    </div>
  );
}

// ============================================================
// MODAL: cancelamento oficial da NFS-e junto ao governo (evento "Cancelamento de NFS-e").
// Pede o motivo (domínio oficial) e o texto explicando (15 a 255 caracteres).
// ============================================================
function ModalCancelarNotaFiscal({ nota, onFechar, onCancelada }) {
  const [codMotivo, setCodMotivo] = useState(MOTIVOS_CANCELAMENTO[0].valor);
  const [motivo, setMotivo] = useState('');
  const [cancelando, setCancelando] = useState(false);

  async function confirmar() {
    const texto = motivo.trim();
    if (texto.length < 15 || texto.length > 255) {
      return toast.error('Descreva o motivo com 15 a 255 caracteres.');
    }
    setCancelando(true);
    try {
      await financeiroAPI.nfseCancelar(nota.id, { codMotivo, motivo: texto });
      toast.success('Nota fiscal cancelada junto ao governo.');
      onCancelada();
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao cancelar a nota fiscal'); }
    finally { setCancelando(false); }
  }

  return (
    <div className="modal-overlay">
      <div className="modal-box" style={{ maxWidth: '480px' }}>
        <div className="modal-header">
          <h3>Cancelar nota fiscal</h3>
          <button className="modal-fechar" onClick={onFechar}>✕</button>
        </div>
        <div className="modal-body">
          <p style={{ color: '#5b6472', fontSize: 13 }}>
            Isto pede o cancelamento OFICIAL desta nota junto ao governo. Se o prazo de
            cancelamento do município já tiver passado, o governo recusa e a nota continua
            emitida.
          </p>
          <div className="form-group">
            <label className="form-label">Motivo *</label>
            <select aria-label="Motivo" className="form-control" value={codMotivo} onChange={e => setCodMotivo(Number(e.target.value))}>
              {MOTIVOS_CANCELAMENTO.map(m => <option key={m.valor} value={m.valor}>{m.label}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Descreva o motivo (15 a 255 caracteres) *</label>
            <textarea aria-label="Descreva o motivo" className="form-control" rows={3} value={motivo}
              onChange={e => setMotivo(e.target.value)} maxLength={255} autoFocus
              placeholder="Descreva o motivo do cancelamento..." />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onFechar}>Voltar</button>
          <button className="btn btn-danger" onClick={confirmar} disabled={cancelando}>
            {cancelando ? 'Cancelando...' : 'Cancelar nota fiscal'}
          </button>
        </div>
      </div>
    </div>
  );
}
