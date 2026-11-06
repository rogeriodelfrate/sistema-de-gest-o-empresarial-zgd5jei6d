import React, { useState, useEffect, useMemo } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  FolderSearch,
  CheckCircle2,
  AlertTriangle,
  Ban,
  FileText,
  RefreshCw,
  HelpCircle,
  FileCheck2,
  Calendar,
  Layers,
  ChevronDown,
  ChevronUp,
  FileCode,
  Info,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import {
  scanDriveAccountingFiles,
  confirmDriveImport,
  checkDriveStatus,
  type DriveScanItem,
  type DriveScanMonthOption,
} from '@/services/accountingDriveImportService'
import type { AccountingInvoiceTipo } from '@/types/erp'

interface DriveAccountingImportModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImportSuccess?: () => void
}

const MESES_PADRAO: DriveScanMonthOption[] = [
  { competencia: '2026-05', label: 'Maio/2026', pasta: '05 - Maio', mesNum: '05' },
  { competencia: '2026-06', label: 'Junho/2026', pasta: '06 - Junho', mesNum: '06' },
  { competencia: '2026-07', label: 'Julho/2026', pasta: '07 - Julho', mesNum: '07' },
  { competencia: '2026-08', label: 'Agosto/2026', pasta: '08 - Agosto', mesNum: '08' },
  { competencia: '2026-09', label: 'Setembro/2026', pasta: '09 - Setembro', mesNum: '09' },
  { competencia: '2026-10', label: 'Outubro/2026', pasta: '10 - Outubro', mesNum: '10' },
  { competencia: '2026-11', label: 'Novembro/2026', pasta: '11 - Novembro', mesNum: '11' },
]

export const DriveAccountingImportModal: React.FC<DriveAccountingImportModalProps> = ({
  open,
  onOpenChange,
  onImportSuccess,
}) => {
  const { toast } = useToast()

  const [selectedMonth, setSelectedMonth] = useState<string>('2026-05')
  const [loading, setLoading] = useState<boolean>(false)
  const [importing, setImporting] = useState<boolean>(false)
  const [driveConnected, setDriveConnected] = useState<boolean>(true)
  const [statusMessage, setStatusMessage] = useState<string>('')
  const [scanError, setScanError] = useState<string>('')
  const [items, setItems] = useState<DriveScanItem[]>([])
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({})

  // Controle de linhas com observação expandida
  const [expandedObs, setExpandedObs] = useState<Record<string, boolean>>({})

  // Estado editável em memória para os campos da nota
  const [editedItems, setEditedItems] = useState<Record<string, Partial<DriveScanItem>>>({})

  // Carrega status da conexão e arquivos ao abrir ou mudar de mês
  useEffect(() => {
    if (open) {
      loadDriveStatus()
      handleScan(selectedMonth)
    } else {
      setItems([])
      setSelectedIds({})
      setEditedItems({})
      setExpandedObs({})
      setScanError('')
      setStatusMessage('')
    }
  }, [open, selectedMonth])

  const loadDriveStatus = async () => {
    try {
      const res = await checkDriveStatus()
      setDriveConnected(res.connected)
      setStatusMessage(res.message || '')
    } catch {
      setDriveConnected(false)
      setStatusMessage('Não foi possível verificar a conexão com o Google Drive.')
    }
  }
  const handleScan = async (comp: string) => {
    setLoading(true)
    setScanError('')
    try {
      const res = await scanDriveAccountingFiles(comp)
      setDriveConnected(res.drive_connected)
      if (!res.drive_connected && res.drive_error) {
        setScanError(res.drive_error)
      }
      const list = res.arquivos || []
      setItems(list)

      // Por padrão, auto-seleciona os que estiverem 'pronto'
      const initialSelected: Record<string, boolean> = {}
      list.forEach((it, idx) => {
        const key = it.drive_file_id || `${it.drive_file_name}_${idx}`
        if (it.status === 'pronto') {
          initialSelected[key] = true
        }
      })
      setSelectedIds(initialSelected)
    } catch (err) {
      const msg = (err as Error)?.message || 'Falha ao buscar arquivos do Google Drive.'
      setScanError(msg)
      setDriveConnected(false)
      toast({
        title: 'Erro na varredura',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  const handleToggleSelect = (key: string, disabled: boolean) => {
    if (disabled) return
    setSelectedIds((prev) => ({
      ...prev,
      [key]: !prev[key],
    }))
  }

  const handleToggleExpandObs = (key: string) => {
    setExpandedObs((prev) => ({
      ...prev,
      [key]: !prev[key],
    }))
  }

  const handleSelectAllReady = () => {
    const updated: Record<string, boolean> = {}
    items.forEach((it, idx) => {
      const key = it.drive_file_id || `${it.drive_file_name}_${idx}`
      if (it.status === 'pronto' || it.status === 'pendente_revisao') {
        updated[key] = true
      }
    })
    setSelectedIds(updated)
  }

  const handleDeselectAll = () => {
    setSelectedIds({})
  }

  const handleFieldChange = (key: string, field: keyof DriveScanItem, val: unknown) => {
    setEditedItems((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: val,
      },
    }))
  }

  // Itens finais mesclados com edições locais
  const mergedItems = useMemo(() => {
    return items.map((it, idx) => {
      const key = it.drive_file_id || `${it.drive_file_name}_${idx}`
      const edits = editedItems[key] || {}
      return {
        ...it,
        ...edits,
        _key: key,
      }
    })
  }, [items, editedItems])

  // Contadores de resumo
  const summary = useMemo(() => {
    let prontos = 0
    let pendentes = 0
    let jaRegistrados = 0
    let ignorados = 0
    let selecionados = 0

    mergedItems.forEach((it) => {
      if (it.status === 'pronto') prontos++
      else if (it.status === 'pendente_revisao') pendentes++
      else if (it.status === 'ja_registrado') jaRegistrados++
      else if (it.status === 'ignorado_devolucao') ignorados++

      if (
        selectedIds[it._key] &&
        it.status !== 'ignorado_devolucao' &&
        it.status !== 'ja_registrado'
      ) {
        selecionados++
      }
    })

    return { prontos, pendentes, jaRegistrados, ignorados, selecionados }
  }, [mergedItems, selectedIds])

  const handleConfirmImport = async () => {
    const toImport = mergedItems.filter(
      (it) =>
        selectedIds[it._key] && it.status !== 'ignorado_devolucao' && it.status !== 'ja_registrado',
    )

    if (toImport.length === 0) {
      toast({
        title: 'Nenhuma nota selecionada',
        description: 'Selecione ao menos uma nota fiscal pronta ou revisada para importar.',
        variant: 'destructive',
      })
      return
    }

    // Valida se as notas selecionadas têm número e valor
    const invalidas = toImport.filter((it) => !it.numero_nota || it.valor_total <= 0)
    if (invalidas.length > 0) {
      toast({
        title: 'Dados incompletos',
        description: `${invalidas.length} nota(s) selecionada(s) estão sem número ou valor preenchido. Preencha antes de confirmar.`,
        variant: 'destructive',
      })
      return
    }

    setImporting(true)
    try {
      const payload = {
        items: toImport.map((it) => ({
          drive_file_id: it.drive_file_id,
          drive_file_name: it.drive_file_name,
          competencia: it.competencia || selectedMonth,
          data_emissao: it.data_emissao || `${it.competencia || selectedMonth}-01`,
          tipo: it.tipo,
          numero_nota: String(it.numero_nota).trim(),
          valor_total: Number(it.valor_total) || 0,
          cliente: it.cliente || '',
          observacao: it.observacao !== undefined ? it.observacao : '',
        })),
      }

      const res = await confirmDriveImport(payload)

      if (res && res.ok) {
        toast({
          title: 'Importação concluída!',
          description: `${res.total_criados} nota(s) importada(s) com sucesso. ${res.total_ignorados} já existente(s) ignorada(s).`,
        })

        if (onImportSuccess) {
          onImportSuccess()
        }

        // Recarrega a varredura do mês para atualizar os dedupes
        handleScan(selectedMonth)
      } else {
        throw new Error('O servidor retornou falha na importação.')
      }
    } catch (err) {
      toast({
        title: 'Falha na importação',
        description: (err as Error)?.message || 'Erro ao salvar lançamentos.',
        variant: 'destructive',
      })
    } finally {
      setImporting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] flex flex-col p-4 sm:p-6 overflow-hidden">
        <DialogHeader className="border-b pb-3">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-primary/10 rounded-lg text-primary">
              <FolderSearch className="h-6 w-6" />
            </div>
            <div>
              <DialogTitle className="text-xl font-bold flex items-center gap-2">
                Varredura & Importação do Google Drive
              </DialogTitle>
              <DialogDescription className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                Pasta:{' '}
                <span className="font-semibold text-foreground">
                  001 - Financeiro / 001 - Notas Emitidas / 2026
                </span>{' '}
                • Validação do conteúdo de cada PDF (Número, Tipo, Data, Destinatário, Valor)
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Barra superior de seleção de mês e status da conexão */}
        <div className="py-3 flex flex-wrap items-center justify-between gap-2 border-b bg-muted/20 px-3 rounded-lg mt-2">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Label className="text-xs font-semibold uppercase text-muted-foreground whitespace-nowrap">
              Mês de Competência:
            </Label>
            <Select
              value={selectedMonth}
              onValueChange={(val) => setSelectedMonth(val)}
              disabled={loading || importing}
            >
              <SelectTrigger className="w-[180px] h-9 text-xs sm:text-sm font-medium">
                <Calendar className="w-4 h-4 mr-1 text-primary" />
                <SelectValue placeholder="Selecione o mês" />
              </SelectTrigger>
              <SelectContent>
                {MESES_PADRAO.map((m) => (
                  <SelectItem
                    key={m.competencia}
                    value={m.competencia}
                    className="text-xs sm:text-sm"
                  >
                    {m.label} ({m.pasta})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              variant="outline"
              size="sm"
              onClick={() => handleScan(selectedMonth)}
              disabled={loading || importing}
              className="h-9 text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} />
              Atualizar
            </Button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            {driveConnected ? (
              <Badge
                variant="outline"
                className="bg-emerald-500/10 text-emerald-700 border-emerald-500/30 gap-1 py-1"
              >
                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                Drive Conectado (Owner)
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="bg-amber-500/10 text-amber-700 border-amber-500/30 gap-1 py-1"
                title={scanError || statusMessage}
              >
                <AlertTriangle className="w-3 h-3 text-amber-600" />
                {scanError ? 'Drive com erro de conexão' : 'Drive em Espera / Modo de Leitura'}
              </Badge>
            )}
          </div>
        </div>

        {(scanError || (!driveConnected && statusMessage)) && (
          <div className="mt-2 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{scanError || statusMessage}</span>
          </div>
        )}

        {/* Resumo de contadores */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
          <div className="p-2.5 rounded-md border bg-card flex flex-col justify-between">
            <span className="text-[11px] font-medium text-muted-foreground flex items-center justify-between">
              Prontos
              <FileCheck2 className="w-3.5 h-3.5 text-emerald-500" />
            </span>
            <span className="text-lg font-bold text-emerald-600">{summary.prontos}</span>
          </div>

          <div className="p-2.5 rounded-md border bg-card flex flex-col justify-between">
            <span className="text-[11px] font-medium text-muted-foreground flex items-center justify-between">
              Requer Revisão
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            </span>
            <span className="text-lg font-bold text-amber-600">{summary.pendentes}</span>
          </div>

          <div className="p-2.5 rounded-md border bg-card flex flex-col justify-between">
            <span className="text-[11px] font-medium text-muted-foreground flex items-center justify-between">
              Já Registrados (Dedupe)
              <Layers className="w-3.5 h-3.5 text-blue-500" />
            </span>
            <span className="text-lg font-bold text-blue-600">{summary.jaRegistrados}</span>
          </div>

          <div className="p-2.5 rounded-md border bg-card flex flex-col justify-between">
            <span className="text-[11px] font-medium text-muted-foreground flex items-center justify-between">
              Ignorados (Devolução)
              <Ban className="w-3.5 h-3.5 text-rose-500" />
            </span>
            <span className="text-lg font-bold text-rose-600">{summary.ignorados}</span>
          </div>
        </div>

        {/* Ações de seleção em lote */}
        <div className="flex items-center justify-between pt-1 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleSelectAllReady}
              disabled={loading || items.length === 0}
              className="h-7 text-[11px] px-2"
            >
              Marcar todos prontos
            </Button>
            <span>•</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleDeselectAll}
              disabled={loading || items.length === 0}
              className="h-7 text-[11px] px-2"
            >
              Desmarcar todos
            </Button>
          </div>
          <span className="font-semibold text-foreground">
            {summary.selecionados} selecionado(s) para importação
          </span>
        </div>

        {/* Lista de Arquivos com Layout Mobile-First / Cards Claras */}
        <div className="flex-1 overflow-y-auto pr-1 space-y-2.5 min-h-[220px] max-h-[460px] border rounded-md p-2 bg-muted/10 mt-1">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
              <RefreshCw className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm font-medium">
                Abrindo PDFs e validando conteúdo (Número, Tipo, Data, Destinatário, Valor)...
              </p>
              <p className="text-xs text-muted-foreground/80">
                Pode levar alguns instantes para processar o lote de arquivos do mês.
              </p>
            </div>
          ) : mergedItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground gap-2">
              <FileText className="h-10 w-10 text-muted-foreground/50" />
              {scanError || (!driveConnected && statusMessage) ? (
                <>
                  <p className="text-sm font-semibold">
                    Varredura não concluída: o Google Drive não respondeu.
                  </p>
                  <p className="text-xs max-w-md">{scanError || statusMessage}</p>
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold">
                    Nenhum arquivo PDF encontrado para este mês.
                  </p>
                  <p className="text-xs max-w-md">
                    Verifique se os arquivos de {selectedMonth} estão na pasta correta do Google
                    Drive (001 - Financeiro / 001 - Notas Emitidas / 2026).
                  </p>
                </>
              )}
            </div>
          ) : (
            mergedItems.map((item) => {
              const isDev = item.status === 'ignorado_devolucao'
              const isDupe = item.status === 'ja_registrado'
              const isReady = item.status === 'pronto'
              const isPending = item.status === 'pendente_revisao'
              const isSelected = !!selectedIds[item._key]
              const disableCheckbox = isDev || isDupe
              const isExpanded = !!expandedObs[item._key]
              const hasObs = !!(item.observacao && item.observacao.trim())

              return (
                <div
                  key={item._key}
                  className={`p-3 rounded-lg border transition-all ${
                    isDev
                      ? 'bg-rose-500/5 border-rose-200 dark:border-rose-900/40 opacity-70'
                      : isDupe
                        ? 'bg-blue-500/5 border-blue-200 dark:border-blue-900/40 opacity-80'
                        : isSelected
                          ? 'bg-primary/5 border-primary/40 shadow-xs'
                          : 'bg-card border-border hover:border-border/80'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {/* Checkbox com área de clique ergonômica */}
                    <div className="pt-1">
                      <Checkbox
                        checked={isSelected}
                        disabled={disableCheckbox}
                        onCheckedChange={() => handleToggleSelect(item._key, disableCheckbox)}
                        className="h-5 w-5 rounded cursor-pointer"
                      />
                    </div>

                    {/* Detalhes do arquivo e transcrição */}
                    <div className="flex-1 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 font-medium text-xs sm:text-sm text-foreground break-all">
                          <FileText className="w-4 h-4 shrink-0 text-primary" />
                          <span>{item.drive_file_name}</span>
                          {item.origem_dados === 'pdf_conteudo' && (
                            <Badge
                              variant="secondary"
                              className="text-[10px] py-0 px-1.5 h-4 bg-emerald-500/10 text-emerald-700 border-emerald-300"
                            >
                              PDF Validado
                            </Badge>
                          )}
                        </div>

                        {/* Badges de Status */}
                        <div>
                          {isDev && (
                            <Badge
                              variant="outline"
                              className="bg-rose-500/10 text-rose-700 border-rose-500/30 text-[11px] gap-1"
                            >
                              <Ban className="w-3 h-3" />
                              Ignorado (Devolução)
                            </Badge>
                          )}
                          {isDupe && (
                            <Badge
                              variant="outline"
                              className="bg-blue-500/10 text-blue-700 border-blue-500/30 text-[11px] gap-1"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Já Registrado
                            </Badge>
                          )}
                          {isReady && (
                            <Badge
                              variant="outline"
                              className="bg-emerald-500/10 text-emerald-700 border-emerald-500/30 text-[11px] gap-1"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Pronto para Importar
                            </Badge>
                          )}
                          {isPending && (
                            <Badge
                              variant="outline"
                              className="bg-amber-500/10 text-amber-700 border-amber-500/30 text-[11px] gap-1"
                            >
                              <AlertTriangle className="w-3 h-3" />
                              Pendente de Revisão
                            </Badge>
                          )}
                        </div>
                      </div>

                      {/* Campos transcritos do PDF: Número, Tipo, Data de Emissão, Destinatário, Valor */}
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
                        <div>
                          <Label className="text-[10px] uppercase font-bold text-muted-foreground">
                            Nº da Nota:
                          </Label>
                          <Input
                            value={item.numero_nota || ''}
                            onChange={(e) =>
                              handleFieldChange(item._key, 'numero_nota', e.target.value)
                            }
                            disabled={disableCheckbox}
                            placeholder="Ex: 1421"
                            className="h-8 text-xs font-semibold"
                          />
                        </div>

                        <div>
                          <Label className="text-[10px] uppercase font-bold text-muted-foreground">
                            Tipo:
                          </Label>
                          <Select
                            value={item.tipo || 'servico'}
                            onValueChange={(val: AccountingInvoiceTipo) =>
                              handleFieldChange(item._key, 'tipo', val)
                            }
                            disabled={disableCheckbox}
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="servico" className="text-xs">
                                Serviços (NFS-e)
                              </SelectItem>
                              <SelectItem value="produto" className="text-xs">
                                Produtos (NF-e)
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div>
                          <Label className="text-[10px] uppercase font-bold text-muted-foreground">
                            Data Emissão:
                          </Label>
                          <Input
                            type="date"
                            value={item.data_emissao || ''}
                            onChange={(e) =>
                              handleFieldChange(item._key, 'data_emissao', e.target.value)
                            }
                            disabled={disableCheckbox}
                            className="h-8 text-xs"
                          />
                        </div>

                        <div>
                          <Label className="text-[10px] uppercase font-bold text-muted-foreground">
                            Destinatário:
                          </Label>
                          <Input
                            value={item.cliente || ''}
                            onChange={(e) =>
                              handleFieldChange(item._key, 'cliente', e.target.value)
                            }
                            disabled={disableCheckbox}
                            placeholder="Nome / Razão Social"
                            className="h-8 text-xs truncate"
                            title={item.cliente || ''}
                          />
                        </div>

                        <div>
                          <Label className="text-[10px] uppercase font-bold text-muted-foreground">
                            Valor Total (R$):
                          </Label>
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.valor_total || ''}
                            onChange={(e) =>
                              handleFieldChange(
                                item._key,
                                'valor_total',
                                parseFloat(e.target.value) || 0,
                              )
                            }
                            disabled={disableCheckbox}
                            placeholder="0,00"
                            className="h-8 text-xs font-semibold text-emerald-600"
                          />
                        </div>
                      </div>

                      {/* Seção colapsável de observação (descrição dos serviços das NFS-e) */}
                      <div className="pt-0.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <button
                            type="button"
                            onClick={() => handleToggleExpandObs(item._key)}
                            className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground font-medium transition-colors"
                          >
                            <FileCode className="w-3 h-3 text-primary" />
                            <span>
                              {item.tipo === 'servico'
                                ? hasObs
                                  ? 'Observação / Discriminação dos Serviços'
                                  : 'Observação (sem descrição no PDF)'
                                : 'Observação (em branco para NF-e)'}
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="w-3 h-3 ml-0.5" />
                            ) : (
                              <ChevronDown className="w-3 h-3 ml-0.5" />
                            )}
                          </button>

                          {hasObs && !isExpanded && (
                            <span className="text-[10px] text-muted-foreground max-w-[240px] sm:max-w-[360px] truncate italic">
                              "{item.observacao}"
                            </span>
                          )}
                        </div>

                        {isExpanded && (
                          <div className="mt-1.5 p-2 rounded bg-muted/40 border text-xs space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-semibold text-muted-foreground uppercase">
                                Texto da Observação (será gravado no lançamento manual):
                              </span>
                              {item.tipo === 'produto' && (
                                <span className="text-[10px] text-amber-600 flex items-center gap-1">
                                  <Info className="w-3 h-3" />
                                  Regra: NF-e fica em branco por padrão
                                </span>
                              )}
                            </div>
                            <textarea
                              rows={2}
                              value={item.observacao || ''}
                              onChange={(e) =>
                                handleFieldChange(item._key, 'observacao', e.target.value)
                              }
                              disabled={disableCheckbox}
                              placeholder={
                                item.tipo === 'servico'
                                  ? 'Descrição dos serviços prestados extraída do PDF...'
                                  : 'Em branco para NF-e de produto'
                              }
                              className="w-full text-xs p-1.5 rounded border bg-background font-mono resize-y focus:outline-none focus:ring-1 focus:ring-primary"
                            />
                          </div>
                        )}
                      </div>

                      {/* Motivo do status, se houver */}
                      {item.status_motivo && (
                        <div className="text-[11px] text-muted-foreground flex items-center gap-1 pt-0.5">
                          <HelpCircle className="w-3 h-3 shrink-0" />
                          <span>{item.status_motivo}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>

        <DialogFooter className="border-t pt-3 flex flex-col sm:flex-row items-center justify-between gap-2 mt-2">
          <div className="text-xs text-muted-foreground text-center sm:text-left">
            <span className="font-semibold text-foreground">Regra permanente:</span> Varredura
            somente leitura. Nenhum lançamento é gravado sem sua confirmação explícita.
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={importing}
              className="text-xs h-9"
            >
              Cancelar
            </Button>

            <Button
              onClick={handleConfirmImport}
              disabled={importing || summary.selecionados === 0}
              className="text-xs h-9 font-semibold bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5"
            >
              {importing ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Importando...
                </>
              ) : (
                <>
                  <FileCheck2 className="w-3.5 h-3.5" />
                  Importar Selecionados ({summary.selecionados})
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
