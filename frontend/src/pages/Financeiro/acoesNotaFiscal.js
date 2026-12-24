// ============================================================
// Ações sobre UMA nota fiscal (NFS-e) já criada — baixar XML/PDF, tentar
// novamente (status erro), excluir (status erro) e o modal de cancelamento
// oficial junto ao governo. Compartilhado entre a aba "Notas Fiscais" e o
// menu "Nota Fiscal" de cada parcela/multa (Financeiro.js) — a mesma ação,
// sem duplicar lógica em dois lugares.
// ============================================================

import React, { useState } from 'react';
import { financeiroAPI } from '../../services/api';
import { toast } from 'react-toastify';

// Com responseType:'blob', uma resposta de erro também vem como Blob (não
// JSON direto) — precisa ler o texto pra achar a mensagem real do backend
// (mesmo padrão já usado em Relatorios/novo/Resultado.js).
export async function mensagemDoBlob(err) {
  try { return (JSON.parse(await err.response.data.text()) || {}).mensagem || null; } catch { return null; }
}

export async function baixarXmlNota(nota) {
  try {
    const resp = await financeiroAPI.nfseBaixarXml(nota.id);
    const url = URL.createObjectURL(new Blob([resp.data], { type: 'application/xml' }));
    const link = document.createElement('a');
    link.href = url; link.download = `nfse-${nota.numero_nfse || nota.id}.xml`; link.click();
    URL.revokeObjectURL(url);
  } catch (err) { toast.error(await mensagemDoBlob(err) || 'Erro ao baixar o XML'); }
}

export async function baixarPdfNota(nota) {
  try {
    const resp = await financeiroAPI.nfseBaixarPdf(nota.id);
    const url = URL.createObjectURL(new Blob([resp.data], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url; link.download = `nfse-${nota.numero_nfse || nota.id}.pdf`; link.click();
    URL.revokeObjectURL(url);
  } catch (err) { toast.error(await mensagemDoBlob(err) || 'Erro ao baixar o PDF'); }
}

export async function tentarNovamenteNota(nota, { onSucesso } = {}) {
  try {
    await financeiroAPI.nfseTentarNovamente(nota.id);
    toast.success('Nova tentativa realizada.');
    if (onSucesso) onSucesso();
  } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao tentar novamente'); }
}

export async function excluirNota(nota, { onSucesso } = {}) {
  try {
    await financeiroAPI.nfseExcluir(nota.id);
    toast.success('Nota excluída.');
    if (onSucesso) onSucesso();
  } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao excluir a nota'); }
}

// Motivo do cancelamento oficial junto ao governo — domínio fixo do evento "Cancelamento de NFS-e".
export const MOTIVOS_CANCELAMENTO = [
  { valor: 1, label: 'Erro na emissão' },
  { valor: 2, label: 'Serviço não prestado' },
  { valor: 9, label: 'Outros' },
];

// ============================================================
// MODAL: cancelamento oficial da NFS-e junto ao governo (evento "Cancelamento de NFS-e").
// Pede o motivo (domínio oficial) e o texto explicando (15 a 255 caracteres).
// ============================================================
export function ModalCancelarNotaFiscal({ nota, onFechar, onCancelada }) {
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
