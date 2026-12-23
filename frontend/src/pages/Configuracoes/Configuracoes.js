// ============================================================
// PÁGINA DE CONFIGURAÇÕES
// Escritório, Usuários, Permissões, Feriados, Integrações
// Acesso restrito ao administrador
// ============================================================

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { configuracaoAPI, manutencaoAPI, etiquetasAPI, processosAPI } from '../../services/api';
import EtiquetaAcordoConfig from './EtiquetaAcordoConfig';
import { EditorEtiquetasCinco, cincoLinhasEtiqueta, MODULOS_ETIQUETA_ESCRITORIO } from '../../components/Etiquetas';
import { formatarData, formatarDataHora, hojeLocal, toTitleCase, mascaraTelefone } from '../../utils/formatters';
import { UFS } from '../../utils/ufs';
import { toast } from 'react-toastify';
import ModalConfirmar from '../../components/ui/ModalConfirmar';
import ModalConfirmarSenha from '../../components/ui/ModalConfirmarSenha';
import AvisosConfig from './AvisosConfig';
import AvisoAndamentosConfig from './AvisoAndamentosConfig';
import LimitesRelatorios from './LimitesRelatorios';
import { validarSenha, DICA_SENHA } from '../../utils/senha';
import MenuAcoes from '../../components/MenuAcoes';
import TabelaHistoricoAcoes from '../../components/TabelaHistoricoAcoes';
import { useAuth } from '../../context/AuthContext';

// Estrutura de módulos para a matriz de permissões
// Sub-módulos usam chave composta: 'processos.andamentos'
const MODULOS_PERM = [
  { chave: 'pessoas',      label: 'Pessoas', submodulos: [
    { chave: 'pessoas.etiqueta_escritorio', label: 'Etiqueta do escritório (aplicar) — marque Alterar' },
    { chave: 'pessoas.exportar', label: 'Exportar para Excel — marque Visualizar' },
  ]},
  { chave: 'processos',    label: 'Processos', submodulos: [
    { chave: 'processos.andamentos', label: 'Andamentos' },
    { chave: 'processos.prazos',     label: 'Prazos' },
    { chave: 'processos.tarefas',    label: 'Tarefas' },
    { chave: 'processos.audiencias', label: 'Audiências' },
    { chave: 'processos.pericias',   label: 'Perícias' },
    { chave: 'processos.assuntos',   label: 'Assuntos dos processos' },
    { chave: 'processos.etiqueta_escritorio', label: 'Etiqueta do escritório (aplicar) — marque Alterar' },
  ]},
  { chave: 'pastas',       label: 'Pastas' },
  { chave: 'prazos', label: 'Prazos (menu)', submodulos: [
    { chave: 'prazos.ver_todos', label: 'Ver prazos de todos os usuários' },
  ]},
  { chave: 'tarefas', label: 'Tarefas (menu)', submodulos: [
    { chave: 'tarefas.ver_todos', label: 'Ver tarefas de todos os usuários' },
  ]},
  { chave: 'agenda', label: 'Agenda (menu)', submodulos: [
    { chave: 'agenda.ver_todos', label: 'Ver agenda de todos os usuários' },
  ]},
  { chave: 'audiencias', label: 'Audiências (menu)', submodulos: [
    { chave: 'audiencias.tipos', label: 'Tipos de audiência' },
    { chave: 'audiencias.ata',   label: 'Ata (registrar / marcar impressa) — marque Visualizar' },
  ]},
  { chave: 'pericias', label: 'Perícias (menu)', submodulos: [
    { chave: 'pericias.tipos', label: 'Tipos de perícia' },
  ]},
  { chave: 'financeiro',   label: 'Financeiro (Histórico = ver a aba Atividade e o histórico do acordo)', submodulos: [
    { chave: 'financeiro.repasses', label: 'Repasses (registrar e desfazer) — marque Alterar' },
  ]},
  { chave: 'notas_fiscais', label: 'Notas Fiscais (NFS-e) — só aparece se o escritório tiver ativado em Configurações' },
  { chave: 'documentos',   label: 'Documentos (menu)', submodulos: [
    { chave: 'documentos.modelos', label: 'Modelos de documento' },
  ]},
  { chave: 'publicacoes',  label: 'Publicações — "Cadastrar" = buscar/baixar (vê todas); sem ele, só vê as publicações atribuídas a ele' },
  { chave: 'pendencias', label: 'Pendências de documentos — quem tem "Visualizar" vê as de todos os clientes', submodulos: [
    { chave: 'pendencias.tipos', label: 'Tipos de documento (editar a lista)' },
  ]},
  { chave: 'vigilancias', label: 'Vigilância do processo (lembrete sem data; ex.: Recurso adesivo)', submodulos: [
    { chave: 'vigilancias.tipos', label: 'Tipos de vigilância (editar a lista)' },
  ]},
  { chave: 'relatorios',   label: 'Relatórios', submodulos: [
    { chave: 'relatorios.criar', label: 'Criar e alterar os próprios relatórios — marque Cadastrar' },
  ]},
  { chave: 'sms',          label: 'SMS (enviar)' },
  { chave: 'avisos', label: 'Avisos aos clientes — quem vê a tela de conferência de cada módulo (marque Visualizar)', submodulos: [
    { chave: 'avisos.pericia',   label: 'Avisos de Perícia — marque Visualizar' },
    { chave: 'avisos.audiencia', label: 'Avisos de Audiência — marque Visualizar' },
    { chave: 'avisos.parabens',  label: 'Avisos de Parabéns de aniversário — marque Visualizar' },
  ]},
];
// 'historico' aparece para todos os módulos — futuras implementações de histórico
// já encontram a permissão pronta; para módulos sem histórico, a coluna fica disponível mas inativa
const ACOES_PERM = ['visualizar', 'cadastrar', 'alterar', 'excluir', 'historico'];

const TIPO_USUARIO = {
  advogado: 'Advogado',
  estagiario: 'Estagiário',
  secretario: 'Secretário',
  socio: 'Sócio',
  administrador: 'Administrador',
};

// Converte "HH:MM" (ou "HH:MM:SS") em minutos desde a meia-noite. Retorna null se vazio.
function minutosDoHorario(h) {
  if (!h) return null;
  const [hh, mm] = String(h).split(':');
  return parseInt(hh, 10) * 60 + parseInt(mm, 10);
}

// Aplica máscara CPF (000.000.000-00) ou CNPJ (00.000.000/0000-00) conforme o tamanho
function mascaraCnpjCpf(valor) {
  const d = valor.replace(/\D/g, '').slice(0, 14);
  if (d.length <= 11) {
    return d.replace(/(\d{3})(\d)/, '$1.$2')
            .replace(/(\d{3})(\d)/, '$1.$2')
            .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }
  return d.replace(/(\d{2})(\d)/, '$1.$2')
          .replace(/(\d{3})(\d)/, '$1.$2')
          .replace(/(\d{3})(\d)/, '$1.$2')
          .replace(/(\d{3})(\d{1,2})$/, '$1/$2')
          .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

export default function Configuracoes() {
  const { ehAdmin, ehSuper } = useAuth();
  const [abaAtiva, setAbaAtiva] = useState('escritorio');

  if (!ehAdmin) {
    return (
      <div className="card">
        <p className="lista-vazia">Esta área é restrita ao administrador do escritório.</p>
      </div>
    );
  }

  return (
    <div>
      {/* Abas */}
      <div className="card" style={{marginBottom:'16px',padding:'0'}}>
        <div className="abas-nav" style={{paddingLeft:'8px'}}>
          {[
            { key:'escritorio',  label:'Escritório' },
            { key:'usuarios',    label:'Usuários' },
            { key:'permissoes',  label:'Permissões' },
            { key:'feriados',    label:'Feriados' },
            { key:'integracoes', label:'Integrações' },
            { key:'etiquetas',   label:'Etiquetas do escritório' },
            // Aba de manutenção visível APENAS para o superusuário (nivel 0)
            ...(ehSuper ? [{ key:'manutencao', label:'Manutenção' }] : []),
          ].map(({ key, label }) => (
            <button key={key} className={`aba-btn ${abaAtiva===key?'ativa':''}`}
              onClick={() => setAbaAtiva(key)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {abaAtiva === 'escritorio'  && <TabEscritorio />}
      {abaAtiva === 'usuarios'    && <TabUsuarios />}
      {abaAtiva === 'permissoes'  && <TabPermissoes />}
      {abaAtiva === 'feriados'    && <TabFeriados />}
      {abaAtiva === 'integracoes' && <TabIntegracoes />}
      {abaAtiva === 'etiquetas'   && <TabEtiquetasEscritorio />}
      {abaAtiva === 'manutencao' && ehSuper && <TabManutencao />}
    </div>
  );
}

// ============================================================
// ABA: MANUTENÇÃO (somente superusuário) — Zona de perigo
// Limpa toda a massa de TESTE do banco. Ação irreversível, com dupla trava:
// 1) digitar "LIMPAR" para liberar o botão; 2) ModalConfirmar antes de executar.
// O backend ainda exige confirmacao==='LIMPAR' e é protegido por apenasSuper.
// ============================================================
function TabManutencao() {
  const [texto, setTexto]           = useState('');
  const [confirmar, setConfirmar]   = useState(null);
  const [executando, setExecutando] = useState(false);

  const liberado = texto.trim() === 'LIMPAR';

  function pedirConfirmacao() {
    setConfirmar({
      titulo:    'Limpar TODOS os dados de teste',
      mensagem:  'Esta ação apaga DEFINITIVAMENTE pessoas, processos, prazos, tarefas, audiências, '
               + 'perícias, financeiro, publicações, notificações e logs. Mantém apenas tipos/listas '
               + 'de referência, calendário, configurações, usuários e os modelos de documento. '
               + 'NÃO pode ser desfeita.',
      textoBotao: '🗑️ Limpar tudo',
      tipo: 'perigo',
      // O ModalConfirmar já trata erro (toast) e mantém-se aberto se falhar
      acao: async () => {
        setExecutando(true);
        try {
          const { data } = await manutencaoAPI.limparDadosTeste({ confirmacao: texto.trim() });
          const r = data?.dados;
          toast.success(
            r ? `Limpeza concluída: ${r.registros} registro(s) em ${r.tabelas} tabela(s).`
              : (data?.mensagem || 'Dados de teste removidos.')
          );
          setTexto('');
        } finally {
          setExecutando(false);
        }
      },
    });
  }

  return (
    <div className="card" style={{ borderColor: '#fca5a5' }}>
      <h3 style={{ color: '#b91c1c', marginTop: 0 }}>⚠️ Zona de perigo — Limpar dados de teste</h3>
      <p style={{ color: '#6b7280', fontSize: '14px', lineHeight: 1.6 }}>
        Remove <strong>definitivamente</strong> toda a massa de teste: pessoas, processos, prazos,
        tarefas, audiências, perícias, financeiro, publicações, notificações e logs. São{' '}
        <strong>preservados</strong>: tipos/listas de referência, varas/fóruns, calendário/feriados,
        configurações do escritório, integrações, usuários/permissões e os modelos de documento.
        Esta ação é exclusiva do superusuário e <strong>não pode ser desfeita</strong>.
      </p>
      <div className="form-group" style={{ maxWidth: '260px' }}>
        <label className="form-label">Digite <strong>LIMPAR</strong> para liberar o botão</label>
        <input aria-label="Digite LIMPAR para liberar o botão" className="form-control" value={texto} placeholder="LIMPAR"
          onChange={e => setTexto(e.target.value)} autoComplete="off" />
      </div>
      <button className="btn" disabled={!liberado || executando} onClick={pedirConfirmacao}
        style={{ background: '#dc2626', color: '#fff', opacity: (liberado && !executando) ? 1 : 0.5 }}>
        {executando ? 'Limpando…' : '🗑️ Limpar dados de teste'}
      </button>

      {confirmar && <ModalConfirmar {...confirmar} onCancelar={() => setConfirmar(null)} />}
    </div>
  );
}

// ============================================================
// ABA: ESCRITÓRIO
// ============================================================
// ------------------------------------------------------------
// Painel de Data e Hora do Servidor
// Busca fuso horário uma vez no mount e exibe relógio ao vivo
// ------------------------------------------------------------
function PainelHoraServidor() {
  const [fusoHorario, setFusoHorario] = useState('');
  const [fusoAbrev,   setFusoAbrev]   = useState('');
  const [horaAtual,   setHoraAtual]   = useState(new Date());

  // Busca o fuso horário do servidor uma única vez
  useEffect(() => {
    configuracaoAPI.horaServidor().then(r => {
      if (r.data.ok) {
        setFusoHorario(r.data.dados.fuso_horario);
        setFusoAbrev(r.data.dados.fuso_abrev);
      }
    }).catch(() => {}); // silencioso — não bloqueia a tela
  }, []);

  // Atualiza o relógio a cada segundo usando o horário local do navegador
  // (após o servidor confirmar o fuso, o usuário sabe que está sincronizado)
  useEffect(() => {
    const timer = setInterval(() => setHoraAtual(new Date()), 1000);
    return () => clearInterval(timer); // limpa ao desmontar
  }, []);

  const diaSemana = horaAtual.toLocaleDateString('pt-BR', { weekday: 'long' });
  const dataFmt   = formatarData(hojeLocal());
  const horaFmt   = horaAtual.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  return (
    <div style={{
      background: '#f0f4ff',
      border: '1px solid #c7d2fe',
      borderRadius: '8px',
      padding: '14px 20px',
      marginBottom: '24px',
      display: 'flex',
      alignItems: 'center',
      gap: '16px',
    }}>
      {/* Ícone */}
      <div style={{ fontSize: '28px', lineHeight: 1 }}>🕐</div>

      {/* Informações */}
      <div>
        <div style={{ fontSize: '11px', fontWeight: 600, color: '#4f46e5', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>
          Data e Hora do Servidor
        </div>
        <div style={{ fontSize: '15px', fontWeight: 600, color: '#1e2a3a' }}>
          {/* Capitaliza primeira letra do dia da semana */}
          {diaSemana.charAt(0).toUpperCase() + diaSemana.slice(1)}, {dataFmt}
        </div>
        <div style={{ fontSize: '20px', fontWeight: 700, color: '#1e2a3a', fontVariantNumeric: 'tabular-nums' }}>
          {horaFmt}
          {fusoAbrev && (
            <span style={{ fontSize: '12px', fontWeight: 400, color: '#5b6472', marginLeft: '10px' }}>
              {fusoAbrev} {fusoHorario && `• ${fusoHorario}`}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function TabEscritorio() {
  const { ehSuper } = useAuth();
  const [form, setForm]         = useState({});
  const [salvando, setSalvando] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [enviandoLogo, setEnviandoLogo] = useState(false);
  const [usuarios, setUsuarios] = useState([]);
  const refNumero = React.useRef(null);
  const refLogo   = React.useRef(null);

  // Tipos de imagem aceitos e tamanho máximo (também validados no servidor).
  const LOGO_TIPOS = ['image/png', 'image/jpeg', 'image/webp'];
  const LOGO_MAX_BYTES = 512 * 1024; // 512 KB

  // Envia o logo escolhido: valida tipo e tamanho na tela (aviso amigável) e manda ao servidor.
  async function enviarLogo(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!LOGO_TIPOS.includes(file.type)) {
      toast.error('Tipo de arquivo não permitido. Envie uma imagem PNG, JPG ou WEBP.');
      if (refLogo.current) refLogo.current.value = '';
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      toast.error('A imagem é muito grande. O tamanho máximo é 512 KB.');
      if (refLogo.current) refLogo.current.value = '';
      return;
    }
    setEnviandoLogo(true);
    try {
      const fd = new FormData();
      fd.append('logo', file);
      const { data } = await configuracaoAPI.salvarLogo(fd);
      if (data.ok) {
        set('logo_base64', data.dados.logo_base64);
        toast.success('Logo atualizado com sucesso!');
        window.dispatchEvent(new Event('logo-atualizado')); // avisa o menu lateral para atualizar
      }
    } catch (err) {
      toast.error(err.response?.data?.mensagem || 'Erro ao enviar o logo.');
    } finally {
      setEnviandoLogo(false);
      if (refLogo.current) refLogo.current.value = ''; // libera para reenviar o mesmo arquivo se quiser
    }
  }

  // Remove o logo (volta a exibir o nome do escritório no lugar da imagem).
  async function removerLogoHandler() {
    setEnviandoLogo(true);
    try {
      await configuracaoAPI.removerLogo();
      set('logo_base64', null);
      toast.success('Logo removido.');
      window.dispatchEvent(new Event('logo-atualizado'));
    } catch (err) {
      toast.error(err.response?.data?.mensagem || 'Erro ao remover o logo.');
    } finally {
      setEnviandoLogo(false);
    }
  }

  const carregar = useCallback(() => {
    Promise.all([
      configuracaoAPI.buscarEscritorio(),
      configuracaoAPI.listarUsuarios(),
    ]).then(([cfg, us]) => {
      if (cfg.data.ok) setForm(cfg.data.dados);
      if (us.data.ok) {
        const ativos = (us.data.dados || []).filter(u => u.ativo !== 0 && u.nivel > 0);
        setUsuarios(ativos);
      }
    }).finally(() => setCarregando(false));
  }, []);

  useEffect(() => {
    carregar();
    const onFocus = () => carregar();
    document.addEventListener('visibilitychange', onFocus);
    return () => document.removeEventListener('visibilitychange', onFocus);
  }, [carregar]);

  function set(k, v) { setForm(f => ({...f, [k]: v})); }

  async function buscarCep(cep) {
    const nums = cep.replace(/\D/g, '');
    if (nums.length !== 8) return;
    setBuscandoCep(true);
    try {
      const r = await fetch(`https://viacep.com.br/ws/${nums}/json/`);
      const d = await r.json();
      if (!d.erro) {
        setForm(f => ({
          ...f,
          logradouro: toTitleCase(d.logradouro || ''),
          bairro:     toTitleCase(d.bairro     || ''),
          cidade:     toTitleCase(d.localidade || ''),
          estado:     d.uf || '',
          numero:     '',
        }));
        // Posiciona o cursor no campo número
        setTimeout(() => refNumero.current?.focus(), 50);
      }
    } catch (_) { /* ignora erro de rede silenciosamente */ }
    finally { setBuscandoCep(false); }
  }

  // Valida na tela: se os dois horários estiverem preenchidos, exigir 1h de diferença
  const horariosInvalidos = !!(
    form.horario_alerta_prazos && form.horario_alerta_prazos_2 &&
    Math.abs(minutosDoHorario(form.horario_alerta_prazos) - minutosDoHorario(form.horario_alerta_prazos_2)) < 60
  );
  const usuariosOrdenados = [...usuarios].sort((a, b) => {
    const advA = a.tipo === 'advogado' ? 0 : 1;
    const advB = b.tipo === 'advogado' ? 0 : 1;
    if (advA !== advB) return advA - advB;
    return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
  });

  async function salvar() {
    if (!form.nome) return toast.error('Nome do escritório é obrigatório');
    // Bloqueia o salvamento quando os dois horários estão a menos de 1h (mesma regra do backend)
    if (horariosInvalidos) {
      return toast.error('Os dois horários de alerta devem ter no mínimo 1 hora de diferença');
    }
    // Tempo de inatividade não pode ser menor que 15 minutos (mesma regra do backend)
    if (form.tempo_inatividade_min !== undefined && form.tempo_inatividade_min !== '' && Number(form.tempo_inatividade_min) < 15) {
      return toast.error('O tempo de inatividade não pode ser menor que 15 minutos');
    }
    setSalvando(true);
    try {
      await configuracaoAPI.atualizarEscritorio(form);
      toast.success('Dados do escritório salvos!');
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao salvar'); }
    finally { setSalvando(false); }
  }

  if (carregando) return <div className="card"><div className="loading">Carregando...</div></div>;

  return (
    <div className="card">
      <PainelHoraServidor />
      <h3 style={{marginBottom:'20px',fontSize:'15px',color:'#1e2a3a'}}>Dados do Escritório</h3>
      <div className="grid-2">
        <div className="form-group">
          <label className="form-label">Nome do escritório *</label>
          <input aria-label="Nome do escritório" className="form-control" value={form.nome||''} onChange={e => set('nome', e.target.value)} onBlur={() => set('nome', toTitleCase(form.nome))} disabled={!ehSuper} />
        </div>
        <div className="form-group">
          <label className="form-label">Título da aba do navegador</label>
          <input aria-label="Título da aba do navegador" className="form-control" value={form.titulo_aba||''}
            onChange={e => set('titulo_aba', e.target.value)}
            placeholder={form.nome || 'Ex: Dr. Antonio | Advocacia'} disabled={!ehSuper} />
          <small style={{color:'#5b6472',fontSize:'12px'}}>Se vazio, usa o nome do escritório</small>
        </div>
      </div>

      {/* Logo do escritório — imagem guardada no banco desta instância (por escritório) */}
      <div className="form-group">
        <label className="form-label">Logo do escritório</label>
        <div style={{display:'flex', alignItems:'center', gap:'16px', flexWrap:'wrap'}}>
          {/* Prévia do logo atual */}
          <div style={{width:'140px', height:'80px', border:'1px solid #e2e8f0', borderRadius:'8px',
                       display:'flex', alignItems:'center', justifyContent:'center',
                       background:'#f8fafc', overflow:'hidden'}}>
            {form.logo_base64
              ? <img src={form.logo_base64} alt="Logo atual" style={{maxWidth:'100%', maxHeight:'100%'}} />
              : <span style={{color:'#5b6472', fontSize:'12px'}}>Sem logo</span>}
          </div>
          {ehSuper && (
            <div style={{display:'flex', flexDirection:'column', gap:'8px'}}>
              <input ref={refLogo} type="file" accept="image/png,image/jpeg,image/webp"
                onChange={enviarLogo} disabled={enviandoLogo} style={{fontSize:'13px'}} />
              {form.logo_base64 && (
                <button type="button" className="btn btn-secondary"
                  style={{padding:'4px 12px', fontSize:'13px', alignSelf:'flex-start'}}
                  onClick={removerLogoHandler} disabled={enviandoLogo}>
                  Remover logo
                </button>
              )}
            </div>
          )}
        </div>
        <small style={{color:'#5b6472', fontSize:'12px', display:'block', marginTop:'8px', lineHeight:'1.5'}}>
          Aceita apenas imagens <strong>PNG, JPG ou WEBP</strong>, de no máximo <strong>512 KB</strong>.
          Para um resultado melhor, use um PNG com fundo transparente. Por segurança, qualquer
          outro tipo de arquivo é bloqueado.
        </small>
      </div>

      <div className="grid-2">
        <div className="form-group">
          <label className="form-label">CNPJ / CPF</label>
          <input aria-label="CNPJ / CPF" className="form-control" value={form.cnpj_cpf||''}
            onChange={e => set('cnpj_cpf', mascaraCnpjCpf(e.target.value))}
            placeholder="000.000.000-00 ou 00.000.000/0000-00"
            maxLength={18} disabled={!ehSuper} />
        </div>
      </div>
      <div className="grid-2">
        <div className="form-group">
          <label className="form-label">E-mail principal</label>
          <input aria-label="E-mail principal" type="email" className="form-control" value={form.email||''} onChange={e => set('email', e.target.value)} disabled={!ehSuper} />
        </div>
        <div className="form-group">
          <label className="form-label">Telefone</label>
          <input aria-label="Telefone" className="form-control" value={form.telefone||''} onChange={e => set('telefone', mascaraTelefone(e.target.value))}
            placeholder="(11) 99999-9999" disabled={!ehSuper} />
        </div>
      </div>
      <div className="grid-3">
        <div className="form-group">
          <label className="form-label">CEP</label>
          <input aria-label="CEP" className="form-control" value={form.cep||''}
            onChange={e => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 8);
              const fmt = v.length > 5 ? v.replace(/(\d{5})(\d)/, '$1-$2') : v;
              set('cep', fmt);
              if (v.length === 8) buscarCep(v);
            }}
            placeholder="00000-000" maxLength={9} disabled={!ehSuper || buscandoCep} />
        </div>
        <div className="form-group">
          <label className="form-label">Logradouro</label>
          <input aria-label="Logradouro" className="form-control" value={form.logradouro||''} onChange={e => set('logradouro', e.target.value)} onBlur={() => set('logradouro', toTitleCase(form.logradouro))} disabled={!ehSuper} />
        </div>
        <div className="form-group">
          <label className="form-label">Número</label>
          <input aria-label="Número" ref={refNumero} className="form-control" value={form.numero||''} onChange={e => set('numero', e.target.value)} disabled={!ehSuper} />
        </div>
      </div>
      <div className="grid-3">
        <div className="form-group">
          <label className="form-label">Bairro</label>
          <input aria-label="Bairro" className="form-control" value={form.bairro||''} onChange={e => set('bairro', e.target.value)} onBlur={() => set('bairro', toTitleCase(form.bairro))} disabled={!ehSuper} />
        </div>
        <div className="form-group">
          <label className="form-label">Cidade</label>
          <input aria-label="Cidade" className="form-control" value={form.cidade||''} onChange={e => set('cidade', e.target.value)} onBlur={() => set('cidade', toTitleCase(form.cidade))} disabled={!ehSuper} />
        </div>
        <div className="form-group">
          <label className="form-label">Estado</label>
          <input aria-label="Estado" className="form-control" value={form.estado||''} onChange={e => set('estado', e.target.value)}
            placeholder="SP" maxLength={2} disabled={!ehSuper} />
        </div>
      </div>

      <h4 style={{margin:'20px 0 12px',fontSize:'13px',fontWeight:600,color:'#555'}}>Padrão para novos processos</h4>
      <div className="form-group">
        <label className="form-label">Advogado principal do escritório</label>
        <select aria-label="Advogado principal do escritório" className="form-control" value={form.advogado_principal_id || ''}
          onChange={e => set('advogado_principal_id', e.target.value)}
          disabled={!ehSuper}>
          <option value="">— Não definido —</option>
          {usuariosOrdenados.map(u => (
            <option key={u.id} value={u.id}>
              {u.nome}{u.oab ? ` — OAB ${u.oab}` : ''}
            </option>
          ))}
        </select>
        <small style={{color:'#5b6472'}}>Será usado como responsável padrão e já entra na lista de OABs ao criar um processo novo.</small>
      </div>

      <h4 style={{margin:'20px 0 12px',fontSize:'13px',fontWeight:600,color:'#555'}}>Alertas de prazos — e-mail coletivo</h4>
      <div className="grid-2">
        <div className="form-group">
          <label className="form-label">Horário do e-mail diário</label>
          <input aria-label="Horário do e-mail diário" type="time" className="form-control" value={form.horario_alerta_prazos||'18:00'}
            onChange={e => set('horario_alerta_prazos', e.target.value)} />
          <small style={{color:'#5b6472'}}>Envia "PRAZO PENDENTE HOJE" (e atrasado) neste horário</small>
        </div>
        <div className="form-group">
          <label className="form-label">Segundo horário — opcional</label>
          <input aria-label="Segundo horário — opcional" type="time" className="form-control" value={form.horario_alerta_prazos_2||''}
            onChange={e => set('horario_alerta_prazos_2', e.target.value)} />
          <small style={{color: horariosInvalidos ? '#dc2626' : '#5b6472'}}>
            {horariosInvalidos
              ? 'Mínimo de 1 hora de diferença entre os dois horários'
              : 'Dispara os mesmos alertas. Deixe vazio para usar só um horário'}
          </small>
        </div>
      </div>
      <div className="form-group">
        <label className="form-label">E-mails dos destinatários</label>
        <input aria-label="E-mails dos destinatários" type="text" className="form-control" value={form.alerta_emails||''}
          onChange={e => set('alerta_emails', e.target.value)}
          placeholder="email1@ex.com, email2@ex.com" />
        <small style={{color:'#5b6472'}}>Separe por vírgula</small>
      </div>
      <div className="form-group">
        <label style={{display:'flex',alignItems:'center',gap:'10px',cursor:'pointer'}}>
          <input type="checkbox" checked={!!form.alerta_atrasado_ativo}
            onChange={e => set('alerta_atrasado_ativo', e.target.checked ? 1 : 0)} />
          <span>Enviar também "PRAZO ATRASADO" diariamente (no mesmo horário)</span>
        </label>
      </div>

      <h4 style={{margin:'20px 0 12px',fontSize:'13px',fontWeight:600,color:'#555'}}>Outros alertas automáticos</h4>
      <AvisosConfig form={form} set={set} />
      <div className="form-group" style={{maxWidth:'300px'}}>
        <label className="form-label">Audiências sem advogado — alertar nos próximos (dias)</label>
        <input aria-label="Audiências sem advogado — alertar nos próximos (dias)" type="number" min="1" className="form-control" value={form.dias_audiencia_sem_adv||7}
          onChange={e => set('dias_audiencia_sem_adv', e.target.value)} />
        <small style={{color:'#5b6472'}}>Aparece no dashboard para todos os usuários</small>
      </div>
      <div className="form-group" style={{maxWidth:'300px'}}>
        <label className="form-label">Processo parado — alertar após (dias sem nenhuma ação)</label>
        <input aria-label="Processo parado — alertar após (dias sem nenhuma ação)" type="number" min="1" className="form-control" value={form.dias_processo_parado||365}
          onChange={e => set('dias_processo_parado', e.target.value)} />
        <small style={{color:'#5b6472'}}>Risco de prescrição. Considera a última ação de qualquer módulo do processo (andamento, prazo, tarefa, audiência, perícia, financeiro). Aparece no cartão "Processos Parados" do dashboard e no relatório.</small>
      </div>
      <div className="form-group">
        <label style={{display:'flex',alignItems:'center',gap:'10px',cursor:'pointer'}}>
          <input type="checkbox" checked={!!form.ata_advogado_obrigatorio}
            onChange={e => set('ata_advogado_obrigatorio', e.target.checked ? 1 : 0)} />
          <span>Exigir advogado acompanhante ao registrar a ata</span>
        </label>
        <small style={{color:'#5b6472'}}>Quando ligado, é obrigatório informar quem acompanhou a audiência (ou marcar "Ninguém") para registrar a ata.</small>
      </div>

      <h4 style={{margin:'20px 0 12px',fontSize:'13px',fontWeight:600,color:'#555'}}>Controle "Fazendo" em prazos</h4>
      <div className="form-group" style={{maxWidth:'300px'}}>
        <label className="form-label">Liberar prazo "Fazendo" automaticamente após (minutos) — 0 = nunca</label>
        <input aria-label="Liberar prazo &quot;Fazendo&quot; automaticamente após (minutos) — 0 = nunca" type="number" min="0" className="form-control"
          value={form.prazo_fazendo_timeout ?? 60}
          onChange={e => set('prazo_fazendo_timeout', e.target.value)} />
        <small style={{color:'#5b6472'}}>Com 0 o "Fazendo" nunca some sozinho: fica até a pessoa concluir ou liberar (e o administrador recebe, nos e-mails de alerta, a lista dos prazos que continuam em "Fazendo"). Com um número, o prazo é liberado se ninguém concluiu nesse tempo.</small>
      </div>

      <h4 style={{margin:'20px 0 12px',fontSize:'13px',fontWeight:600,color:'#555'}}>Segurança da sessão</h4>
      <div className="form-group" style={{maxWidth:'300px'}}>
        <label className="form-label">Tempo de inatividade até o logout automático (minutos)</label>
        <input aria-label="Tempo de inatividade até o logout automático (minutos)" type="number" min="15" className="form-control"
          value={form.tempo_inatividade_min ?? 15}
          onChange={e => set('tempo_inatividade_min', e.target.value)} />
        <small style={{color:'#5b6472'}}>
          Mínimo 15 minutos. Após esse tempo sem atividade, o usuário é desconectado automaticamente.
          (Fechar o navegador também já desconecta.)
        </small>
      </div>

      <div className="form-group" style={{marginTop:'8px'}}>
        <label className="form-label">Mensagem de aniversário</label>
        <textarea aria-label="Mensagem de aniversário" className="form-control" rows={3} value={form.mensagem_aniversario || ''}
          onChange={e => set('mensagem_aniversario', e.target.value)}
          placeholder="Olá, {{nome}}! O escritório {{escritorio}} deseja a você um feliz aniversário! 🎂" />
        <small style={{color:'#5b6472'}}>
          Usada no relatório de Aniversariantes (WhatsApp e e-mail). Use <b>{'{{nome}}'}</b> para o nome do
          cliente e <b>{'{{escritorio}}'}</b> para o nome do escritório. Se ficar em branco, um texto padrão é usado.
        </small>
      </div>

      <div style={{marginTop:'8px'}}>
        <button className="btn btn-primary" onClick={salvar} disabled={salvando}>
          {salvando ? 'Salvando...' : 'Salvar Configurações'}
        </button>
      </div>
    </div>
  );
}

// ============================================================
// ABA: USUÁRIOS
// ============================================================
function TabUsuarios() {
  const [usuarios, setUsuarios]               = useState([]);
  const [carregando, setCarregando]           = useState(true);
  const [modalAberto, setModalAberto]         = useState(false);
  const [editando, setEditando]               = useState(null);
  const [modalSenha, setModalSenha]           = useState(false);
  const [usuarioSenha, setUsuarioSenha]       = useState(null);
  const [modalHistorico, setModalHistorico]   = useState(false);
  const [usuarioHistorico, setUsuarioHistorico] = useState(null);
  const [excluindo, setExcluindo]             = useState(null);

  const carregar = useCallback(async () => {
    try {
      const { data } = await configuracaoAPI.listarUsuarios();
      if (data.ok) setUsuarios(data.dados);
    } catch { toast.error('Erro ao carregar usuários'); }
    finally { setCarregando(false); }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  async function confirmarExclusao(u) {
    if (!window.confirm(`Excluir o usuário "${u.nome}"?\n\nEsta ação não pode ser desfeita.`)) return;
    setExcluindo(u.id);
    try {
      const { data } = await configuracaoAPI.excluirUsuario(u.id);
      toast.success(data.mensagem || 'Usuário excluído');
      carregar();
    } catch (err) {
      toast.error(err.response?.data?.mensagem || 'Erro ao excluir usuário');
    } finally {
      setExcluindo(null);
    }
  }

  return (
    <div className="card">
      <div style={{display:'flex',justifyContent:'flex-end',marginBottom:'16px'}}>
        <button className="btn btn-primary" onClick={() => { setEditando(null); setModalAberto(true); }}>
          + Novo Usuário
        </button>
      </div>
      {carregando ? <div className="loading">Carregando...</div> : (
        <div className="tabela-wrapper">
          <table className="tabela">
            <thead>
              <tr><th>Nome</th><th>Login</th><th>Tipo</th><th>OAB</th><th>Status</th><th>Ações</th></tr>
            </thead>
            <tbody>
              {usuarios.map(u => (
                <tr key={u.id}>
                  <td><strong>{u.nome}</strong></td>
                  <td>{u.login}</td>
                  <td>{TIPO_USUARIO[u.tipo] || u.tipo}</td>
                  <td>{u.oab || '—'}</td>
                  <td>
                    <span className={`badge ${u.ativo ? 'badge-verde' : 'badge-cinza'}`}>
                      {u.ativo ? 'Ativo' : 'Inativo'}
                    </span>
                  </td>
                  <td>
                    <MenuAcoes itens={[
                      { label: 'Editar', icone: '✏️',
                        onClick: () => { setEditando(u); setModalAberto(true); } },
                      { label: 'Redefinir senha', icone: '🔑',
                        onClick: () => { setUsuarioSenha(u); setModalSenha(true); } },
                      { label: 'Histórico', icone: '📋',
                        onClick: () => { setUsuarioHistorico(u); setModalHistorico(true); } },
                      // Some enquanto a exclusão deste usuário está em andamento (evita clique duplo)
                      { label: 'Excluir', icone: '🗑️', perigo: true,
                        oculto: excluindo === u.id,
                        onClick: () => confirmarExclusao(u) },
                    ]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {usuarios.length === 0 && <p className="lista-vazia">Nenhum usuário cadastrado</p>}
        </div>
      )}

      {modalAberto && (
        <ModalUsuario usuario={editando}
          onFechar={(reload) => { setModalAberto(false); if(reload) carregar(); }} />
      )}

      {modalSenha && usuarioSenha && (
        <ModalRedefinirSenha
          usuario={usuarioSenha}
          onFechar={() => { setModalSenha(false); setUsuarioSenha(null); }}
        />
      )}
      {modalHistorico && usuarioHistorico && (
        <ModalHistoricoUsuario
          usuario={usuarioHistorico}
          onFechar={() => { setModalHistorico(false); setUsuarioHistorico(null); }}
        />
      )}
    </div>
  );
}

function ModalHistoricoUsuario({ usuario, onFechar }) {
  const hoje = hojeLocal();
  const [dataDe,  setDataDe]  = useState('');
  const [dataAte, setDataAte] = useState(hoje);
  const [registros, setRegistros] = useState([]);
  const [carregando, setCarregando] = useState(false);

  async function buscar() {
    setCarregando(true);
    try {
      const { data } = await configuracaoAPI.historicoUsuario(usuario.id, { data_de: dataDe, data_ate: dataAte });
      if (data.ok) setRegistros(data.dados.registros);
    } catch { toast.error('Erro ao buscar histórico'); }
    finally { setCarregando(false); }
  }

  useEffect(() => { buscar(); }, []); // eslint-disable-line

  return (
    <div className="modal-overlay">
      <div className="modal-box modal-grande" style={{ maxWidth: '700px' }}>
        <div className="modal-header">
          <h3>Histórico — {usuario.nome}</h3>
          <button className="modal-fechar" onClick={onFechar}>✕</button>
        </div>
        <div className="modal-body">
          <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', marginBottom: '16px' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">De</label>
              <input aria-label="De" type="date" className="form-control" value={dataDe} onChange={e => setDataDe(e.target.value)} />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Até</label>
              <input aria-label="Até" type="date" className="form-control" value={dataAte} onChange={e => setDataAte(e.target.value)} />
            </div>
            <button className="btn btn-primary" onClick={buscar} disabled={carregando}>
              {carregando ? 'Buscando...' : 'Buscar'}
            </button>
          </div>

          {carregando ? <div className="loading">Carregando...</div> : <TabelaHistoricoAcoes registros={registros} onFecharAoNavegar={onFechar} />}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onFechar}>Fechar</button>
        </div>
      </div>
    </div>
  );
}


// Modal para admin redefinir senha de um usuário
function ModalRedefinirSenha({ usuario, onFechar }) {
  const [senha, setSenha]       = useState('');
  const [confirma, setConfirma] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    const errSenha = validarSenha(senha);
    if (errSenha) return toast.error(errSenha);
    if (senha !== confirma) return toast.error('As senhas não coincidem');
    setSalvando(true);
    try {
      await configuracaoAPI.redefinirSenhaAdmin(usuario.id, { senha });
      toast.success(`Senha de ${usuario.nome} redefinida com sucesso!`);
      onFechar();
    } catch (err) {
      toast.error(err.response?.data?.mensagem || 'Erro ao redefinir senha');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="modal-overlay">
      <div className="modal-box" style={{ maxWidth: '400px' }}>
        <div className="modal-header">
          <h3>Redefinir Senha</h3>
          <button className="modal-fechar" onClick={onFechar}>✕</button>
        </div>
        <div className="modal-body">
          <p style={{ margin: '0 0 16px', color: '#555', fontSize: '14px' }}>
            Definindo nova senha para <strong>{usuario.nome}</strong> ({usuario.login}).
          </p>
          <div className="form-group">
            <label className="form-label">Nova senha *</label>
            <input aria-label="Nova senha" type="password" className="form-control"
              value={senha} onChange={e => setSenha(e.target.value)}
              placeholder="Nova senha" autoFocus
              autoComplete="new-password" />
            <small style={{ color: '#5b6472', fontSize: '12px' }}>{DICA_SENHA}</small>
          </div>
          <div className="form-group">
            <label className="form-label">Confirmar senha *</label>
            <input aria-label="Confirmar senha" type="password" className="form-control"
              value={confirma} onChange={e => setConfirma(e.target.value)}
              placeholder="Repita a nova senha"
              autoComplete="new-password" />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onFechar}>Cancelar</button>
          <button className="btn btn-primary" onClick={salvar} disabled={salvando}>
            {salvando ? 'Salvando...' : 'Redefinir Senha'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ModalUsuario({ usuario, onFechar }) {
  const [form, setForm]       = useState(usuario || { nivel: 2, tipo: 'advogado', ativo: true });
  const [salvando, setSalvando] = useState(false);

  function set(k, v) { setForm(f => ({...f, [k]: v})); }

  async function salvar() {
    if (!form.nome)  return toast.error('Nome é obrigatório');
    if (!form.login) return toast.error('Login é obrigatório');
    if (!usuario && !form.senha) return toast.error('Senha é obrigatória para novo usuário');
    if (form.senha) {
      const errSenha = validarSenha(form.senha);
      if (errSenha) return toast.error(errSenha);
    }
    setSalvando(true);
    try {
      if (usuario?.id) {
        await configuracaoAPI.atualizarUsuario(usuario.id, form);
        toast.success('Usuário atualizado!');
      } else {
        await configuracaoAPI.criarUsuario(form);
        toast.success('Usuário criado!');
      }
      onFechar(true);
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao salvar'); }
    finally { setSalvando(false); }
  }

  return (
    <div className="modal-overlay">
      <div className="modal-box modal-grande">
        <div className="modal-header">
          <h3>{usuario ? 'Editar Usuário' : 'Novo Usuário'}</h3>
          <button className="modal-fechar" onClick={() => onFechar(false)}>✕</button>
        </div>
        <div className="modal-body">
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Nome completo *</label>
              <input aria-label="Nome completo" className="form-control" value={form.nome||''} onChange={e => set('nome', e.target.value)} onBlur={() => set('nome', toTitleCase(form.nome))} />
            </div>
            <div className="form-group">
              <label className="form-label">Login (usuário) *</label>
              {/* Só letras: bloqueia número/espaço/símbolo já na digitação (backend também valida) */}
              <input className="form-control" value={form.login||''}
                onChange={e => set('login', e.target.value.replace(/[^A-Za-z]/g, ''))}
                disabled={!!usuario} placeholder="Apenas letras" />
              {!usuario && (
                <small style={{ color: '#6b7280', fontSize: '12px' }}>Apenas letras (sem números, espaços ou símbolos).</small>
              )}
            </div>
          </div>
          {!usuario && (
            <div className="form-group">
              <label className="form-label">Senha *</label>
              <input aria-label="Senha" type="password" className="form-control" value={form.senha||''}
                onChange={e => set('senha', e.target.value)} placeholder="Senha"
                autoComplete="new-password" />
              <small style={{ color: '#5b6472', fontSize: '12px' }}>{DICA_SENHA}</small>
            </div>
          )}
          {usuario && (
            <div className="form-group">
              <label className="form-label">Nova senha (deixe em branco para não alterar)</label>
              <input aria-label="Nova senha (deixe em branco para não alterar)" type="password" className="form-control" value={form.senha||''}
                onChange={e => set('senha', e.target.value)} placeholder="Nova senha"
                autoComplete="new-password" />
              {form.senha && <small style={{ color: '#5b6472', fontSize: '12px' }}>{DICA_SENHA}</small>}
            </div>
          )}
          <div className="grid-3">
            <div className="form-group">
              <label className="form-label">Tipo</label>
              <select aria-label="Tipo" className="form-control" value={form.tipo} onChange={e => set('tipo', e.target.value)}>
                {Object.entries(TIPO_USUARIO).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Nível de acesso</label>
              <select aria-label="Nível de acesso" className="form-control" value={form.nivel} onChange={e => set('nivel', Number(e.target.value))}>
                <option value={1}>Admin</option>
                <option value={2}>Usuário comum</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Nº OAB (advogados)</label>
              <input aria-label="Nº OAB (advogados)" className="form-control" value={form.oab||''} onChange={e => set('oab', e.target.value)} />
            </div>
          </div>
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">E-mail</label>
              <input aria-label="E-mail" type="email" className="form-control" value={form.email||''}
                onChange={e => set('email', e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label" style={{marginBottom:'8px'}}>Opções</label>
              <div style={{display:'flex',flexDirection:'column',gap:'6px'}}>
                <label style={{display:'flex',alignItems:'center',gap:'8px',cursor:'pointer',fontSize:'13px'}}>
                  <input type="checkbox" checked={!!form.ativo}
                    onChange={e => set('ativo', e.target.checked)} />
                  Usuário ativo
                </label>
              </div>
            </div>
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
// ABA: PERMISSÕES
// ============================================================
function TabPermissoes() {
  const [usuarios, setUsuarios]       = useState([]);
  const [usuarioId, setUsuarioId]     = useState('');
  const [permissoes, setPermissoes]   = useState({});
  const [salvando, setSalvando]       = useState(false);
  const [expandidos, setExpandidos]   = useState({}); // { processos: true/false }

  // Nível do usuário selecionado — admin (<=1) tem todos os checkboxes marcados e desabilitados
  const usuarioSelecionado = usuarios.find(u => String(u.id) === String(usuarioId));
  const ehAdmin            = usuarioSelecionado ? usuarioSelecionado.nivel <= 1 : false;

  function toggleExpandir(chave) {
    setExpandidos(e => ({ ...e, [chave]: !e[chave] }));
  }

  useEffect(() => {
    configuracaoAPI.listarUsuarios().then(r => {
      // Mostra todos exceto superusuário (nível 0)
      if (r.data.ok) setUsuarios(r.data.dados.filter(u => u.nivel > 0));
    });
  }, []);

  useEffect(() => {
    if (!usuarioId) return;
    configuracaoAPI.buscarPermissoes(usuarioId).then(r => {
      if (r.data.ok) {
        const dados = r.data.dados || {};
        // Garante que TODOS os módulos e sub-módulos têm entradas explícitas (false por padrão).
        // Sem isso, módulos nunca salvos ficam undefined e são omitidos no próximo save,
        // deixando o banco sem registro — o que torna o comportamento de permissão indefinido.
        const completo = {};
        MODULOS_PERM.forEach(modulo => {
          completo[modulo.chave] = {};
          ACOES_PERM.forEach(a => {
            completo[modulo.chave][a] = dados[modulo.chave]?.[a] ?? false;
          });
          (modulo.submodulos || []).forEach(sub => {
            completo[sub.chave] = {};
            ACOES_PERM.forEach(a => {
              completo[sub.chave][a] = dados[sub.chave]?.[a] ?? false;
            });
          });
        });
        setPermissoes(completo);
      }
    });
  }, [usuarioId]);

  // Alterna uma ação específica de uma chave (pode ser 'pessoas' ou 'processos.andamentos')
  function togglePerm(chave, acao) {
    setPermissoes(p => ({
      ...p,
      [chave]: { ...(p[chave] || {}), [acao]: !(p[chave]?.[acao]) }
    }));
  }

  // Marca/desmarca todas as ações de uma chave
  function toggleTodos(chave, ativo) {
    const acoes = {};
    ACOES_PERM.forEach(a => { acoes[a] = ativo; });
    setPermissoes(p => ({ ...p, [chave]: acoes }));
  }

  // Marca/desmarca o módulo pai E todos os seus sub-módulos
  function toggleModuloPai(modulo, ativo) {
    setPermissoes(p => {
      const novo = { ...p };
      // Marca o módulo pai
      const acoesPai = {};
      ACOES_PERM.forEach(a => { acoesPai[a] = ativo; });
      novo[modulo.chave] = acoesPai;
      // Marca todos os sub-módulos
      (modulo.submodulos || []).forEach(sub => {
        const acoesSub = {};
        ACOES_PERM.forEach(a => { acoesSub[a] = ativo; });
        novo[sub.chave] = acoesSub;
      });
      return novo;
    });
  }

  async function salvar() {
    if (!usuarioId) return toast.error('Selecione um usuário');
    setSalvando(true);
    try {
      await configuracaoAPI.salvarPermissoes(usuarioId, { permissoes });
      toast.success('Permissões salvas!');
    } catch { toast.error('Erro ao salvar permissões'); }
    finally { setSalvando(false); }
  }

  return (
    <div className="card">
      <div style={{display:'flex',gap:'24px',alignItems:'flex-end',flexWrap:'wrap',marginBottom:'20px'}}>
        <div className="form-group" style={{maxWidth:'320px',margin:0,flex:'0 1 320px'}}>
          <label className="form-label">Selecionar usuário</label>
          <select aria-label="Selecionar usuário" className="form-control" value={usuarioId}
            onChange={e => setUsuarioId(e.target.value)}>
            <option value="">— Selecione —</option>
            {usuarios.map(u => <option key={u.id} value={u.id}>{u.nome} ({u.login})</option>)}
          </select>
        </div>
        <LimitesRelatorios usuarioId={usuarioId} />
      </div>

      {usuarioId && (
        <>
          {/* Cabeçalho fixo ao rolar: altura máxima + rolagem própria no wrapper e classe .tabela-sticky na tabela (mesmo padrão de Fóruns/Varas) */}
          <div className="tabela-wrapper" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
            <table className="tabela tabela-sticky">
              <thead>
                <tr>
                  <th>Módulo</th>
                  {ACOES_PERM.map(a => (
                    <th key={a} style={{textAlign:'center',textTransform:'capitalize'}}>{a}</th>
                  ))}
                  <th style={{textAlign:'center'}}>Todos</th>
                </tr>
              </thead>
              <tbody>
                {MODULOS_PERM.map(modulo => {
                  // Verifica se TODAS as ações do módulo pai + sub-módulos estão marcadas
                  const todasChaves   = [modulo, ...(modulo.submodulos || [])];
                  const todosMarcados = todasChaves.every(m =>
                    ACOES_PERM.every(a => permissoes[m.chave]?.[a])
                  );
                  return (
                    <React.Fragment key={modulo.chave}>
                      {/* Linha do módulo pai */}
                      <tr style={modulo.submodulos ? {backgroundColor:'#f0f4ff', cursor:'pointer'} : {}}
                          onClick={modulo.submodulos ? () => toggleExpandir(modulo.chave) : undefined}>
                        <td style={{fontWeight:600, userSelect:'none'}}>
                          {modulo.submodulos && (
                            <span style={{marginRight:'6px', fontSize:'11px', color:'#667'}}>
                              {expandidos[modulo.chave] ? '▼' : '▶'}
                            </span>
                          )}
                          {modulo.label}
                        </td>
                        {ACOES_PERM.map(acao => (
                          // onClick com stopPropagation: o clique no checkbox NÃO "vaza" para a barra (tr) — só marca/desmarca, não expande/oculta
                          <td key={acao} style={{textAlign:'center'}} onClick={e => e.stopPropagation()}>
                            <input type="checkbox"
                              aria-label={`${modulo.label}: ${acao}`}
                              checked={ehAdmin ? true : !!permissoes[modulo.chave]?.[acao]}
                              disabled={ehAdmin}
                              onChange={() => !ehAdmin && togglePerm(modulo.chave, acao)}
                              style={ehAdmin ? {accentColor:'#94a3b8', cursor:'not-allowed'} : {}} />
                          </td>
                        ))}
                        {/* onClick com stopPropagation: idem para o "Todos" — clicar aqui não expande/oculta a barra */}
                        <td style={{textAlign:'center'}} onClick={e => e.stopPropagation()}>
                          <input type="checkbox"
                            aria-label={`${modulo.label}: todas as ações`}
                            checked={ehAdmin ? true : todosMarcados}
                            disabled={ehAdmin}
                            onChange={e => !ehAdmin && toggleModuloPai(modulo, e.target.checked)}
                            title={ehAdmin ? 'Administradores têm acesso total' : 'Marcar/desmarcar todos (incluindo sub-itens)'}
                            style={ehAdmin ? {accentColor:'#94a3b8', cursor:'not-allowed'} : {}} />
                        </td>
                      </tr>
                      {/* Sub-módulos indentados — só aparecem quando expandido */}
                      {expandidos[modulo.chave] && (modulo.submodulos || []).map(sub => {
                        const subTodos = ACOES_PERM.every(a => permissoes[sub.chave]?.[a]);
                        return (
                          <tr key={sub.chave} style={{backgroundColor:'#fafafa'}}>
                            <td style={{paddingLeft:'28px', color:'#555', fontSize:'13px'}}>
                              ↳ {sub.label}
                            </td>
                            {ACOES_PERM.map(acao => (
                              <td key={acao} style={{textAlign:'center'}}>
                                <input type="checkbox"
                                  aria-label={`${sub.label}: ${acao}`}
                                  checked={ehAdmin ? true : !!permissoes[sub.chave]?.[acao]}
                                  disabled={ehAdmin}
                                  onChange={() => !ehAdmin && togglePerm(sub.chave, acao)}
                                  style={ehAdmin ? {accentColor:'#94a3b8', cursor:'not-allowed'} : {}} />
                              </td>
                            ))}
                            <td style={{textAlign:'center'}}>
                              <input type="checkbox"
                                aria-label={`${sub.label}: todas as ações`}
                                checked={ehAdmin ? true : subTodos}
                                disabled={ehAdmin}
                                onChange={e => !ehAdmin && toggleTodos(sub.chave, e.target.checked)}
                                title={ehAdmin ? 'Administradores têm acesso total' : 'Marcar/desmarcar todos'}
                                style={ehAdmin ? {accentColor:'#94a3b8', cursor:'not-allowed'} : {}} />
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div style={{marginTop:'16px'}}>
            <button className="btn btn-primary" onClick={salvar}
              disabled={salvando || ehAdmin}
              title={ehAdmin ? 'Administradores têm acesso total — permissões não se aplicam' : ''}>
              {salvando ? 'Salvando...' : 'Salvar Permissões'}
            </button>
          </div>
        </>
      )}
      {!usuarioId && (
        <p className="lista-vazia" style={{paddingTop:'24px'}}>
          Selecione um usuário para gerenciar suas permissões
        </p>
      )}
    </div>
  );
}

// ============================================================
// ABA: FERIADOS
// ============================================================
function TabFeriados() {
  const [feriados, setFeriados] = useState([]);
  const [ano, setAno]           = useState(new Date().getFullYear());
  const [confirmar, setConfirmar] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [form, setForm]         = useState({ data: '', descricao: '', nacional: true });
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const { data } = await configuracaoAPI.listarFeriados({ ano });
      if (data.ok) setFeriados(data.dados);
    } catch { toast.error('Erro ao carregar feriados'); }
    finally { setCarregando(false); }
  }, [ano]);

  useEffect(() => { carregar(); }, [carregar]);

  async function criarFeriado() {
    if (!form.data || !form.descricao) return toast.error('Data e descrição são obrigatórias');
    setSalvando(true);
    try {
      await configuracaoAPI.criarFeriado({ data: form.data, descricao: form.descricao, tipo: form.nacional ? 'nacional' : 'local' });   // o servidor lê "tipo" (antes a tela mandava "nacional" e a escolha Local era ignorada)
      toast.success('Feriado adicionado!');
      setForm({ data: '', descricao: '', nacional: true });
      carregar();
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao salvar'); }
    finally { setSalvando(false); }
  }

  function excluirFeriado(id) {
    setConfirmar({
      titulo: 'Excluir Feriado',
      mensagem: 'Este feriado será removido do calendário. O sistema recalculará os dias úteis automaticamente. Esta ação não pode ser desfeita.',
      textoBotao: '🗑️ Excluir',
      tipo: 'perigo',
      acao: async () => {
        await configuracaoAPI.excluirFeriado(id);
        toast.success('Feriado removido');
        carregar();
      },
    });
  }

  return (
    <div className="card">
      {/* Formulário de novo feriado */}
      <div style={{marginBottom:'20px',padding:'16px',background:'#f8fafc',borderRadius:'8px',border:'1px solid #e8ecf0'}}>
        <h4 style={{margin:'0 0 12px',fontSize:'13px',fontWeight:600,color:'#555'}}>Adicionar feriado</h4>
        <div style={{display:'flex',gap:'12px',alignItems:'flex-end',flexWrap:'wrap'}}>
          <div className="form-group" style={{margin:0}}>
            <label className="form-label">Data *</label>
            <input aria-label="Data" type="date" className="form-control" value={form.data}
              onChange={e => setForm(f => ({...f, data: e.target.value}))} />
          </div>
          <div className="form-group" style={{margin:0,flex:1,minWidth:'200px'}}>
            <label className="form-label">Descrição *</label>
            <input aria-label="Descrição" className="form-control" value={form.descricao}
              onChange={e => setForm(f => ({...f, descricao: e.target.value}))}
              placeholder="Ex: Natal, Corpus Christi..." />
          </div>
          <div className="form-group" style={{margin:0}}>
            <label className="form-label">Tipo</label>
            <select aria-label="Tipo" className="form-control" value={form.nacional ? '1' : '0'}
              onChange={e => setForm(f => ({...f, nacional: e.target.value === '1'}))}>
              <option value="1">Nacional</option>
              <option value="0">Local / Estadual</option>
            </select>
          </div>
          <button className="btn btn-primary" style={{marginBottom:'1px'}}
            onClick={criarFeriado} disabled={salvando}>
            {salvando ? 'Salvando...' : '+ Adicionar'}
          </button>
        </div>
      </div>

      {/* Filtro por ano */}
      <div style={{display:'flex',gap:'12px',alignItems:'center',marginBottom:'16px'}}>
        <label className="form-label" style={{margin:0}}>Ano:</label>
        <select aria-label="Ano" className="form-control" style={{width:'100px'}} value={ano}
          onChange={e => setAno(Number(e.target.value))}>
          {Array.from({length:10},(_,i) => new Date().getFullYear() - 2 + i).map(y => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
        <span style={{color:'#5b6472',fontSize:'13px'}}>{feriados.length} feriado(s) em {ano}</span>
      </div>

      {carregando ? <div className="loading">Carregando...</div> : (
        <div className="tabela-wrapper">
          <table className="tabela">
            <thead>
              <tr><th>Data</th><th>Descrição</th><th>Tipo</th><th>Ações</th></tr>
            </thead>
            <tbody>
              {feriados.map(f => (
                <tr key={f.id}>
                  <td>{formatarData(f.data)}</td>
                  <td>{f.descricao}</td>
                  <td>
                    <span className={`badge ${f.tipo === 'nacional' ? 'badge-azul' : 'badge-laranja'}`}>
                      {f.tipo === 'nacional' ? 'Nacional' : 'Local'}
                    </span>
                  </td>
                  <td>
                    <MenuAcoes itens={[
                      { label: 'Remover', icone: '🗑️', perigo: true,
                        onClick: () => excluirFeriado(f.id) },
                    ]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {feriados.length === 0 && <p className="lista-vazia">Nenhum feriado cadastrado para {ano}</p>}
        </div>
      )}
      {confirmar && <ModalConfirmar {...confirmar} onCancelar={() => setConfirmar(null)} />}
    </div>
  );
}

// ============================================================
// ABA: INTEGRAÇÕES
// ============================================================
// URL oficial da API de Intimações da AASP — usada apenas como valor PADRÃO do campo
// (a URL efetiva é sempre a que estiver salva na configuração; nada fica fixo no backend).
const URL_PADRAO_AASP = 'https://intimacaoapi.aasp.org.br/api/Associado/intimacao/json';
const URL_PADRAO_CNJ  = 'https://comunicaapi.pje.jus.br/api/v1/comunicacao';
// DataJud (API Pública do CNJ) — base e chave pública oficiais, usadas só como PADRÃO.
const URL_PADRAO_DATAJUD    = 'https://api-publica.datajud.cnj.jus.br';
const APIKEY_PADRAO_DATAJUD = 'cDZHYzlZa0JadVREZDJCendQbXY6SkJlTzNjLV9TRENyQk1RdnFKZGRQdw==';

// ============================================================
// ABA: ETIQUETAS DO ESCRITÓRIO — catálogo compartilhado (só admin edita).
// Reusa o mesmo editor de 5 cores/significados da 🎨 Aparência.
// ============================================================
function TabEtiquetasEscritorio() {
  const [modulo, setModulo]     = useState(MODULOS_ETIQUETA_ESCRITORIO[0]?.chave || 'processos');
  const [rows, setRows]         = useState(() => cincoLinhasEtiqueta());
  const [emUso, setEmUso]       = useState([]);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso]       = useState('');
  const [statusProc, setStatusProc] = useState([]); // status de processo (só p/ o módulo "processos")

  useEffect(() => {
    Promise.all([etiquetasAPI.catalogo(modulo), etiquetasAPI.emUsoEscritorio(modulo)])
      .then(([r, u]) => {
        setRows(cincoLinhasEtiqueta(r.data?.dados));
        setEmUso(u.data?.dados || []);
      })
      .catch(() => {});
  }, [modulo]);

  // Lista de status do processo — usada pelo campo "Status ao aplicar" (só módulo Processos).
  useEffect(() => {
    processosAPI.auxiliares()
      .then(r => setStatusProc(r.data?.dados?.status || []))
      .catch(() => {});
  }, []);

  const setRow = (i, campo, valor) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, [campo]: valor } : r)));

  async function salvar() {
    setSalvando(true); setAviso('');
    try {
      const { data } = await etiquetasAPI.salvarCatalogo(modulo, rows);
      if (data.ok) {
        const protegidos = data.dados?.protegidos || [];
        if (protegidos.length > 0) {
          // Recarrega o que realmente ficou salvo (cor/exclusão de slot em uso foi protegida).
          const r = await etiquetasAPI.catalogo(modulo);
          setRows(cincoLinhasEtiqueta(r.data?.dados));
          setAviso('Uma ou mais cores já estão em uso em registros existentes e por isso não podem mudar de cor nem ser removidas — só o nome. As demais alterações foram salvas normalmente.');
        } else {
          toast.success('Etiquetas do escritório salvas!');
        }
      } else {
        setAviso(data.mensagem || 'Não foi possível salvar as etiquetas.');
      }
    } catch (err) {
      setAviso(err.response?.data?.mensagem || 'Não foi possível salvar as etiquetas.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <>
    <div className="card">
      <h3 style={{ margin: '0 0 6px' }}>Etiquetas do escritório</h3>
      <p style={{ color: '#6b7280', fontSize: 13, margin: '0 0 14px' }}>
        Compartilhadas: <strong>todos os usuários veem</strong>. Defina até 5 cores e o significado de cada
        (ex.: "Arquivado", "Em recurso"). Cor sem significado fica desativada. Quem pode <em>aplicar</em> a
        etiqueta é definido na aba <strong>Permissões</strong>.
        {modulo === 'processos' && (
          <> Em <strong>Processos</strong>, você pode amarrar cada etiqueta a um <strong>status</strong>: ao
          aplicar a etiqueta num processo, o status dele passa a ser esse (é opcional — deixe
          "— não alterar o status —" para as etiquetas que não representam status). Trocar o vínculo aqui
          não mexe nos processos que já têm a etiqueta.</>
        )}
      </p>
      {aviso && (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c',
          padding: '8px 12px', borderRadius: 6, fontSize: 13, marginBottom: 12 }}>
          ⚠️ {aviso}
        </div>
      )}
      <div className="form-group" style={{ maxWidth: 280 }}>
        <label className="form-label">Módulo</label>
        <select aria-label="Módulo" className="form-control" value={modulo} onChange={e => setModulo(e.target.value)}>
          {MODULOS_ETIQUETA_ESCRITORIO.map(m => <option key={m.chave} value={m.chave}>{m.label}</option>)}
        </select>
      </div>
      <EditorEtiquetasCinco rows={rows} onChange={setRow} emUso={emUso}
        statusOpcoes={modulo === 'processos' ? statusProc : null} />
      <div style={{ marginTop: 16 }}>
        <button className="btn btn-primary" onClick={salvar} disabled={salvando}>
          {salvando ? 'Salvando...' : 'Salvar'}
        </button>
      </div>
    </div>
    {modulo === 'processos' && <EtiquetaAcordoConfig />}
    </>
  );
}

function TabIntegracoes() {
  const [integracoes, setIntegracoes] = useState({});
  const [carregando, setCarregando]   = useState(true);
  const [salvando, setSalvando]       = useState('');
  const [modalSenhaDps, setModalSenhaDps] = useState(false);
  // Guarda o número de DPS como veio do servidor, para saber se o usuário mudou o campo
  // (só então a troca exige confirmar a senha — ver salvarModulo).
  const nfseNumeroDpsOriginalRef = useRef(1);

  useEffect(() => {
    configuracaoAPI.buscarIntegracoes().then(r => {
      if (r.data.ok) {
        const dados = r.data.dados || {};
        nfseNumeroDpsOriginalRef.current = Number(dados.nfse?.proximoNumeroDps) || 1;
        // Se já existe config AASP mas sem URL (config antiga), pré-preenche com a URL padrão
        // para o usuário só conferir e salvar — sem quebrar a busca.
        if (dados.aasp && !dados.aasp.url) dados.aasp = { ...dados.aasp, url: URL_PADRAO_AASP };
        // CNJ: garante a URL padrão preenchida (a consulta é pública, sem chave).
        if (!dados.cnj) dados.cnj = { ativo: false, url: URL_PADRAO_CNJ, oabs: [] };
        else if (!dados.cnj.url) dados.cnj = { ...dados.cnj, url: URL_PADRAO_CNJ };
        // DataJud: garante URL e chave padrão preenchidas (editáveis; o CNJ pode trocar a chave).
        if (!dados.datajud) dados.datajud = { ativo: false, url: URL_PADRAO_DATAJUD, apikey: APIKEY_PADRAO_DATAJUD };
        else {
          if (!dados.datajud.url)    dados.datajud = { ...dados.datajud, url: URL_PADRAO_DATAJUD };
          if (!dados.datajud.apikey) dados.datajud = { ...dados.datajud, apikey: APIKEY_PADRAO_DATAJUD };
        }
        setIntegracoes(dados);
      }
    }).finally(() => setCarregando(false));
  }, []);

  function setModulo(modulo, k, v) {
    setIntegracoes(prev => ({
      ...prev,
      [modulo]: { ...(prev[modulo] || {}), [k]: v }
    }));
  }

  async function salvarModulo(modulo, senhaConfirmacao) {
    // CNJ (DJEN): nenhuma OAB pode ficar incompleta. Toda linha precisa de número E UF
    // (não pode linha vazia). Escritório sem nenhuma OAB (zero linhas) pode salvar.
    if (modulo === 'cnj') {
      const listaOabs = Array.isArray(integracoes.cnj?.oabs) ? integracoes.cnj.oabs : [];
      const temIncompleta = listaOabs.some(o => !String(o?.numero || '').trim() || !String(o?.uf || '').trim());
      if (temIncompleta) {
        return toast.error('Cada OAB monitorada precisa ter número e UF. Preencha ou remova as linhas incompletas.');
      }
    }
    // Nota Fiscal: mudar o próximo número de DPS exige confirmar a senha antes de salvar
    // (ação sensível — muda a numeração fiscal oficial enviada ao governo).
    if (modulo === 'nfse' && !senhaConfirmacao) {
      const numeroDigitado = Number(integracoes.nfse?.proximoNumeroDps);
      if (Number.isFinite(numeroDigitado) && numeroDigitado !== nfseNumeroDpsOriginalRef.current) {
        return setModalSenhaDps(true);
      }
    }
    setSalvando(modulo);
    try {
      // `chaveDefinida` é só um aviso pra tela (não é config de verdade) — não some se
      // for enviado, mas não faz sentido guardar no JSON de configuração.
      const { chaveDefinida, certificadoDefinido, certificadoValidade, ...payload } = integracoes[modulo] || {};
      if (senhaConfirmacao) payload.senhaConfirmacao = senhaConfirmacao;
      await configuracaoAPI.salvarIntegracao(modulo, payload);
      if (modulo === 'nfse') nfseNumeroDpsOriginalRef.current = Number(payload.proximoNumeroDps) || nfseNumeroDpsOriginalRef.current;
      toast.success(`Configurações de ${modulo} salvas!`);
    } catch (err) { toast.error(err.response?.data?.mensagem || 'Erro ao salvar'); }
    finally { setSalvando(''); }
  }

  if (carregando) return <div className="card"><div className="loading">Carregando...</div></div>;

  const aasp      = integracoes.aasp      || {};
  const cnj       = integracoes.cnj       || {};
  const datajud   = integracoes.datajud   || {};
  const email     = integracoes.email     || {};
  const comtele   = integracoes.comtele   || {};
  const ia        = integracoes.ia        || {};
  const nfse      = integracoes.nfse      || {};

  // Lista de OABs monitoradas no CNJ (cada item: { numero, uf }).
  const oabsCnj = Array.isArray(cnj.oabs) ? cnj.oabs : [];
  function setOabCnj(i, campo, valor) {
    setModulo('cnj', 'oabs', oabsCnj.map((o, idx) => idx === i ? { ...o, [campo]: valor } : o));
  }
  function addOabCnj()    { if (oabsCnj.length < 10) setModulo('cnj', 'oabs', [...oabsCnj, { numero: '', uf: '' }]); }
  function removeOabCnj(i) { setModulo('cnj', 'oabs', oabsCnj.filter((_, idx) => idx !== i)); }

  return (
    <div style={{display:'flex',flexDirection:'column',gap:'16px'}}>

      {/* AASP */}
      <div className="card">
        <div style={{display:'flex',alignItems:'center',gap:'12px',marginBottom:'16px'}}>
          <h3 style={{margin:0,fontSize:'15px',color:'#1e2a3a'}}>Publicações AASP</h3>
          <label style={{display:'flex',alignItems:'center',gap:'6px',cursor:'pointer',marginLeft:'auto'}}>
            <input type="checkbox" checked={!!aasp.ativo}
              onChange={e => setModulo('aasp','ativo', e.target.checked)} />
            <span style={{fontSize:'13px'}}>Integração ativa</span>
          </label>
        </div>
        {aasp.ativo && (
          <>
            <div className="form-group">
              <label className="form-label">URL da API AASP</label>
              <input aria-label="URL da API AASP" className="form-control" value={aasp.url||''}
                onChange={e => setModulo('aasp','url', e.target.value)}
                placeholder={URL_PADRAO_AASP} />
              <small style={{ color: '#5b6472' }}>
                Endereço da API de Intimações da AASP. Já vem preenchido com o padrão oficial —
                só altere se a AASP informar uma URL diferente.
              </small>
            </div>
            <div className="form-group">
              <label className="form-label">Chave de acesso AASP</label>
              <input aria-label="Chave de acesso AASP" className="form-control" value={aasp.chave||''}
                onChange={e => setModulo('aasp','chave', e.target.value)}
                placeholder="Chave única fornecida pela AASP" />
              <small style={{ color: '#5b6472' }}>
                A chave é fornecida pela AASP (API de Intimações). As OABs monitoradas já estão vinculadas
                a essa chave na própria AASP — não precisa cadastrá-las aqui.
              </small>
            </div>
          </>
        )}
        <button className="btn btn-primary" onClick={() => salvarModulo('aasp')}
          disabled={salvando === 'aasp'}>
          {salvando === 'aasp' ? 'Salvando...' : 'Salvar configurações AASP'}
        </button>
      </div>

      {/* SMS (Comtele) — envio de SMS para o celular das pessoas */}
      <div className="card">
        <div style={{display:'flex',alignItems:'center',gap:'12px',marginBottom:'16px'}}>
          <h3 style={{margin:0,fontSize:'15px',color:'#1e2a3a'}}>SMS (Comtele)</h3>
          <label style={{display:'flex',alignItems:'center',gap:'6px',cursor:'pointer',marginLeft:'auto'}}>
            <input type="checkbox" checked={!!comtele.ativo}
              onChange={e => setModulo('comtele','ativo', e.target.checked)} />
            <span style={{fontSize:'13px'}}>Integração ativa</span>
          </label>
        </div>
        {comtele.ativo && (
          <>
            <div className="form-group">
              <label className="form-label">Chave de API (x-api-key) da Comtele</label>
              <input aria-label="Chave de API (x-api-key) da Comtele" className="form-control" value={comtele.api_key||''}
                onChange={e => setModulo('comtele','api_key', e.target.value)}
                placeholder="Chave em Configurações → Chaves de API (painel Comtele)" />
              <small style={{ color: '#5b6472' }}>
                A chave fica no painel da Comtele em <strong>Configurações → Chaves de API</strong>. Cada
                escritório usa a própria conta/crédito da Comtele; o custo do SMS é da conta cadastrada aqui.
              </small>
            </div>
            <div className="form-group">
              <label className="form-label">Rota de envio (route)</label>
              <input aria-label="Rota de envio (route)" className="form-control" value={comtele.route||''}
                onChange={e => setModulo('comtele','route', e.target.value)}
                placeholder="ID da rota de envio da sua conta Comtele" />
              <small style={{ color: '#5b6472' }}>
                A API de envio da Comtele exige a <strong>rota (route)</strong> da sua conta
                (ex.: <strong>16</strong> para marketing ou <strong>17</strong> para prioritário/avisos).
                Pegue esse valor no painel da Comtele — sem ele o envio é recusado.
              </small>
            </div>
          </>
        )}
        <button className="btn btn-primary" onClick={() => salvarModulo('comtele')}
          disabled={salvando === 'comtele'}>
          {salvando === 'comtele' ? 'Salvando...' : 'Salvar configurações SMS'}
        </button>
      </div>

      {/* Sugestões por IA — apoio opcional ao parser de regras das Publicações */}
      <div className="card">
        <div style={{display:'flex',alignItems:'center',gap:'12px',marginBottom:'16px'}}>
          <h3 style={{margin:0,fontSize:'15px',color:'#1e2a3a'}}>Sugestões por IA</h3>
          <label style={{display:'flex',alignItems:'center',gap:'6px',cursor:'pointer',marginLeft:'auto'}}>
            <input type="checkbox" checked={!!ia.ativo}
              onChange={e => setModulo('ia','ativo', e.target.checked)} />
            <span style={{fontSize:'13px'}}>Integração ativa</span>
          </label>
        </div>
        <div className="form-group">
          <label className="form-label">Provedor</label>
          <select aria-label="Provedor" className="form-control" value={ia.provedor || 'nenhum'}
            onChange={e => setModulo('ia','provedor', e.target.value)}>
            <option value="nenhum">Nenhuma — usar só as regras internas</option>
            <option value="claude">Claude (Anthropic)</option>
            <option value="openai">GPT (OpenAI)</option>
            <option value="mock">Simulação — teste, sem custo, sem chamada externa</option>
          </select>
          <small style={{ color: '#5b6472' }}>
            Um provedor por vez (ou nenhum). A IA é usada <strong>só como apoio</strong>: as regras
            internas rodam primeiro; a IA só é consultada quando elas não encontram nada.
          </small>
        </div>
        {ia.ativo && ia.provedor && ia.provedor !== 'nenhum' && ia.provedor !== 'mock' && (
          <>
            <div className="form-group">
              <label className="form-label">Chave de API</label>
              <input aria-label="Chave de API" className="form-control" type="password" autoComplete="new-password"
                value={ia.chave || ''}
                onChange={e => setModulo('ia','chave', e.target.value)}
                placeholder={ia.chaveDefinida
                  ? '•••••••• (chave já cadastrada — deixe em branco para manter)'
                  : (ia.provedor === 'claude' ? 'sk-ant-...' : 'sk-...')} />
              <small style={{ color: '#5b6472' }}>
                O <strong>texto da publicação</strong> é enviado ao provedor escolhido para análise.
                A chave é da conta do próprio escritório — o consumo é <strong>pré-pago</strong>, cobrado
                diretamente pelo provedor (Anthropic ou OpenAI). Por segurança, a chave salva não é
                mostrada de novo aqui — deixe o campo em branco para mantê-la, ou digite uma nova para trocar.
              </small>
            </div>
            <div className="form-group">
              <label className="form-label">Modelo (opcional)</label>
              <input aria-label="Modelo (opcional)" className="form-control" value={ia.modelo || ''}
                onChange={e => setModulo('ia','modelo', e.target.value)}
                placeholder={ia.provedor === 'claude' ? 'claude-sonnet-5' : 'gpt-4o-mini'} />
              <small style={{ color: '#5b6472' }}>Em branco = usa o modelo padrão do provedor.</small>
            </div>
          </>
        )}
        <button className="btn btn-primary" onClick={() => salvarModulo('ia')}
          disabled={salvando === 'ia'}>
          {salvando === 'ia' ? 'Salvando...' : 'Salvar configurações IA'}
        </button>
      </div>

      {/* CNJ / DJEN (Diário de Justiça Eletrônico Nacional) */}
      <div className="card">
        <div style={{display:'flex',alignItems:'center',gap:'12px',marginBottom:'16px'}}>
          <h3 style={{margin:0,fontSize:'15px',color:'#1e2a3a'}}>Publicações CNJ (DJEN)</h3>
          <label style={{display:'flex',alignItems:'center',gap:'6px',cursor:'pointer',marginLeft:'auto'}}>
            <input type="checkbox" checked={!!cnj.ativo}
              onChange={e => setModulo('cnj','ativo', e.target.checked)} />
            <span style={{fontSize:'13px'}}>Integração ativa</span>
          </label>
        </div>
        {cnj.ativo && (
          <>
            <div className="form-group">
              <label className="form-label">URL da API do CNJ</label>
              <input aria-label="URL da API do CNJ" className="form-control" value={cnj.url||''}
                onChange={e => setModulo('cnj','url', e.target.value)}
                placeholder={URL_PADRAO_CNJ} />
              <small style={{ color: '#5b6472' }}>
                Endereço da ComunicaAPI (DJEN). Já vem preenchido com o padrão oficial —
                a consulta é pública e gratuita, sem chave. Só altere se o CNJ informar outra URL.
              </small>
            </div>
            <div className="form-group">
              <label className="form-label">OABs monitoradas</label>
              <small style={{ color: '#5b6472', display: 'block', marginBottom: '8px' }}>
                Cadastre as OABs do escritório (número e UF). As publicações do DJEN são buscadas por essas OABs.
              </small>
              {oabsCnj.map((o, i) => (
                <div key={i} style={{ display: 'flex', gap: '8px', marginBottom: '8px', alignItems: 'center' }}>
                  <input className="form-control" style={{ maxWidth: '160px' }}
                    value={o.numero || ''} placeholder="Número (ex.: 150000)"
                    onChange={e => setOabCnj(i, 'numero', e.target.value.replace(/\D/g, ''))} />
                  <select className="form-control" style={{ maxWidth: '90px' }}
                    value={o.uf || ''} onChange={e => setOabCnj(i, 'uf', e.target.value)}>
                    <option value="">UF</option>
                    {UFS.map(uf => <option key={uf.sigla} value={uf.sigla}>{uf.sigla}</option>)}
                  </select>
                  <button type="button" className="btn btn-outline" title="Remover"
                    onClick={() => removeOabCnj(i)}>✕</button>
                </div>
              ))}
              <button type="button" className="btn btn-outline" onClick={addOabCnj}
                disabled={oabsCnj.length >= 10}>+ Adicionar OAB</button>
              {oabsCnj.length >= 10 && (
                <small style={{ color: '#5b6472', display: 'block', marginTop: '6px' }}>
                  Máximo de 10 OABs por escritório.
                </small>
              )}
            </div>
          </>
        )}
        <button className="btn btn-primary" onClick={() => salvarModulo('cnj')}
          disabled={salvando === 'cnj'}>
          {salvando === 'cnj' ? 'Salvando...' : 'Salvar configurações CNJ'}
        </button>
      </div>

      {/* DataJud (Andamentos automáticos — API Pública do CNJ) */}
      <div className="card">
        <div style={{display:'flex',alignItems:'center',gap:'12px',marginBottom:'16px'}}>
          <h3 style={{margin:0,fontSize:'15px',color:'#1e2a3a'}}>Andamentos automáticos (DataJud)</h3>
          <label style={{display:'flex',alignItems:'center',gap:'6px',cursor:'pointer',marginLeft:'auto'}}>
            <input type="checkbox" checked={!!datajud.ativo}
              onChange={e => setModulo('datajud','ativo', e.target.checked)} />
            <span style={{fontSize:'13px'}}>Integração ativa</span>
          </label>
        </div>
        {datajud.ativo && (
          <>
            <div className="form-group">
              <label className="form-label">URL da API do DataJud</label>
              <input aria-label="URL da API do DataJud" className="form-control" value={datajud.url||''}
                onChange={e => setModulo('datajud','url', e.target.value)}
                placeholder={URL_PADRAO_DATAJUD} />
              <small style={{ color: '#5b6472' }}>
                Endereço-base da API Pública do DataJud. Já vem com o padrão oficial —
                o índice do tribunal é descoberto pelo próprio número do processo.
              </small>
            </div>
            <div className="form-group">
              <label className="form-label">Chave pública (APIKey)</label>
              <input aria-label="Chave pública (APIKey)" className="form-control" value={datajud.apikey||''}
                onChange={e => setModulo('datajud','apikey', e.target.value)}
                placeholder={APIKEY_PADRAO_DATAJUD} />
              <small style={{ color: '#5b6472' }}>
                Chave pública fornecida pelo CNJ (a mesma para todos). Já vem preenchida —
                só troque se o CNJ divulgar uma chave nova.
              </small>
            </div>
            <div style={{ background:'#eef2ff', border:'1px solid #c7d2fe', color:'#3730a3',
              padding:'8px 12px', borderRadius:'6px', fontSize:'13px' }}>
              Com a integração ativa, o sistema consulta o CNJ <b>toda noite</b> e guarda os andamentos
              dos <b>últimos 6 meses</b> (em Andamentos, o botão "Atualizar DataJud" consulta na hora um
              processo). Os andamentos vindos do DataJud entram como <b>somente leitura</b>; os manuais
              continuam normais.
            </div>
          </>
        )}
        <button className="btn btn-primary" onClick={() => salvarModulo('datajud')}
          disabled={salvando === 'datajud'} style={{ marginTop: '16px' }}>
          {salvando === 'datajud' ? 'Salvando...' : 'Salvar configurações DataJud'}
        </button>
      </div>

      {/* Aviso diário de andamentos (DataJud): quem recebe o resumo da manhã */}
      <AvisoAndamentosConfig datajudAtivo={!!datajud.ativo} />

      {/* E-mail */}
      <div className="card">
        <div style={{display:'flex',alignItems:'center',gap:'12px',marginBottom:'16px'}}>
          <h3 style={{margin:0,fontSize:'15px',color:'#1e2a3a'}}>E-mail (SMTP / Office 365)</h3>
          <label style={{display:'flex',alignItems:'center',gap:'6px',cursor:'pointer',marginLeft:'auto'}}>
            <input type="checkbox" checked={!!email.ativo}
              onChange={e => setModulo('email','ativo', e.target.checked)} />
            <span style={{fontSize:'13px'}}>Integração ativa</span>
          </label>
        </div>
        {email.ativo && (
          <>
            <div className="form-group">
              <label className="form-label">Tipo</label>
              <select aria-label="Tipo" className="form-control" style={{maxWidth:'200px'}} value={email.tipo||'smtp'}
                onChange={e => setModulo('email','tipo', e.target.value)}>
                <option value="smtp">SMTP genérico</option>
                <option value="office365">Office 365</option>
                <option value="gmail">Gmail (OAuth)</option>
              </select>
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">Servidor SMTP / Host</label>
                <input aria-label="Servidor SMTP / Host" className="form-control" value={email.host||''}
                  onChange={e => setModulo('email','host', e.target.value)}
                  placeholder="smtp.seudominio.com.br" />
              </div>
              <div className="form-group">
                <label className="form-label">Porta</label>
                <input aria-label="Porta" type="number" className="form-control" value={email.porta||''}
                  onChange={e => setModulo('email','porta', e.target.value)}
                  placeholder="587" />
              </div>
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">Usuário / E-mail remetente</label>
                <input aria-label="Usuário / E-mail remetente" className="form-control" value={email.usuario||''}
                  onChange={e => setModulo('email','usuario', e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">Senha</label>
                <input aria-label="Senha" type="password" className="form-control" value={email.senha||''}
                  onChange={e => setModulo('email','senha', e.target.value)} />
              </div>
            </div>
          </>
        )}
        <button className="btn btn-primary" onClick={() => salvarModulo('email')}
          disabled={salvando === 'email'}>
          {salvando === 'email' ? 'Salvando...' : 'Salvar configurações de E-mail'}
        </button>
      </div>

      {/* Nota Fiscal (NFS-e) — emissão a partir do Financeiro. Nasce desligada: enquanto não
          for ativada aqui (com os dados obrigatórios), não aparece em nenhuma tela. */}
      <div className="card">
        <div style={{display:'flex',alignItems:'center',gap:'12px',marginBottom:'16px'}}>
          <h3 style={{margin:0,fontSize:'15px',color:'#1e2a3a'}}>Nota Fiscal (NFS-e)</h3>
          <label style={{display:'flex',alignItems:'center',gap:'6px',cursor:'pointer',marginLeft:'auto'}}>
            <input type="checkbox" checked={!!nfse.ativo}
              onChange={e => setModulo('nfse','ativo', e.target.checked)} />
            <span style={{fontSize:'13px'}}>Ativada</span>
          </label>
        </div>
        <div className="form-group">
          <label className="form-label">Ambiente</label>
          <select aria-label="Ambiente" className="form-control" value={nfse.ambiente || 'homologacao'}
            onChange={e => setModulo('nfse','ambiente', e.target.value)}>
            <option value="homologacao">Teste (Homologação) — nenhuma nota tem validade fiscal</option>
            <option value="producao">Real (Produção)</option>
          </select>
          <small style={{ color: '#5b6472' }}>
            Fique em Homologação até confirmar que tudo está certo. Só um administrador pode trocar.
          </small>
        </div>
        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">CNPJ do escritório</label>
            <input aria-label="CNPJ do escritório" className="form-control" value={nfse.cnpj || ''}
              onChange={e => setModulo('nfse','cnpj', e.target.value.replace(/\D/g, ''))} placeholder="Só números" />
          </div>
          <div className="form-group">
            <label className="form-label">Inscrição municipal</label>
            <input aria-label="Inscrição municipal" className="form-control" value={nfse.inscricaoMunicipal || ''}
              onChange={e => setModulo('nfse','inscricaoMunicipal', e.target.value)} />
          </div>
        </div>
        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">Código do município (IBGE)</label>
            <input aria-label="Código do município" className="form-control" value={nfse.codigoMunicipio || ''}
              onChange={e => setModulo('nfse','codigoMunicipio', e.target.value.replace(/\D/g, ''))} placeholder="Ex.: 3550308" />
          </div>
          <div className="form-group">
            <label className="form-label">Regime tributário</label>
            <input aria-label="Regime tributário" className="form-control" value={nfse.regimeTributario || ''}
              onChange={e => setModulo('nfse','regimeTributario', e.target.value)} placeholder="Ex.: Simples Nacional" />
          </div>
        </div>
        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">Código de Tributação Nacional</label>
            <input aria-label="Código de Tributação Nacional" className="form-control" value={nfse.codigoTributacaoNacional || ''}
              onChange={e => setModulo('nfse','codigoTributacaoNacional', e.target.value)} placeholder="Ex.: 1714001" />
          </div>
          <div className="form-group">
            <label className="form-label">Código Complementar Municipal</label>
            <input aria-label="Código Complementar Municipal" className="form-control" value={nfse.codigoTributacaoMunicipal || ''}
              onChange={e => setModulo('nfse','codigoTributacaoMunicipal', e.target.value)} />
          </div>
        </div>
        <div className="form-group">
          <label className="form-label">Item da NBS (opcional)</label>
          <input aria-label="Item da NBS" className="form-control" value={nfse.itemNbs || ''}
            onChange={e => setModulo('nfse','itemNbs', e.target.value)} />
        </div>

        <h4 style={{fontSize:'13px',color:'#1e2a3a',marginTop:'20px'}}>Alíquota do Simples Nacional</h4>
        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">Modo</label>
            <select aria-label="Modo da alíquota do Simples Nacional" className="form-control" value={nfse.aliquotaSimplesModo || 'fixa'}
              onChange={e => setModulo('nfse','aliquotaSimplesModo', e.target.value)}>
              <option value="fixa">Fixo (usa sempre o valor abaixo)</option>
              <option value="perguntar">Perguntar na hora de emitir</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">{nfse.aliquotaSimplesModo === 'perguntar' ? 'Valor sugerido (%)' : 'Valor (%)'}</label>
            <input aria-label="Alíquota do Simples Nacional" className="form-control" value={nfse.aliquotaSimplesValor ?? ''}
              onChange={e => setModulo('nfse','aliquotaSimplesValor', e.target.value)} placeholder="Ex.: 8,79" />
          </div>
        </div>

        <h4 style={{fontSize:'13px',color:'#1e2a3a',marginTop:'20px'}}>Retenção de ISS pelo tomador</h4>
        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">Modo</label>
            <select aria-label="Modo da retenção de ISS" className="form-control" value={nfse.retencaoIssModo || 'fixa'}
              onChange={e => setModulo('nfse','retencaoIssModo', e.target.value)}>
              <option value="fixa">Fixo (usa sempre a opção abaixo)</option>
              <option value="perguntar">Perguntar na hora de emitir</option>
            </select>
          </div>
          <label style={{display:'flex',alignItems:'center',gap:'6px',marginTop:'28px'}}>
            <input type="checkbox" checked={!!nfse.retencaoIssFixo}
              onChange={e => setModulo('nfse','retencaoIssFixo', e.target.checked)} />
            <span style={{fontSize:'13px'}}>Houve retenção (quando o modo é "Fixo")</span>
          </label>
        </div>

        <h4 style={{fontSize:'13px',color:'#1e2a3a',marginTop:'20px'}}>Certificado digital (.pfx)</h4>
        <div className="form-group">
          <label className="form-label">Arquivo do certificado</label>
          <input aria-label="Arquivo do certificado" type="file" accept=".pfx,.p12" className="form-control"
            onChange={e => {
              const arquivo = e.target.files?.[0];
              if (!arquivo) return;
              const leitor = new FileReader();
              leitor.onload = () => {
                const base64 = String(leitor.result || '').split(',')[1] || '';
                setModulo('nfse', 'certificadoBase64', base64);
              };
              leitor.readAsDataURL(arquivo);
            }} />
          <small style={{ color: '#5b6472' }}>
            {nfse.certificadoDefinido
              ? `Já existe um certificado salvo${nfse.certificadoValidade ? `, válido até ${formatarData(nfse.certificadoValidade)}` : ''}. Escolha um arquivo só para trocar.`
              : 'Nenhum certificado salvo ainda.'}
          </small>
        </div>
        <div className="form-group">
          <label className="form-label">Senha do certificado</label>
          <input aria-label="Senha do certificado" type="password" autoComplete="new-password" className="form-control"
            value={nfse.certificadoSenha || ''} onChange={e => setModulo('nfse','certificadoSenha', e.target.value)}
            placeholder={nfse.certificadoDefinido ? '•••••••• (deixe em branco para manter)' : ''} />
          <small style={{ color: '#5b6472' }}>
            Para trocar o certificado, escolha o arquivo E digite a senha dele — os dois juntos.
          </small>
        </div>
        <div className="form-group">
          <label className="form-label">Avisar o vencimento do certificado com quantos dias de antecedência</label>
          <input aria-label="Dias de aviso do vencimento do certificado" type="number" min="1" className="form-control"
            style={{ maxWidth: '140px' }} value={nfse.diasAlertaCertificado ?? 30}
            onChange={e => setModulo('nfse','diasAlertaCertificado', e.target.value)} />
        </div>

        <h4 style={{fontSize:'13px',color:'#1e2a3a',marginTop:'20px'}}>Numeração da DPS</h4>
        <div className="form-group">
          <label className="form-label">Próximo número de DPS a ser enviado</label>
          <input aria-label="Próximo número de DPS" type="text" inputMode="numeric" className="form-control"
            style={{ maxWidth: '200px' }} value={nfse.proximoNumeroDps ?? ''}
            onChange={e => setModulo('nfse','proximoNumeroDps', e.target.value.replace(/\D/g, ''))} />
          <small style={{ color: '#5b6472' }}>
            A próxima nota fiscal vai usar exatamente este número. Mudar aqui pede sua senha,
            porque muda a numeração fiscal oficial enviada ao governo — número da NFS-e em si
            continua sendo decidido pela prefeitura, só o da DPS é controlado por aqui.
          </small>
        </div>

        <button className="btn btn-primary" onClick={() => salvarModulo('nfse')}
          disabled={salvando === 'nfse'}>
          {salvando === 'nfse' ? 'Salvando...' : 'Salvar configurações de Nota Fiscal'}
        </button>
      </div>

      {modalSenhaDps && (
        <ModalConfirmarSenha
          titulo="Confirmar troca do número da DPS"
          mensagem="Você está mudando o próximo número de DPS a ser enviado ao governo. Confirme sua senha para continuar."
          textoBotao="Confirmar e salvar"
          onCancelar={() => setModalSenhaDps(false)}
          onConfirmar={async (senha) => { setModalSenhaDps(false); await salvarModulo('nfse', senha); }}
        />
      )}
    </div>
  );
}
