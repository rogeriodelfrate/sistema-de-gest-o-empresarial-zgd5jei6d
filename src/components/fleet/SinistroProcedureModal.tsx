import React, { useState, useEffect, useMemo, useRef } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { useToast } from '@/hooks/use-toast'
import { MOBILE_TOUCH_TARGET, MOBILE_INPUT_CLASS } from '@/components/mobile/MobileErgonomics'
import {
  VehicleSinistroProcedureModel,
  SinistroChecklistAcao,
  SinistroIndenizacaoItem,
  SinistroReparoVeiculoItem,
  SinistroSituacaoGeral,
  SinistroResponsabilidade,
  SinistroAcaoStatus,
  SinistroIndenizacaoStatus,
  SinistroReparoStatus,
  VehicleUsageLogModel,
} from '@/types/erp'
import {
  getOrCreateSinistroProcedure,
  updateSinistroProcedure,
} from '@/services/sinistroProcedureService'
import { resolveFleetFileUrl } from '@/services/vehicleFleetService'
import { formatCurrency, formatDate, formatDateTime } from '@/lib/formatters'
import {
  ShieldAlert,
  Calendar,
  CheckCircle2,
  Clock,
  AlertTriangle,
  FileText,
  DollarSign,
  Wrench,
  History,
  Plus,
  Trash2,
  Lock,
  Eye,
  Building,
  UserCheck,
  AlertCircle,
  Paperclip,
  Download,
  Upload,
  Camera,
} from 'lucide-react'
import { comprimirImagemParaArquivo } from '@/lib/imagem'
import {
  FleetAvariaAnexo,
  FleetAvariaAnexoCategoria,
  CATEGORIA_LABELS,
  listAvariaAnexosBySinistroProcedure,
  uploadFleetAvariaAnexo,
  deleteFleetAvariaAnexo,
  resolveAvariaAnexoUrl,
} from '@/services/fleetDamageAttachmentService'

interface SinistroProcedureModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  usageLog: VehicleUsageLogModel | null
  canManage: boolean
  currentUser?: { id: string; name?: string }
  onProcedureUpdated?: (procedure: VehicleSinistroProcedureModel) => void
}

export const SinistroProcedureModal: React.FC<SinistroProcedureModalProps> = ({
  open,
  onOpenChange,
  usageLog,
  canManage,
  currentUser,
  onProcedureUpdated,
}) => {
  const { toast } = useToast()

  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [procedure, setProcedure] = useState<VehicleSinistroProcedureModel | null>(null)
  const [activeTab, setActiveTab] = useState<string>('geral')

  // Estados locais do formulário
  const [situacaoGeral, setSituacaoGeral] = useState<SinistroSituacaoGeral>('Aberta')
  const [responsabilidade, setResponsabilidade] =
    useState<SinistroResponsabilidade>('Sem culpado determinado')
  const [responsabilidadeDetalhe, setResponsabilidadeDetalhe] = useState('')
  const [numeroBo, setNumeroBo] = useState('')
  const [dataBo, setDataBo] = useState('')
  const [seguradoraAcionada, setSeguradoraAcionada] = useState(false)
  const [seguradoraNome, setSeguradoraNome] = useState('')
  const [numeroSinistroSeguradora, setNumeroSinistroSeguradora] = useState('')
  const [dataAcionamentoSeguro, setDataAcionamentoSeguro] = useState('')
  const [observacoesGestao, setObservacoesGestao] = useState('')

  // Checklist de ações
  const [checklist, setChecklist] = useState<SinistroChecklistAcao[]>([])

  // Indenizações
  const [indenizacoes, setIndenizacoes] = useState<SinistroIndenizacaoItem[]>([])

  // Reparos de veículos
  const [reparos, setReparos] = useState<SinistroReparoVeiculoItem[]>([])

  // Anexos de documentos (BO, orçamentos, vistorias, laudos, comprovantes)
  const [anexosList, setAnexosList] = useState<FleetAvariaAnexo[]>([])
  const [loadingAnexos, setLoadingAnexos] = useState<boolean>(false)
  const [uploadingAnexo, setUploadingAnexo] = useState<boolean>(false)
  const [novoAnexoModalOpen, setNovoAnexoModalOpen] = useState<boolean>(false)
  const [novoAnexoCategoria, setNovoAnexoCategoria] =
    useState<FleetAvariaAnexoCategoria>('boletim_ocorrencia')
  const [novoAnexoTitulo, setNovoAnexoTitulo] = useState<string>('')
  const [novoAnexoObservacao, setNovoAnexoObservacao] = useState<string>('')
  const [novoAnexoVinculoTipo, setNovoAnexoVinculoTipo] = useState<
    'sinistro_geral' | 'sinistro_checklist' | 'sinistro_reparo' | 'sinistro_indenizacao'
  >('sinistro_geral')
  const [novoAnexoVinculoItemId, setNovoAnexoVinculoItemId] = useState<string>('')
  const [novoAnexoFile, setNovoAnexoFile] = useState<File | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null)

  // Captura via câmera NATIVA do aparelho (input capture="environment") — substitui o
  // modal getUserMedia (LiveCameraCaptureModal), que derrubava o webview do PWA Android.
  // Compressão via lib/imagem ANTES de virar anexo (regra do projeto).
  const handleNativeCameraCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0]
    if (!rawFile) return
    e.target.value = ''

    const timestampStr = new Date().toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    })

    try {
      const file = await comprimirImagemParaArquivo(rawFile)
      setNovoAnexoFile(file)
      if (!novoAnexoTitulo) {
        setNovoAnexoTitulo(`Foto Câmera ${timestampStr}`)
      }
      if (novoAnexoCategoria === 'outro' || novoAnexoCategoria === 'boletim_ocorrencia') {
        setNovoAnexoCategoria('vistoria')
      }
      toast({
        title: 'Foto capturada',
        description: 'Foto pronta para anexar à ficha do sinistro.',
      })
    } catch {
      toast({
        title: 'Erro ao processar a foto',
        description: 'Não foi possível comprimir a foto capturada. Tente novamente.',
        variant: 'destructive',
      })
    }
  }

  // Modal de visualização de fotos
  const [activePhotoUrl, setActivePhotoUrl] = useState<string | null>(null)

  // Carregar ou inicializar a ficha
  useEffect(() => {
    if (!open || !usageLog) return

    let isMounted = true
    setLoading(true)

    getOrCreateSinistroProcedure(usageLog, currentUser)
      .then((proc) => {
        if (!isMounted) return
        setProcedure(proc)
        setSituacaoGeral(proc.situacao_geral || 'Aberta')
        setResponsabilidade(proc.responsabilidade || 'Sem culpado determinado')
        setResponsabilidadeDetalhe(proc.responsabilidade_detalhe || '')
        setNumeroBo(proc.numero_bo || '')
        setDataBo(proc.data_bo ? proc.data_bo.split('T')[0] : '')
        setSeguradoraAcionada(Boolean(proc.seguradora_acionada))
        setSeguradoraNome(
          proc.seguradora_nome ||
            proc.expand?.veiculo?.seguradora ||
            usageLog.expand?.veiculo?.seguradora ||
            '',
        )
        setNumeroSinistroSeguradora(proc.numero_sinistro_seguradora || '')
        setDataAcionamentoSeguro(
          proc.data_acionamento_seguro ? proc.data_acionamento_seguro.split('T')[0] : '',
        )
        setObservacoesGestao(proc.observacoes_gestao || '')
        setChecklist(Array.isArray(proc.acoes_checklist_json) ? proc.acoes_checklist_json : [])
        setIndenizacoes(Array.isArray(proc.indenizacoes_json) ? proc.indenizacoes_json : [])
        setReparos(Array.isArray(proc.reparos_veiculos_json) ? proc.reparos_veiculos_json : [])

        // Carregar lista de anexos
        loadAnexos(proc.id, usageLog.id)
      })
      .catch((err) => {
        console.error('Erro ao carregar ficha de procedimento:', err)
        toast({
          title: 'Erro ao abrir ficha',
          description: 'Não foi possível carregar a ficha de procedimentos do sinistro.',
          variant: 'destructive',
        })
      })
      .finally(() => {
        if (isMounted) setLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [open, usageLog?.id])

  const loadAnexos = async (procId: string, uLogId: string) => {
    setLoadingAnexos(true)
    try {
      const list = await listAvariaAnexosBySinistroProcedure(procId, uLogId)
      setAnexosList(list)
    } catch (err) {
      console.warn('Erro ao carregar anexos:', err)
    } finally {
      setLoadingAnexos(false)
    }
  }

  const handleOpenAddAnexoModal = (
    vinculoTipo:
      | 'sinistro_geral'
      | 'sinistro_checklist'
      | 'sinistro_reparo'
      | 'sinistro_indenizacao' = 'sinistro_geral',
    vinculoItemId: string = '',
    categoriaSugerida: FleetAvariaAnexoCategoria = 'outro',
  ) => {
    setNovoAnexoVinculoTipo(vinculoTipo)
    setNovoAnexoVinculoItemId(vinculoItemId)
    setNovoAnexoCategoria(categoriaSugerida)
    setNovoAnexoTitulo('')
    setNovoAnexoObservacao('')
    setNovoAnexoFile(null)
    setNovoAnexoModalOpen(true)
  }

  const handleConfirmUploadAnexo = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!novoAnexoFile) {
      toast({
        title: 'Selecione um arquivo',
        description: 'Escolha um arquivo (PDF, imagem ou documento) para anexar.',
        variant: 'destructive',
      })
      return
    }

    setUploadingAnexo(true)
    try {
      await uploadFleetAvariaAnexo({
        veiculo: usageLog?.veiculo,
        usage_log: usageLog?.id,
        sinistro_procedure: procedure?.id,
        vinculo_tipo: novoAnexoVinculoTipo,
        vinculo_item_id: novoAnexoVinculoItemId || undefined,
        categoria: novoAnexoCategoria,
        titulo: novoAnexoTitulo.trim() || novoAnexoFile.name,
        file: novoAnexoFile,
        usuario: currentUser?.id,
        usuario_nome: currentUser?.name || 'Gestor',
        observacoes: novoAnexoObservacao.trim() || undefined,
      })

      toast({
        title: 'Arquivo anexado com sucesso!',
        description: `"${novoAnexoTitulo || novoAnexoFile.name}" foi salvo na ficha do sinistro.`,
      })
      setNovoAnexoModalOpen(false)
      if (procedure?.id && usageLog?.id) {
        await loadAnexos(procedure.id, usageLog.id)
      }
    } catch (err: any) {
      console.error('Erro ao anexar arquivo:', err)
      toast({
        title: 'Erro ao anexar arquivo',
        description: err?.message || 'Falha no upload do documento.',
        variant: 'destructive',
      })
    } finally {
      setUploadingAnexo(false)
    }
  }

  const handleDeleteAnexo = async (anexoId: string) => {
    if (!confirm('Deseja realmente remover este arquivo anexo?')) return
    try {
      await deleteFleetAvariaAnexo(anexoId)
      setAnexosList((prev) => prev.filter((a) => a.id !== anexoId))
      toast({ title: 'Anexo removido' })
    } catch (err) {
      toast({
        title: 'Erro ao remover anexo',
        description: 'Não foi possível excluir o arquivo.',
        variant: 'destructive',
      })
    }
  }

  // Cálculos de totais e status
  const resumoFinanceiro = useMemo(() => {
    let aPagarTotal = 0
    let aPagarPendente = 0
    let aReceberTotal = 0
    let aReceberPendente = 0

    indenizacoes.forEach((item) => {
      const v = Number(item.valor) || 0
      if (item.tipo === 'a_pagar') {
        aPagarTotal += v
        if (item.status !== 'Quitada' && item.status !== 'Cancelada') {
          aPagarPendente += v
        }
      } else {
        aReceberTotal += v
        if (item.status !== 'Quitada' && item.status !== 'Cancelada') {
          aReceberPendente += v
        }
      }
    })

    const totalReparos = reparos.reduce(
      (acc, r) => acc + (Number(r.valor_final || r.valor_estimado) || 0),
      0,
    )
    const reparosPendentesCount = reparos.filter(
      (r) => r.status !== 'concluido' && r.status !== 'cancelado',
    ).length

    const acoesPendentesCount = checklist.filter((a) => a.status !== 'Concluída').length
    const acoesAtrasadasCount = checklist.filter((a) => {
      if (a.status === 'Concluída' || !a.prazo) return false
      const hoje = new Date().toISOString().split('T')[0]
      return a.prazo < hoje
    }).length

    return {
      aPagarTotal,
      aPagarPendente,
      aReceberTotal,
      aReceberPendente,
      totalReparos,
      reparosPendentesCount,
      acoesPendentesCount,
      acoesAtrasadasCount,
    }
  }, [indenizacoes, reparos, checklist])

  // Ações do checklist
  const handleAddAcao = () => {
    const novaAcao: SinistroChecklistAcao = {
      id: `chk_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      descricao: '',
      responsavel: currentUser?.name || 'Gestão de Frota',
      prazo: new Date().toISOString().split('T')[0],
      status: 'Pendente',
      obrigatoria: false,
    }
    setChecklist([...checklist, novaAcao])
  }

  const handleUpdateAcao = (id: string, patch: Partial<SinistroChecklistAcao>) => {
    setChecklist((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item
        const updated = { ...item, ...patch }
        // Se mudou para Concluída e não tem data de conclusão, preenche com hoje
        if (patch.status === 'Concluída' && !updated.data_conclusao) {
          updated.data_conclusao = new Date().toISOString().split('T')[0]
        }
        if (patch.status && patch.status !== 'Concluída') {
          updated.data_conclusao = undefined
        }
        return updated
      }),
    )
  }

  const handleRemoveAcao = (id: string) => {
    setChecklist((prev) => prev.filter((item) => item.id !== id))
  }

  // Ações de Indenizações
  const handleAddIndenizacao = (tipo: 'a_pagar' | 'a_receber') => {
    const novoItem: SinistroIndenizacaoItem = {
      id: `ind_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      tipo,
      descricao:
        tipo === 'a_pagar' ? 'Indenização a terceiro' : 'Reembolso / Indenização de seguradora',
      favorecido_devedor: '',
      valor: 0,
      status: 'Pendente',
      data_vencimento: new Date().toISOString().split('T')[0],
    }
    setIndenizacoes([...indenizacoes, novoItem])
  }

  const handleUpdateIndenizacao = (id: string, patch: Partial<SinistroIndenizacaoItem>) => {
    setIndenizacoes((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item
        const updated = { ...item, ...patch }
        if (patch.status === 'Quitada' && !updated.data_quitacao) {
          updated.data_quitacao = new Date().toISOString().split('T')[0]
        }
        return updated
      }),
    )
  }

  const handleRemoveIndenizacao = (id: string) => {
    setIndenizacoes((prev) => prev.filter((item) => item.id !== id))
  }

  // Ações de Reparos
  const handleAddReparo = (tipo_veiculo: 'empresa' | 'terceiro') => {
    const novoReparo: SinistroReparoVeiculoItem = {
      id: `rep_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      tipo_veiculo,
      identificacao:
        tipo_veiculo === 'empresa' ? 'Veículo da Empresa' : 'Veículo Terceiro (Placa / Modelo)',
      descricao_reparo: 'Descrição do conserto / funilaria necessária',
      status: 'aguardando_orcamento',
    }
    setReparos([...reparos, novoReparo])
  }

  const handleUpdateReparo = (id: string, patch: Partial<SinistroReparoVeiculoItem>) => {
    setReparos((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item
        const updated = { ...item, ...patch }
        if (patch.status === 'concluido' && !updated.data_conclusao) {
          updated.data_conclusao = new Date().toISOString().split('T')[0]
        }
        return updated
      }),
    )
  }

  const handleRemoveReparo = (id: string) => {
    setReparos((prev) => prev.filter((item) => item.id !== id))
  }

  // Salvar ficha com auditoria
  const handleSave = async (novoStatusGeral?: SinistroSituacaoGeral) => {
    if (!procedure) return

    setSaving(true)
    const targetSituacao = novoStatusGeral || situacaoGeral

    try {
      const payload: Partial<VehicleSinistroProcedureModel> = {
        situacao_geral: targetSituacao,
        responsabilidade,
        responsabilidade_detalhe: responsabilidadeDetalhe.trim(),
        numero_bo: numeroBo.trim(),
        data_bo: dataBo ? new Date(dataBo).toISOString() : null,
        seguradora_acionada: seguradoraAcionada,
        seguradora_nome: seguradoraNome.trim(),
        numero_sinistro_seguradora: numeroSinistroSeguradora.trim(),
        data_acionamento_seguro: dataAcionamentoSeguro
          ? new Date(dataAcionamentoSeguro).toISOString()
          : null,
        observacoes_gestao: observacoesGestao.trim(),
        acoes_checklist_json: checklist,
        indenizacoes_json: indenizacoes,
        reparos_veiculos_json: reparos,
      }

      let acaoTrilha = 'Atualização da Ficha de Procedimentos'
      const isAlvoFinal = targetSituacao === 'Finalizada' || targetSituacao === 'Resolvida'
      const isAtualFinal =
        procedure.situacao_geral === 'Finalizada' || procedure.situacao_geral === 'Resolvida'
      if (isAlvoFinal && !isAtualFinal) {
        acaoTrilha =
          targetSituacao === 'Resolvida' ? 'Resolução do Sinistro' : 'Finalização do Sinistro'
      } else if (isAtualFinal && !isAlvoFinal) {
        acaoTrilha = 'Reabertura de Sinistro'
      }
      const detalhes = `Situação: ${targetSituacao} | Responsabilidade: ${responsabilidade} | BO: ${numeroBo || 'Não inf.'} | Seguradora acionada: ${seguradoraAcionada ? 'Sim' : 'Não'}`

      const updated = await updateSinistroProcedure(procedure.id, payload, {
        usuarioId: currentUser?.id || 'gestor',
        usuarioNome: currentUser?.name || 'Gestor de Frota',
        acao: acaoTrilha,
        detalhes,
      })

      setProcedure(updated)
      setSituacaoGeral(updated.situacao_geral)
      toast({
        title: 'Ficha de Procedimentos salva!',
        description:
          targetSituacao === 'Finalizada'
            ? 'Ocorrência de sinistro finalizada com sucesso.'
            : 'As providências, checklist e valores foram salvos com registro auditável.',
      })

      if (onProcedureUpdated) {
        onProcedureUpdated(updated)
      }
    } catch (err: any) {
      console.error('Erro ao salvar ficha de procedimento:', err)
      toast({
        title: 'Erro ao salvar ficha',
        description: err?.message || 'Falha ao salvar dados no backend.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  if (!usageLog) return null

  const placaVeiculo = usageLog.expand?.veiculo?.placa || 'Sem Placa'
  const modeloVeiculo =
    usageLog.expand?.veiculo?.marca_modelo || (usageLog.expand?.veiculo as any)?.modelo || 'Veículo'
  const condutorNome =
    usageLog.expand?.usuario?.name || (usageLog.expand?.usuario as any)?.nome || 'Condutor'

  const hojeStr = new Date().toISOString().split('T')[0]

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="w-full sm:max-w-4xl max-h-[95vh] sm:max-h-[90vh] flex flex-col p-0 overflow-hidden bg-slate-50 rounded-t-2xl sm:rounded-2xl">
          {/* Cabeçalho */}
          <DialogHeader className="p-4 bg-white border-b border-slate-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-rose-100 text-rose-800">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                    Ficha de Procedimentos do Sinistro
                    <Badge
                      variant="outline"
                      className={`text-xs font-bold ${
                        situacaoGeral === 'Finalizada'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : situacaoGeral === 'Aguardando seguro'
                            ? 'bg-purple-50 text-purple-800 border-purple-300'
                            : situacaoGeral === 'Em andamento'
                              ? 'bg-blue-50 text-blue-800 border-blue-300'
                              : 'bg-rose-50 text-rose-800 border-rose-300'
                      }`}
                    >
                      {situacaoGeral}
                    </Badge>
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500">
                    Viatura:{' '}
                    <span className="font-mono font-bold text-slate-800">{placaVeiculo}</span> (
                    {modeloVeiculo}) • Condutor:{' '}
                    <span className="font-semibold text-slate-800">{condutorNome}</span> • Data:{' '}
                    <span className="font-mono text-slate-700">
                      {formatDateTime(usageLog.data_hora || usageLog.created)}
                    </span>
                  </DialogDescription>
                </div>
              </div>

              {/* Status & Botões rápidos no header */}
              <div className="flex items-center gap-2">
                {!canManage && (
                  <Badge
                    variant="outline"
                    className="bg-amber-50 text-amber-800 border-amber-200 text-[11px] flex items-center gap-1"
                  >
                    <Lock className="h-3 w-3" /> Modo Consulta (Gestores editam)
                  </Badge>
                )}
                {canManage && situacaoGeral !== 'Finalizada' && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={() => handleSave('Finalizada')}
                    className="h-8 text-xs bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100 font-semibold flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    Finalizar Ocorrência
                  </Button>
                )}
                {canManage && situacaoGeral === 'Finalizada' && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={() => handleSave('Em andamento')}
                    className="h-8 text-xs border-amber-300 text-amber-800 hover:bg-amber-50 flex items-center gap-1.5"
                  >
                    <History className="h-3.5 w-3.5 text-amber-600" />
                    Reabrir Sinistro
                  </Button>
                )}
              </div>
            </div>

            {/* Mini barra de alertas / estatísticas */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 text-[11px]">
              <div className="bg-slate-50 border border-slate-200 rounded p-1.5 flex items-center justify-between">
                <span className="text-slate-500">Ações Pendentes:</span>
                <span
                  className={`font-mono font-bold ${resumoFinanceiro.acoesAtrasadasCount > 0 ? 'text-rose-600' : 'text-slate-800'}`}
                >
                  {resumoFinanceiro.acoesPendentesCount}
                  {resumoFinanceiro.acoesAtrasadasCount > 0 &&
                    ` (${resumoFinanceiro.acoesAtrasadasCount} atrasadas)`}
                </span>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded p-1.5 flex items-center justify-between">
                <span className="text-slate-500">Reparos em Andamento:</span>
                <span className="font-mono font-bold text-slate-800">
                  {resumoFinanceiro.reparosPendentesCount} de {reparos.length}
                </span>
              </div>
              <div className="bg-rose-50/60 border border-rose-200 rounded p-1.5 flex items-center justify-between">
                <span className="text-rose-800">Indenizações a Pagar:</span>
                <span className="font-mono font-bold text-rose-900">
                  {formatCurrency(resumoFinanceiro.aPagarPendente)}
                </span>
              </div>
              <div className="bg-emerald-50/60 border border-emerald-200 rounded p-1.5 flex items-center justify-between">
                <span className="text-emerald-800">Indenizações a Receber:</span>
                <span className="font-mono font-bold text-emerald-900">
                  {formatCurrency(resumoFinanceiro.aReceberPendente)}
                </span>
              </div>
            </div>
          </DialogHeader>

          {/* Conteúdo com Abas */}
          <div className="flex-1 overflow-y-auto p-4">
            {loading ? (
              <div className="py-16 text-center text-slate-500 text-xs">
                Carregando ficha de procedimentos...
              </div>
            ) : (
              <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-4">
                <TabsList className="bg-slate-200/80 p-1 w-full justify-start text-xs overflow-x-auto">
                  <TabsTrigger value="geral" className="text-xs">
                    <FileText className="h-3.5 w-3.5 mr-1.5" />
                    Responsabilidade & Seguro
                  </TabsTrigger>
                  <TabsTrigger value="checklist" className="text-xs">
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                    Ações & Checklist ({checklist.length})
                  </TabsTrigger>
                  <TabsTrigger value="reparos" className="text-xs">
                    <Wrench className="h-3.5 w-3.5 mr-1.5" />
                    Reparos dos Veículos ({reparos.length})
                  </TabsTrigger>
                  <TabsTrigger value="indenizacoes" className="text-xs">
                    <DollarSign className="h-3.5 w-3.5 mr-1.5" />
                    Indenizações ({indenizacoes.length})
                  </TabsTrigger>
                  <TabsTrigger value="anexos" className="text-xs">
                    <Paperclip className="h-3.5 w-3.5 mr-1.5" />
                    Anexos &amp; Documentos ({anexosList.length})
                  </TabsTrigger>
                  <TabsTrigger value="evidencias" className="text-xs">
                    <Eye className="h-3.5 w-3.5 mr-1.5" />
                    Relato &amp; Fotos
                  </TabsTrigger>
                  <TabsTrigger value="auditoria" className="text-xs">
                    <History className="h-3.5 w-3.5 mr-1.5" />
                    Trilha de Auditoria
                  </TabsTrigger>
                </TabsList>

                {/* ABA 1: RESPONSABILIDADE & SEGURO */}
                <TabsContent value="geral" className="space-y-4">
                  {/* Bloco 1: Responsabilidade do Sinistro */}
                  <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3">
                    <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                      <UserCheck className="h-4 w-4 text-slate-700" />
                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                        Indicação de Responsabilidade pelo Acidente
                      </h4>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold text-slate-700">
                          Responsabilidade Determinada
                        </Label>
                        <select
                          disabled={!canManage}
                          value={responsabilidade}
                          onChange={(e) =>
                            setResponsabilidade(e.target.value as SinistroResponsabilidade)
                          }
                          className="w-full h-9 text-xs p-2 rounded-md border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                        >
                          <option value="Sem culpado determinado">
                            Sem culpado determinado (em apuração)
                          </option>
                          <option value="Culpa do motorista da empresa">
                            Culpa do motorista da empresa
                          </option>
                          <option value="Culpa de terceiro">Culpa de terceiro (outra parte)</option>
                          <option value="Responsabilidade compartilhada">
                            Responsabilidade compartilhada
                          </option>
                          <option value="Outro (especificado nas observações)">
                            Outro (especificar abaixo)
                          </option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-xs font-semibold text-slate-700">
                          Situação Geral da Ocorrência
                        </Label>
                        <select
                          disabled={!canManage}
                          value={situacaoGeral}
                          onChange={(e) =>
                            setSituacaoGeral(e.target.value as SinistroSituacaoGeral)
                          }
                          className="w-full h-9 text-xs p-2 rounded-md border border-slate-300 bg-white font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                        >
                          <option value="Aberta">Aberta</option>
                          <option value="Em análise">Em análise</option>
                          <option value="Em andamento">Em andamento</option>
                          <option value="Aguardando seguro">Aguardando seguro</option>
                          <option value="Resolvida">Resolvida</option>
                          <option value="Finalizada">Finalizada</option>
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Detalhamento da Responsabilidade / Apuração dos Fatos
                      </Label>
                      <textarea
                        disabled={!canManage}
                        rows={2}
                        value={responsabilidadeDetalhe}
                        onChange={(e) => setResponsabilidadeDetalhe(e.target.value)}
                        placeholder="Descreva a dinâmica do acidente e justificativa da responsabilidade atribuída..."
                        className="w-full text-xs p-2.5 rounded-md border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                      />
                    </div>
                  </div>

                  {/* Bloco 2: Boletim de Ocorrência & Seguradora */}
                  <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3">
                    <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                      <Building className="h-4 w-4 text-slate-700" />
                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                        Boletim de Ocorrência (BO) e Seguro
                      </h4>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold text-slate-700">Número do BO</Label>
                        <Input
                          disabled={!canManage}
                          type="text"
                          value={numeroBo}
                          onChange={(e) => setNumeroBo(e.target.value)}
                          placeholder="Ex: BO-2026-10492/SP"
                          className="h-9 text-xs font-mono"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label className="text-xs font-semibold text-slate-700">Data do BO</Label>
                        <Input
                          disabled={!canManage}
                          type="date"
                          value={dataBo}
                          onChange={(e) => setDataBo(e.target.value)}
                          className="h-9 text-xs"
                        />
                      </div>
                    </div>

                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-3">
                      <div className="flex items-center gap-2">
                        <input
                          disabled={!canManage}
                          type="checkbox"
                          id="chk_seguradora_acionada"
                          checked={seguradoraAcionada}
                          onChange={(e) => setSeguradoraAcionada(e.target.checked)}
                          className="h-4 w-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
                        />
                        <label
                          htmlFor="chk_seguradora_acionada"
                          className="text-xs font-bold text-slate-800 cursor-pointer"
                        >
                          Seguradora Acionada Formalmente
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <Label className="text-[11px] font-semibold text-slate-600">
                            Nome da Seguradora
                          </Label>
                          <Input
                            disabled={!canManage}
                            type="text"
                            value={seguradoraNome}
                            onChange={(e) => setSeguradoraNome(e.target.value)}
                            placeholder="Ex: Porto Seguro / Tokio Marine"
                            className="h-8 text-xs"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[11px] font-semibold text-slate-600">
                            Nº do Sinistro na Seguradora
                          </Label>
                          <Input
                            disabled={!canManage}
                            type="text"
                            value={numeroSinistroSeguradora}
                            onChange={(e) => setNumeroSinistroSeguradora(e.target.value)}
                            placeholder="Ex: SIN-994821-2026"
                            className="h-8 text-xs font-mono"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[11px] font-semibold text-slate-600">
                            Data do Acionamento
                          </Label>
                          <Input
                            disabled={!canManage}
                            type="date"
                            value={dataAcionamentoSeguro}
                            onChange={(e) => setDataAcionamentoSeguro(e.target.value)}
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Observações da Gestão / Encaminhamentos
                      </Label>
                      <textarea
                        disabled={!canManage}
                        rows={2}
                        value={observacoesGestao}
                        onChange={(e) => setObservacoesGestao(e.target.value)}
                        placeholder="Observações internas sobre o andamento do processo..."
                        className="w-full text-xs p-2.5 rounded-md border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                      />
                    </div>
                  </div>
                </TabsContent>

                {/* ABA 2: CHECKLIST DE AÇÕES */}
                <TabsContent value="checklist" className="space-y-3">
                  <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <div>
                        <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                          Plano de Ações & Providências Obrigatórias
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Acompanhe as ações até que todos os prazos e providências sejam atendidos.
                        </p>
                      </div>
                      {canManage && (
                        <Button
                          size="sm"
                          type="button"
                          variant="outline"
                          onClick={handleAddAcao}
                          className="h-7 text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50 flex items-center gap-1"
                        >
                          <Plus className="h-3 w-3" /> Adicionar Ação
                        </Button>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      {checklist.map((acao, index) => {
                        const atrasada =
                          acao.status !== 'Concluída' && acao.prazo && acao.prazo < hojeStr

                        return (
                          <div
                            key={acao.id || index}
                            className={`p-3 rounded-lg border transition-colors ${
                              acao.status === 'Concluída'
                                ? 'bg-emerald-50/50 border-emerald-200'
                                : atrasada
                                  ? 'bg-rose-50/70 border-rose-300'
                                  : 'bg-slate-50/80 border-slate-200'
                            }`}
                          >
                            <div className="flex flex-col md:flex-row md:items-start justify-between gap-2">
                              {/* Descrição e Status */}
                              <div className="flex-1 space-y-1.5">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-[11px] font-bold text-slate-400">
                                    #{index + 1}
                                  </span>
                                  {canManage ? (
                                    <Input
                                      type="text"
                                      value={acao.descricao}
                                      onChange={(e) =>
                                        handleUpdateAcao(acao.id, { descricao: e.target.value })
                                      }
                                      placeholder="Descrição da ação a ser tomada..."
                                      className="h-7 text-xs font-semibold bg-white"
                                    />
                                  ) : (
                                    <span className="text-xs font-semibold text-slate-800">
                                      {acao.descricao}
                                    </span>
                                  )}
                                  {atrasada && (
                                    <Badge
                                      variant="destructive"
                                      className="text-[10px] uppercase font-bold shrink-0"
                                    >
                                      Prazo Vencido
                                    </Badge>
                                  )}
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                                  <div>
                                    <span className="text-slate-500 font-medium block">
                                      Responsável:
                                    </span>
                                    {canManage ? (
                                      <Input
                                        type="text"
                                        value={acao.responsavel}
                                        onChange={(e) =>
                                          handleUpdateAcao(acao.id, {
                                            responsavel: e.target.value,
                                          })
                                        }
                                        className="h-6 text-[11px] bg-white"
                                      />
                                    ) : (
                                      <span className="font-semibold text-slate-700">
                                        {acao.responsavel || '-'}
                                      </span>
                                    )}
                                  </div>

                                  <div>
                                    <span className="text-slate-500 font-medium block">
                                      Prazo Limite:
                                    </span>
                                    {canManage ? (
                                      <Input
                                        type="date"
                                        value={acao.prazo}
                                        onChange={(e) =>
                                          handleUpdateAcao(acao.id, { prazo: e.target.value })
                                        }
                                        className="h-6 text-[11px] bg-white font-mono"
                                      />
                                    ) : (
                                      <span className="font-mono text-slate-700">
                                        {formatDate(acao.prazo)}
                                      </span>
                                    )}
                                  </div>

                                  <div>
                                    <span className="text-slate-500 font-medium block">
                                      Status:
                                    </span>
                                    {canManage ? (
                                      <select
                                        value={acao.status}
                                        onChange={(e) =>
                                          handleUpdateAcao(acao.id, {
                                            status: e.target.value as SinistroAcaoStatus,
                                          })
                                        }
                                        className="w-full h-6 text-[11px] px-1.5 rounded border border-slate-300 bg-white font-semibold"
                                      >
                                        <option value="Pendente">Pendente</option>
                                        <option value="Em andamento">Em andamento</option>
                                        <option value="Concluída">Concluída</option>
                                      </select>
                                    ) : (
                                      <Badge
                                        variant="outline"
                                        className={`text-[10px] ${
                                          acao.status === 'Concluída'
                                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                            : acao.status === 'Em andamento'
                                              ? 'bg-blue-100 text-blue-800 border-blue-300'
                                              : 'bg-slate-100 text-slate-700'
                                        }`}
                                      >
                                        {acao.status}
                                      </Badge>
                                    )}
                                  </div>
                                </div>

                                {canManage ? (
                                  <Input
                                    type="text"
                                    value={acao.observacoes || ''}
                                    onChange={(e) =>
                                      handleUpdateAcao(acao.id, { observacoes: e.target.value })
                                    }
                                    placeholder="Observações complementares / resultado da ação..."
                                    className="h-6 text-[11px] bg-white text-slate-600"
                                  />
                                ) : (
                                  acao.observacoes && (
                                    <p className="text-[11px] text-slate-600 italic bg-white/70 p-1 rounded">
                                      {acao.observacoes}
                                    </p>
                                  )
                                )}
                              </div>

                              {/* Ação de remover (se liberado) */}
                              {canManage && (
                                <Button
                                  size="sm"
                                  type="button"
                                  variant="ghost"
                                  onClick={() => handleRemoveAcao(acao.id)}
                                  className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600 shrink-0"
                                  title="Remover ação"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </div>
                        )
                      })}

                      {checklist.length === 0 && (
                        <div className="py-6 text-center text-slate-400 text-xs">
                          Nenhuma ação cadastrada no checklist.
                        </div>
                      )}
                    </div>
                  </div>
                </TabsContent>

                {/* ABA 3: REPAROS DOS VEÍCULOS */}
                <TabsContent value="reparos" className="space-y-3">
                  <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2">
                      <div>
                        <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                          Conserto e Reparo dos Veículos Envolvidos
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Veículo da empresa e de terceiros que necessitam de funilaria/oficina.
                        </p>
                      </div>
                      {canManage && (
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            type="button"
                            variant="outline"
                            onClick={() => handleAddReparo('empresa')}
                            className="h-7 text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                          >
                            <Plus className="h-3 w-3 mr-1" /> Veículo Empresa
                          </Button>
                          <Button
                            size="sm"
                            type="button"
                            variant="outline"
                            onClick={() => handleAddReparo('terceiro')}
                            className="h-7 text-xs border-amber-200 text-amber-800 hover:bg-amber-50"
                          >
                            <Plus className="h-3 w-3 mr-1" /> Veículo Terceiro
                          </Button>
                        </div>
                      )}
                    </div>

                    <div className="space-y-3">
                      {reparos.map((rep, idx) => (
                        <div
                          key={rep.id || idx}
                          className={`p-3 rounded-lg border ${
                            rep.tipo_veiculo === 'empresa'
                              ? 'bg-blue-50/40 border-blue-200'
                              : 'bg-amber-50/40 border-amber-200'
                          } space-y-2`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Badge
                                variant="outline"
                                className={`text-[10px] font-bold ${
                                  rep.tipo_veiculo === 'empresa'
                                    ? 'bg-blue-100 text-blue-900 border-blue-300'
                                    : 'bg-amber-100 text-amber-900 border-amber-300'
                                }`}
                              >
                                {rep.tipo_veiculo === 'empresa'
                                  ? '🏢 Veículo Empresa'
                                  : '🚗 Terceiro'}
                              </Badge>

                              {canManage ? (
                                <Input
                                  type="text"
                                  value={rep.identificacao}
                                  onChange={(e) =>
                                    handleUpdateReparo(rep.id, { identificacao: e.target.value })
                                  }
                                  placeholder="Placa / Modelo"
                                  className="h-7 text-xs font-semibold bg-white max-w-[240px]"
                                />
                              ) : (
                                <span className="text-xs font-bold text-slate-800">
                                  {rep.identificacao}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              {canManage ? (
                                <select
                                  value={rep.status}
                                  onChange={(e) =>
                                    handleUpdateReparo(rep.id, {
                                      status: e.target.value as SinistroReparoStatus,
                                    })
                                  }
                                  className="h-7 text-xs px-2 rounded border border-slate-300 bg-white font-semibold"
                                >
                                  <option value="aguardando_orcamento">Aguardando orçamento</option>
                                  <option value="em_reparo">Em reparo na oficina</option>
                                  <option value="concluido">Reparo concluído</option>
                                  <option value="cancelado">Cancelado / Dispensado</option>
                                </select>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className={`text-[10px] ${
                                    rep.status === 'concluido'
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                      : rep.status === 'em_reparo'
                                        ? 'bg-blue-100 text-blue-800 border-blue-300'
                                        : 'bg-amber-100 text-amber-900 border-amber-300'
                                  }`}
                                >
                                  {rep.status}
                                </Badge>
                              )}

                              {canManage && (
                                <Button
                                  size="sm"
                                  type="button"
                                  variant="ghost"
                                  onClick={() => handleRemoveReparo(rep.id)}
                                  className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                            <div className="sm:col-span-2 space-y-1">
                              <Label className="text-[11px] font-semibold text-slate-600">
                                Descrição do Reparo / Peças / Funilaria
                              </Label>
                              {canManage ? (
                                <Input
                                  type="text"
                                  value={rep.descricao_reparo}
                                  onChange={(e) =>
                                    handleUpdateReparo(rep.id, {
                                      descricao_reparo: e.target.value,
                                    })
                                  }
                                  placeholder="Ex: Troca da lanterna e paralama..."
                                  className="h-7 text-xs bg-white"
                                />
                              ) : (
                                <span className="text-xs text-slate-800 block">
                                  {rep.descricao_reparo}
                                </span>
                              )}
                            </div>

                            <div className="space-y-1">
                              <Label className="text-[11px] font-semibold text-slate-600">
                                Oficina / Prestador
                              </Label>
                              {canManage ? (
                                <Input
                                  type="text"
                                  value={rep.oficina || ''}
                                  onChange={(e) =>
                                    handleUpdateReparo(rep.id, { oficina: e.target.value })
                                  }
                                  placeholder="Ex: AutoMix Funilaria"
                                  className="h-7 text-xs bg-white"
                                />
                              ) : (
                                <span className="text-xs text-slate-700 block">
                                  {rep.oficina || '-'}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                            <div>
                              <span className="text-slate-500 font-medium block">
                                Valor Estimado (R$):
                              </span>
                              {canManage ? (
                                <Input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={rep.valor_estimado ?? ''}
                                  onChange={(e) =>
                                    handleUpdateReparo(rep.id, {
                                      valor_estimado: e.target.value
                                        ? parseFloat(e.target.value)
                                        : undefined,
                                    })
                                  }
                                  placeholder="0,00"
                                  className="h-6 text-[11px] font-mono bg-white"
                                />
                              ) : (
                                <span className="font-mono text-slate-700">
                                  {rep.valor_estimado ? formatCurrency(rep.valor_estimado) : '-'}
                                </span>
                              )}
                            </div>

                            <div>
                              <span className="text-slate-500 font-medium block">
                                Valor Final (R$):
                              </span>
                              {canManage ? (
                                <Input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={rep.valor_final ?? ''}
                                  onChange={(e) =>
                                    handleUpdateReparo(rep.id, {
                                      valor_final: e.target.value
                                        ? parseFloat(e.target.value)
                                        : undefined,
                                    })
                                  }
                                  placeholder="0,00"
                                  className="h-6 text-[11px] font-mono font-bold bg-white text-emerald-700"
                                />
                              ) : (
                                <span className="font-mono font-bold text-emerald-800">
                                  {rep.valor_final ? formatCurrency(rep.valor_final) : '-'}
                                </span>
                              )}
                            </div>

                            <div>
                              <span className="text-slate-500 font-medium block">
                                Início Reparo:
                              </span>
                              {canManage ? (
                                <Input
                                  type="date"
                                  value={rep.data_inicio || ''}
                                  onChange={(e) =>
                                    handleUpdateReparo(rep.id, { data_inicio: e.target.value })
                                  }
                                  className="h-6 text-[11px] bg-white font-mono"
                                />
                              ) : (
                                <span className="font-mono text-slate-700">
                                  {formatDate(rep.data_inicio)}
                                </span>
                              )}
                            </div>

                            <div>
                              <span className="text-slate-500 font-medium block">Conclusão:</span>
                              {canManage ? (
                                <Input
                                  type="date"
                                  value={rep.data_conclusao || ''}
                                  onChange={(e) =>
                                    handleUpdateReparo(rep.id, { data_conclusao: e.target.value })
                                  }
                                  className="h-6 text-[11px] bg-white font-mono"
                                />
                              ) : (
                                <span className="font-mono text-slate-700">
                                  {formatDate(rep.data_conclusao)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}

                      {reparos.length === 0 && (
                        <div className="py-6 text-center text-slate-400 text-xs">
                          Nenhum reparo adicionado.
                        </div>
                      )}
                    </div>
                  </div>
                </TabsContent>

                {/* ABA 4: INDENIZAÇÕES (A PAGAR E A RECEBER) */}
                <TabsContent value="indenizacoes" className="space-y-3">
                  <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2">
                      <div>
                        <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                          Controle de Indenizações e Franquias
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Valores a pagar a terceiros e valores a receber da seguradora ou outra
                          parte.
                        </p>
                      </div>
                      {canManage && (
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            type="button"
                            variant="outline"
                            onClick={() => handleAddIndenizacao('a_pagar')}
                            className="h-7 text-xs border-rose-200 text-rose-800 hover:bg-rose-50"
                          >
                            <Plus className="h-3 w-3 mr-1" /> Indenização A PAGAR
                          </Button>
                          <Button
                            size="sm"
                            type="button"
                            variant="outline"
                            onClick={() => handleAddIndenizacao('a_receber')}
                            className="h-7 text-xs border-emerald-200 text-emerald-800 hover:bg-emerald-50"
                          >
                            <Plus className="h-3 w-3 mr-1" /> Indenização A RECEBER
                          </Button>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      {indenizacoes.map((item, idx) => (
                        <div
                          key={item.id || idx}
                          className={`p-3 rounded-lg border ${
                            item.tipo === 'a_pagar'
                              ? 'bg-rose-50/50 border-rose-200'
                              : 'bg-emerald-50/50 border-emerald-200'
                          } space-y-2`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Badge
                                variant="outline"
                                className={`text-[10px] font-bold ${
                                  item.tipo === 'a_pagar'
                                    ? 'bg-rose-100 text-rose-900 border-rose-300'
                                    : 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                }`}
                              >
                                {item.tipo === 'a_pagar'
                                  ? '🔻 A PAGAR (Terceiro)'
                                  : '🔺 A RECEBER (Seguro/Outro)'}
                              </Badge>

                              {canManage ? (
                                <Input
                                  type="text"
                                  value={item.descricao}
                                  onChange={(e) =>
                                    handleUpdateIndenizacao(item.id, { descricao: e.target.value })
                                  }
                                  placeholder="Descrição da indenização..."
                                  className="h-7 text-xs font-semibold bg-white max-w-[280px]"
                                />
                              ) : (
                                <span className="text-xs font-bold text-slate-800">
                                  {item.descricao}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              {canManage ? (
                                <select
                                  value={item.status}
                                  onChange={(e) =>
                                    handleUpdateIndenizacao(item.id, {
                                      status: e.target.value as SinistroIndenizacaoStatus,
                                    })
                                  }
                                  className="h-7 text-xs px-2 rounded border border-slate-300 bg-white font-semibold"
                                >
                                  <option value="Pendente">Pendente</option>
                                  <option value="Parcial">Parcial</option>
                                  <option value="Quitada">Quitada</option>
                                  <option value="Cancelada">Cancelada</option>
                                </select>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className={`text-[10px] ${
                                    item.status === 'Quitada'
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                      : 'bg-amber-100 text-amber-900 border-amber-300'
                                  }`}
                                >
                                  {item.status}
                                </Badge>
                              )}

                              {canManage && (
                                <Button
                                  size="sm"
                                  type="button"
                                  variant="ghost"
                                  onClick={() => handleRemoveIndenizacao(item.id)}
                                  className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-[11px]">
                            <div className="sm:col-span-2">
                              <span className="text-slate-500 font-medium block">
                                Favorecido / Devedor:
                              </span>
                              {canManage ? (
                                <Input
                                  type="text"
                                  value={item.favorecido_devedor || ''}
                                  onChange={(e) =>
                                    handleUpdateIndenizacao(item.id, {
                                      favorecido_devedor: e.target.value,
                                    })
                                  }
                                  placeholder="Ex: João da Silva / Seguradora Porto"
                                  className="h-6 text-[11px] bg-white"
                                />
                              ) : (
                                <span className="text-slate-800 font-semibold">
                                  {item.favorecido_devedor || '-'}
                                </span>
                              )}
                            </div>

                            <div>
                              <span className="text-slate-500 font-medium block">Valor (R$):</span>
                              {canManage ? (
                                <Input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={item.valor ?? ''}
                                  onChange={(e) =>
                                    handleUpdateIndenizacao(item.id, {
                                      valor: e.target.value ? parseFloat(e.target.value) : 0,
                                    })
                                  }
                                  className="h-6 text-[11px] font-mono font-bold bg-white"
                                />
                              ) : (
                                <span className="font-mono font-bold text-slate-900">
                                  {formatCurrency(item.valor)}
                                </span>
                              )}
                            </div>

                            <div>
                              <span className="text-slate-500 font-medium block">Vencimento:</span>
                              {canManage ? (
                                <Input
                                  type="date"
                                  value={item.data_vencimento || ''}
                                  onChange={(e) =>
                                    handleUpdateIndenizacao(item.id, {
                                      data_vencimento: e.target.value,
                                    })
                                  }
                                  className="h-6 text-[11px] bg-white font-mono"
                                />
                              ) : (
                                <span className="font-mono text-slate-700">
                                  {formatDate(item.data_vencimento)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}

                      {indenizacoes.length === 0 && (
                        <div className="py-6 text-center text-slate-400 text-xs">
                          Nenhuma indenização ou cobrança registrada.
                        </div>
                      )}
                    </div>
                  </div>
                </TabsContent>

                {/* ABA 5: RELATO ORIGINAL & ENVOLVIDOS */}
                <TabsContent value="evidencias" className="space-y-3">
                  <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3">
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider border-b border-slate-100 pb-2">
                      Declaração do Motorista no Diário de Bordo
                    </h4>

                    {usageLog.observacoes_avarias ? (
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
                        {usageLog.observacoes_avarias}
                      </div>
                    ) : (
                      <div className="text-slate-400 text-xs italic">
                        Nenhuma observação descritiva registrada no apontamento inicial.
                      </div>
                    )}

                    {/* Pessoas envolvidas */}
                    {Array.isArray(usageLog.avaria_pessoas_envolvidas) &&
                      usageLog.avaria_pessoas_envolvidas.length > 0 && (
                        <div className="space-y-1.5 pt-2">
                          <span className="text-xs font-bold text-slate-800 block">
                            Pessoas Envolvidas Declaradas (
                            {usageLog.avaria_pessoas_envolvidas.length}):
                          </span>
                          <div className="space-y-1">
                            {usageLog.avaria_pessoas_envolvidas.map((pes, pIdx) => (
                              <div
                                key={pIdx}
                                className="p-2 bg-slate-50 rounded border border-slate-200 text-xs flex flex-wrap items-center gap-x-4 gap-y-1"
                              >
                                <span className="font-bold text-slate-900">{pes.nome}</span>
                                {pes.documento && (
                                  <span className="text-slate-600">Doc: {pes.documento}</span>
                                )}
                                {pes.cnh && (
                                  <span className="text-slate-600 font-mono">CNH: {pes.cnh}</span>
                                )}
                                {pes.telefone && (
                                  <span className="text-slate-600">Tel: {pes.telefone}</span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                    {/* Veículos envolvidos */}
                    {Array.isArray(usageLog.avaria_veiculos_envolvidos) &&
                      usageLog.avaria_veiculos_envolvidos.length > 0 && (
                        <div className="space-y-1.5 pt-2">
                          <span className="text-xs font-bold text-slate-800 block">
                            Veículos de Terceiros Envolvidos (
                            {usageLog.avaria_veiculos_envolvidos.length}):
                          </span>
                          <div className="space-y-1">
                            {usageLog.avaria_veiculos_envolvidos.map((vei, vIdx) => (
                              <div
                                key={vIdx}
                                className="p-2 bg-slate-50 rounded border border-slate-200 text-xs flex items-center justify-between"
                              >
                                <span className="text-slate-800 font-semibold">{vei.modelo}</span>
                                {vei.placa && (
                                  <span className="font-mono font-bold text-blue-900 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                                    {vei.placa}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                    {/* Fotos anexadas */}
                    {usageLog.fotos_avarias && usageLog.fotos_avarias.length > 0 && (
                      <div className="space-y-1.5 pt-2">
                        <span className="text-xs font-bold text-slate-800 block">
                          Fotos do Acidente ({usageLog.fotos_avarias.length}):
                        </span>
                        <div className="flex items-center gap-2 overflow-x-auto pb-2">
                          {usageLog.fotos_avarias.map((filename, fIdx) => {
                            const photoUrl = resolveFleetFileUrl(
                              'vehicle_usage_logs',
                              usageLog.id,
                              filename,
                            )
                            return (
                              <div
                                key={fIdx}
                                onClick={() => setActivePhotoUrl(photoUrl)}
                                className="relative w-20 h-20 rounded-md overflow-hidden border border-slate-300 bg-black/10 shrink-0 cursor-pointer hover:opacity-90 transition-all group"
                              >
                                <img
                                  src={photoUrl}
                                  alt={`Avaria ${fIdx + 1}`}
                                  className="w-full h-full object-cover"
                                />
                                <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all">
                                  <Eye className="h-4 w-4 text-white" />
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </TabsContent>

                {/* NOVO ABA: ANEXOS & DOCUMENTOS DO SINISTRO */}
                <TabsContent value="anexos" className="space-y-3">
                  <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <Paperclip className="h-4 w-4 text-indigo-700" />
                          <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                            Documentos & Arquivos Anexos ({anexosList.length})
                          </h4>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Boletim de ocorrência, orçamentos, relatórios de vistoria, laudos
                          periciais e comprovantes de quitação.
                        </p>
                      </div>

                      {canManage && (
                        <Button
                          size="sm"
                          type="button"
                          onClick={() =>
                            handleOpenAddAnexoModal('sinistro_geral', '', 'boletim_ocorrencia')
                          }
                          className="h-8 text-xs bg-indigo-700 hover:bg-indigo-800 text-white font-semibold flex items-center gap-1.5"
                        >
                          <Plus className="h-3.5 w-3.5" /> Anexar Novo Arquivo
                        </Button>
                      )}
                    </div>

                    {loadingAnexos ? (
                      <div className="py-8 text-center text-slate-400 text-xs">
                        Carregando arquivos anexos...
                      </div>
                    ) : anexosList.length > 0 ? (
                      <div className="space-y-2">
                        {anexosList.map((anexo) => {
                          const fileUrl = resolveAvariaAnexoUrl(anexo)
                          const isPdf =
                            anexo.arquivo.toLowerCase().endsWith('.pdf') ||
                            anexo.nome_original?.toLowerCase().endsWith('.pdf')
                          const isImg = /\.(jpg|jpeg|png|webp|gif)$/i.test(
                            anexo.arquivo || anexo.nome_original || '',
                          )

                          return (
                            <div
                              key={anexo.id}
                              className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-slate-50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="flex items-start gap-3 min-w-0 flex-1">
                                {/* Miniatura visual para fotos ou ícone temático para PDF/Doc */}
                                {isImg && fileUrl ? (
                                  <div
                                    onClick={() => setActivePhotoUrl(fileUrl)}
                                    className="relative w-14 h-14 rounded-lg overflow-hidden border border-slate-300 bg-slate-200 shrink-0 cursor-pointer hover:opacity-90 group transition-all shadow-xs"
                                    title="Clique para ver foto ampliada em tela cheia"
                                  >
                                    <img
                                      src={fileUrl}
                                      alt={anexo.titulo || 'Miniatura'}
                                      className="w-full h-full object-cover"
                                    />
                                    <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                      <Eye className="h-4 w-4 text-white" />
                                    </div>
                                  </div>
                                ) : isPdf ? (
                                  <div className="w-14 h-14 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex flex-col items-center justify-center shrink-0">
                                    <FileText className="h-6 w-6" />
                                    <span className="text-[9px] font-bold uppercase tracking-wider font-mono">
                                      PDF
                                    </span>
                                  </div>
                                ) : (
                                  <div className="w-14 h-14 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 flex flex-col items-center justify-center shrink-0">
                                    <FileText className="h-6 w-6" />
                                    <span className="text-[9px] font-bold uppercase tracking-wider font-mono">
                                      DOC
                                    </span>
                                  </div>
                                )}

                                <div className="space-y-1 min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-xs font-bold text-slate-900 truncate">
                                      {anexo.titulo || anexo.nome_original || 'Documento Anexo'}
                                    </span>
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] font-semibold bg-indigo-50 text-indigo-800 border-indigo-200"
                                    >
                                      {CATEGORIA_LABELS[anexo.categoria] || anexo.categoria}
                                    </Badge>
                                    {anexo.vinculo_tipo &&
                                      anexo.vinculo_tipo !== 'sinistro_geral' && (
                                        <Badge
                                          variant="outline"
                                          className="text-[9px] font-mono bg-slate-100 text-slate-600"
                                        >
                                          {anexo.vinculo_tipo.replace('sinistro_', '')}
                                        </Badge>
                                      )}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                                    {anexo.nome_original && (
                                      <span className="truncate max-w-[220px]">
                                        Arquivo: {anexo.nome_original}
                                      </span>
                                    )}
                                    {anexo.tamanho_bytes && (
                                      <span>({(anexo.tamanho_bytes / 1024).toFixed(0)} KB)</span>
                                    )}
                                    {anexo.usuario_nome && (
                                      <span>
                                        Anexado por: <strong>{anexo.usuario_nome}</strong>
                                      </span>
                                    )}
                                    {anexo.created && (
                                      <span>em {formatDateTime(anexo.created)}</span>
                                    )}
                                  </div>

                                  {anexo.observacoes && (
                                    <p className="text-[11px] text-slate-600 italic bg-white p-1 rounded border border-slate-100">
                                      {anexo.observacoes}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                                {isImg && fileUrl && (
                                  <Button
                                    size="sm"
                                    type="button"
                                    variant="outline"
                                    onClick={() => setActivePhotoUrl(fileUrl)}
                                    className="h-8 text-xs border-blue-200 text-blue-700 hover:bg-blue-50 gap-1"
                                    title="Visualizar em tela cheia"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    Ver Foto
                                  </Button>
                                )}

                                {fileUrl && (
                                  <a
                                    href={fileUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold shadow-xs"
                                  >
                                    {isPdf ? (
                                      <>
                                        <FileText className="h-3.5 w-3.5 text-rose-600" />
                                        Abrir PDF
                                      </>
                                    ) : (
                                      <>
                                        <Download className="h-3.5 w-3.5 text-slate-600" />
                                        Baixar
                                      </>
                                    )}
                                  </a>
                                )}

                                {canManage && (
                                  <Button
                                    size="sm"
                                    type="button"
                                    variant="ghost"
                                    onClick={() => handleDeleteAnexo(anexo.id)}
                                    className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                    title="Remover anexo (restrito a gestores)"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    ) : (
                      <div className="text-center py-8 text-slate-400 text-xs space-y-2">
                        <Paperclip className="h-8 w-8 mx-auto text-slate-300" />
                        <p>Nenhum documento ou relatório anexado a este sinistro ainda.</p>
                        {canManage && (
                          <Button
                            size="sm"
                            type="button"
                            variant="outline"
                            onClick={() =>
                              handleOpenAddAnexoModal('sinistro_geral', '', 'boletim_ocorrencia')
                            }
                            className="text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                          >
                            <Plus className="h-3 w-3 mr-1" /> Anexar Boletim de Ocorrência /
                            Orçamento
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </TabsContent>

                {/* ABA 6: TRILHA DE AUDITORIA */}
                <TabsContent value="auditoria" className="space-y-3">
                  <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3">
                    <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                      <History className="h-4 w-4 text-slate-700" />
                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                        Histórico e Trilha de Auditoria
                      </h4>
                    </div>

                    <div className="space-y-2">
                      {procedure?.trilha_auditoria_json &&
                      procedure.trilha_auditoria_json.length > 0 ? (
                        procedure.trilha_auditoria_json.map((entry, aIdx) => (
                          <div
                            key={entry.id || aIdx}
                            className="p-2.5 rounded bg-slate-50 border border-slate-200 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-semibold text-slate-900">{entry.acao}</span>
                              <span className="font-mono text-slate-500">
                                {formatDateTime(entry.data_hora)}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-600">
                              Usuário:{' '}
                              <span className="font-semibold text-slate-800">
                                {entry.usuario_nome || 'Sistema'}
                              </span>
                            </div>
                            {entry.detalhes && (
                              <p className="text-[11px] text-slate-500 italic bg-white p-1 rounded border border-slate-100">
                                {entry.detalhes}
                              </p>
                            )}
                          </div>
                        ))
                      ) : (
                        <div className="text-center py-6 text-slate-400 text-xs">
                          Nenhum registro de auditoria disponível.
                        </div>
                      )}
                    </div>
                  </div>
                </TabsContent>
              </Tabs>
            )}
          </div>

          {/* Rodapé com botões */}
          <DialogFooter className="p-3 bg-white border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              className={`text-xs h-11 sm:h-9 ${MOBILE_TOUCH_TARGET} order-2 sm:order-1`}
            >
              Fechar
            </Button>

            {canManage && (
              <Button
                type="button"
                size="sm"
                disabled={saving || loading}
                onClick={() => handleSave()}
                className={`bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold h-12 sm:h-9 ${MOBILE_TOUCH_TARGET} order-1 sm:order-2 shadow-md`}
              >
                {saving ? 'Salvando...' : 'Salvar Alterações'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Foto Expandida */}
      <Dialog open={Boolean(activePhotoUrl)} onOpenChange={(op) => !op && setActivePhotoUrl(null)}>
        <DialogContent className="max-w-2xl p-0 overflow-hidden bg-slate-950 text-white">
          <DialogHeader className="p-3 bg-slate-900 border-b border-slate-800">
            <DialogTitle className="text-xs font-bold text-white">Foto da Ocorrência</DialogTitle>
          </DialogHeader>
          <div className="p-4 flex items-center justify-center max-h-[75vh]">
            {activePhotoUrl && (
              <img
                src={activePhotoUrl}
                alt="Sinistro ampliado"
                className="max-h-[70vh] w-auto object-contain rounded"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal para Anexar Novo Arquivo à Ficha do Sinistro */}
      <Dialog open={novoAnexoModalOpen} onOpenChange={setNovoAnexoModalOpen}>
        <DialogContent className="max-w-md p-4 bg-white rounded-xl">
          <DialogHeader className="pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Paperclip className="h-4 w-4 text-indigo-700" />
              <DialogTitle className="text-sm font-bold text-slate-900">
                Anexar Arquivo ao Sinistro
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-slate-500">
              Adicione o BO, orçamento de oficina, relatório pericial ou comprovante.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmUploadAnexo} className="space-y-3 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Tipo / Etiqueta do Documento *
              </Label>
              <select
                value={novoAnexoCategoria}
                onChange={(e) => setNovoAnexoCategoria(e.target.value as FleetAvariaAnexoCategoria)}
                className="w-full h-8 text-xs px-2 rounded-md border border-slate-300 bg-white font-medium"
              >
                <option value="boletim_ocorrencia">{CATEGORIA_LABELS.boletim_ocorrencia}</option>
                <option value="orcamento">{CATEGORIA_LABELS.orcamento}</option>
                <option value="vistoria">{CATEGORIA_LABELS.vistoria}</option>
                <option value="laudo_pericia">{CATEGORIA_LABELS.laudo_pericia}</option>
                <option value="comprovante_pagamento">
                  {CATEGORIA_LABELS.comprovante_pagamento}
                </option>
                <option value="outro">{CATEGORIA_LABELS.outro}</option>
              </select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Título / Identificação do Arquivo
              </Label>
              <Input
                type="text"
                value={novoAnexoTitulo}
                onChange={(e) => setNovoAnexoTitulo(e.target.value)}
                placeholder="Ex: Boletim de Ocorrência 2026/0912 / Orçamento Peças ABC"
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Selecione o Arquivo (PDF, Imagem, Word) ou Capture Foto *
              </Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="p-3 border-2 border-dashed border-indigo-200 rounded-lg bg-indigo-50/40 hover:bg-indigo-50 cursor-pointer text-center space-y-1 transition-colors flex flex-col items-center justify-center min-h-[70px]"
                >
                  <Upload className="h-4 w-4 text-indigo-600" />
                  <span className="text-xs font-semibold text-indigo-900">Da Galeria / PC</span>
                  <span className="text-[9px] text-slate-500">PDF, JPG, PNG até 20MB</span>
                </button>

                <button
                  type="button"
                  onClick={() => nativeCameraInputRef.current?.click()}
                  className="p-3 border-2 border-dashed border-rose-200 rounded-lg bg-rose-50/40 hover:bg-rose-50 cursor-pointer text-center space-y-1 transition-colors flex flex-col items-center justify-center min-h-[70px]"
                >
                  <Camera className="h-4 w-4 text-rose-600" />
                  <span className="text-xs font-semibold text-rose-900">Tirar Foto (Câmera)</span>
                  <span className="text-[9px] text-slate-500">Câmera do aparelho</span>
                </button>
              </div>

              {novoAnexoFile && (
                <div className="p-2 bg-indigo-50 border border-indigo-200 rounded text-xs flex items-center justify-between">
                  <span className="font-medium text-indigo-950 truncate max-w-[240px]">
                    {novoAnexoFile.name}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {(novoAnexoFile.size / 1024).toFixed(0)} KB
                  </span>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp,.doc,.docx"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) {
                    setNovoAnexoFile(f)
                    if (!novoAnexoTitulo) {
                      setNovoAnexoTitulo(f.name.replace(/\.[^/.]+$/, ''))
                    }
                  }
                }}
                className="hidden"
              />
              {/* Câmera NATIVA do dispositivo — sem getUserMedia */}
              <input
                ref={nativeCameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleNativeCameraCapture}
                className="hidden"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Observações Opcionais</Label>
              <Input
                type="text"
                value={novoAnexoObservacao}
                onChange={(e) => setNovoAnexoObservacao(e.target.value)}
                placeholder="Ex: Fornecido pela oficina conveniada"
                className="h-8 text-xs"
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploadingAnexo}
                onClick={() => setNovoAnexoModalOpen(false)}
                className="text-xs h-8"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={uploadingAnexo || !novoAnexoFile}
                className="bg-indigo-700 hover:bg-indigo-800 text-white text-xs h-8 font-semibold"
              >
                {uploadingAnexo ? 'Enviando...' : 'Confirmar Anexo'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
