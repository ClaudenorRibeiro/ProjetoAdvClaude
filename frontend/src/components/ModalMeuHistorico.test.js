import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-toastify', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const meuHistorico = vi.fn();
vi.mock('../services/api', () => ({ configuracaoAPI: { meuHistorico: (...args) => meuHistorico(...args) } }));

import ModalMeuHistorico from './ModalMeuHistorico';

describe('ModalMeuHistorico — qualquer usuário vê o próprio histórico, travado nos últimos 10 dias', () => {
  it('mostra o aviso do período e os registros devolvidos pelo servidor, sem campo de filtro de data', async () => {
    meuHistorico.mockResolvedValue({ data: { ok: true, dados: {
      dias: 10,
      registros: [{ id: 1, tabela: 'tarefas', acao: 'criar', registro_id: 5, descricao: 'Minha tarefa', pasta_num: null, criado_em: '2026-12-20 10:00:00' }],
    } } });

    render(<ModalMeuHistorico onFechar={() => {}} />);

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
    render(<ModalMeuHistorico onFechar={() => {}} />);
    await waitFor(() => expect(screen.getByText('Nenhum registro encontrado para o período')).toBeTruthy());
  });
});
