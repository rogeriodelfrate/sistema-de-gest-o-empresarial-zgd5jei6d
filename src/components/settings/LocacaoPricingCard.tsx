import { useState, useEffect, useMemo } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/hooks/use-toast'
import { KeyRound, Save, Loader2, RotateCcw, Info } from 'lucide-react'
import {
  PricingSettingsModel,
  LOCACAO_PRAZOS,
  LOCACAO_INDICES_PADRAO,
  calcularPrecoLocacao,
} from '@/types/erp'
import { getPricingSettings, savePricingSettings } from '@/services/pricingService'
import { formatCurrency } from '@/lib/formatters'

/**
 * v0.0.624 — Rodada 1: Regra da LOCAÇÃO em Configurações → Precificação.
 *
 * Fórmula: PL = (PV × índice) / (Prazo / 2), onde PV = preço de venda do produto.
 * O índice é editável POR PRAZO. O valor calculado é sempre editável pelo usuário
 * (valor de locação é prerrogativa dele) — aqui apenas a tabela de índices é gravada.
 */
export function LocacaoPricingCard() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [settingsId, setSettingsId] = useState<string | undefined>(undefined)
  const [indices, setIndices] = useState<Record<number, number>>({ ...LOCACAO_INDICES_PADRAO })
  const [simPv, setSimPv] = useState<number>(1000)

  useEffect(() => {
    let vivo = true
    getPricingSettings()
      .then((s: PricingSettingsModel) => {
        if (!vivo) return
        setSettingsId(s.id !== 'default' ? s.id : undefined)
        const parsed = s.locacao_indices
        const map: Record<number, number> = { ...LOCACAO_INDICES_PADRAO }
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          for (const prazo of LOCACAO_PRAZOS) {
            const v = (parsed as Record<string, number>)[String(prazo)]
            if (v !== undefined && v !== null && Number(v) > 0) map[prazo] = Number(v)
          }
        }
        setIndices(map)
      })
      .catch(() => {
        // Sem registro no banco: mantém os defaults (nada é gravado sem ação do usuário)
      })
      .finally(() => {
        if (vivo) setLoading(false)
      })
    return () => {
      vivo = false
    }
  }, [])

  const handleReset = () => setIndices({ ...LOCACAO_INDICES_PADRAO })

  const handleSave = async () => {
    try {
      setSaving(true)
      const invalido = LOCACAO_PRAZOS.find((p) => !(indices[p] > 0))
      if (invalido) {
        toast({
          title: 'Índice inválido',
          description: `O índice do prazo de ${invalido} meses deve ser maior que zero.`,
          variant: 'destructive',
        })
        return
      }
      const payload: Partial<PricingSettingsModel> = { locacao_indices: indices }
      await savePricingSettings(payload, settingsId)
      toast({
        title: 'Tabela de índices da locação gravada!',
        description: 'A fórmula PL=(PV×índice)/(Prazo/2) passa a usar estes índices nos contratos.',
      })
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Falha ao gravar índices de locação.'
      console.error('Erro ao salvar índices de locação:', err)
      toast({ title: 'Erro ao salvar', description: message, variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const exemplos = useMemo(
    () =>
      LOCACAO_PRAZOS.map((p) => ({
        prazo: p,
        valor: calcularPrecoLocacao(simPv, p, indices[p] ?? 1),
      })),
    [simPv, indices],
  )

  if (loading) {
    return (
      <Card className="border-slate-200">
        <CardContent className="py-10 text-center text-xs text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-cyan-700" />
          Carregando regra da locação...
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="border-cyan-200 shadow-sm bg-white">
      <CardHeader className="pb-3 border-b border-cyan-100 bg-cyan-50/40">
        <CardTitle className="text-sm font-bold text-cyan-950 flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-cyan-700" />
          Regra da Locação de Equipamentos — Fórmula e Índices por Prazo
        </CardTitle>
        <CardDescription className="text-xs text-cyan-800/80 mt-0.5">
          <strong>PL = (PV × índice) ÷ (Prazo ÷ 2)</strong>, onde PV = preço de venda do produto e
          Prazo = prazo do contrato em meses. O valor calculado é sugestão: o valor final de locação
          é prerrogativa do usuário e permanece editável.
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-4 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {LOCACAO_PRAZOS.map((prazo) => (
            <div key={prazo} className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-800">Índice {prazo} meses</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={indices[prazo] ?? ''}
                onChange={(e) =>
                  setIndices((prev) => ({
                    ...prev,
                    [prazo]: parseFloat(e.target.value) || 0,
                  }))
                }
                className="h-9 text-xs font-mono"
              />
              <span className="text-[10px] text-slate-500 block">{prazo / 2} parcelas mensais</span>
            </div>
          ))}
        </div>

        <div className="p-3 bg-cyan-50/60 rounded-lg border border-cyan-200 text-xs space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <span className="font-bold text-cyan-950 text-[11px] whitespace-nowrap">
              Simulação (PV):
            </span>
            <Input
              type="number"
              step="50"
              min="0"
              value={simPv}
              onChange={(e) => setSimPv(parseFloat(e.target.value) || 0)}
              className="h-8 w-36 text-xs font-mono"
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {exemplos.map((ex) => (
              <div
                key={ex.prazo}
                className="p-2 bg-white rounded border border-cyan-200/60 text-center"
              >
                <div className="text-[10px] text-slate-500">{ex.prazo} meses</div>
                <div className="text-sm font-bold text-cyan-950 font-mono">
                  {formatCurrency(ex.valor)}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-start gap-2 text-[11px] text-slate-500">
          <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>
            Os índices valem para todos os contratos com item de produto em modalidade{' '}
            <strong>Locação</strong> e mantêm o comportamento existente da opção &quot;incluir
            serviço na mensalidade&quot; (o serviço é somado à base antes do índice).
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="bg-cyan-700 hover:bg-cyan-800 text-white font-semibold text-xs h-9 gap-1.5"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? 'Gravando...' : 'Salvar Índices da Locação'}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleReset}
            className="h-9 text-xs gap-1.5"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restaurar padrões
          </Button>
          <Badge variant="outline" className="text-[10px] text-slate-500 border-slate-300">
            Padrões: 1,25 · 1,35 · 1,65 · 1,95 · 2,45
          </Badge>
        </div>
      </CardContent>
    </Card>
  )
}
