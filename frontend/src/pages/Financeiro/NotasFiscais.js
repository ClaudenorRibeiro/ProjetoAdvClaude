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
import { baixarXmlNota, baixarPdfNota, tentarNovamenteNota, excluirNota, ModalCancelarNotaFiscal } from './acoesNotaFiscal';

const STATUS_LABEL = {
  pendente: 'Pendente', enviando: 'Enviando...', emitida: 'Emitida', erro: 'Erro',
  cancelamento_pendente: 'Cancelando...', cancelada: 'Cancelada',
};
const STATUS_COR = {
  pendente: 'badge-azul', enviando: 'badge-azul', emitida: 'badge-verde', erro: 'badge-vermelho',
  cancelamento_pendente: 'badge-azul', cancelada: 'badge-cinza',
};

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
                    { label: 'Baixar XML', icone: '📄', oculto: !['emitida', 'cancelada'].includes(n.status), onClick: () => baixarXmlNota(n) },
                    { label: 'Baixar PDF', icone: '🧾', oculto: !['emitida', 'cancelada'].includes(n.status), onClick: () => baixarPdfNota(n) },
                    { label: 'Tentar novamente', icone: '🔁', oculto: n.status !== 'erro', onClick: () => tentarNovamenteNota(n, { onSucesso: buscar }) },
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
          acao={() => excluirNota(excluindo, { onSucesso: () => { setExcluindo(null); buscar(); } })}
          onCancelar={() => setExcluindo(null)}
        />
      )}
    </div>
  );
}
