// Apuração da Folha (Fase 2 do DP) — Configurações › DP › Apuração da Folha.
// Selecione ano/mês → lista colaboradores (pendências + já calculados) com
// botão Calcular/Regenerar; composição detalhada vinda de folhaCalculoService
// (base = folha_aprovacoes; tabelas legais vigentes; CLT com encargos, PJ
// repasse integral, Estágio sem INSS/IRRF). Extensão modular.

import { useCallback, useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import {
  calcularFolha,
  carregarParametros,
  carregarTabelasVigentes,
  listarAprovacoesColaborador,
  listarFolhasCalculadas,
  listarPendenciasMes,
  persistirFolhaCalculo,
  type FolhaCalculoRegistro,
  type FolhaColaboradorEntrada,
  type FolhaComposicao,
  type PendenciaFolha,
} from '@/services/folhaCalculoService'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
import { buscarFechamento } from '@/services/folhaFechamentoService'
import { cn } from '@/lib/utils'

const brl = (v: number): string => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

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

const badgeTipo = (tipo: FolhaColaboradorEntrada['tipoContratacao']) => {
  if (tipo === 'CLT') return <Badge>CLT</Badge>
  if (tipo === 'Estágio') return <Badge variant="secondary">Estágio</Badge>
  return <Badge variant="outline">{tipo}</Badge>
}

const LinhaComposicao = ({
  rotulo,
  valor,
  destaque,
}: {
  rotulo: string
  valor: string
  destaque?: boolean
}) => (
  <div className={cn('flex items-center justify-between text-sm', destaque && 'font-semibold')}>
    <span className={destaque ? '' : 'text-muted-foreground'}>{rotulo}</span>
    <span className={destaque ? '' : 'tabular-nums'}>{valor}</span>
  </div>
)

const ApuracaoFolhaTab = () => {
  const { toast } = useToast()
  const agora = new Date()
  const [ano, setAno] = useState(agora.getFullYear())
  const [mes, setMes] = useState(agora.getMonth() + 1)
  const [pendencias, setPendencias] = useState<PendenciaFolha[]>([])
  const [calculadas, setCalculadas] = useState<FolhaCalculoRegistro[]>([])
  const [colaboradores, setColaboradores] = useState<FolhaColaboradorEntrada[]>([])
  const [carregando, setCarregando] = useState(true)
  const [calculando, setCalculando] = useState<string | null>(null)
  const [detalhe, setDetalhe] = useState<FolhaComposicao | null>(null)
  const [nomeDetalhe, setNomeDetalhe] = useState('')
  const [competenciaFechada, setCompetenciaFechada] = useState(false)

  const carregar = useCallback(async () => {
    setCarregando(true)
    try {
      const [pends, calcs, fech] = await Promise.all([
        listarPendenciasMes(ano, mes),
        listarFolhasCalculadas(ano, mes),
        buscarFechamento(ano, mes),
      ])
      setCompetenciaFechada(!!fech)
      setPendencias(pends)
      setCalculadas(calcs)
      if (colaboradores.length === 0)
        setColaboradores(
          await pb
            .collection('employees')
            .getFullList({ filter: `status != 'Demitido'` })
            .then((r) => r as unknown as FolhaColaboradorEntrada[]),
        )
    } catch (err) {
      console.error('Erro ao carregar apuração da folha:', err)
      toast({ title: 'Erro ao carregar apuração', variant: 'destructive' })
    } finally {
      setCarregando(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ano, mes])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const calcular = async (p: PendenciaFolha) => {
    if (competenciaFechada) {
      toast({
        title: 'Competência fechada',
        description: 'A folha desta competência já foi fechada e não pode ser recalculada.',
        variant: 'destructive',
      })
      return
    }
    setCalculando(p.colaboradorId)
    try {
      const refYyyymmdd = `${ano}-${String(mes).padStart(2, '0')}-28`
      const [tabelas, parametros, aprovacoes, empRec] = await Promise.all([
        carregarTabelasVigentes(refYyyymmdd),
        carregarParametros(),
        listarAprovacoesColaborador(p.colaboradorId, ano, mes),
        pb.collection('employees').getOne<FolhaColaboradorEntrada>(p.colaboradorId),
      ])
      const entrada: FolhaColaboradorEntrada = {
        id: p.colaboradorId,
        nome: p.nome,
        tipoContratacao: empRec.tipoContratacao ?? p.tipoContratacao,
        salarioBase: Number(empRec.salarioBase ?? p.salarioBase),
        beneficios: (Array.isArray(empRec.beneficios) ? empRec.beneficios : []).map((b) => ({
          nome: String(b.nome ?? ''),
          valor: Number(b.valor ?? 0),
          desconto_percentual: Number(b.desconto_percentual ?? 0),
          ativo: b.ativo !== false,
        })),
        aprovacoes,
      }
      const composicao = calcularFolha(entrada, tabelas, parametros, refYyyymmdd)
      await persistirFolhaCalculo({ id: p.colaboradorId, nome: p.nome, ano, mes }, composicao)
      setDetalhe(composicao)
      setNomeDetalhe(p.nome)
      toast({ title: `Folha de ${p.nome} calculada — líquido ${brl(composicao.valorLiquido)}` })
      await carregar()
    } catch (err) {
      console.error('Erro ao calcular folha:', err)
      toast({
        title: `Erro ao calcular folha de ${p.nome}`,
        description: err instanceof Error ? err.message : 'Verifique tabelas legais e aprovações',
        variant: 'destructive',
      })
    } finally {
      setCalculando(null)
    }
  }

  const mostrarDetalhe = (r: FolhaCalculoRegistro) => {
    setNomeDetalhe(r.nomeColaborador)
    setDetalhe({
      tipoContratacao: r.tipoContratacao,
      salarioBase: r.salarioBase,
      valorHora: r.valorHora,
      minutosExtrasPagar: r.minutosExtrasPagar,
      minutosExtrasBanco: r.minutosExtrasBanco,
      valorHorasExtras: r.valorHorasExtras,
      minutosFaltas: r.minutosFaltas,
      descontoFaltas: r.descontoFaltas,
      totalBeneficios: r.totalBeneficios,
      descontoBeneficios: r.descontoBeneficios,
      baseInss: r.baseInss,
      aliquotaInss: r.aliquotaInss,
      inss: r.inss,
      baseIrrf: r.baseIrrf,
      irrf: r.irrf,
      fgts: r.fgts,
      totalBruto: r.totalBruto,
      totalDescontos: r.totalDescontos,
      valorLiquido: r.valorLiquido,
      tabelasVigentes: r.tabelasVigentes,
    })
  }

  const totalLiquido = calculadas.reduce((s, r) => s + r.valorLiquido, 0)
  const totalFgts = calculadas.reduce((s, r) => s + r.fgts, 0)

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            Competência
            {competenciaFechada && (
              <Badge className="bg-emerald-100 text-emerald-800">FECHADA — travada</Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="apur-mes">Mês</Label>
            <Select value={String(mes)} onValueChange={(v) => setMes(Number(v))}>
              <SelectTrigger id="apur-mes" className="w-40">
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
            <Label htmlFor="apur-ano">Ano</Label>
            <Input
              id="apur-ano"
              type="number"
              className="w-28"
              value={ano}
              onChange={(e) => setAno(Number(e.target.value) || agora.getFullYear())}
            />
          </div>
          <div className="ml-auto flex gap-4 text-sm">
            <div>
              <p className="text-muted-foreground">Colaboradores</p>
              <p className="text-lg font-semibold tabular-nums">{calculadas.length}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Líquido total</p>
              <p className="text-lg font-semibold tabular-nums">{brl(totalLiquido)}</p>
            </div>
            <div>
              <p className="text-muted-foreground">FGTS apurado</p>
              <p className="text-lg font-semibold tabular-nums">{brl(totalFgts)}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {carregando ? (
        <p className="p-4 text-sm text-muted-foreground">Carregando apuração…</p>
      ) : pendencias.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">
          Nenhuma pendência nesta competência — sem aprovações de folha nem cálculos gravados.
        </p>
      ) : (
        <div className="space-y-2">
          {pendencias.map((p) => {
            const calc = calculadas.find((c) => c.colaborador === p.colaboradorId)
            return (
              <Card key={p.colaboradorId}>
                <CardContent className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{p.nome}</span>
                      {badgeTipo(p.tipoContratacao)}
                      {p.temAprovacoes && <Badge variant="secondary">com aprovações</Badge>}
                      {p.calculada ? (
                        <Badge variant="default">calculada</Badge>
                      ) : (
                        <Badge variant="destructive">pendente</Badge>
                      )}
                    </div>
                    {calc && (
                      <p className="text-xs text-muted-foreground">
                        Bruto {brl(calc.totalBruto)} · Descontos {brl(calc.totalDescontos)} ·{' '}
                        <span className="font-semibold text-foreground">
                          Líquido {brl(calc.valorLiquido)}
                        </span>
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    {calc && (
                      <Button size="sm" variant="ghost" onClick={() => mostrarDetalhe(calc)}>
                        Detalhar
                      </Button>
                    )}
                    <Button
                      size="sm"
                      onClick={() => void calcular(p)}
                      disabled={calculando !== null || competenciaFechada}
                      title={
                        competenciaFechada
                          ? 'Competência fechada — folha travada contra recálculo'
                          : undefined
                      }
                    >
                      {calculando === p.colaboradorId
                        ? 'Calculando…'
                        : p.calculada
                          ? 'Regenerar'
                          : 'Calcular'}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* ---- composição detalhada ---- */}
      {detalhe && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              Composição — {nomeDetalhe} {badgeTipo(detalhe.tipoContratacao)}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            {detalhe.tipoContratacao === 'CLT' && (
              <>
                <LinhaComposicao rotulo="Salário base" valor={brl(detalhe.salarioBase)} />
                <LinhaComposicao
                  rotulo={`Horas extras (${detalhe.minutosExtrasPagar} min pagar / ${detalhe.minutosExtrasBanco} min banco)`}
                  valor={brl(detalhe.valorHorasExtras)}
                />
                {detalhe.totalBeneficios > 0 && (
                  <LinhaComposicao
                    rotulo={`Benefícios (desconto ${brl(detalhe.descontoBeneficios)})`}
                    valor={brl(detalhe.totalBeneficios)}
                  />
                )}
                {detalhe.descontoFaltas > 0 && (
                  <LinhaComposicao
                    rotulo={`Faltas (${detalhe.minutosFaltas} min)`}
                    valor={`− ${brl(detalhe.descontoFaltas)}`}
                  />
                )}
                <LinhaComposicao rotulo="Total bruto" valor={brl(detalhe.totalBruto)} destaque />
                <LinhaComposicao
                  rotulo={`INSS (${(detalhe.aliquotaInss * 100).toFixed(1)}% sobre ${brl(detalhe.baseInss)})`}
                  valor={`− ${brl(detalhe.inss)}`}
                />
                {detalhe.irrf > 0 && (
                  <LinhaComposicao
                    rotulo={`IRRF (base ${brl(detalhe.baseIrrf)})`}
                    valor={`− ${brl(detalhe.irrf)}`}
                  />
                )}
                <LinhaComposicao
                  rotulo="Total descontos"
                  valor={brl(detalhe.totalDescontos)}
                  destaque
                />
                <LinhaComposicao
                  rotulo="FGTS (apurado, não descontado)"
                  valor={brl(detalhe.fgts)}
                />
                <LinhaComposicao rotulo="LÍQUIDO" valor={brl(detalhe.valorLiquido)} destaque />
              </>
            )}
            {detalhe.tipoContratacao !== 'CLT' && (
              <>
                <LinhaComposicao
                  rotulo={detalhe.tipoContratacao === 'Estágio' ? 'Bolsa' : 'Repasse'}
                  valor={brl(detalhe.salarioBase)}
                  destaque
                />
                <p className="pt-1 text-xs text-muted-foreground">
                  {detalhe.tipoContratacao === 'Estágio'
                    ? 'Estágio: repasse integral — sem INSS/IRRF (bolsa isenta) e sem FGTS.'
                    : 'Repasse integral, sem encargos trabalhistas (INSS/IRRF/FGTS não se aplicam).'}
                </p>
              </>
            )}
            {(detalhe.tabelasVigentes.inss || detalhe.tabelasVigentes.fgts) && (
              <p className="pt-2 text-xs text-muted-foreground">
                Tabelas vigentes — INSS {detalhe.tabelasVigentes.inss || '—'} · IRRF{' '}
                {detalhe.tabelasVigentes.irrf || '—'} · FGTS {detalhe.tabelasVigentes.fgts || '—'}
              </p>
            )}
            <div className="flex justify-end pt-2">
              <Button size="sm" variant="outline" onClick={() => setDetalhe(null)}>
                Fechar
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

export default ApuracaoFolhaTab
