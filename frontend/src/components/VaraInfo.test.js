import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ detalheVara: vi.fn() }));
vi.mock('../services/api', () => ({ processosAPI: api }));

import VaraInfo from './VaraInfo';

const DADOS_VARA = {
  nome: '1ª Vara Cível', abrev_nome: '1ª VC',
  forum_nome: 'Fórum Central', forum_abrev_nome: 'F. Central',
  forum_logradouro: 'Av. Principal', forum_num_end: '100', forum_bairro: 'Centro',
  forum_cidade: 'Campinas', forum_uf: 'SP', forum_cep: '13010000', forum_compl_end: null, compl_end: 'Sala 12',
  tel: '(19) 3232-1000', email: 'vara@exemplo.invalid',
};

beforeEach(() => { api.detalheVara.mockReset(); });

describe('VaraInfo (ícone de dados da vara)', () => {
  it('sem varaId, mostra só o texto (children), sem virar botão', () => {
    render(React.createElement(VaraInfo, { varaId: null }, '1ª VC'));
    expect(screen.getByText('1ª VC')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('clicar busca os dados e mostra endereço, telefone e e-mail; CEP sai formatado', async () => {
    const user = userEvent.setup();
    api.detalheVara.mockResolvedValue({ data: { ok: true, dados: DADOS_VARA } });
    render(React.createElement(VaraInfo, { varaId: 7 }, '1ª VC'));
    await user.click(screen.getByRole('button', { name: '1ª VC' }));
    expect(api.detalheVara).toHaveBeenCalledWith(7);
    await waitFor(() => expect(screen.getByText('(19) 3232-1000', { exact: false })).toBeInTheDocument());
    expect(screen.getByText('📞 (19) 3232-1000')).toBeInTheDocument();
    expect(screen.getByText('✉️ vara@exemplo.invalid')).toBeInTheDocument();
    expect(screen.getByText('CEP 13010-000')).toBeInTheDocument();
    expect(screen.getByText('Av. Principal, 100')).toBeInTheDocument();
    expect(screen.getByText('Na vara: Sala 12')).toBeInTheDocument();
    expect(screen.getByText('F. Central')).toBeInTheDocument();
  });

  it('clicar duas vezes na mesma vara busca na API só UMA vez (cache em memória)', async () => {
    const user = userEvent.setup();
    api.detalheVara.mockResolvedValue({ data: { ok: true, dados: DADOS_VARA } });
    render(React.createElement(VaraInfo, { varaId: 42 }, 'Vara do Cache'));
    const botao = screen.getByRole('button', { name: 'Vara do Cache' });
    await user.click(botao);                              // abre e busca
    await waitFor(() => expect(screen.getByText('✉️ vara@exemplo.invalid')).toBeInTheDocument());
    await user.click(botao);                                // fecha (2º clique no mesmo botão alterna)
    await user.click(botao);                                // abre de novo
    await waitFor(() => expect(screen.getByText('✉️ vara@exemplo.invalid')).toBeInTheDocument());
    expect(api.detalheVara).toHaveBeenCalledOnce();
  });

  it('erro do servidor mostra o aviso, sem quebrar a tela', async () => {
    const user = userEvent.setup();
    api.detalheVara.mockRejectedValue(new Error('falhou'));
    render(React.createElement(VaraInfo, { varaId: 9 }, 'Vara com Erro'));
    await user.click(screen.getByRole('button', { name: 'Vara com Erro' }));
    await waitFor(() => expect(screen.getByText('Não foi possível carregar os dados da vara.')).toBeInTheDocument());
  });

  it('ESC fecha o painel e devolve o foco ao botão', async () => {
    const user = userEvent.setup();
    api.detalheVara.mockResolvedValue({ data: { ok: true, dados: DADOS_VARA } });
    render(React.createElement(VaraInfo, { varaId: 3 }, 'Vara ESC'));
    const botao = screen.getByRole('button', { name: 'Vara ESC' });
    await user.click(botao);
    await waitFor(() => expect(botao).toHaveAttribute('aria-expanded', 'true'));
    await user.keyboard('{Escape}');
    expect(botao).toHaveAttribute('aria-expanded', 'false');
    expect(botao).toHaveFocus();
  });

  it('vara sem endereço nenhum não mostra o bloco de endereço (sem linhas vazias)', async () => {
    const user = userEvent.setup();
    api.detalheVara.mockResolvedValue({ data: { ok: true, dados: { nome: 'Vara Sem Endereço', tel: null, email: null } } });
    render(React.createElement(VaraInfo, { varaId: 55 }, 'Vara Sem Endereço'));
    await user.click(screen.getByRole('button', { name: 'Vara Sem Endereço' }));
    await waitFor(() => expect(screen.getByText('Vara Sem Endereço', { selector: 'strong' })).toBeInTheDocument());
    expect(screen.queryByText(/CEP/)).not.toBeInTheDocument();
    expect(screen.queryByText(/📞/)).not.toBeInTheDocument();
    expect(screen.queryByText(/✉️/)).not.toBeInTheDocument();
  });
});
