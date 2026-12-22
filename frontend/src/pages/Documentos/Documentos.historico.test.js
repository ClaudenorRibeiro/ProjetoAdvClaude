import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HistoricoDocumentos } from './Documentos';
import { documentosAPI } from '../../services/api';

vi.mock('../../services/api', () => ({ documentosAPI: { historico: vi.fn() } }));

// Trocar "De"/"Até" rápido dispara uma busca a cada letra digitada; sem a proteção contra
// resposta fora de ordem, a busca mais ANTIGA (com resultados) pode responder depois da mais
// NOVA (sem resultados) e sobrescrever a tela com dados que já não valem para o filtro atual.
describe('Histórico de documentos gerados — resposta fora de ordem', () => {
  it('mantém o resultado da busca mais recente mesmo quando a mais antiga responde depois', async () => {
    let resolverAntiga;
    let resolverNova;
    documentosAPI.historico
      .mockImplementationOnce(() => new Promise(r => { resolverAntiga = r; }))
      .mockImplementationOnce(() => new Promise(r => { resolverNova = r; }));

    render(React.createElement(HistoricoDocumentos));
    fireEvent.click(screen.getByText(/Histórico de documentos gerados/));

    await waitFor(() => expect(documentosAPI.historico).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2025-01-01' } });
    await waitFor(() => expect(documentosAPI.historico).toHaveBeenCalledTimes(2));

    // a NOVA busca responde primeiro (sem resultados); a ANTIGA só depois (com um registro) —
    // a tela tem que ficar com o resultado da nova, não voltar a mostrar o antigo
    resolverNova({ data: { ok: true, dados: { registros: [], total: 0 } } });
    await screen.findByText('Nenhum documento gerado no período.');

    resolverAntiga({ data: { ok: true, dados: { registros: [{ id: 1, modelo_nome: 'X', nome_arquivo: 'x.docx', usuario_nome: 'Y', gerado_em: '2026-01-01' }], total: 1 } } });
    await new Promise(r => setTimeout(r, 0));
    expect(screen.getByText('Nenhum documento gerado no período.')).toBeInTheDocument();
    expect(screen.queryByText('x.docx')).not.toBeInTheDocument();
  });
});
