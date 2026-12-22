import React, { useState } from 'react';
import { toast } from 'react-toastify';
import { pessoasAPI } from '../../services/api';

// Aba "Aniversariantes" de Pessoas: o usuário escolhe um período (passado ou futuro) e vê quais
// clientes (pessoa física) fazem aniversário ali, com o dia da semana e se caiu num fim de
// semana ou feriado — com opção de mostrar só esses.
export default function AniversariantesPeriodo() {
  const [dataDe, setDataDe] = useState('');
  const [dataAte, setDataAte] = useState('');
  const [apenasForaExpediente, setApenasForaExpediente] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [buscou, setBuscou] = useState(false);
  const [registros, setRegistros] = useState([]);

  async function buscar() {
    if (!dataDe || !dataAte) { toast.warn('Informe as duas datas do período'); return; }
    if (dataAte < dataDe) { toast.warn('A data de fim não pode ser antes da data de início'); return; }
    setCarregando(true);
    try {
      const r = await pessoasAPI.aniversariantesPeriodo({
        data_de: dataDe,
        data_ate: dataAte,
        apenas_fora_expediente: apenasForaExpediente ? '1' : '0',
      });
      if (r.data.ok) {
        setRegistros(r.data.dados.registros);
        setBuscou(true);
      } else {
        toast.error(r.data.mensagem || 'Erro ao buscar aniversariantes');
      }
    } catch (e) {
      toast.error(e?.response?.data?.mensagem || 'Erro ao buscar aniversariantes');
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="card">
      <p style={{ color: '#5b6472', fontSize: '13px', marginTop: 0 }}>
        Escolha um período (pode ser passado ou futuro) para ver quais clientes fazem aniversário
        nele, em qual dia da semana, e se a data caiu num fim de semana ou feriado.
      </p>

      <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: '16px' }}>
        <div>
          <label style={{ display: 'block', fontSize: '13px', marginBottom: '4px' }}>De</label>
          <input type="date" className="form-control" value={dataDe} onChange={e => setDataDe(e.target.value)} />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '13px', marginBottom: '4px' }}>Até</label>
          <input type="date" className="form-control" value={dataAte} onChange={e => setDataAte(e.target.value)} />
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px' }}>
          <input type="checkbox" checked={apenasForaExpediente} onChange={e => setApenasForaExpediente(e.target.checked)} />
          Mostrar só os que caíram em fim de semana ou feriado
        </label>
        <button className="btn btn-primary" onClick={buscar} disabled={carregando}>
          {carregando ? 'Buscando...' : 'Buscar'}
        </button>
      </div>

      {buscou && (
        registros.length === 0 ? (
          <p className="lista-vazia">Nenhum aniversariante encontrado nesse período</p>
        ) : (
          <div className="tabela-wrapper" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
            <table className="tabela">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Data</th>
                  <th>Dia da semana</th>
                  <th>Idade</th>
                  <th>Fora do expediente?</th>
                  <th>Telefone</th>
                  <th>E-mail</th>
                </tr>
              </thead>
              <tbody>
                {registros.map((r, i) => (
                  <tr key={`${r.id}-${r.data}-${i}`}>
                    <td>{r.nome}</td>
                    <td>{r.dia}</td>
                    <td style={{ textTransform: 'capitalize' }}>{r.dia_semana}</td>
                    <td>{r.idade}</td>
                    <td>{r.fora_do_expediente ? `Sim — ${r.motivo}` : 'Não'}</td>
                    <td>{r.telefone || '—'}</td>
                    <td>{r.email || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </div>
  );
}
