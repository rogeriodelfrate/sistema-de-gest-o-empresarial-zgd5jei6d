import pb from '@/lib/pocketbase/client'
import {
  calcularReajuste,
  gerarAvisoReajuste,
  listarElegiveis,
  type ContratoReajusteInput,
  type IndiceValor,
  type ReajusteCalculado,
  type ElegiveisReajuste,
} from '@/lib/contractReajuste'

export type { ContratoReajusteInput, IndiceValor, ReajusteCalculado, ElegiveisReajuste }

export interface ContratoRaw {
  id: string
  numero: string
  indice_reajuste?: string
  periodo_reajuste?: string
  data_inicio?: string
  data_fim?: string
  valor_mensal?: number
  valor_locacao_mensal?: number
  status?: string
}

export interface ProvaReajuste {
  valido: boolean
  contratos: ReajusteCalculado[]
  avisos: Array<{ numero: string; texto: string } | null>
  error?: string
}

function paraInput(rec: ContratoRaw): ContratoReajusteInput {
  return {
    id: rec.id,
    numero: rec.numero,
    indice_reajuste: rec.indice_reajuste || 'IGP-M',
    periodo_reajuste: rec.periodo_reajuste || 'Anual',
    data_inicio: rec.data_inicio || undefined,
    data_fim: rec.data_fim || undefined,
    valor_mensal:
      rec.valor_locacao_mensal > rec.valor_mensal ? rec.valor_locacao_mensal : rec.valor_mensal,
    status: (rec.status || 'Ativo') as ContratoReajusteInput['status'],
  }
}

export const contractReajusteService = {
  calcularLocal: calcularReajuste,
  gerarAvisoLocal: gerarAvisoReajuste,
  listarElegiveisLocal: listarElegiveis,

  /** Busca os contratos ativos (para o módulo/rotina futura). */
  async listarContratosAtivos(): Promise<ContratoRaw[]> {
    try {
      const recs = await pb.collection('contracts').getFullList<ContratoRaw>({
        filter: `status='Ativo' && periodo_reajuste!='Nenhum'`,
        sort: 'numero',
      })
      return recs
    } catch (err: unknown) {
      console.error('[contractReajusteService] Erro ao listar contratos:', err)
      return []
    }
  },

  /**
   * PROVA contra o banco real: busca um contrato real pelo número, executa o módulo
   * localmente (sem gravar nada) e devolve o cálculo + aviso gerado.
   */
  async provar(numero: string, indiceValor: IndiceValor): Promise<ProvaReajuste> {
    try {
      const rec = await pb
        .collection('contracts')
        .getFirstListItem<ContratoRaw>(`numero='${numero}' && status='Ativo'`)
      const input = paraInput(rec)
      const calc = calcularReajuste(input, { indice_valor: indiceValor })
      const aviso = gerarAvisoReajuste(input, { indice_valor: indiceValor })
      return {
        valido: calc.valido,
        contratos: [calc],
        avisos: [aviso ? { numero: input.numero, texto: aviso.texto } : null],
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha na prova de reajuste'
      console.error('[contractReajusteService] Erro na prova:', err)
      return { valido: false, contratos: [], avisos: [], error: msg }
    }
  },
}
