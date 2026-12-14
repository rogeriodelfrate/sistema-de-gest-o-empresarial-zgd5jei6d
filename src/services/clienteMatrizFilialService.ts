import pb from '@/lib/pocketbase/client'
import type { CustomerModel } from '@/types/erp'

/**
 * Vínculo MATRIZ / FILIAL de clientes (vínculo real: campo relation
 * `cliente_matriz` no customer da filial). Cadeia de um nível: matriz ->
 * filiais. Sem vínculo = cliente comum, comportamento idêntico ao de antes.
 */

export interface MatrizFilialIndex {
  /** id do cliente filial -> id do cliente matriz */
  matrizPorFilial: Record<string, string>
  /** id do cliente matriz -> filiais ordenadas por nome */
  filiaisPorMatriz: Record<string, CustomerModel[]>
}

/** Carrega todos os clientes e indexa quem é matriz de quem. */
export async function carregarIndiceMatrizFilial(): Promise<{
  clientes: CustomerModel[]
  indice: MatrizFilialIndex
}> {
  const clientes = await pb.collection('customers').getFullList<CustomerModel>({
    sort: 'nome_razao',
    fields:
      'id,nome_razao,nome_fantasia,documento,cidade,uf,status,cliente_matriz,tipo,classificacao',
  })

  const matrizPorFilial: Record<string, string> = {}
  const filiaisPorMatriz: Record<string, CustomerModel[]> = {}

  for (const c of clientes) {
    const matrizId = (c as any).cliente_matriz
    if (matrizId && typeof matrizId === 'string' && matrizId !== c.id) {
      matrizPorFilial[c.id] = matrizId
      if (!filiaisPorMatriz[matrizId]) filiaisPorMatriz[matrizId] = []
      filiaisPorMatriz[matrizId].push(c)
    }
  }

  return { clientes, indice: { matrizPorFilial, filiaisPorMatriz } }
}

/** Lista de candidatos a matriz: exclui o próprio cliente e quem já é filial de outro. */
export function filtrarCandidatosMatriz(
  clientes: CustomerModel[],
  clienteAtualId?: string | null,
): CustomerModel[] {
  return clientes.filter((c) => {
    if (clienteAtualId && c.id === clienteAtualId) return false
    const matriz = (c as any).cliente_matriz
    return !matriz || typeof matriz !== 'string' || matriz === '' || matriz === c.id
  })
}

/** Resolve o nome de exibição de um cliente (fantasia > razão social). */
export function nomeExibicaoCliente(
  c?: Pick<CustomerModel, 'nome_razao' | 'nome_fantasia'>,
): string {
  if (!c) return '—'
  return c.nome_fantasia?.trim() || c.nome_razao
}

/** Validação frontend espelhando a regra do hook server-side. Retorna mensagem de erro ou null. */
export function validarVinculoMatriz(
  matrizId: string | null,
  clienteAtualId?: string | null,
  clientes?: CustomerModel[],
): string | null {
  if (!matrizId) return null
  if (clienteAtualId && matrizId === clienteAtualId) {
    return 'Um cliente não pode ser filial de si mesmo.'
  }
  if (clientes && clientes.length > 0) {
    const matriz = clientes.find((c) => c.id === matrizId)
    if (matriz) {
      const matrizDaMatriz = (matriz as any).cliente_matriz
      if (matrizDaMatriz && typeof matrizDaMatriz === 'string' && matrizDaMatriz !== '') {
        return 'O cliente selecionado já é filial de outro cliente. A estrutura permite apenas um nível: matriz → filiais.'
      }
    }
  }
  return null
}
