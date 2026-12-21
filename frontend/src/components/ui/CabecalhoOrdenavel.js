import React from 'react';

// Cabeçalho de coluna clicável para ordenar uma lista (reaproveitado por Audiências, Pessoas,
// Processos e outras telas): 1º clique ordena crescente (▲), 2º decrescente (▼), 3º volta à
// ordem padrão. Quem chama controla o estado (`ordenacao`) e quem aplica a mudança (`onOrdenar`)
// — este componente só desenha o <th> e a setinha.
export default function CabecalhoOrdenavel({ campo, ordenacao, onOrdenar, children, style }) {
  const ativo = ordenacao?.campo === campo;
  const indicacao = ativo ? (ordenacao.direcao === 'ASC' ? ' ▲' : ' ▼') : '';
  return (
    <th onClick={() => onOrdenar(campo)} title="Clique para ordenar: crescente, decrescente e ordem padrão"
      style={{ cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap', ...style }}>
      {children}{indicacao}
    </th>
  );
}
