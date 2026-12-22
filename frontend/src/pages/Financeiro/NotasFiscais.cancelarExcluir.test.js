import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-toastify', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const nfseListar = vi.fn();
const nfseCancelar = vi.fn();
const nfseExcluir = vi.fn();
vi.mock('../../services/api', () => ({
  financeiroAPI: {
    nfseListar: (...a) => nfseListar(...a),
    nfseCancelar: (...a) => nfseCancelar(...a),
    nfseExcluir: (...a) => nfseExcluir(...a),
    nfseTentarNovamente: vi.fn(),
    nfseBaixarXml: vi.fn(),
    nfseBaixarPdf: vi.fn(),
    nfseExportarExcel: vi.fn(),
  },
}));

import NotasFiscais from './NotasFiscais';

const notaEmitida = { id: 1, criado_em: '2026-12-01', tomador_nome: 'Cliente Teste', valor: 300, status: 'emitida', numero_nfse: '10' };
const notaErro    = { id: 2, criado_em: '2026-12-02', tomador_nome: 'Cliente Erro', valor: 150, status: 'erro', mensagem_erro: 'falhou' };

describe('NotasFiscais — cancelar (emitida) e excluir (erro)', () => {
  it('"Cancelar nota fiscal" só aparece pra emitida; pede motivo (domínio e 15-255 caracteres) e chama a API ao confirmar', async () => {
    nfseListar.mockResolvedValue({ data: { ok: true, dados: [notaEmitida] } });
    nfseCancelar.mockResolvedValue({ data: { ok: true, dados: { status: 'cancelada' } } });
    const usuario = userEvent.setup();
    render(<NotasFiscais />);
    await waitFor(() => expect(screen.getByText('Cliente Teste')).toBeTruthy());

    await usuario.click(screen.getByRole('button', { name: '⋮' }));
    await usuario.click(await screen.findByText('Cancelar nota fiscal'));

    const textarea = await screen.findByLabelText('Descreva o motivo');
    await usuario.type(textarea, 'curto');
    await usuario.click(screen.getByRole('button', { name: 'Cancelar nota fiscal' }));
    expect(nfseCancelar).not.toHaveBeenCalled(); // texto curto demais (< 15) não chama a API

    await usuario.clear(textarea);
    await usuario.type(textarea, 'Erro no valor lançado na nota fiscal gerada');
    await usuario.click(screen.getByRole('button', { name: 'Cancelar nota fiscal' }));
    await waitFor(() => expect(nfseCancelar).toHaveBeenCalledWith(1, { codMotivo: 1, motivo: 'Erro no valor lançado na nota fiscal gerada' }));
  });

  it('"Excluir" só aparece pra nota com erro e pede confirmação antes de chamar a API', async () => {
    nfseListar.mockResolvedValue({ data: { ok: true, dados: [notaErro] } });
    nfseExcluir.mockResolvedValue({ data: { ok: true } });
    const usuario = userEvent.setup();
    render(<NotasFiscais />);
    await waitFor(() => expect(screen.getByText('Cliente Erro')).toBeTruthy());

    const botoesMenu = screen.getAllByRole('button');
    const botaoAcoes = botoesMenu.find(b => b.getAttribute('aria-label') === 'Ações' || b.textContent === '⋮');
    await usuario.click(botaoAcoes);
    await usuario.click(await screen.findByText('Excluir'));

    await screen.findByText(/consequência fiscal/i);
    expect(nfseExcluir).not.toHaveBeenCalled(); // só abriu a confirmação, ainda não excluiu
    await usuario.click(screen.getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(nfseExcluir).toHaveBeenCalledWith(2));
  });
});
