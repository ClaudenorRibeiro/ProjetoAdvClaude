import React, { useState } from 'react';
import { toast } from 'react-toastify';
import { authAPI } from '../../services/api';

// Modal genérico para confirmar a senha do próprio usuário antes de uma ação sensível
// (ex.: trocar o número da próxima DPS da Nota Fiscal). Confere a senha com o servidor
// e só então chama onConfirmar(senha) — quem chamou decide o que fazer com ela.
export default function ModalConfirmarSenha({ titulo, mensagem, textoBotao, onCancelar, onConfirmar }) {
  const [senha, setSenha] = useState('');
  const [confirmando, setConfirmando] = useState(false);

  async function confirmar() {
    if (!senha) return toast.error('Digite sua senha para confirmar');
    setConfirmando(true);
    try {
      const { data } = await authAPI.verificarSenha({ senha });
      if (data.ok) await onConfirmar(senha);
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
          <h3>⚠️ {titulo}</h3>
          <button className="modal-fechar" onClick={onCancelar}>✕</button>
        </div>
        <div className="modal-body">
          <p style={{ marginBottom: '16px', color: '#555', fontSize: '14px' }}>{mensagem}</p>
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
            {confirmando ? 'Verificando...' : textoBotao}
          </button>
        </div>
      </div>
    </div>
  );
}
