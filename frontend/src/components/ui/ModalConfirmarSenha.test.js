import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const avisos = vi.hoisted(() => ({ erro: vi.fn() }));
vi.mock('react-toastify', () => ({ toast: { error: avisos.erro, success: vi.fn() } }));

const verificarSenha = vi.hoisted(() => vi.fn());
vi.mock('../../services/api', () => ({ authAPI: { verificarSenha } }));

import ModalConfirmarSenha from './ModalConfirmarSenha';

describe('ModalConfirmarSenha', () => {
  beforeEach(() => { avisos.erro.mockReset(); verificarSenha.mockReset(); });

  it('sem digitar senha, não confirma com o servidor nem chama onConfirmar', async () => {
    const onConfirmar = vi.fn();
    render(<ModalConfirmarSenha titulo="Confirmar troca" mensagem="Confirme sua senha."
      textoBotao="Confirmar e salvar" onCancelar={vi.fn()} onConfirmar={onConfirmar} />);
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar e salvar' }));
    expect(verificarSenha).not.toHaveBeenCalled();
    expect(onConfirmar).not.toHaveBeenCalled();
    expect(avisos.erro).toHaveBeenCalledWith('Digite sua senha para confirmar');
  });

  it('senha errada: mostra o motivo do servidor e não chama onConfirmar', async () => {
    verificarSenha.mockRejectedValue({ response: { data: { mensagem: 'Senha incorreta' } } });
    const onConfirmar = vi.fn();
    render(<ModalConfirmarSenha titulo="Confirmar troca" mensagem="Confirme sua senha."
      textoBotao="Confirmar e salvar" onCancelar={vi.fn()} onConfirmar={onConfirmar} />);
    await userEvent.type(screen.getByLabelText('Sua senha'), 'Errada@123');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar e salvar' }));
    await waitFor(() => expect(avisos.erro).toHaveBeenCalledWith('Senha incorreta'));
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it('senha certa: confirma com o servidor e chama onConfirmar(senha)', async () => {
    verificarSenha.mockResolvedValue({ data: { ok: true } });
    const onConfirmar = vi.fn().mockResolvedValue();
    render(<ModalConfirmarSenha titulo="Confirmar troca" mensagem="Confirme sua senha."
      textoBotao="Confirmar e salvar" onCancelar={vi.fn()} onConfirmar={onConfirmar} />);
    await userEvent.type(screen.getByLabelText('Sua senha'), 'MinhaSenha@123');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar e salvar' }));
    await waitFor(() => expect(verificarSenha).toHaveBeenCalledWith({ senha: 'MinhaSenha@123' }));
    await waitFor(() => expect(onConfirmar).toHaveBeenCalledWith('MinhaSenha@123'));
  });

  it('Cancelar chama onCancelar sem confirmar nada', async () => {
    const onCancelar = vi.fn();
    render(<ModalConfirmarSenha titulo="Confirmar troca" mensagem="Confirme sua senha."
      textoBotao="Confirmar e salvar" onCancelar={onCancelar} onConfirmar={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onCancelar).toHaveBeenCalledTimes(1);
    expect(verificarSenha).not.toHaveBeenCalled();
  });
});
