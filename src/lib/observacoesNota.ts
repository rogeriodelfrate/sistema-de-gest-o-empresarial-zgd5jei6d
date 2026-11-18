// "Observações da Nota" — texto único e centralizado que acompanha TODAS as notas
// (NFS-e de serviço e NF-e de produto), sempre junto com os dados bancários resumidos.
// Formato verbatim definido pelo usuário — não alterar sem solicitação dele.

export const CAMPO_OBSERVACOES_NOTA = 'observacoes_nota'

export const DADOS_BANCARIOS_NOTA =
  'Dados Bancários: Banco Itaú (341) | Ag: 0765 | CC: 38017-5 | - Chave PIX: 34.324.237/0001-40 Titular: RDE DE ALMEIDA ENGENHARIA E SEGURANÇA'

// Alias usado pelos formulários (texto fixo exibido no rodapé do campo)
export const DADOS_BANCARIOS_NOTA_RESUMIDO = DADOS_BANCARIOS_NOTA

/**
 * Monta o texto final da nota: observação digitada (item 7 / campo livre) +
 * dados bancários resumidos, sempre juntos. Se não houver observação digitada,
 * retorna apenas os dados bancários.
 */
export function montarTextoObservacoesNota(textoObservacao?: string | null): string {
  const obs = (textoObservacao || '').trim()
  return obs ? `${obs}\n${DADOS_BANCARIOS_NOTA}` : DADOS_BANCARIOS_NOTA
}

/**
 * Acrescenta o bloco Observações da Nota + Dados Bancários a um texto existente
 * (ex.: Descrição do Serviço ou Dados Adicionais da NF-e), sem duplicar o bloco
 * caso já esteja presente (idempotente).
 */
export function anexarObservacoesNotaAoTexto(
  textoBase?: string | null,
  textoObservacao?: string | null,
): string {
  const base = (textoBase || '').trim()
  const bloco = montarTextoObservacoesNota(textoObservacao)
  if (base.includes(bloco)) return base
  if (base.includes(DADOS_BANCARIOS_NOTA)) {
    return textoObservacao?.trim() ? `${base}\n${textoObservacao.trim()}` : base
  }
  return base ? `${base}\n${bloco}` : bloco
}
