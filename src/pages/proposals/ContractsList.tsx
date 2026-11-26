import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { ContractModel } from '@/types/erp'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  ArrowLeft,
  RefreshCw,
  Zap,
  FileText,
  Scale,
  ShieldCheck,
  Play,
  Eraser,
  CalendarCheck,
} from 'lucide-react'
import { BotaoAcao } from '@/components/common/BotaoAcao'
import { ContractPdfPreviewDialog } from '@/components/documents/ContractPdfPreviewDialog'
import { ContractTerminationModal } from '@/components/contracts/ContractTerminationModal'
import { ContractValidationDialog } from '@/components/contracts/ContractValidationDialog'
import { RunRoutineModal } from '@/components/contracts/RunRoutineModal'
import { ContractEncerrarModal } from '@/components/contracts/ContractEncerrarModal'
import { contractRoutineService } from '@/services/contractRoutineService'
import { nomeFantasiaCliente } from './nomeFantasiaCliente'
import { unidadeDoEndereco, unidadePrincipalDaLista } from './unidadeCliente'
import { listClientAddresses } from '@/services/clientAddressService'
import { normalizeSearchText } from '@/lib/productSearch'
import { Building2 } from 'lucide-react'
import type { ClientAddressModel } from '@/types/erp'

export default function ContractsList() {
  const [contracts, setContracts] = useState<ContractModel[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [deleteId, setDeleteId] = useState<string | null>(null)

  // Modais de Validação e Rotina
  const [validationDialogOpen, setValidationDialogOpen] = useState(false)
  const [selectedContractForValidation, setSelectedContractForValidation] =
    useState<ContractModel | null>(null)
  const [runRoutineModalOpen, setRunRoutineModalOpen] = useState(false)

  // Estados dos modais de PDF e Multa Rescisória
  const [previewContract, setPreviewContract] = useState<ContractModel | null>(null)
  const [terminationContract, setTerminationContract] = useState<ContractModel | null>(null)
  const [encerrarContract, setEncerrarContract] = useState<ContractModel | null>(null)
  const [cleaningUp, setCleaningUp] = useState(false)

  // Unidades (endereços) dos clientes, para exibir a unidade junto ao nome fantasia.
  // Somente leitura/exibição — nenhum dado é gravado (pedido do usuário, v0.0.819).
  const [enderecosClientes, setEnderecosClientes] = useState<ClientAddressModel[]>([])

  const { user, isAdmin, isGestor, isSupervisor, isConsultor, hasPermission } = useAuth()
  const { toast } = useToast()

  const loadContracts = async () => {
    setLoading(true)
    try {
      const res = await pb.collection('contracts').getFullList<ContractModel>({
        sort: '-created',
        // v0.0.819: expand da unidade (endereco_execucao) para exibir junto ao nome fantasia
        expand: 'cliente,vendedor,endereco_execucao',
      })
      setContracts(res)
      // Unidades dos clientes envolvidos (fallback: unidade principal quando o
      // contrato não tem unidade própria). Carregadas em paralelo, sem bloquear a lista.
      setEnderecosClientes([])
      const clienteIds = Array.from(new Set(res.map((c) => c.expand?.cliente?.id || c.cliente)))
      const listas = await Promise.all(clienteIds.map((id) => listClientAddresses(id)))
      setEnderecosClientes(listas.flat())
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao carregar contratos', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadContracts()
  }, [])

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('contracts').delete(deleteId)
      toast({ title: 'Contrato removido com sucesso.' })
      setDeleteId(null)
      loadContracts()
    } catch (err: any) {
      toast({ title: 'Erro ao remover', description: err?.message, variant: 'destructive' })
    }
  }

  const handleCleanupEmptyItems = async () => {
    setCleaningUp(true)
    try {
      const res = await contractRoutineService.cleanupEmptyItems()
      if (res.ok) {
        toast({
          title: 'Limpeza de Linhas Vazias Concluída',
          description:
            res.total_linhas_removidas > 0
              ? `${res.total_linhas_removidas} linhas vazias removidas em ${res.total_contratos_limpos} contrato(s) (${res.contratos_limpos.map((c) => c.numero).join(', ')}).`
              : 'Nenhuma linha vazia encontrada. Todos os contratos já estavam limpos.',
        })
        loadContracts()
      } else {
        toast({
          title: 'Erro na limpeza',
          description: res.error || 'Não foi possível limpar linhas vazias.',
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao limpar',
        description: err?.message || 'Falha na comunicação com o servidor',
        variant: 'destructive',
      })
    } finally {
      setCleaningUp(false)
    }
  }

  const filtered = contracts.filter((c) => {
    // Regra de Acesso Personalizado para Consultor Comercial:
    if (!isAdmin && !isGestor && !isSupervisor && isConsultor) {
      if (c.vendedor && c.vendedor !== user?.id) {
        return false
      }
    }

    // Busca por cliente aceita nome fantasia (identificação principal) OU razão social
    // v0.0.819: também aceita o nome da UNIDADE (do contrato ou a principal do cliente),
    // normalizada sem acentos/pontuação (mesmo padrão da aba de propostas)
    const searchLower = search.toLowerCase()
    const cliente = c.expand?.cliente
    const clienteId = c.expand?.cliente?.id || c.cliente || ''
    const nomeUnidade =
      unidadeDoEndereco(c.expand?.endereco_execucao) ||
      unidadePrincipalDaLista(enderecosClientes, clienteId)
    const unidadeNormalizada = normalizeSearchText(nomeUnidade || '')
    const buscaNormalizada = normalizeSearchText(search)
    const matchesSearch =
      c.numero.toLowerCase().includes(searchLower) ||
      (c.nome || '').toLowerCase().includes(searchLower) ||
      (cliente ? nomeFantasiaCliente(cliente).toLowerCase().includes(searchLower) : false) ||
      (cliente?.nome_razao || '').toLowerCase().includes(searchLower) ||
      (unidadeNormalizada ? unidadeNormalizada.includes(buscaNormalizada) : false)
    const matchesStatus = statusFilter === 'all' || c.status === statusFilter
    return matchesSearch && matchesStatus
  })

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/propostas-contratos">
            <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Contratos & Recorrência
            </h2>
            <p className="text-xs text-slate-500">
              Gerencie contratos vigentes com automação horária para faturamento e emissão de notas.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {(isAdmin || isGestor) && (
            <Button
              size="sm"
              variant="outline"
              disabled={cleaningUp}
              onClick={handleCleanupEmptyItems}
              className="border-slate-300 text-slate-700 hover:bg-slate-100 font-medium text-xs gap-1.5"
              title="Varre todos os contratos e remove apenas linhas completamente vazias da composição de itens"
            >
              <Eraser className="h-3.5 w-3.5 text-slate-600" />
              {cleaningUp ? 'Limpando...' : 'Limpar Linhas Vazias'}
            </Button>
          )}

          <Button
            size="sm"
            variant="outline"
            onClick={() => setRunRoutineModalOpen(true)}
            className="border-teal-700/50 text-teal-800 hover:bg-teal-50 font-medium text-xs gap-1.5"
            title="Executar ou simular varredura de contratos ativos para faturamento e emissão"
          >
            <Play className="h-3.5 w-3.5 text-teal-700" /> Rodar Rotina de Contratos Agora
          </Button>

          {hasPermission('propostas_contratos', 'incluir') && (
            <Link to="/propostas-contratos/contratos/novo">
              <Button
                size="sm"
                className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Contrato
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                type="search"
                placeholder="Buscar por número, nome, cliente ou unidade..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 text-xs h-9"
                aria-label="Buscar contratos"
              />
            </div>
            <div>
              <select
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">Todos os Status</option>
                <option value="Ativo">Ativo</option>
                <option value="Pausado">Pausado</option>
                <option value="Encerrado">Encerrado</option>
                <option value="Cancelado">Cancelado</option>
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Número</th>
                  <th className="px-4 py-3">Contrato / Objeto</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3 text-right">Valor Mensal</th>
                  <th className="px-4 py-3">Período</th>
                  <th className="px-4 py-3 text-center">Automação NF</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3.5 font-mono font-semibold text-teal-900">
                      {c.numero}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="font-semibold text-slate-900 block">
                        {c.nome || 'Contrato Padrão'}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span className="inline-block text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                          {c.tipo_contrato === 'Outro' && c.tipo_contrato_outro?.trim()
                            ? `Outro (${c.tipo_contrato_outro.trim()})`
                            : c.tipo_contrato || 'Contrato'}
                        </span>
                      </div>
                      {c.descricao && (
                        <span className="text-[11px] text-slate-400 block truncate max-w-[240px] mt-0.5">
                          {c.descricao}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-800">
                      {(() => {
                        const cliente = c.expand?.cliente
                        const clienteId = cliente?.id || c.cliente || ''
                        const nomeUnidade =
                          unidadeDoEndereco(c.expand?.endereco_execucao) ||
                          unidadePrincipalDaLista(enderecosClientes, clienteId)
                        return (
                          <>
                            <span className="block">
                              {cliente ? nomeFantasiaCliente(cliente) : '-'}
                            </span>
                            {nomeUnidade && (
                              <span
                                className="text-[10px] text-teal-700 font-medium flex items-center gap-1 mt-0.5"
                                title={`Unidade: ${nomeUnidade}`}
                              >
                                <Building2 className="h-3 w-3 shrink-0" />
                                {nomeUnidade}
                              </span>
                            )}
                          </>
                        )
                      })()}
                      {c.expand?.cliente?.nome_razao?.trim() &&
                        c.expand.cliente.nome_razao.trim() !==
                          nomeFantasiaCliente(c.expand.cliente) && (
                          <span
                            className="text-[10px] text-slate-400 block truncate max-w-[240px] mt-0.5"
                            title={`Razão social: ${c.expand.cliente.nome_razao}`}
                          >
                            {c.expand.cliente.nome_razao}
                          </span>
                        )}
                    </td>
                    <td className="px-4 py-3.5 text-right font-bold text-slate-900">
                      {formatCurrency(c.valor_mensal)}
                    </td>
                    <td className="px-4 py-3.5 text-slate-500">
                      {formatDate(c.data_inicio)} até{' '}
                      {c.data_fim ? formatDate(c.data_fim) : 'Indeterminado'}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      {c.recorrente && c.automatico ? (
                        <Badge className="bg-teal-100 text-teal-800 border-teal-200 flex items-center gap-1 mx-auto w-fit">
                          <Zap className="h-3 w-3 text-amber-500" />
                          <span>
                            {c.intervalo || 'Mensal'} (Dia {c.dia_referencia || 1})
                          </span>
                        </Badge>
                      ) : (
                        <span className="text-slate-400 text-[11px]">Manual</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      {c.status === 'Encerrado' && c.data_fim ? (
                        <Badge
                          className="bg-slate-100 text-slate-700 border border-slate-300 flex flex-col items-center gap-0.5 mx-auto w-fit py-1"
                          title={`Contrato encerrado em ${formatDate(c.data_fim)}`}
                        >
                          <span className="flex items-center gap-1">
                            <CalendarCheck className="h-3 w-3 text-slate-500" />
                            Encerrado
                          </span>
                          <span className="text-[10px] font-semibold text-slate-500">
                            em {formatDate(c.data_fim)}
                          </span>
                        </Badge>
                      ) : (
                        <Badge
                          className={
                            c.status === 'Ativo'
                              ? 'bg-emerald-100 text-emerald-800'
                              : c.status === 'Pausado'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-700'
                          }
                        >
                          {c.status || 'Ativo'}
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right space-x-1 whitespace-nowrap">
                      {/* BOTÃO DE VALIDAÇÃO DE PRONTIDÃO PARA EMISSÃO */}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSelectedContractForValidation(c)
                          setValidationDialogOpen(true)
                        }}
                        className="h-7 text-xs border-emerald-300 text-emerald-800 bg-emerald-50/60 hover:bg-emerald-100"
                        title="Validar pronto para emissão: audita NCM, impostos, tomador, itens e e-mails"
                      >
                        <ShieldCheck className="mr-1 h-3 w-3 text-emerald-600" /> Validar Emissão
                      </Button>

                      {/* BOTÃO DO DOCUMENTO FORMAL / PDF DO CONTRATO */}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPreviewContract(c)}
                        className="h-7 text-xs border-blue-200 text-blue-800 hover:bg-blue-50"
                        title="Ver e Baixar Minuta Formal do Contrato (PDF com todas as cláusulas)"
                      >
                        <FileText className="mr-1 h-3 w-3" /> Minuta PDF
                      </Button>

                      {/* BOTÃO DE RESCISÃO: COM MULTA P/ EQUIPAMENTOS OU AVISO PRÉVIO P/ SERVIÇOS */}
                      <BotaoAcao
                        estado={
                          c.status === 'Cancelado' || c.status === 'Encerrado'
                            ? 'executada'
                            : 'disponivel'
                        }
                        labelDisponivel={
                          c.tipo_contrato === 'Locação de Equipamentos' ||
                          c.modalidade === 'Locação'
                            ? 'Rescisão & Multa'
                            : 'Rescisão (Aviso Prévio)'
                        }
                        labelExecutada={c.status === 'Cancelado' ? 'Cancelado ✓' : 'Encerrado ✓'}
                        iconDisponivel={<Scale className="mr-1 h-3 w-3 text-amber-700" />}
                        variantDisponivel="outline"
                        className={`h-7 text-xs ${
                          c.tipo_contrato === 'Locação de Equipamentos' ||
                          c.modalidade === 'Locação'
                            ? 'border-amber-300 text-amber-900 bg-amber-50/70 hover:bg-amber-100'
                            : 'border-blue-300 text-blue-900 bg-blue-50/70 hover:bg-blue-100'
                        }`}
                        onClick={() => setTerminationContract(c)}
                        disabled={c.status === 'Cancelado' || c.status === 'Encerrado'}
                      />

                      {/* BOTÃO DE ENCERRAMENTO: RATEIO PROPORCIONAL DOS DIAS REMANESCENTES */}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setEncerrarContract(c)}
                        disabled={c.status === 'Cancelado' || c.status === 'Encerrado'}
                        className="h-7 text-xs border-teal-300 text-teal-900 bg-teal-50/70 hover:bg-teal-100"
                        title="Encerrar contrato com rateio proporcional do dia 1 até a data final — última nota pelo fluxo validado"
                      >
                        <CalendarCheck className="mr-1 h-3 w-3 text-teal-700" /> Encerrar contrato
                      </Button>

                      {hasPermission('propostas_contratos', 'editar') && (
                        <Link to={`/propostas-contratos/contratos/${c.id}/editar`}>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-slate-600 hover:text-teal-700"
                            title="Editar Contrato"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      )}
                      {hasPermission('propostas_contratos', 'excluir') && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteId(c.id)}
                          className="h-7 w-7 text-slate-400 hover:text-rose-600"
                          title="Excluir Contrato"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
                {!loading && filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      Nenhum contrato cadastrado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Visualizador de Minuta Formal PDF do Contrato */}
      <ContractPdfPreviewDialog
        contract={previewContract}
        open={Boolean(previewContract)}
        onOpenChange={(open) => !open && setPreviewContract(null)}
      />

      {/* Modal de Cálculo de Multa Rescisória (50% do Saldo Devedor) */}
      <ContractTerminationModal
        contract={terminationContract}
        open={Boolean(terminationContract)}
        onOpenChange={(open) => !open && setTerminationContract(null)}
        onSuccess={() => {
          loadContracts()
        }}
      />

      {/* Modal de Validação Individual do Contrato */}
      <ContractValidationDialog
        open={validationDialogOpen}
        onOpenChange={setValidationDialogOpen}
        contractId={selectedContractForValidation?.id || ''}
        contractNumber={selectedContractForValidation?.numero || ''}
        contractName={selectedContractForValidation?.nome || ''}
        onRoutineExecuted={() => {
          loadContracts()
        }}
      />

      {/* Modal de Execução da Rotina de Contratos Geral */}
      <RunRoutineModal
        open={runRoutineModalOpen}
        onOpenChange={setRunRoutineModalOpen}
        onSuccess={() => {
          loadContracts()
        }}
      />

      {/* Modal de Encerramento de Contrato (rateio proporcional dos dias remanescentes) */}
      <ContractEncerrarModal
        contract={encerrarContract}
        open={Boolean(encerrarContract)}
        onOpenChange={(open) => !open && setEncerrarContract(null)}
        onSuccess={() => {
          loadContracts()
        }}
      />

      {/* Delete Dialog */}
      <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Exclusão</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-500">
            Deseja excluir este contrato? Faturas geradas anteriormente serão preservadas no
            financeiro.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
