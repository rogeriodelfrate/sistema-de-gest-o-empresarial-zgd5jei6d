// Aba Fechamento da Folha (Fase 3 do DP) — revisão por colaborador, total
// geral, bloqueio por pendências e ação de fechar a competência.
// Consome folhaFechamentoService (folha_calculo + folha_aprovacoes +
// time_adjustments + folha_fechamento). Sem alterar código da Fase 1/2.

import { useCallback, useEffect, useState } from 'react'
import { CalendarCheck, FileText, Lock, LockOpen, Printer } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import {
  buscarFechamento,
  fecharCompetencia,
  formatBrl,
  labelCompetencia,
  listarPendenciasBloqueio,
  listarRevisao,
  montarHolerite,
  type FolhaFechamentoModel,
  type PendenciasBloqueioResultado,
  type RevisaoColaborador,
} from '@/services/folhaFechamentoService'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import HoleriteVisual from '@/components/dprh/HoleriteVisual'
import type { HoleriteData } from '@/services/folhaFechamentoService'
import {
  buscarDespesaFechamento,
  gerarDespesaFechamento,
  type DespesaGeradaResultado,
} from '@/services/folhaDespesaService'
import { cn } from '@/lib/utils'

const brl = formatBrl

const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

const FechamentoFolhaTab = () => {
  const { user } = useAuth()
  const { toast } = useToast()
  const agora = new Date()
  const [ano, setAno] = useState(agora.getFullYear())
  const [mes, setMes] = useState(agora.getMonth() + 1)
  const [revisao, setRevisao] = useState<RevisaoColaborador[]>([])
  const [fechamento, setFechamento] = useState<FolhaFechamentoModel | null>(null)
  const [bloqueio, setBloqueio] = useState<PendenciasBloqueioResultado | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [fechando, setFechando] = useState(false)
  const [holerite, setHolerite] = useState<HoleriteData | null>(null)
  const [empresa, setEmpresa] = useState<{ nome: string; cnpj: string } | undefined>(undefined)
  const [despesaGerada, setDespesaGerada] = useState<DespesaGeradaResultado | null>(null)

  const carregar = useCallback(async () => {
    setCarregando(true)
    try {
      const [rev, fech, bloq] = await Promise.all([
        listarRevisao(ano, mes),
        buscarFechamento(ano, mes),
        listarPendenciasBloqueio(ano, mes),
      ])
      setRevisao(rev)
      setFechamento(fech)
      setBloqueio(bloq)
      // Fase 4: despesa já gerada para esta competência? (idempotente)
      setDespesaGerada(
        fech
          ? await buscarDespesaFechamento(fech.id).then((d) =>
              d ? { despesaId: d.id, criada: false } : null,
            )
          : null,
      )
    } catch (err) {
      console.error('Erro ao carregar fechamento da folha:', err)
      toast({ title: 'Erro ao carregar fechamento', variant: 'destructive' })
    } finally {
      setCarregando(false)
    }
  }, [ano, mes, toast])

  useEffect(() => {
    void carregar()
  }, [carregar])

  useEffect(() => {
    pb.collection('company_settings')
      .getFirstListItem<{ nome?: string; cnpj?: string }>('singleton_key = "only"')
      .then((r) => {
        setEmpresa({
          nome: String(r.nome || 'Empresa'),
          cnpj: String(r.cnpj || ''),
        })
      })
      .catch(() => {
        setEmpresa({ nome: 'Empresa', cnpj: '' })
      })
  }, [])

  const abrirHolerite = (r: RevisaoColaborador) => {
    if (!fechamento) {
      toast({
        title: 'Holerite só de competência fechada',
        description: 'Feche a competência para emitir o holerite oficial.',
        variant: 'destructive',
      })
      return
    }
    setHolerite(
      montarHolerite(
        {
          colaborador: r.colaboradorId,
          nome_colaborador: r.nome,
          tipo_contratacao: r.tipoContratacao,
          ano,
          mes,
          salario_base: 0,
          valor_horas_extras: 0,
          minutos_extras_pagar: 0,
          minutos_extras_banco: 0,
          desconto_faltas: 0,
          minutos_faltas: 0,
          total_beneficios: 0,
          total_descontos_beneficios: 0,
          base_inss: 0,
          inss: 0,
          base_irrf: 0,
          irrf: 0,
          fgts: r.fgts,
          total_bruto: r.totalBruto,
          total_descontos: r.totalDescontos,
          valor_liquido: r.valorLiquido,
        },
        fechamento,
      ),
    )
  }

  const fechar = async () => {
    setFechando(true)
    try {
      // Fase 4: após gravar o fechamento, gera a despesa no Financeiro
      // (idempotente — reprocessamento não duplica).
      const f = await fecharCompetencia(ano, mes, user?.name || user?.email || 'gestor')
      setFechamento(f)
      let despesa: DespesaGeradaResultado | null = null
      let erroDespesa: string | null = null
      try {
        despesa = await gerarDespesaFechamento(f)
        setDespesaGerada(despesa)
      } catch (e) {
        erroDespesa = e instanceof Error ? e.message : 'erro ao gerar despesa'
        console.error('Erro ao gerar despesa da folha:', e)
      }
      toast({
        title: `Competência ${labelCompetencia(ano, mes)} fechada com sucesso`,
        description: despesa?.criada
          ? `Despesa gerada no Financeiro (categoria Salários).${erroDespesa ? ` Aviso: ${erroDespesa}` : ''}`
          : erroDespesa
            ? `Atenção: despesa não gerada — ${erroDespesa}`
            : undefined,
      })
      await carregar()
    } catch (err) {
      console.error('Erro ao fechar competência:', err)
      toast({
        title: 'Fechamento bloqueado',
        description: err instanceof Error ? err.message : 'Erro ao fechar a competência',
        variant: 'destructive',
      })
    } finally {
      setFechando(false)
    }
  }

  const totalBruto = revisao.reduce((s, r) => s + r.totalBruto, 0)
  const totalDescontos = revisao.reduce((s, r) => s + r.totalDescontos, 0)
  const totalLiquido = revisao.reduce((s, r) => s + r.valorLiquido, 0)
  const totalFgts = revisao.reduce((s, r) => s + r.fgts, 0)
  const haBloqueios = !!bloqueio && bloqueio.pendencias.length > 0

  return (
    <div className="space-y-4">
      {/* ---- Competência + totais ---- */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <CalendarCheck className="h-4 w-4 text-emerald-700" />
            Fechamento da Folha — {labelCompetencia(ano, mes)}
            {fechamento ? (
              <Badge className="bg-emerald-100 text-emerald-800">
                <Lock className="mr-1 h-3 w-3" /> FECHADA
              </Badge>
            ) : (
              <Badge variant="outline">
                <LockOpen className="mr-1 h-3 w-3" /> ABERTA
              </Badge>
            )}
          </CardTitle>
          <CardDescription>
            Revisão por colaborador (folha_calculo) e total geral da competência. Fechamento gravado
            em folha_fechamento com snapshot dos totais — competência fechada não pode ser
            recalculada.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="fech-mes">Mês</Label>
              <Select value={String(mes)} onValueChange={(v) => setMes(Number(v))}>
                <SelectTrigger id="fech-mes" className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MESES.map((m, i) => (
                    <SelectItem key={m} value={String(i + 1)}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="fech-ano">Ano</Label>
              <Input
                id="fech-ano"
                type="number"
                className="w-28"
                value={ano}
                onChange={(e) => setAno(Number(e.target.value) || agora.getFullYear())}
              />
            </div>
            {fechamento ? (
              <div className="ml-auto text-xs text-muted-foreground">
                Fechada em {new Date(fechamento.data_fechamento).toLocaleString('pt-BR')} por{' '}
                {fechamento.fechado_por}
                {despesaGerada && (
                  <span className="mt-1 block text-emerald-700">
                    Despesa gerada no Financeiro (Salários)
                  </span>
                )}
              </div>
            ) : (
              <Button
                className="ml-auto"
                onClick={() => void fechar()}
                disabled={fechando || carregando || haBloqueios || revisao.length === 0}
              >
                <Lock className="mr-1.5 h-4 w-4" />
                {fechando ? 'Fechando…' : 'Fechar competência'}
              </Button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[
              { rotulo: 'Colaboradores', valor: String(revisao.length) },
              { rotulo: 'Total bruto', valor: brl(totalBruto) },
              { rotulo: 'Total descontos', valor: brl(totalDescontos) },
              { rotulo: 'Total líquido', valor: brl(totalLiquido) },
              { rotulo: 'FGTS apurado', valor: brl(totalFgts) },
            ].map((t) => (
              <div key={t.rotulo} className="rounded-lg border bg-slate-50/60 p-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {t.rotulo}
                </p>
                <p className="text-sm font-black tabular-nums text-slate-900">{t.valor}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* ---- Bloqueio por pendências ---- */}
      {carregando ? (
        <p className="p-4 text-sm text-muted-foreground">Carregando…</p>
      ) : haBloqueios ? (
        <Card className="border-amber-300 bg-amber-50/60">
          <CardHeader className="pb-1">
            <CardTitle className="flex items-center gap-2 text-sm text-amber-800">
              <Lock className="h-4 w-4" />
              Fechamento bloqueado — {bloqueio!.pendencias.length} colaborador(es) com pendências
            </CardTitle>
            <CardDescription className="text-amber-700">
              {bloqueio!.totalAprovacoes} aprovação(ões) de horas sem decisão ·{' '}
              {bloqueio!.totalAjustes} ajuste(s) de ponto pendente(s) no espelho. Resolva no Espelho
              do Ponto (aprovação de horas) antes de fechar.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {bloqueio!.pendencias.map((p) => (
              <div
                key={p.colaboradorId}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm"
              >
                <span className="font-semibold text-slate-900">{p.nome}</span>
                {p.aprovacoesPendentes > 0 && (
                  <Badge variant="secondary" className="bg-amber-100 text-amber-800">
                    {p.aprovacoesPendentes} aprovação(ões) pendente(s)
                  </Badge>
                )}
                {p.ajustesPontoPendentes > 0 && (
                  <Badge variant="secondary" className="bg-orange-100 text-orange-800">
                    {p.ajustesPontoPendentes} ajuste(s) de ponto pendente(s)
                  </Badge>
                )}
                {p.semCalculo && (
                  <Badge variant="secondary" className="bg-rose-100 text-rose-800">
                    folha não calculada
                  </Badge>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* ---- Revisão por colaborador ---- */}
      {!carregando && revisao.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">
          Nenhuma folha calculada nesta competência — calcule na aba Apuração da Folha.
        </p>
      ) : (
        <div className="space-y-2">
          {revisao.map((r) => (
            <Card key={r.colaboradorId + r.nome}>
              <CardContent className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{r.nome}</span>
                    <Badge variant="outline">{r.tipoContratacao}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Bruto {brl(r.totalBruto)} · Descontos {brl(r.totalDescontos)} · FGTS{' '}
                    {brl(r.fgts)} ·{' '}
                    <span className={cn('font-semibold text-foreground')}>
                      Líquido {brl(r.valorLiquido)}
                    </span>
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={fechamento ? 'default' : 'ghost'}
                  disabled={!fechamento}
                  onClick={() => abrirHolerite(r)}
                  title={
                    fechamento
                      ? 'Abrir holerite'
                      : 'Holerite só de competência fechada (regra Combinados)'
                  }
                >
                  <FileText className="mr-1 h-3.5 w-3.5" />
                  Holerite
                  {fechamento && <Printer className="ml-1 h-3 w-3" />}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <HoleriteVisual
        open={holerite !== null}
        onOpenChange={(o) => !o && setHolerite(null)}
        holerite={holerite}
        empresa={empresa}
      />
    </div>
  )
}

export default FechamentoFolhaTab
