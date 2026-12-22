// ============================================================
// MODAL "MEU HISTÓRICO" — qualquer usuário vê o que ele mesmo fez.
// Período travado nos últimos 10 dias pelo servidor (sem filtro de data aqui);
// período maior é só com o administrador, em Configurações > Usuários > Histórico.
// ============================================================

import React, { useState, useEffect } from 'react';
import { toast } from 'react-toastify';
import { configuracaoAPI } from '../services/api';
import TabelaHistoricoAcoes from './TabelaHistoricoAcoes';
import useEscFechar from '../hooks/useEscFechar';

export default function ModalMeuHistorico({ onFechar }) {
  const [registros, setRegistros] = useState([]);
  const [dias, setDias]           = useState(10);
  const [carregando, setCarregando] = useState(true);
  const overlayRef = useEscFechar(onFechar);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await configuracaoAPI.meuHistorico();
        if (data.ok) { setRegistros(data.dados.registros); setDias(data.dados.dias); }
      } catch { toast.error('Erro ao buscar o histórico'); }
      finally { setCarregando(false); }
    })();
  }, []);

  return (
    <div className="modal-overlay" ref={overlayRef}>
      <div className="modal-box modal-grande" style={{ maxWidth: '700px' }}>
        <div className="modal-header">
          <h3>📋 Meu Histórico</h3>
          <button className="modal-fechar" onClick={onFechar}>✕</button>
        </div>
        <div className="modal-body">
          <p style={{ fontSize: '12px', color: '#5b6472', marginTop: 0, marginBottom: '16px' }}>
            Mostrando os últimos {dias} dias. Para consultar um período maior, peça a um administrador.
          </p>
          {carregando ? <div className="loading">Carregando...</div> : <TabelaHistoricoAcoes registros={registros} onFecharAoNavegar={onFechar} />}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onFechar}>Fechar</button>
        </div>
      </div>
    </div>
  );
}
