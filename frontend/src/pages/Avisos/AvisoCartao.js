// Um aviso pendente: quem recebe, o texto, os canais e os botões Enviar / Editar / Descartar.
// Depois de enviado (qualquer canal — e-mail, SMS ou WhatsApp) o aviso não sai sozinho da lista: fica
// "aguardando confirmação" até o usuário marcar o checkbox e clicar em "Dar baixa" (em Avisos.js).
import React, { useState } from 'react';
import { formatarData, formatarDataHora } from '../../utils/formatters';
import CanaisDoAviso from './CanaisDoAviso';
import { NOME_MODULO, NOME_TIPO } from './rotulos';

export default function AvisoCartao({ aviso, ocupado, onEnviar, onEditar, onDescartar, selecionado, onSelecionar }) {
  const [marcados, setMarcados] = useState({
    email: aviso.canais.email.disponivel, sms: aviso.canais.sms.disponivel, whatsapp: aviso.canais.whatsapp.disponivel,
  });
  const algum = ['email', 'sms', 'whatsapp'].some(c => aviso.canais[c].disponivel && marcados[c]);
  const enviando = aviso.status === 'enviando';
  const aguardandoBaixa = aviso.status === 'baixa_pendente';
  const texto = (
    <div style={{ whiteSpace: 'pre-wrap', fontSize: 13, background: '#f8fafc', border: '1px solid #e5eaf1', borderRadius: 6, padding: 10, margin: '8px 0' }}>
      <strong>{aviso.assunto}</strong>{'\n'}{aviso.texto}
    </div>
  );
  return (
    <div className="card" data-testid="aviso-cartao" style={{ padding: 14, marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          {aguardandoBaixa && (
            <input type="checkbox" aria-label={`Selecionar aviso de ${aviso.cliente_nome} para dar baixa`}
              checked={!!selecionado} onChange={onSelecionar} style={{ marginTop: 4 }} />
          )}
          <div>
            <strong>{aviso.cliente_nome}</strong>
            <span style={{ color: '#5b6472', fontSize: 12, marginLeft: 8 }}>
              {NOME_MODULO[aviso.modulo]} · {NOME_TIPO[aviso.tipo]} · {formatarData(aviso.data_evento)}
              {aviso.processo_numero ? ` · Processo ${aviso.processo_numero}` : ''}
            </span>
          </div>
        </div>
        {aviso.texto_editado ? <span style={{ fontSize: 12, color: '#b45309' }}>texto editado</span> : null}
      </div>
      {texto}
      {aguardandoBaixa ? (
        <p style={{ fontSize: 12, color: '#2563eb', margin: '8px 0 0' }}>
          Processado{aviso.decidido_em ? ` em ${formatarDataHora(aviso.decidido_em)}` : ''} — marque o checkbox e clique em
          "Dar baixa" quando confirmar que o envio (e-mail, SMS ou WhatsApp) foi concluído.
        </p>
      ) : (
        <>
          <CanaisDoAviso canais={aviso.canais} marcados={marcados} onMudar={(c, v) => setMarcados(m => ({ ...m, [c]: v }))} />
          {enviando && <p style={{ fontSize: 12, color: '#b45309', margin: '8px 0 0' }}>Sendo enviado por outra pessoa neste momento…</p>}
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <button className="btn btn-primary" disabled={!algum || ocupado || enviando} onClick={() => onEnviar(aviso, marcados)}>Enviar</button>
            <button className="btn btn-outline" disabled={ocupado || enviando} onClick={() => onEditar(aviso)}>Editar texto</button>
            <button className="btn btn-secondary" disabled={ocupado || enviando} onClick={() => onDescartar(aviso)}>Descartar</button>
          </div>
        </>
      )}
    </div>
  );
}
