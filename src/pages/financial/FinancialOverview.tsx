import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { InvoiceModel, ExpenseModel } from '@/types/erp'
import { formatCurrency, formatPercent } from '@/lib/formatters'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  DollarSign,
  Receipt,
  TrendingDown,
  TrendingUp,
  Percent,
  ChevronRight,
  ArrowUpRight,
  ArrowDownLeft,
  Building2,
  PieChart,
} from 'lucide-react'

export default function FinancialOverview() {
  const [invoices, setInvoices] = useState<InvoiceModel[]>([])
  const [expenses, setExpenses] = useState<ExpenseModel[]>([])
  const [loading, setLoading] = useState(true)

  const loadData = async () => {
    setLoading(true)
    try {
      const [invRes, expRes] = await Promise.all([
        pb.collection('invoices').getFullList<InvoiceModel>({
          sort: '-created',
          expand: 'cliente',
        }),
        pb.collection('expenses').getFullList<ExpenseModel>({ sort: '-data' }),
      ])
      setInvoices(invRes)
      setExpenses(expRes)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const currentMonth = new Date().toISOString().slice(0, 7)

  // Métricas de faturamento (com suporte a faturas bipartidas e sem duplicação de filhas)
  const faturamento = useMemo(() => {
    let recebido = 0
    let aReceber = 0
    let totalEmitido = 0
    let margemSoma = 0
    let countMargem = 0

    invoices.forEach((inv) => {
      // Evitar somar filhas desdobradas se a fatura mãe já constar na lista
      if (inv.fatura_pai && invoices.some((m) => m.id === inv.fatura_pai)) {
        return
      }

      const val = inv.valor || 0
      const isThisMonth =
        inv.data_emissao?.startsWith(currentMonth) || inv.created?.startsWith(currentMonth)

      if (isThisMonth) {
        totalEmitido += val
      }

      const isBipartida =
        inv.nota_divisao === 'mae' ||
        (Boolean(inv.valor_produtos && inv.valor_servicos) &&
          (inv.valor_produtos || 0) > 0 &&
          (inv.valor_servicos || 0) > 0)

      if (isBipartida) {
        const valProd = inv.valor_produtos || val * 0.5
        const valServ = inv.valor_servicos || val * 0.5
        const prodPago =
          inv.status_produto === 'Pago' ||
          inv.status === 'Paga' ||
          invoices.some(
            (c) =>
              c.fatura_pai === inv.id &&
              (c.nota_divisao === 'desdobrada_produto' || c.tipo === 'produto') &&
              c.status === 'Paga',
          )
        const servPago =
          inv.status_servico === 'Pago' ||
          inv.status === 'Paga' ||
          invoices.some(
            (c) =>
              c.fatura_pai === inv.id &&
              (c.nota_divisao === 'desdobrada_servico' || c.tipo === 'servico') &&
              c.status === 'Paga',
          )

        if (prodPago) {
          recebido += valProd
        } else if (inv.status !== 'Cancelada') {
          aReceber += valProd
        }

        if (servPago) {
          recebido += valServ
        } else if (inv.status !== 'Cancelada') {
          aReceber += valServ
        }
      } else {
        if (inv.status === 'Paga') {
          recebido += val
        } else if (inv.status === 'Parcialmente Paga') {
          recebido += val * 0.5
          aReceber += val * 0.5
        } else if (inv.status !== 'Cancelada') {
          aReceber += val
        }
      }

      if (inv.margem !== undefined && inv.margem !== null) {
        margemSoma += inv.margem
        countMargem++
      }
    })

    const margemMedia = countMargem > 0 ? margemSoma / countMargem : 0

    return { recebido, aReceber, totalEmitido, margemMedia }
  }, [invoices, currentMonth])

  // Métricas de despesas
  const totalDespesas = useMemo(() => {
    return expenses
      .filter((e) => e.data?.startsWith(currentMonth) || e.created?.startsWith(currentMonth))
      .reduce((acc, curr) => acc + (curr.valor || 0), 0)
  }, [expenses, currentMonth])

  const saldoLiquido = faturamento.recebido - totalDespesas

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Painel Financeiro & DRE Resumido
          </h2>
          <p className="text-xs text-slate-500">
            Visão consolidada de receitas faturadas, a receber, custos operacionais e margem média
            do negócio.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/financeiro/faturas">
            <Button
              size="sm"
              className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs"
            >
              <Receipt className="mr-1.5 h-3.5 w-3.5" /> Gerenciar Faturas
            </Button>
          </Link>
          <Link to="/financeiro/despesas">
            <Button size="sm" variant="outline" className="text-xs border-slate-300">
              <TrendingDown className="mr-1.5 h-3.5 w-3.5" /> Controle de Despesas
            </Button>
          </Link>
          <Link to="/financeiro/projetos">
            <Button
              size="sm"
              variant="outline"
              className="text-xs border-teal-300 text-teal-800 bg-teal-50/50 hover:bg-teal-50"
            >
              <Building2 className="mr-1.5 h-3.5 w-3.5 text-teal-700" /> Custos de Projetos / Obras
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link to="/financeiro/faturas" className="block">
          <Card className="border-slate-200 shadow-sm hover:border-teal-400 hover:shadow-md transition-all cursor-pointer">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-semibold text-slate-500 uppercase">
                Recebido no Mês
              </CardTitle>
              <div className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <ArrowDownLeft className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-emerald-700 font-mono">
                {formatCurrency(faturamento.recebido)}
              </div>
              <span className="text-[11px] text-slate-400">Faturas com status "Paga"</span>
            </CardContent>
          </Card>
        </Link>

        <Link to="/financeiro/faturas" className="block">
          <Card className="border-slate-200 shadow-sm hover:border-teal-400 hover:shadow-md transition-all cursor-pointer">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-semibold text-slate-500 uppercase">
                A Receber / Em Aberto
              </CardTitle>
              <div className="h-8 w-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                <DollarSign className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-amber-700 font-mono">
                {formatCurrency(faturamento.aReceber)}
              </div>
              <span className="text-[11px] text-slate-400">Emitidas e Rascunhos do mês</span>
            </CardContent>
          </Card>
        </Link>

        <Link to="/financeiro/despesas" className="block">
          <Card className="border-slate-200 shadow-sm hover:border-rose-400 hover:shadow-md transition-all cursor-pointer">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-semibold text-slate-500 uppercase">
                Despesas do Mês
              </CardTitle>
              <div className="h-8 w-8 rounded-lg bg-rose-50 text-rose-700 flex items-center justify-center">
                <ArrowUpRight className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-rose-700 font-mono">
                {formatCurrency(totalDespesas)}
              </div>
              <span className="text-[11px] text-slate-400">Gastos operacionais e tributários</span>
            </CardContent>
          </Card>
        </Link>

        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase">
              Margem Média Bruta
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center">
              <Percent className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-teal-800 font-mono">
              {formatPercent(faturamento.margemMedia)}
            </div>
            <span className="text-[11px] text-slate-400">Calculada sobre as faturas geradas</span>
          </CardContent>
        </Card>
      </div>

      {/* Saldo Líquido do Mês Banner */}
      <Card className="border-teal-200 bg-gradient-to-r from-teal-900 to-slate-900 text-white shadow-md">
        <CardContent className="p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <span className="text-xs font-semibold text-teal-300 uppercase tracking-wider">
              Resultado Financeiro do Período (Líquido)
            </span>
            <div className="text-3xl font-extrabold font-mono mt-1">
              {formatCurrency(saldoLiquido)}
            </div>
            <p className="text-xs text-slate-300 mt-1">
              (Total Recebido: {formatCurrency(faturamento.recebido)}) − (Total Despesas:{' '}
              {formatCurrency(totalDespesas)})
            </p>
          </div>

          <div className="flex gap-2">
            <Link to="/financeiro/faturas/novo">
              <Button
                size="sm"
                className="bg-amber-500 hover:bg-amber-600 text-slate-900 font-semibold text-xs"
              >
                + Nova Fatura
              </Button>
            </Link>
            <Link to="/financeiro/despesas/novo">
              <Button
                size="sm"
                variant="secondary"
                className="bg-slate-800 hover:bg-slate-700 text-white text-xs"
              >
                + Nova Despesa
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* Banner de Controle de Custos por Projeto & Obra */}
      <Card className="border-slate-200 bg-white shadow-xs">
        <CardContent className="p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-teal-50 text-teal-700 rounded-lg shrink-0">
              <Building2 className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Controle de Custos por Projeto &amp; Obras
              </h3>
              <p className="text-xs text-slate-500">
                Acompanhe se os gastos de cada obra estão dentro da expectativa orçada, aloque itens
                de notas fiscais (total ou parcial), aponte horas trabalhadas e despesas diretas.
              </p>
            </div>
          </div>
          <Link to="/financeiro/projetos">
            <Button size="sm" className="bg-teal-700 hover:bg-teal-800 text-white text-xs shrink-0">
              Acessar Projetos &amp; Obras <ChevronRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  )
}
