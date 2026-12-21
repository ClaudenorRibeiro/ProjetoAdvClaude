import React from 'react';

// Cabeçalho de coluna clicável para ordenar uma lista (reaproveitado por Audiências, Pessoas,
// Processos e outras telas): 1º clique ordena crescente (▲), 2º decrescente (▼), 3º volta à
// ordem padrão. Quem chama controla o estado (`ordenacao`) e quem aplica a mudança (`onOrdenar`)
// — este componente só desenha o <th>; o indicador (⇅ parado, ▲/▼ ativo) é CSS (::after, em
// Layout.css), não texto, pra não mudar o texto do cabeçalho que os testes conferem. O Chrome
// inclui o conteúdo do ::after no "nome acessível" do elemento quando ele não tem aria-label
// (achado real: quebrava getByRole('columnheader', { name: 'Pasta', exact: true }), 21/12/2026)
// — por isso fixamos aria-label com o texto puro, sem o ícone.
export default function CabecalhoOrdenavel({ campo, ordenacao, onOrdenar, children, style }) {
  const ativo = ordenacao?.campo === campo;
  // Aceita tanto 'ASC'/'DESC' (maiúsculo, usado na maioria das telas) quanto 'asc'/'desc'
  // (Publicações, que já existia antes e manda assim pro backend) — sem distinguir maiúscula.
  const classe = 'th-ordenavel' + (ativo ? ` th-ordenavel--${String(ordenacao.direcao).toUpperCase() === 'ASC' ? 'asc' : 'desc'}` : '');
  return (
    <th onClick={() => onOrdenar(campo)} title="Clique para ordenar: crescente, decrescente e ordem padrão"
      aria-label={typeof children === 'string' ? children : undefined}
      className={classe} style={{ cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap', ...style }}>
      {children}
    </th>
  );
}
