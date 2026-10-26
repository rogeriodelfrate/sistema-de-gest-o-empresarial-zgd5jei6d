import React, { useState, useMemo } from 'react'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Select as UiSelect,
  SelectContent as UiSelectContent,
  SelectItem as UiSelectItem,
  SelectTrigger as UiSelectTrigger,
  SelectValue as UiSelectValue,
} from '@/components/ui/select'
import {
  ShieldAlert,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  Wrench,
  FileText,
  RotateCcw,
  ArrowRight,
  Truck,
  Car,
  Paperclip,
} from 'lucide-react'
import { VehicleUsageLogModel, VehicleSinistroProcedureModel, VehicleModel } from '@/types/erp'
import { formatCurrency, formatDate, formatDateTime } from '@/lib/formatters'
import { listAvariaAnexosCountByUsageLogs } from '@/services/fleetDamageAttachmentService'
import { MOBILE_TOUCH_TARGET, MOBILE_CARD_CLASS } from '@/components/mobile/MobileErgonomics'

interface SinistroPendenciasCardProps {
  sinistroLogs: VehicleUsageLogModel[]
  procedures: VehicleSinistroProcedureModel[]
  vehicles: VehicleModel[]
  canManage: boolean
  onOpenSinistroProcedure: (log: VehicleUsageLogModel) => void
}

export const SinistroPendenciasCard: React.FC<SinistroPendenciasCardProps> = ({
  sinistroLogs,
  procedures,
  vehicles,
  canManage,
  onOpenSinistroProcedure,
}) => {
  // Filtros
  const [dataInicio, setDataInicio] = useState<string>(() => {
    const d = new Date()
    d.setDate(d.getDate() - 60)
    return d.toISOString().split('T')[0]
  })
  const [dataFim, setDataFim] = useState<string>(() => {
    return new Date().toISOString().split('T')[0]
  })
  const [filtroVeiculo, setFiltroVeiculo] = useState<string>('todos')
  const [filtroSituacao, setFiltroSituacao] = useState<string>('nao_finalizados')

  // Contagem agregada de anexos por sinistro (usage_log)
  const [anexosCounts, setAnexosCounts] = useState<Record<string, number>>({})

  React.useEffect(() => {
    let isMounted = true
    const logIds = sinistroLogs.map((l) => l.id).filter(Boolean)
    if (logIds.length === 0) {
      setAnexosCounts({})
      return
    }

    listAvariaAnexosCountByUsageLogs(logIds)
      .then((counts) => {
        if (isMounted) {
          setAnexosCounts(counts)
        }
      })
      .catch((err) => {
        console.warn('Erro ao carregar contagem de anexos de sinistros:', err)
      })

    return () => {
      isMounted = false
    }
  }, [sinistroLogs])

  const hojeStr = new Date().toISOString().split('T')[0]

  // Mapear procedimentos por usage_log
  const proceduresByLogId = useMemo(() => {
    const map = new Map<string, VehicleSinistroProcedureModel>()
    procedures.forEach((p) => {
      const logId = typeof p.usage_log === 'string' ? p.usage_log : (p.usage_log as any)?.id
      if (logId) {
        map.set(logId, p)
      }
    })
    return map
  }, [procedures])

  // Filtrar ocorrências
  const sinistrosFiltrados = useMemo(() => {
    return sinistroLogs
      .map((log) => {
        const proc = proceduresByLogId.get(log.id)
        const situacaoGeral = proc?.situacao_geral || 'Aberta'
        const responsabilidade = proc?.responsabilidade || 'Sem culpado determinado'
        const checklist = Array.isArray(proc?.acoes_checklist_json) ? proc.acoes_checklist_json : []
        const indenizacoes = Array.isArray(proc?.indenizacoes_json) ? proc.indenizacoes_json : []
        const reparos = Array.isArray(proc?.reparos_veiculos_json) ? proc.reparos_veiculos_json : []

        // Ações atrasadas e pendentes
        const acoesPendentes = checklist.filter((a) => a.status !== 'Concluída')
        const acoesAtrasadas = checklist.filter(
          (a) => a.status !== 'Concluída' && a.prazo && a.prazo < hojeStr,
        )

        // Indenizações em aberto
        const aPagarPendentes = indenizacoes.filter(
          (i) => i.tipo === 'a_pagar' && i.status !== 'Quitada' && i.status !== 'Cancelada',
        )
        const valorAPagarPendente = aPagarPendentes.reduce(
          (acc, i) => acc + (Number(i.valor) || 0),
          0,
        )

        const aReceberPendentes = indenizacoes.filter(
          (i) => i.tipo === 'a_receber' && i.status !== 'Quitada' && i.status !== 'Cancelada',
        )
        const valorAReceberPendente = aReceberPendentes.reduce(
          (acc, i) => acc + (Number(i.valor) || 0),
          0,
        )

        // Reparos em andamento / pendentes
        const reparosPendentes = reparos.filter(
          (r) => r.status !== 'concluido' && r.status !== 'cancelado',
        )

        const seguroAcionado = Boolean(proc?.seguradora_acionada)

        return {
          log,
          proc,
          situacaoGeral,
          responsabilidade,
          seguroAcionado,
          checklist,
          acoesPendentes,
          acoesAtrasadas,
          indenizacoes,
          valorAPagarPendente,
          valorAReceberPendente,
          reparos,
          reparosPendentes,
        }
      })
      .filter((item) => {
        const dataStr = (item.log.data_hora || item.log.created || '').split('T')[0]
        if (dataInicio && dataStr < dataInicio) return false
        if (dataFim && dataStr > dataFim) return false

        if (filtroVeiculo !== 'todos' && item.log.veiculo !== filtroVeiculo) {
          return false
        }

        const isResolvido =
          item.situacaoGeral === 'Finalizada' || item.situacaoGeral === 'Resolvida'
        if (filtroSituacao === 'nao_finalizados' && isResolvido) {
          return false
        }
        if (filtroSituacao === 'finalizados' && !isResolvido) {
          return false
        }
        if (filtroSituacao === 'com_atraso' && item.acoesAtrasadas.length === 0) {
          return false
        }

        return true
      })
  }, [sinistroLogs, proceduresByLogId, dataInicio, dataFim, filtroVeiculo, filtroSituacao, hojeStr])

  // Totalizadores globais
  const estatisticas = useMemo(() => {
    let totalNaoFinalizados = 0
    let totalAcoesAtrasadas = 0
    let totalAcoesPendentes = 0
    let totalAPagar = 0
    let totalAReceber = 0
    let totalReparosPendentes = 0

    sinistrosFiltrados.forEach((item) => {
      if (item.situacaoGeral !== 'Finalizada' && item.situacaoGeral !== 'Resolvida') {
        totalNaoFinalizados += 1
      }
      totalAcoesAtrasadas += item.acoesAtrasadas.length
      totalAcoesPendentes += item.acoesPendentes.length
      totalAPagar += item.valorAPagarPendente
      totalAReceber += item.valorAReceberPendente
      totalReparosPendentes += item.reparosPendentes.length
    })

    return {
      totalNaoFinalizados,
      totalAcoesAtrasadas,
      totalAcoesPendentes,
      totalAPagar,
      totalAReceber,
      totalReparosPendentes,
    }
  }, [sinistrosFiltrados])

  return (
    <Card className="border-slate-200 shadow-sm bg-white">
      <CardHeader className="pb-3 border-b border-slate-100">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-rose-100 text-rose-800">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                Relatório de Pendências de Sinistros
                <Badge
                  variant="outline"
                  className={`${
                    estatisticas.totalNaoFinalizados > 0
                      ? 'bg-rose-50 text-rose-800 border-rose-300'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  } text-xs font-semibold`}
                >
                  {estatisticas.totalNaoFinalizados} em acompanhamento
                </Badge>
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Acompanhamento contínuo de sinistros até finalização: acionamento do seguro, reparos
                veiculares e quitação de indenizações
              </CardDescription>
            </div>
          </div>

          {/* Filtros rápidos: Período, Situação e Viatura */}
          <div className="flex flex-wrap items-center gap-2 pt-1 lg:pt-0">
            <div className="flex items-center gap-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md px-2 py-1">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              <span className="text-slate-500 font-medium text-[11px]">De:</span>
              <input
                type="date"
                value={dataInicio}
                onChange={(e) => setDataInicio(e.target.value)}
                className="bg-transparent text-slate-800 font-mono text-xs focus:outline-none"
              />
              <span className="text-slate-500 font-medium text-[11px]">Até:</span>
              <input
                type="date"
                value={dataFim}
                onChange={(e) => setDataFim(e.target.value)}
                className="bg-transparent text-slate-800 font-mono text-xs focus:outline-none"
              />
            </div>

            <UiSelect value={filtroSituacao} onValueChange={setFiltroSituacao}>
              <UiSelectTrigger className="h-8 text-xs w-[160px] bg-slate-50 border-slate-200">
                <UiSelectValue placeholder="Situação" />
              </UiSelectTrigger>
              <UiSelectContent>
                <UiSelectItem value="nao_finalizados">Só Não Finalizados</UiSelectItem>
                <UiSelectItem value="com_atraso">Com Ações Atrasadas</UiSelectItem>
                <UiSelectItem value="finalizados">Só Finalizados</UiSelectItem>
                <UiSelectItem value="todos">Todos os Sinistros</UiSelectItem>
              </UiSelectContent>
            </UiSelect>

            <UiSelect value={filtroVeiculo} onValueChange={setFiltroVeiculo}>
              <UiSelectTrigger className="h-8 text-xs w-[160px] bg-slate-50 border-slate-200">
                <UiSelectValue placeholder="Viatura" />
              </UiSelectTrigger>
              <UiSelectContent>
                <UiSelectItem value="todos">Todas as Viaturas</UiSelectItem>
                {vehicles.map((v) => (
                  <UiSelectItem key={v.id} value={v.id}>
                    {v.placa} - {v.marca_modelo || (v as any).modelo || 'Veículo'}
                  </UiSelectItem>
                ))}
              </UiSelectContent>
            </UiSelect>

            {(filtroSituacao !== 'nao_finalizados' || filtroVeiculo !== 'todos') && (
              <Button
                size="sm"
                variant="ghost"
                className="h-8 px-2 text-xs text-slate-500 hover:text-slate-800"
                onClick={() => {
                  setFiltroSituacao('nao_finalizados')
                  setFiltroVeiculo('todos')
                }}
                title="Redefinir filtros"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>

        {/* Totalizadores de Pendências do Relatório */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-3">
          <div className="p-2.5 rounded-lg bg-rose-50/70 border border-rose-200/70 flex flex-col">
            <span className="text-[10px] font-semibold text-rose-800 uppercase tracking-wider flex items-center gap-1">
              <Clock className="h-3 w-3" /> Sinistros Abertos
            </span>
            <span className="text-xl font-bold text-rose-900 font-mono">
              {estatisticas.totalNaoFinalizados}
            </span>
          </div>

          <div
            className={`p-2.5 rounded-lg border flex flex-col ${
              estatisticas.totalAcoesAtrasadas > 0
                ? 'bg-rose-100/60 border-rose-300'
                : 'bg-slate-50 border-slate-200'
            }`}
          >
            <span
              className={`text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1 ${
                estatisticas.totalAcoesAtrasadas > 0 ? 'text-rose-900 font-bold' : 'text-slate-500'
              }`}
            >
              <AlertTriangle className="h-3 w-3" /> Ações Atrasadas
            </span>
            <span
              className={`text-xl font-bold font-mono ${
                estatisticas.totalAcoesAtrasadas > 0 ? 'text-rose-900' : 'text-slate-800'
              }`}
            >
              {estatisticas.totalAcoesAtrasadas}
            </span>
          </div>

          <div className="p-2.5 rounded-lg bg-blue-50/70 border border-blue-200/60 flex flex-col">
            <span className="text-[10px] font-semibold text-blue-800 uppercase tracking-wider flex items-center gap-1">
              <Wrench className="h-3 w-3" /> Reparos Pendentes
            </span>
            <span className="text-xl font-bold text-blue-900 font-mono">
              {estatisticas.totalReparosPendentes}
            </span>
          </div>

          <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200/60 flex flex-col">
            <span className="text-[10px] font-semibold text-amber-900 uppercase tracking-wider flex items-center gap-1">
              <DollarSign className="h-3 w-3" /> Indenizações a Pagar
            </span>
            <span className="text-sm font-bold text-amber-950 font-mono">
              {formatCurrency(estatisticas.totalAPagar)}
            </span>
          </div>

          <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200/60 flex flex-col">
            <span className="text-[10px] font-semibold text-emerald-900 uppercase tracking-wider flex items-center gap-1">
              <DollarSign className="h-3 w-3" /> A Receber (Seguro)
            </span>
            <span className="text-sm font-bold text-emerald-950 font-mono">
              {formatCurrency(estatisticas.totalAReceber)}
            </span>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-0">
        {/* VISÃO DESKTOP (≥1024px): 100% IDÊNTICA, TABELA COMPLETA */}
        <div className="hidden lg:block overflow-x-auto max-h-[380px]">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 sticky top-0">
              <tr>
                <th className="px-4 py-2.5">Data / Viatura</th>
                <th className="px-3 py-2.5">Condutor</th>
                <th className="px-3 py-2.5">Responsabilidade</th>
                <th className="px-3 py-2.5 text-center">Seguro / BO</th>
                <th className="px-3 py-2.5">Ações Pendentes</th>
                <th className="px-3 py-2.5 text-center">Reparos Veículos</th>
                <th className="px-3 py-2.5 text-right">Indenizações</th>
                <th className="px-3 py-2.5 text-center">Situação</th>
                <th className="px-4 py-2.5 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sinistrosFiltrados.map((item) => {
                const placa = item.log.expand?.veiculo?.placa || 'Sem Placa'
                const marcaModelo =
                  item.log.expand?.veiculo?.marca_modelo ||
                  (item.log.expand?.veiculo as any)?.modelo ||
                  'Veículo'
                const condutor =
                  item.log.expand?.usuario?.name ||
                  (item.log.expand?.usuario as any)?.nome ||
                  'Condutor'

                return (
                  <tr key={item.log.id} className="hover:bg-slate-50/80 transition-colors">
                    {/* Data / Viatura */}
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900 font-mono flex items-center gap-1.5">
                        <Truck className="h-3.5 w-3.5 text-slate-500" />
                        {placa}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[170px]">
                        {marcaModelo}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                        {formatDateTime(item.log.data_hora || item.log.created)}
                      </div>
                    </td>

                    {/* Condutor */}
                    <td className="px-3 py-3">
                      <span className="font-semibold text-slate-800 text-xs block truncate max-w-[130px]">
                        {condutor}
                      </span>
                      {Array.isArray(item.log.avaria_pessoas_envolvidas) &&
                        item.log.avaria_pessoas_envolvidas.length > 0 && (
                          <span className="text-[10px] text-slate-500 block">
                            +{item.log.avaria_pessoas_envolvidas.length} envolvido(s)
                          </span>
                        )}
                    </td>

                    {/* Responsabilidade */}
                    <td className="px-3 py-3 max-w-[160px]">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold truncate max-w-[150px] ${
                          item.responsabilidade === 'Culpa do motorista da empresa'
                            ? 'bg-rose-100 text-rose-800'
                            : item.responsabilidade === 'Culpa de terceiro'
                              ? 'bg-amber-100 text-amber-900'
                              : item.responsabilidade === 'Responsabilidade compartilhada'
                                ? 'bg-purple-100 text-purple-900'
                                : 'bg-slate-100 text-slate-700'
                        }`}
                        title={item.responsabilidade}
                      >
                        {item.responsabilidade}
                      </span>
                      {item.proc?.responsabilidade_detalhe && (
                        <p
                          className="text-[10px] text-slate-500 truncate mt-0.5"
                          title={item.proc.responsabilidade_detalhe}
                        >
                          {item.proc.responsabilidade_detalhe}
                        </p>
                      )}
                    </td>

                    {/* Seguro / BO */}
                    <td className="px-3 py-3 text-center">
                      <div className="flex flex-col items-center gap-1">
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            item.seguroAcionado
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : 'bg-rose-50 text-rose-800 border-rose-300'
                          }`}
                        >
                          {item.seguroAcionado ? 'Seguro Acionado' : 'Seguro Pendente'}
                        </Badge>
                        {item.proc?.numero_bo ? (
                          <span
                            className="text-[10px] font-mono text-slate-600 truncate max-w-[110px]"
                            title={`BO: ${item.proc.numero_bo}`}
                          >
                            BO: {item.proc.numero_bo}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400">Sem BO inf.</span>
                        )}
                      </div>
                    </td>

                    {/* Ações Pendentes com Destaque para Atrasadas */}
                    <td className="px-3 py-3 max-w-[190px]">
                      {item.acoesPendentes.length > 0 ? (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-800 text-xs">
                              {item.acoesPendentes.length} pendência(s)
                            </span>
                            {item.acoesAtrasadas.length > 0 && (
                              <Badge
                                variant="destructive"
                                className="text-[9px] px-1 py-0 uppercase font-bold"
                              >
                                {item.acoesAtrasadas.length} vencida(s)
                              </Badge>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate max-w-[180px]">
                            Próxima: {item.acoesPendentes[0].descricao} (
                            {item.acoesPendentes[0].responsavel || 'Gestão'} -{' '}
                            {formatDate(item.acoesPendentes[0].prazo)})
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 text-emerald-700 text-[11px] font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Ações concluídas
                        </div>
                      )}
                    </td>

                    {/* Reparos de Veículos */}
                    <td className="px-3 py-3 text-center">
                      {item.reparos.length > 0 ? (
                        <div className="flex flex-col items-center">
                          <Badge
                            variant="outline"
                            className={`text-[10px] ${
                              item.reparosPendentes.length > 0
                                ? 'bg-amber-50 text-amber-900 border-amber-300'
                                : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                            }`}
                          >
                            {item.reparosPendentes.length > 0
                              ? `${item.reparosPendentes.length} em reparo`
                              : 'Reparos OK'}
                          </Badge>
                          <span className="text-[10px] text-slate-500 mt-0.5">
                            {item.reparos.length} veículo(s)
                          </span>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400">Nenhum</span>
                      )}
                    </td>

                    {/* Indenizações (A Pagar / A Receber) */}
                    <td className="px-3 py-3 text-right">
                      {item.valorAPagarPendente > 0 && (
                        <div className="text-[11px] font-mono font-bold text-rose-800">
                          - {formatCurrency(item.valorAPagarPendente)}
                        </div>
                      )}
                      {item.valorAReceberPendente > 0 && (
                        <div className="text-[11px] font-mono font-bold text-emerald-800">
                          + {formatCurrency(item.valorAReceberPendente)}
                        </div>
                      )}
                      {item.valorAPagarPendente === 0 && item.valorAReceberPendente === 0 && (
                        <span className="text-[10px] text-slate-400">Quitadas / R$ 0</span>
                      )}
                    </td>

                    {/* Situação Geral */}
                    <td className="px-3 py-3 text-center">
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-bold ${
                          item.situacaoGeral === 'Finalizada' || item.situacaoGeral === 'Resolvida'
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : item.situacaoGeral === 'Aguardando seguro'
                              ? 'bg-purple-100 text-purple-900 border-purple-300'
                              : item.situacaoGeral === 'Em análise'
                                ? 'bg-indigo-100 text-indigo-800 border-indigo-300'
                                : item.situacaoGeral === 'Em andamento'
                                  ? 'bg-blue-100 text-blue-800 border-blue-300'
                                  : 'bg-rose-100 text-rose-800 border-rose-300'
                        }`}
                      >
                        {item.situacaoGeral}
                      </Badge>
                    </td>

                    {/* Botão de Ação: Abrir Ficha */}
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {anexosCounts[item.log.id] > 0 && (
                          <Badge
                            variant="outline"
                            className="bg-indigo-50 text-indigo-800 border-indigo-200 text-[10px] flex items-center gap-1 px-1.5 py-0.5"
                            title={`${anexosCounts[item.log.id]} documento(s) anexado(s) (BO, orçamentos, vistorias)`}
                          >
                            <Paperclip className="h-2.5 w-2.5" />
                            {anexosCounts[item.log.id]}
                          </Badge>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onOpenSinistroProcedure(item.log)}
                          className="h-7 text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-semibold flex items-center gap-1"
                        >
                          <FileText className="h-3 w-3" />
                          Ficha Gestor
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}

              {sinistrosFiltrados.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center gap-1.5">
                      <CheckCircle2 className="h-6 w-6 text-emerald-500" />
                      <span className="text-slate-700 font-medium text-xs">
                        Nenhuma pendência de sinistro encontrada para o filtro selecionado.
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Todas as ocorrências estão em dia ou finalizadas.
                      </span>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* VISÃO MOBILE-FIRST (<1024px): CARDS VERTICAIS ERGONÔMICOS */}
        <div className="block lg:hidden p-3 space-y-3">
          {sinistrosFiltrados.map((item) => {
            const placa = item.log.expand?.veiculo?.placa || 'Sem Placa'
            const marcaModelo =
              item.log.expand?.veiculo?.marca_modelo ||
              (item.log.expand?.veiculo as any)?.modelo ||
              'Veículo'
            const condutor =
              item.log.expand?.usuario?.name ||
              (item.log.expand?.usuario as any)?.nome ||
              'Condutor'

            return (
              <div
                key={`mobile-sinistro-${item.log.id}`}
                className="bg-white rounded-xl border border-slate-200 p-3 space-y-2.5 shadow-xs"
              >
                {/* Cabeçalho */}
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <Truck className="h-4 w-4 text-slate-600" />
                      <span className="font-mono font-bold text-slate-900 text-sm">{placa}</span>
                      <span className="text-xs text-slate-500 truncate max-w-[130px]">
                        {marcaModelo}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Condutor: <strong className="text-slate-800">{condutor}</strong>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1">
                    <Badge
                      variant="outline"
                      className={`text-[10px] font-bold ${
                        item.situacaoGeral === 'Finalizada' || item.situacaoGeral === 'Resolvida'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                          : item.situacaoGeral === 'Aguardando seguro'
                            ? 'bg-purple-100 text-purple-900 border-purple-300'
                            : item.situacaoGeral === 'Em análise'
                              ? 'bg-indigo-100 text-indigo-800 border-indigo-300'
                              : item.situacaoGeral === 'Em andamento'
                                ? 'bg-blue-100 text-blue-800 border-blue-300'
                                : 'bg-rose-100 text-rose-800 border-rose-300'
                      }`}
                    >
                      {item.situacaoGeral}
                    </Badge>
                    <span className="text-[10px] font-mono text-slate-400">
                      {formatDateTime(item.log.data_hora || item.log.created)}
                    </span>
                  </div>
                </div>

                {/* Detalhes de Seguro, Responsabilidade e Pendências */}
                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50/80 p-2 rounded-lg border border-slate-100">
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block font-medium">
                      Seguro & BO
                    </span>
                    <Badge
                      variant="outline"
                      className={`text-[10px] mt-0.5 ${
                        item.seguroAcionado
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : 'bg-rose-50 text-rose-800 border-rose-300'
                      }`}
                    >
                      {item.seguroAcionado ? 'Acionado' : 'Pendente'}
                    </Badge>
                    {item.proc?.numero_bo && (
                      <span className="text-[10px] font-mono text-slate-600 block mt-0.5 truncate">
                        BO: {item.proc.numero_bo}
                      </span>
                    )}
                  </div>

                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block font-medium">
                      Ações & Reparos
                    </span>
                    <span className="font-semibold text-slate-800 block text-xs">
                      {item.acoesPendentes.length} pendência(s)
                    </span>
                    {item.acoesAtrasadas.length > 0 && (
                      <span className="text-[10px] text-rose-600 font-bold block">
                        {item.acoesAtrasadas.length} vencida(s)
                      </span>
                    )}
                  </div>

                  <div className="col-span-2 pt-1 border-t border-slate-200/60 flex items-center justify-between text-xs">
                    <span className="text-[10px] text-slate-500 uppercase font-medium">
                      Indenizações
                    </span>
                    <div className="text-right font-mono">
                      {item.valorAPagarPendente > 0 && (
                        <span className="text-rose-800 font-bold text-xs block">
                          Pagar: -{formatCurrency(item.valorAPagarPendente)}
                        </span>
                      )}
                      {item.valorAReceberPendente > 0 && (
                        <span className="text-emerald-800 font-bold text-xs block">
                          Receber: +{formatCurrency(item.valorAReceberPendente)}
                        </span>
                      )}
                      {item.valorAPagarPendente === 0 && item.valorAReceberPendente === 0 && (
                        <span className="text-slate-400 text-[11px]">R$ 0 quitado</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Botão de Ação Alvo Tátil ≥44px com Badge de Anexos */}
                <div className="pt-1 flex items-center gap-2">
                  {anexosCounts[item.log.id] > 0 && (
                    <Badge
                      variant="outline"
                      className="bg-indigo-50 text-indigo-800 border-indigo-200 text-xs flex items-center gap-1.5 h-11 px-3 shrink-0"
                      title={`${anexosCounts[item.log.id]} documento(s) anexado(s)`}
                    >
                      <Paperclip className="h-3.5 w-3.5" />
                      <span>{anexosCounts[item.log.id]} docs</span>
                    </Badge>
                  )}
                  <Button
                    type="button"
                    onClick={() => onOpenSinistroProcedure(item.log)}
                    className={`flex-1 h-11 ${MOBILE_TOUCH_TARGET} bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 active:scale-95 transition-transform shadow-xs`}
                  >
                    <FileText className="h-4 w-4" />
                    Abrir Ficha de Sinistro
                  </Button>
                </div>
              </div>
            )
          })}

          {sinistrosFiltrados.length === 0 && (
            <div className="py-8 text-center text-slate-400">
              <CheckCircle2 className="h-6 w-6 text-emerald-500 mx-auto mb-1.5" />
              <p className="text-slate-700 font-medium text-xs">
                Nenhuma pendência de sinistro encontrada.
              </p>
              <p className="text-[11px] text-slate-400">Todas as ocorrências estão em dia.</p>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
