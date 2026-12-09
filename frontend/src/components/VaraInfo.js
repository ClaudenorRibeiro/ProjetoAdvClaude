// ============================================================
// "ℹ️" de dados da vara (telefone, e-mail, endereço) — reutilizável em qualquer
// tela que mostre o nome de uma vara (Processos, dentro da Pasta, Audiências...).
// Clica e abre um painel pequeno do lado; fecha ao clicar fora, rolar ou ESC
// (mesmo padrão do MenuAcoes). Busca os dados só na hora do clique e guarda em
// memória (`cache`) — a mesma vara não é buscada de novo na mesma sessão.
// Uso: <VaraInfo varaId={processo.vara_id}>{processo.vara_abrev_nome}</VaraInfo>
// Sem varaId, mostra só o texto (children), sem virar botão.
// ============================================================

import React, { useState, useRef, useEffect } from 'react';
import { processosAPI } from '../services/api';

const cache = new Map();   // varaId -> dados já buscados nesta sessão

function formatarCep(cep) {
  const d = String(cep || '').replace(/\D/g, '');
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : cep;
}

function EnderecoVara({ d }) {
  const linha1 = [d.forum_logradouro, d.forum_num_end].filter(Boolean).join(', ');
  const linha2 = [d.forum_bairro, [d.forum_cidade, d.forum_uf].filter(Boolean).join('/')].filter(Boolean).join(' — ');
  if (!linha1 && !linha2 && !d.forum_cep && !d.forum_compl_end && !d.compl_end) return null;
  return (
    <div style={{ marginTop: 6 }}>
      {linha1 && <div>{linha1}</div>}
      {d.forum_compl_end && <div>{d.forum_compl_end}</div>}
      {linha2 && <div>{linha2}</div>}
      {d.forum_cep && <div>CEP {formatarCep(d.forum_cep)}</div>}
      {d.compl_end && <div>Na vara: {d.compl_end}</div>}
    </div>
  );
}

export default function VaraInfo({ varaId, children }) {
  const [pos, setPos] = useState(null);
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState(false);
  const btnRef = useRef(null);

  useEffect(() => {
    if (!pos) return;
    const fechar = () => setPos(null);
    const teclar = (e) => { if (e.key === 'Escape') { setPos(null); btnRef.current?.focus(); } };
    document.addEventListener('mousedown', fechar);
    document.addEventListener('keydown', teclar);
    document.addEventListener('scroll', fechar, true);
    window.addEventListener('resize', fechar);
    return () => {
      document.removeEventListener('mousedown', fechar);
      document.removeEventListener('keydown', teclar);
      document.removeEventListener('scroll', fechar, true);
      window.removeEventListener('resize', fechar);
    };
  }, [pos]);

  if (!varaId) return children ?? null;

  async function abrir(e) {
    e.stopPropagation();
    if (pos) { setPos(null); return; }
    const r = btnRef.current.getBoundingClientRect();
    setPos({ top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - 288)) });
    btnRef.current.focus();
    if (cache.has(varaId)) { setDados(cache.get(varaId)); setErro(false); return; }
    setDados(null); setErro(false); setCarregando(true);
    try {
      const { data } = await processosAPI.detalheVara(varaId);
      if (data.ok) { cache.set(varaId, data.dados); setDados(data.dados); } else setErro(true);
    } catch { setErro(true); }
    finally { setCarregando(false); }
  }

  return (
    <>
      <button ref={btnRef} type="button" onClick={abrir} title="Ver telefone, e-mail e endereço da vara"
        aria-haspopup="true" aria-expanded={!!pos}
        style={{ background: 'none', border: 'none', padding: 0, margin: 0, font: 'inherit', color: 'inherit',
          cursor: 'pointer', textDecoration: 'underline', textDecorationStyle: 'dotted', textUnderlineOffset: '2px', textAlign: 'left' }}>
        {children}
      </button>
      {pos && (
        <div data-esc-lista-aberta onMouseDown={e => e.stopPropagation()}
          style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 1000, width: '280px',
            background: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.12)', padding: '12px', fontSize: '13px', color: '#334155' }}>
          {carregando && <div style={{ color: '#5b6472' }}>Carregando...</div>}
          {erro && <div style={{ color: '#dc2626' }}>Não foi possível carregar os dados da vara.</div>}
          {dados && (
            <>
              <strong>{dados.abrev_nome || dados.nome}</strong>
              {dados.abrev_nome && dados.nome && dados.nome !== dados.abrev_nome && (
                <div style={{ color: '#5b6472' }}>{dados.nome}</div>
              )}
              <div style={{ color: '#5b6472', marginTop: 2 }}>{dados.forum_abrev_nome || dados.forum_nome}</div>
              <EnderecoVara d={dados} />
              {dados.tel && <div style={{ marginTop: 6 }}>📞 {dados.tel}</div>}
              {dados.email && <div>✉️ {dados.email}</div>}
            </>
          )}
        </div>
      )}
    </>
  );
}
