import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-toastify', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const meuHistorico = vi.fn();
vi.mock('../services/api', () => ({ configuracaoAPI: { meuHistorico: (...args) => meuHistorico(...args) } }));

import ModalMeuHistorico from './ModalMeuHistorico';

function renderModal(onFechar = () => {}) {
  return render(<MemoryRouter><ModalMeuHistorico onFechar={onFechar} /></MemoryRouter>);
}

describe('ModalMeuHistorico — qualquer usuário vê o próprio histórico, travado nos últimos 10 dias', () => {
  it('mostra o aviso do período e os registros devolvidos pelo servidor, sem campo de filtro de data', async () => {
    meuHistorico.mockResolvedValue({ data: { ok: true, dados: {
      dias: 10,
      registros: [{ id: 1, tabela: 'tarefas', acao: 'criar', registro_id: 5, descricao: 'Minha tarefa', pasta_num: null, pasta_id: null, criado_em: '2026-12-20 10:00:00' }],
    } } });

    renderModal();

    await waitFor(() => expect(screen.getByText(/Minha tarefa/)).toBeTruthy());
    expect(screen.getByText(/últimos 10 dias/)).toBeTruthy();
    expect(screen.getByText('Criou')).toBeTruthy();
    // Diferente do histórico do administrador, aqui não existe filtro de data (período é travado no servidor).
    expect(screen.queryByLabelText('De')).toBeNull();
    expect(screen.queryByLabelText('Até')).toBeNull();
    expect(meuHistorico).toHaveBeenCalledTimes(1);
  });

  it('sem registros no período mostra a mensagem de lista vazia', async () => {
    meuHistorico.mockResolvedValue({ data: { ok: true, dados: { dias: 10, registros: [] } } });
    renderModal();
    await waitFor(() => expect(screen.getByText('Nenhum registro encontrado para o período')).toBeTruthy());
  });

  it('referência de pasta (e do processo dela) vira link pra tela da pasta, nunca texto solto', async () => {
    meuHistorico.mockResolvedValue({ data: { ok: true, dados: {
      dias: 10,
      registros: [{ id: 2, tabela: 'prazos_processo', acao: 'editar', registro_id: 9, descricao: 'Prazo: Apresentar quesitos', pasta_num: 6328, pasta_id: 42, criado_em: '2026-12-22 09:02:00' }],
    } } });

    renderModal();

    const link = await screen.findByRole('link', { name: /Pasta: 6328/ });
    expect(link.getAttribute('href')).toBe('/processos/pasta/42');
    expect(screen.getByText(/Apresentar quesitos/)).toBeTruthy();
  });

  it('clicar no link da pasta também fecha a janela do histórico (senão fica sobrando por cima)', async () => {
    meuHistorico.mockResolvedValue({ data: { ok: true, dados: {
      dias: 10,
      registros: [{ id: 2, tabela: 'prazos_processo', acao: 'editar', registro_id: 9, descricao: 'Prazo', pasta_num: 6328, pasta_id: 42, criado_em: '2026-12-22 09:02:00' }],
    } } });
    const aoFechar = vi.fn();
    renderModal(aoFechar);

    const link = await screen.findByRole('link', { name: /Pasta: 6328/ });
    await userEvent.click(link);
    expect(aoFechar).toHaveBeenCalledTimes(1);
  });
});
