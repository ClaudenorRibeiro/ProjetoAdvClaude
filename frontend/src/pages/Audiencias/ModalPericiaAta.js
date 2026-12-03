import React, { useEffect, useRef, useState } from 'react';
import { periciasAPI, pessoasAPI } from '../../services/api';
import { toast } from 'react-toastify';
import useEscFechar from '../../hooks/useEscFechar';
import SeletorData from '../../components/ui/SeletorData';
import { ModalPessoa } from '../Pessoas/Pessoas';

function chaveLocal(pessoa) { return `${pessoa.tipo_pessoa}:${pessoa.pessoa_id}`; }
function enderecoResumo(pessoa) { return [[pessoa.logradouro, pessoa.numero].filter(Boolean).join(', '), pessoa.complemento, pessoa.bairro, pessoa.cidade, pessoa.estado].filter(Boolean).join(' — '); }

// Endereço do PERITO como local da perícia (mesma lógica da tela normal de Perícias — Pericias.js):
// copiado para os campos do endereço manual, já que a ata também guarda o endereço próprio da perícia.
const CAMPOS_LOCAL_MANUAL = ['local', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'estado'];
const ENDERECO_VAZIO = { local:'', cep:'', logradouro:'', numero:'', complemento:'', bairro:'', cidade:'', estado:'' };
function localDoPerito(end) {
  if (!end) return null;
  const digitos = String(end.cep || '').replace(/\D/g, '');
  return {
    local: '',
    cep: digitos.length === 8 ? digitos.replace(/(\d{5})(\d)/, '$1-$2') : (end.cep || ''),
    logradouro: end.logradouro || '', numero: end.numero || '', complemento: end.complemento || '',
    bairro: end.bairro || '', cidade: end.cidade || '', estado: end.estado || '',
  };
}
function localManualIgual(endereco, alvo) {
  return !!alvo && CAMPOS_LOCAL_MANUAL.every(c => String(endereco[c] || '').trim() === String(alvo[c] || '').trim());
}
function temEnderecoManual(endereco) {
  return CAMPOS_LOCAL_MANUAL.some(c => endereco[c] && String(endereco[c]).trim());
}

// Formulário próprio da ATA: a tela normal de Perícias não é alterada por este fluxo.
export default function ModalPericiaAta({ processo, tipos, modelosEmailPerito, onFechar, onSalvar }) {
  const overlayRef = useEscFechar(onFechar);
  const [form, setForm] = useState({ tipo_pericia_id:'', tem_data:false, tem_perito:false, data:'', hora:'', perito_id:'', perito_nome:'', enviar_email_perito:false, modelo_email_perito_id:'' });
  const [reus, setReus] = useState([]);
  const [locaisReus, setLocaisReus] = useState([]);
  const [manual, setManual] = useState(false);
  const [endereco, setEndereco] = useState(ENDERECO_VAZIO);
  const [busca, setBusca] = useState('');
  const [resultados, setResultados] = useState([]);
  const [peritosProcesso, setPeritosProcesso] = useState([]);
  const [modalPessoa, setModalPessoa] = useState(false);
  const [editandoPerito, setEditandoPerito] = useState(false);
  const [enderecoPerito, setEnderecoPerito] = useState(null);   // endereço do perito escolhido (para sugerir o consultório como local)
  const copiaPeritoRef = useRef(null);                          // último endereço de perito copiado para o local manual

  useEffect(() => {
    if (!processo.processo_id) return;
    periciasAPI.reusProcesso(processo.processo_id).then(({ data }) => { if (data.ok) setReus(data.dados || []); }).catch(() => setReus([]));
    periciasAPI.peritosProcesso(processo.processo_id).then(({ data }) => { if (data.ok) setPeritosProcesso(data.dados || []); }).catch(() => setPeritosProcesso([]));
  }, [processo.processo_id]);

  // Busca o endereço do perito escolhido (para a opção "Endereço do perito" na lista de locais) — mesma rotina da tela normal de Perícias.
  useEffect(() => {
    if (!form.perito_id) { setEnderecoPerito(null); return undefined; }
    let vivo = true;
    periciasAPI.enderecoPerito(form.perito_id).then(r => { if (vivo) setEnderecoPerito(r.data.ok ? r.data.dados : null); }).catch(() => { if (vivo) setEnderecoPerito(null); });
    return () => { vivo = false; };
  }, [form.perito_id]);

  const usandoEnderecoPerito = manual && localManualIgual(endereco, localDoPerito(enderecoPerito));

  function alternarEnderecoPerito() {
    if (usandoEnderecoPerito) return;
    if (!enderecoPerito || enderecoPerito.endereco_incompleto) return;
    if (temEnderecoManual(endereco)) { toast.error('O endereço digitado já está preenchido. Apague-o antes de usar o endereço do perito.'); return; }
    const copia = localDoPerito(enderecoPerito);
    copiaPeritoRef.current = copia;
    setLocaisReus([]);
    setEndereco(copia);
    setManual(true);
  }

  function escolherEnderecoDigitado() {
    if (usandoEnderecoPerito) { setEndereco(ENDERECO_VAZIO); copiaPeritoRef.current = null; }
    setLocaisReus([]);
    setManual(true);
  }

  function set(campo, valor) { setForm(atual => ({ ...atual, [campo]: valor })); }
  function alternarReu(reu) {
    if (reu.endereco_incompleto) return toast.error(`Complete o endereço de ${reu.nome} antes de usá-lo como local.`);
    const chave = chaveLocal(reu);
    // Uma perícia acontece em UM só lugar: escolher um réu troca a escolha anterior (outro réu, perito ou endereço digitado).
    if (locaisReus.some(item => chaveLocal(item) === chave)) return;
    if (manual) { setEndereco(ENDERECO_VAZIO); copiaPeritoRef.current = null; }
    setManual(false);
    setLocaisReus([{ tipo_pessoa: reu.tipo_pessoa, pessoa_id: reu.pessoa_id, nome: reu.nome }]);
  }
  async function buscarPerito(valor) {
    setBusca(valor);
    if (valor.trim().length < 2) return setResultados([]);
    try { const { data } = await periciasAPI.buscarPeritosAta(valor); if (data.ok) setResultados(data.dados || []); } catch { setResultados([]); }
  }
  function nomeExibicaoPerito(pessoa) { return [pessoa.nome, pessoa.profissao].filter(Boolean).join(' — '); }
  function escolherPerito(pessoa) {
    const novoId = pessoa.id || pessoa.pessoa_id;
    // Trocou o perito: se o endereço manual ainda é a cópia do consultório do perito anterior, sai junto (não fica o endereço do perito errado).
    if (String(novoId) !== String(form.perito_id || '') && localManualIgual(endereco, copiaPeritoRef.current)) {
      setEndereco(ENDERECO_VAZIO); setManual(false); copiaPeritoRef.current = null;
    }
    setForm(atual => ({ ...atual, perito_id:novoId, perito_nome:pessoa.nome })); setBusca(nomeExibicaoPerito(pessoa)); setResultados([]);
  }
  async function buscarCep(valor) {
    const cep = valor.replace(/\D/g, ''); if (cep.length !== 8) return;
    try { const resposta = await fetch(`https://viacep.com.br/ws/${cep}/json/`); const dados = await resposta.json(); if (!dados.erro) setEndereco(atual => ({ ...atual, logradouro: dados.logradouro || '', bairro: dados.bairro || '', cidade: dados.localidade || '', estado: dados.uf || '' })); } catch { /* preenchimento manual continua disponível */ }
  }
  function salvar() {
    if (!form.tipo_pericia_id) return toast.error('Selecione o tipo de perícia.');
    if (form.tem_data && !form.data) return toast.error('Informe a data da perícia.');
    const temEnderecoManual = Object.values(endereco).some(valor => String(valor || '').trim());
    if (form.tem_data && locaisReus.length === 0 && !temEnderecoManual) return toast.error('Selecione o endereço de um réu ou informe outro local.');
    if (form.tem_data && manual && !temEnderecoManual) return toast.error('Preencha o endereço digitado ou escolha outro local.');
    if (form.tem_data && !form.perito_id) return toast.error('Selecione ou cadastre o perito da perícia agendada.');
    if (!form.tem_data && form.tem_perito && !form.perito_id) return toast.error('Selecione ou cadastre o perito.');
    if (form.enviar_email_perito && !form.modelo_email_perito_id) return toast.error('Escolha o modelo de e-mail para o perito.');
    onSalvar({ tipo_pericia_id:form.tipo_pericia_id, data:form.tem_data ? form.data : null, hora:form.tem_data ? form.hora || null : null,
      ...Object.fromEntries(Object.entries(endereco).map(([campo, valor]) => [campo, form.tem_data && manual ? String(valor || '').trim() || null : null])),
      locais_reus:locaisReus.map(reu => ({ tipo_pessoa:reu.tipo_pessoa, pessoa_id:reu.pessoa_id })),
      perito_id:(form.tem_data || form.tem_perito) ? form.perito_id : null, perito_nome:(form.tem_data || form.tem_perito) ? form.perito_nome : '', enviar_email_perito:(form.tem_data || form.tem_perito) && form.enviar_email_perito,
      modelo_email_perito_id:(form.tem_data || form.tem_perito) && form.enviar_email_perito ? form.modelo_email_perito_id : null, status:form.tem_data ? 'agendada' : 'aguardando_data', responsavel_id:null, responsavel_freela_id:null, assistente_tecnico_id:null });
  }

  // Bloco do perito — usado tanto na perícia COM data (entra antes do local) quanto SEM data
  // (entra depois de "Há informações do perito?"), nunca os dois ao mesmo tempo.
  const blocoPerito = (form.tem_data || form.tem_perito) && <div style={{border:'1px solid #dbeafe',borderRadius:8,padding:12,background:'#f8fbff'}}><div className="form-group"><label className="form-label">Perito (pessoas cuja profissão começa com Perícia){form.tem_data ? ' *' : ''}</label>{peritosProcesso.length > 0 && <select className="form-control" value={form.perito_id ? `fisica:${form.perito_id}` : ''} onChange={e => { const selecionado=peritosProcesso.find(p => `fisica:${p.pessoa_id}` === e.target.value); if (selecionado) escolherPerito(selecionado); }}><option value="">— Selecione um perito do processo —</option>{peritosProcesso.map(p => <option key={p.pessoa_id} value={`fisica:${p.pessoa_id}`}>{nomeExibicaoPerito(p)}{p.telefone ? ` · ${p.telefone}` : ''}{p.email ? ` · ${p.email}` : ''}</option>)}</select>}<div style={{display:'flex',gap:8,marginTop:8}}><input className="form-control" value={busca} onChange={e => buscarPerito(e.target.value)} placeholder="Buscar perito por nome, telefone ou e-mail..." /><button type="button" className="btn btn-outline" onClick={() => setModalPessoa(true)}>Cadastrar perito</button>{form.perito_id && <button type="button" className="btn btn-outline" onClick={() => setEditandoPerito(true)}>Editar perito</button>}</div>{resultados.length > 0 && <div style={{border:'1px solid #dbeafe',background:'#fff',marginTop:4,borderRadius:6}}>{resultados.map(p => <button key={p.id} type="button" onClick={() => escolherPerito(p)} style={{display:'block',width:'100%',textAlign:'left',background:'#fff',border:'none',padding:'8px 10px',cursor:'pointer'}}><strong>{nomeExibicaoPerito(p)}</strong><small style={{display:'block',color:'#5b6472'}}>{p.telefone ? `Tel: ${p.telefone}` : 'Sem telefone principal'}{p.email ? ` · ${p.email}` : ''}</small></button>)}</div>}{form.perito_nome && <small style={{color:'#166534'}}>Selecionado: {busca || form.perito_nome}</small>}</div>{form.perito_id && <><label style={{display:'flex',alignItems:'center',gap:8}}><input type="checkbox" checked={form.enviar_email_perito} onChange={e => set('enviar_email_perito',e.target.checked)} /> Enviar e-mail para este perito ao registrar a ata</label>{form.enviar_email_perito && <select className="form-control" style={{marginTop:8}} value={form.modelo_email_perito_id} onChange={e => set('modelo_email_perito_id',e.target.value)}><option value="">— Escolha o modelo de e-mail —</option>{modelosEmailPerito.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}</select>}</>}</div>;

  return <div className="modal-overlay" ref={overlayRef}>
    <div className="modal-box modal-grande"><div className="modal-header"><h3>Cadastrar perícia da ata</h3><button className="modal-fechar" onClick={onFechar}>✕</button></div>
      <div className="modal-body">
        {processo.pasta && <h3 style={{margin:'0 0 12px'}}>{processo.pasta}</h3>}
        <div className="form-group"><label className="form-label">Número do Processo</label><input aria-label="Número do Processo" className="form-control" value={processo.numero || ''} readOnly style={{maxWidth:300,background:'#f8fafc'}} /></div>
        <div className="form-group"><label className="form-label">Título</label><input aria-label="Título" className="form-control" value={processo.titulo || ''} readOnly style={{background:'#f8fafc'}} /></div>
        <div className="form-group"><label className="form-label">Tipo de perícia *</label><select aria-label="Tipo de perícia" className="form-control" value={form.tipo_pericia_id} onChange={e => set('tipo_pericia_id', e.target.value)}><option value="">— Selecione —</option>{tipos.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}</select></div>
        <div className="form-group"><label className="form-label">A perícia já tem data?</label><div style={{display:'flex',gap:16}}><label><input type="radio" checked={form.tem_data} onChange={() => setForm(atual => ({ ...atual, tem_data:true, tem_perito:true }))} /> Sim, cadastrar o agendamento</label><label><input type="radio" checked={!form.tem_data} onChange={() => set('tem_data', false)} /> Não, aguardar data</label></div>{!form.tem_data && <small style={{color:'#5b6472'}}>Ela será exibida no menu Perícias como “Aguardando data”.</small>}</div>
        {form.tem_data && <><div className="grid-2"><div className="form-group"><label className="form-label">Data *</label><SeletorData value={form.data} ariaLabel="Data da perícia" onChange={valor => set('data', valor)} /></div><div className="form-group"><label className="form-label">Hora</label><input aria-label="Hora" type="time" className="form-control" value={form.hora} onChange={e => set('hora', e.target.value)} /></div></div>
          {blocoPerito}
          <div className="form-group"><label className="form-label">Onde será realizada a perícia? *</label>{reus.length ? <div style={{border:'1px solid #e5e7eb',borderRadius:8,padding:10,background:'#fbfdff'}}>{reus.map(reu => <label key={chaveLocal(reu)} style={{display:'block',padding:'8px 4px',borderBottom:'1px solid #eef2f7'}}><input type="radio" name="local-pericia-ata" checked={locaisReus.some(item => chaveLocal(item) === chaveLocal(reu))} disabled={reu.endereco_incompleto} onChange={() => alternarReu(reu)} style={{marginRight:8}} /><strong>{reu.nome}</strong><small style={{display:'block',marginLeft:24,color:reu.endereco_incompleto ? '#b45309' : '#5b6472'}}>{reu.endereco_incompleto ? 'Endereço incompleto — edite o cadastro antes de usar como local.' : enderecoResumo(reu)}</small></label>)}</div> : <small style={{color:'#5b6472'}}>Nenhum réu carregado para este processo.</small>}
            {form.perito_id && enderecoPerito && <div style={{border:'1px solid #e5e7eb',borderRadius:8,padding:10,background:'#fbfdff',marginTop:10}}><label style={{display:'block',padding:'4px'}}><input type="radio" name="local-pericia-ata" checked={usandoEnderecoPerito} disabled={enderecoPerito.endereco_incompleto} onChange={alternarEnderecoPerito} style={{marginRight:8}} /><strong>Endereço do perito — {enderecoPerito.nome}</strong><small style={{display:'block',marginLeft:24,color:enderecoPerito.endereco_incompleto ? '#b45309' : '#5b6472'}}>{enderecoPerito.endereco_incompleto ? 'Endereço incompleto — complete o cadastro do perito antes de usar como local.' : enderecoPerito.endereco_completo}</small></label></div>}
          </div>
          <div className="form-group"><label style={{display:'flex',alignItems:'center',gap:8,cursor:'pointer'}}><input type="radio" name="local-pericia-ata" checked={manual && !usandoEnderecoPerito} onChange={escolherEnderecoDigitado} /> Digitar outro endereço</label></div>
          {manual && !usandoEnderecoPerito && <><div className="form-group"><label className="form-label">Nome/Referência do local</label><input aria-label="Nome/Referência do local" className="form-control" autoComplete="off" value={endereco.local} onChange={e => setEndereco(v => ({...v,local:e.target.value}))} /></div><div className="grid-3"><div className="form-group"><label className="form-label">CEP</label><input aria-label="CEP" className="form-control" autoComplete="off" value={endereco.cep} onChange={e => { const valor=e.target.value.replace(/\D/g,'').slice(0,8); setEndereco(v => ({...v,cep:valor.length>5 ? valor.replace(/(\d{5})(\d)/,'$1-$2') : valor})); if(valor.length===8) buscarCep(valor); }} placeholder="00000-000" /></div><div className="form-group" style={{gridColumn:'span 2'}}><label className="form-label">Logradouro</label><input aria-label="Logradouro" className="form-control" autoComplete="off" value={endereco.logradouro} onChange={e => setEndereco(v => ({...v,logradouro:e.target.value}))} /></div></div><div className="grid-3"><div className="form-group"><label className="form-label">Número</label><input aria-label="Número" className="form-control" autoComplete="off" value={endereco.numero} onChange={e => setEndereco(v => ({...v,numero:e.target.value}))} /></div><div className="form-group"><label className="form-label">Complemento</label><input aria-label="Complemento" className="form-control" autoComplete="off" value={endereco.complemento} onChange={e => setEndereco(v => ({...v,complemento:e.target.value}))} /></div><div className="form-group"><label className="form-label">Bairro</label><input aria-label="Bairro" className="form-control" autoComplete="off" value={endereco.bairro} onChange={e => setEndereco(v => ({...v,bairro:e.target.value}))} /></div></div><div className="grid-3"><div className="form-group" style={{gridColumn:'span 2'}}><label className="form-label">Cidade</label><input aria-label="Cidade" className="form-control" autoComplete="off" value={endereco.cidade} onChange={e => setEndereco(v => ({...v,cidade:e.target.value}))} /></div><div className="form-group"><label className="form-label">Estado</label><input aria-label="Estado" className="form-control" autoComplete="off" value={endereco.estado} maxLength={2} onChange={e => setEndereco(v => ({...v,estado:e.target.value.toUpperCase()}))} placeholder="SP" /></div></div></>}</>}
        {!form.tem_data && <><div className="form-group"><label className="form-label">Há informações do perito?</label><div style={{display:'flex',gap:16}}><label><input type="radio" checked={form.tem_perito} onChange={() => set('tem_perito', true)} /> Sim, informar perito</label><label><input type="radio" checked={!form.tem_perito} onChange={() => set('tem_perito', false)} /> Não</label></div></div>
          {blocoPerito}</>}
      </div><div className="modal-footer"><button className="btn btn-secondary" onClick={onFechar}>Cancelar</button><button className="btn btn-primary" onClick={salvar}>Adicionar à ata</button></div>
    </div>
    {(modalPessoa || editandoPerito) && <ModalPessoa tipo="fisicas" pessoa={editandoPerito ? { id: form.perito_id } : undefined}
      onSalvo={escolherPerito} onFechar={() => { setModalPessoa(false); setEditandoPerito(false); }} />}
  </div>;
}
