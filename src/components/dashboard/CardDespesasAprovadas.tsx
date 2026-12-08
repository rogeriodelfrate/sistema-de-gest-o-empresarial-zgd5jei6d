import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Eye, Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { listarDespesasAprovadas, type ExpenseEntry } from '@/services/despesasCampoService'
import pb from '@/lib/pocketbase/client'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { HistoricoReembolsoModal } from '@/components/dashboard/HistoricoReembolsoModal'

// ————————————————————————————————————————————————————————————————
// Card "Despesas aprovadas" (peça 2) — dashboard administrativo.
// Colunas EXATAS pedidas pelo usuário: nome de quem fez a despesa, data da
// despesa, valor da despesa, nome de quem aprovou, data da aprovação e
// indicação de reembolso quando houver. Leitura via API padrão do PocketBase
// (listRule da coleção: @request.auth.id != '' — o mesmo padrão do dashboard).
// Erros: o card é passivo (informação); falha de rede aparece como estado
// vazio com botão Tentar novamente — sem modal, não há endpoint sendo chamado.
// ————————————————————————————————————————————————————————————————

/** Nome de usuário via users (coleção padrão) — id -> nome. */
function useUserNames(ids: string[]): Record<string, string> {
  const [nomes, setNomes] = useState<Record<string, string>>({})
  const chave = useMemo(
    () =>
      Array.from(new Set(ids.filter(Boolean)))
        .sort()
        .join(','),
    [ids],
  )

  useEffect(() => {
    const lista = chave ? chave.split(',') : []
    if (lista.length === 0) {
      setNomes({})
      return
    }
    let vivo = true
    void (async () => {
      const filtro = lista.map((id) => `id = "${id}"`).join(' || ')
      try {
        const res = await pb.collection('users').getList(1, 200, { filter: filtro })
        if (!vivo) return
        const mapa: Record<string, string> = {}
        res.items.forEach((u: Record<string, unknown>) => {
          const id = typeof u['id'] === 'string' ? u['id'] : ''
          const nome =
            (typeof u['name'] === 'string' && u['name']) ||
            (typeof u['email'] === 'string' ? u['email'] : '')
          if (id && nome) mapa[id] = nome
        })
        setNomes(mapa)
      } catch {
        if (vivo) setNomes({})
      }
    })()
    return () => {
      vivo = false
    }
  }, [chave])

  return nomes
}

/** Card do dashboard administrativo: relatório das despesas de campo aprovadas. */
export const CardDespesasAprovadas: React.FC = () => {
  const { isAdmin, isGestor } = useAuth()
  const visivel = Boolean(isAdmin || isGestor)

  const [despesas, setDespesas] = useState<ExpenseEntry[]>([])
  const [carregando, setCarregando] = useState(false)
  const [falhou, setFalhou] = useState(false)
  // Rodada 2 — despesa com reembolso aberta no histórico (somente leitura)
  const [despesaHistorico, setDespesaHistorico] = useState<ExpenseEntry | null>(null)

  const carregar = useCallback(async () => {
    setCarregando(true)
    setFalhou(false)
    try {
      setDespesas(await listarDespesasAprovadas())
    } catch {
      setFalhou(true)
      setDespesas([])
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    if (visivel) void carregar()
  }, [visivel, carregar])

  const ids = useMemo(
    () => despesas.flatMap((d) => [d.usuario, d.aprovada_por]).filter((x): x is string => !!x),
    [despesas],
  )
  const nomes = useUserNames(ids)

  if (!visivel) return null

  return (
    <Card className="border-emerald-200 bg-gradient-to-r from-emerald-50/40 via-white to-teal-50/40 shadow-sm">
      <CardHeader className="pb-3 flex flex-row items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-lg bg-emerald-600 text-white">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <CardTitle className="text-base font-bold text-slate-900">Despesas aprovadas</CardTitle>
            <CardDescription className="text-xs text-slate-600">
              Despesas de campo aprovadas pelo gestor — com reembolso quando indicado
            </CardDescription>
          </div>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="text-xs h-9 shrink-0"
          aria-label="Recarregar despesas aprovadas"
          disabled={carregando}
          onClick={() => void carregar()}
        >
          {carregando ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Atualizar
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {carregando && despesas.length === 0 ? (
          <div className="flex items-center justify-center py-6 text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : despesas.length === 0 ? (
          <div className="text-center py-4 space-y-2">
            <p className="text-xs text-slate-500">
              {falhou
                ? 'Não foi possível carregar as despesas aprovadas.'
                : 'Nenhuma despesa de campo aprovada ainda.'}
            </p>
            <Button size="sm" variant="outline" className="text-xs" onClick={() => void carregar()}>
              Tentar novamente
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto -mx-2 px-2">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-3 font-semibold whitespace-nowrap">Colaborador</th>
                  <th className="py-2 pr-3 font-semibold whitespace-nowrap">Data da despesa</th>
                  <th className="py-2 pr-3 font-semibold whitespace-nowrap text-right">Valor</th>
                  <th className="py-2 pr-3 font-semibold whitespace-nowrap">Aprovada por</th>
                  <th className="py-2 pr-3 font-semibold whitespace-nowrap">Aprovação</th>
                  <th className="py-2 font-semibold whitespace-nowrap">Reembolso</th>
                </tr>
              </thead>
              <tbody>
                {despesas.map((d) => {
                  const comReembolso = d.reembolso === true
                  const conteudoLinha = (
                    <>
                      <td className="py-2 pr-3 font-semibold text-slate-900 whitespace-nowrap">
                        {d.usuario_nome || nomes[d.usuario] || '—'}
                      </td>
                      <td className="py-2 pr-3 text-slate-700 whitespace-nowrap">
                        {formatDate(d.data_despesa)}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        {formatCurrency(d.valor)}
                      </td>
                      <td className="py-2 pr-3 text-slate-700 whitespace-nowrap">
                        {d.aprovada_por ? nomes[d.aprovada_por] || '—' : '—'}
                      </td>
                      <td className="py-2 pr-3 text-slate-700 whitespace-nowrap">
                        {d.aprovada_em ? formatDate(d.aprovada_em) : '—'}
                      </td>
                      <td className="py-2 whitespace-nowrap">
                        {d.reembolso ? (
                          <Badge className="bg-emerald-100 text-emerald-900 border-emerald-300 hover:bg-emerald-100">
                            Com reembolso
                          </Badge>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </>
                  )
                  // Rodada 2: linha clicável SOMENTE quando há reembolso
                  // (critério de aceite 2). O alvo clicável é um <button>
                  // real esticado pela linha inteira (padrão stretched
                  // button — nunca onClick no <tr>), acessível por teclado.
                  return comReembolso ? (
                    <tr
                      key={d.id}
                      className="relative border-b border-slate-100 last:border-0 cursor-pointer motion-safe:transition-colors hover:bg-emerald-50/50"
                    >
                      {conteudoLinha}
                      <td className="py-2 pr-2 text-right w-8">
                        <Eye className="h-4 w-4 inline-block text-emerald-700" aria-hidden="true" />
                        <button
                          type="button"
                          className="absolute inset-0 w-full h-full rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600"
                          aria-label={`Abrir histórico da despesa de ${d.usuario_nome || nomes[d.usuario] || 'colaborador'} em ${formatDate(d.data_despesa)}`}
                          onClick={() => setDespesaHistorico(d)}
                        >
                          <span className="sr-only">Abrir histórico</span>
                        </button>
                      </td>
                    </tr>
                  ) : (
                    <tr key={d.id} className="border-b border-slate-100 last:border-0">
                      {conteudoLinha}
                      <td className="py-2 pr-2 text-right w-8" aria-hidden="true" />
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>

      {/* Rodadas 2+3 — histórico completo da despesa; na Rodada 3 o gestor
          administrativo decide aqui (rejeitar/aprovar) e o card recarrega
          para o badge da linha refletir o novo status do ciclo. */}
      <HistoricoReembolsoModal
        despesa={despesaHistorico}
        nomesUsuarios={nomes}
        onClose={() => setDespesaHistorico(null)}
        onDecidida={carregar}
      />
    </Card>
  )
}

export default CardDespesasAprovadas
