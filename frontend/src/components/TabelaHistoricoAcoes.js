import React from 'react';
import { Link } from 'react-router-dom';
import { formatarDataHora } from '../utils/formatters';

// Compartilhado entre o histórico de qualquer usuário (visão do administrador, em
// Configurações > Usuários) e "Meu Histórico" (o próprio usuário, últimos 10 dias) —
// mesma tabela de ações do log de auditoria, não duplicar esta lógica em outro lugar.
export const ACAO_LABEL = { criar: 'Criou', editar: 'Editou', excluir: 'Excluiu', visualizar: 'Visualizou', login: 'Login', logout: 'Logout', rodar: 'Rodou', exportar: 'Exportou', compartilhar: 'Compartilhou', descompartilhar: 'Saiu do compartilhado', enviar: 'Enviou por e-mail' };
export const ACAO_COR   = { criar: '#166534', editar: '#1d4ed8', excluir: '#b91c1c', visualizar: '#4b5563', login: '#0e7490', logout: '#6d28d9', rodar: '#0f766e', exportar: '#92400e', compartilhar: '#6d28d9', descompartilhar: '#6d28d9', enviar: '#075985' };

// onFecharAoNavegar (opcional): chamada ao clicar num link de Pasta — fecha a janela do
// histórico, senão ela fica sobrando por cima da tela que acabou de abrir.
export default function TabelaHistoricoAcoes({ registros, limiteAviso = 500, onFecharAoNavegar }) {
  if (registros.length === 0) return <p className="lista-vazia">Nenhum registro encontrado para o período</p>;

  return (
    <div className="tabela-wrapper" style={{ maxHeight: '420px', overflowY: 'auto' }}>
      <table className="tabela">
        <thead>
          <tr><th>Data/Hora</th><th>Ação</th><th>Módulo</th><th>Registro</th></tr>
        </thead>
        <tbody>
          {registros.map(r => (
            <tr key={r.id}>
              <td style={{ whiteSpace: 'nowrap', fontSize: '12px' }}>
                {formatarDataHora(r.criado_em)}
              </td>
              <td>
                <span style={{ color: ACAO_COR[r.acao] || '#333', fontWeight: 600, fontSize: '12px' }}>
                  {ACAO_LABEL[r.acao] || r.acao}
                </span>
              </td>
              <td style={{ fontSize: '12px' }}>{r.tabela}</td>
              <td style={{ fontSize: '12px', color: '#666' }}>
                {/* Pasta (e, por tabela, o Processo dela) sempre vira link pra tela da pasta — nunca texto solto. */}
                {r.pasta_num != null
                  ? (<>
                      <Link to={`/processos/pasta/${r.pasta_id}`} style={{ color: '#2563eb', fontWeight: 600 }}
                        onClick={onFecharAoNavegar}>
                        Pasta: {r.pasta_num}
                      </Link>
                      {r.descricao && r.tabela !== 'tblpasta' ? ` - ${r.descricao}` : ''}
                    </>)
                  : r.registro_id != null
                    ? (r.descricao ? `#${r.registro_id} - ${r.descricao}` : `#${r.registro_id}`)
                    : (r.descricao || '—')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={{ fontSize: '11px', color: '#5b6472', marginTop: '8px' }}>
        {registros.length} registro{registros.length !== 1 ? 's' : ''} encontrado{registros.length !== 1 ? 's' : ''}
        {registros.length === limiteAviso ? ' (limite de 500 — refine o período)' : ''}
      </p>
    </div>
  );
}
