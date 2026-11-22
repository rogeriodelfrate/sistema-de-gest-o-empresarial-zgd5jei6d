// Meus Holerites (Fase 3 do DP) — consulta do colaborador logado.
// Colaborador vê SOMENTE os seus (filtro por employee vinculado ao user);
// gestor vê todos. Holerite completo apenas de competência FECHADA.

import { useCallback, useEffect, useState } from 'react'
import { FileText } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import {
  listarHoleritesColaborador,
  formatBrl,
  type FolhaFechamentoModel,
} from '@/services/folhaFechamentoService'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/contexts/AuthContext'
import HoleriteVisual from '@/components/dprh/HoleriteVisual'
import type { HoleriteData } from '@/services/folhaFechamentoService'
import type { EmployeeModel } from '@/types/erp'
import { useToast } from '@/hooks/use-toast'

interface ItemLista {
  holerite: HoleriteData
  fechamento: FolhaFechamentoModel | null
  calc: {
    salario_base: number
    valor_horas_extras: number
    minutos_extras_pagar: number
    desconto_faltas: number
    minutos_faltas: number
    total_beneficios: number
    total_descontos_beneficios: number
    base_inss: number
    inss: number
    base_irrf: number
    irrf: number
    fgts: number
  }
}

const MeusHoleritesTab = () => {
  const { user } = useAuth()
  const { toast } = useToast()
  const [itens, setItens] = useState<ItemLista[]>([])
  const [carregando, setCarregando] = useState(true)
  const [holerite, setHolerite] = useState<ItemLista | null>(null)
  const [empresa, setEmpresa] = useState<{ nome: string; cnpj: string } | undefined>(undefined)

  useEffect(() => {
    pb.collection('company_settings')
      .getFirstListItem<{ nome?: string; cnpj?: string }>('singleton_key = "only"')
      .then((r) => {
        setEmpresa({
          nome: String(r.nome || 'Empresa'),
          cnpj: String(r.cnpj || ''),
        })
      })
      .catch(() => setEmpresa({ nome: 'Empresa', cnpj: '' }))
  }, [])

  const carregar = useCallback(async () => {
    if (!user?.id) {
      setCarregando(false)
      return
    }
    setCarregando(true)
    try {
      // Colaborador vê somente os seus: resolve o employee do user logado.
      // Vínculo employees→users é o campo relation 'user' (EmployeeModel);
      // fallback por email para registros ainda sem vínculo gravado.
      const meuEmployee = await pb
        .collection('employees')
        .getFirstListItem<EmployeeModel>(`user = '${user.id}' || email = '${user.email ?? ''}'`)
        .catch(() => null)

      if (!meuEmployee) {
        setItens([])
        setCarregando(false)
        return
      }
      const lista = await listarHoleritesColaborador(meuEmployee.id)
      setItens(lista as ItemLista[])
    } catch (err) {
      console.error('Erro ao carregar meus holerites:', err)
      toast({ title: 'Erro ao carregar holerites', variant: 'destructive' })
    } finally {
      setCarregando(false)
    }
  }, [user, toast])

  useEffect(() => {
    void carregar()
  }, [carregar])

  if (carregando) return <p className="p-4 text-sm text-muted-foreground">Carregando…</p>

  if (itens.length === 0)
    return (
      <p className="p-4 text-sm text-muted-foreground">
        Nenhum holerite disponível para você ainda. Ele aparece aqui após o DP calcular e fechar a
        competência.
      </p>
    )

  return (
    <div className="space-y-2">
      {itens.map(({ holerite: h, fechamento, calc }) => (
        <Card key={`${h.colaboradorId}-${h.competencia}`}>
          <CardHeader className="pb-1">
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
              <FileText className="h-4 w-4 text-emerald-700" />
              {h.competencia}
              {fechamento ? (
                <Badge className="bg-emerald-100 text-emerald-800">FECHADA</Badge>
              ) : (
                <Badge variant="outline">Aberta — prévia</Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              Bruto {formatBrl(h.totalProventos)} · Descontos {formatBrl(h.totalDescontos)} ·{' '}
              <span className="font-semibold text-foreground">
                Líquido {formatBrl(h.valorLiquido)}
              </span>
            </p>
            <Button
              size="sm"
              disabled={!fechamento}
              onClick={() => setHolerite({ holerite: h, fechamento, calc })}
            >
              <FileText className="mr-1 h-3.5 w-3.5" />
              Ver holerite
            </Button>
          </CardContent>
        </Card>
      ))}

      <HoleriteVisual
        open={holerite !== null}
        onOpenChange={(o) => !o && setHolerite(null)}
        holerite={holerite?.holerite ?? null}
        empresa={empresa}
      />
    </div>
  )
}

export default MeusHoleritesTab
