import React, { useState, useRef, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { EmployeeModel, EmployeeAtestadoModel } from '@/types/erp'
import { formatDate } from '@/lib/formatters'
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
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import {
  FileText,
  Upload,
  Calendar,
  FileCheck,
  Plus,
  Trash2,
  ExternalLink,
  Camera,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Eye,
  Check,
} from 'lucide-react'
import {
  createMedicalCertificate,
  listAllMedicalCertificates,
  getMedicalCertificateFileUrl,
  MedicalCertificateModel,
} from '@/services/medicalCertificatesService'
import { useAuth } from '@/contexts/AuthContext'
import LiveCameraCaptureModal from '@/components/service-orders/LiveCameraCaptureModal'

interface EmployeeAtestadosDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  employee: EmployeeModel | null
  canManage: boolean
  isSelfEmployee?: boolean
  atestados: EmployeeAtestadoModel[]
  onAtestadosUpdated: () => void
}

export const EmployeeAtestadosDialog: React.FC<EmployeeAtestadosDialogProps> = ({
  open,
  onOpenChange,
  employee,
  canManage,
  isSelfEmployee = false,
  atestados,
  onAtestadosUpdated,
}) => {
  const { toast } = useToast()
  const { user } = useAuth()
  const [showAddForm, setShowAddForm] = useState(false)
  const [saving, setSaving] = useState(false)

  // Lista híbrida com sincronização de medical_certificates
  const [medicalCerts, setMedicalCerts] = useState<MedicalCertificateModel[]>([])
  const [loadingCerts, setLoadingCerts] = useState(false)

  // Formulário de novo atestado
  const [dataAtestado, setDataAtestado] = useState(new Date().toISOString().split('T')[0])
  const [diasAfastamento, setDiasAfastamento] = useState<string>('1')
  const [cid, setCid] = useState('')
  const [medicoCrm, setMedicoCrm] = useState('')
  const [observacoes, setObservacoes] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [liveCapturedBlob, setLiveCapturedBlob] = useState<File | null>(null)
  const [livePreviewUrl, setLivePreviewUrl] = useState<string | null>(null)

  // Modais de câmera
  const [liveCameraOpen, setLiveCameraOpen] = useState(false)
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const loadMedicalCerts = async () => {
    if (!employee?.id) return
    setLoadingCerts(true)
    try {
      const certs = await listAllMedicalCertificates({ funcionarioId: employee.id })
      setMedicalCerts(certs)
    } catch (err) {
      console.warn('Erro ao carregar atestados da coleção medical_certificates:', err)
    } finally {
      setLoadingCerts(false)
    }
  }

  useEffect(() => {
    if (open && employee?.id) {
      loadMedicalCerts()
    }
  }, [open, employee?.id])

  const resetForm = () => {
    setDataAtestado(new Date().toISOString().split('T')[0])
    setDiasAfastamento('1')
    setCid('')
    setMedicoCrm('')
    setObservacoes('')
    setSelectedFile(null)
    setLiveCapturedBlob(null)
    if (livePreviewUrl) {
      URL.revokeObjectURL(livePreviewUrl)
    }
    setLivePreviewUrl(null)
    setShowAddForm(false)
  }

  const handleCaptureLive = (photoDataUrl: string) => {
    try {
      // Converte dataURL para Blob/File
      const arr = photoDataUrl.split(',')
      const mime = arr[0].match(/:(.*?);/)?.[1] || 'image/jpeg'
      const bstr = atob(arr[1])
      let n = bstr.length
      const u8arr = new Uint8Array(n)
      while (n--) {
        u8arr[n] = bstr.charCodeAt(n)
      }
      const file = new File([u8arr], `atestado_${Date.now()}.jpg`, { type: mime })
      setLiveCapturedBlob(file)
      setSelectedFile(file)
      setLivePreviewUrl(photoDataUrl)
      toast({
        title: 'Foto do atestado capturada!',
        description: 'Foto pronta para envio no registro de saúde.',
      })
    } catch (err) {
      console.error(err)
      toast({
        title: 'Falha ao processar foto',
        description: 'Tente novamente.',
        variant: 'destructive',
      })
    }
  }

  const handleNativeCameraChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 10 * 1024 * 1024) {
      toast({
        title: 'Arquivo muito grande',
        description: 'O arquivo excede o limite máximo de 10MB.',
        variant: 'destructive',
      })
      return
    }

    setLiveCapturedBlob(file)
    setSelectedFile(file)
    const preview = URL.createObjectURL(file)
    setLivePreviewUrl(preview)
    toast({
      title: 'Foto capturada pela câmera',
      description: file.name,
    })
    e.target.value = ''
  }

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 10 * 1024 * 1024) {
      toast({
        title: 'Arquivo muito grande',
        description: 'O arquivo excede o limite máximo de 10MB.',
        variant: 'destructive',
      })
      e.target.value = ''
      return
    }

    setSelectedFile(file)
    setLiveCapturedBlob(null)
    if (file.type.startsWith('image/')) {
      const preview = URL.createObjectURL(file)
      setLivePreviewUrl(preview)
    } else {
      setLivePreviewUrl(null)
    }
  }

  const handleSaveAtestado = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!employee) return

    if (!dataAtestado) {
      toast({
        title: 'Atenção',
        description: 'Informe a data do atestado médico.',
        variant: 'destructive',
      })
      return
    }

    const diasNum = parseInt(diasAfastamento, 10)
    if (isNaN(diasNum) || diasNum < 0) {
      toast({
        title: 'Atenção',
        description: 'Informe uma quantidade válida de dias (0 para comparecimento).',
        variant: 'destructive',
      })
      return
    }

    try {
      setSaving(true)
      const fileToUpload = selectedFile || liveCapturedBlob

      await createMedicalCertificate({
        funcionarioId: employee.id,
        data: dataAtestado,
        dias: diasNum,
        arquivo: fileToUpload,
        observacao: observacoes.trim() || undefined,
        cid: cid.trim() || undefined,
        medicoCrm: medicoCrm.trim() || undefined,
        registradoPorId: user?.id,
      })

      toast({
        title: 'Atestado médico registrado!',
        description: `Documento arquivado com sucesso para ${employee.nome}. Aguarda ciência da gestão.`,
      })
      resetForm()
      await loadMedicalCerts()
      onAtestadosUpdated()
    } catch (err: unknown) {
      console.error(err)
      const message = err instanceof Error ? err.message : 'Falha ao salvar o atestado.'
      toast({
        title: 'Erro ao registrar atestado',
        description: message,
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteAtestado = async (atestadoId: string, isFromMedicalCerts = false) => {
    if (!window.confirm('Tem certeza que deseja remover este registro de atestado médico?')) return
    try {
      if (isFromMedicalCerts) {
        await pb.collection('medical_certificates').delete(atestadoId)
      } else {
        await pb.collection('employee_atestados').delete(atestadoId)
      }
      toast({ title: 'Atestado removido com sucesso.' })
      await loadMedicalCerts()
      onAtestadosUpdated()
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Falha ao remover'
      toast({
        title: 'Erro ao remover atestado',
        description: message,
        variant: 'destructive',
      })
    }
  }

  // Lista consolidada com prioridade para medical_certificates e fallback retrocompatível de employee_atestados
  const consolidatedList = React.useMemo(() => {
    const list: Array<{
      id: string
      source: 'medical_certificates' | 'employee_atestados'
      data: string
      dias: number
      cid?: string
      medico_crm?: string
      observacao?: string
      arquivoUrl?: string | null
      arquivoNome?: string
      visto: boolean
      visto_por?: string
      visto_em?: string
    }> = []

    // 1. Novos registros (medical_certificates)
    medicalCerts.forEach((mc) => {
      list.push({
        id: mc.id,
        source: 'medical_certificates',
        data: mc.data,
        dias: mc.dias,
        cid: mc.cid,
        medico_crm: mc.medico_crm,
        observacao: mc.observacao,
        arquivoUrl: getMedicalCertificateFileUrl(mc),
        arquivoNome: mc.arquivo,
        visto: mc.visto,
        visto_por: mc.visto_por,
        visto_em: mc.visto_em,
      })
    })

    // 2. Legados que ainda não estão em medical_certificates
    atestados.forEach((ea) => {
      const jaExiste = list.some(
        (l) =>
          l.data === (ea.data_emissao || (ea as any).data_inicio) &&
          l.dias === (ea.dias_afastamento || 0),
      )
      if (!jaExiste) {
        const fileUrl = ea.arquivo
          ? pb.files.getUrl(ea, ea.arquivo)
          : (ea as any).arquivo_comprovante
            ? pb.files.getUrl(ea, (ea as any).arquivo_comprovante)
            : null
        list.push({
          id: ea.id,
          source: 'employee_atestados',
          data: ea.data_emissao || (ea as any).data_inicio || '',
          dias: ea.dias_afastamento || 0,
          cid: ea.cid,
          medico_crm: ea.medico_crm,
          observacao: ea.motivo || ea.observacoes,
          arquivoUrl: fileUrl,
          arquivoNome: ea.arquivo || (ea as any).arquivo_comprovante,
          visto: Boolean((ea as any).visto),
          visto_por: (ea as any).visto_por,
          visto_em: (ea as any).visto_em,
        })
      }
    })

    return list.sort((a, b) => (b.data || '').localeCompare(a.data || ''))
  }, [medicalCerts, atestados])

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileText className="h-5 w-5 text-blue-900" />
              Atestados Médicos &amp; Afastamentos — {employee?.nome}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Registro cronológico de atestados médicos com upload (até 10MB), câmera ao vivo, CID,
              CRM e acompanhamento de ciência da gestão.
            </DialogDescription>
          </DialogHeader>

          {/* Botão de adicionar atestado */}
          {(canManage || isSelfEmployee) && (
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <span className="text-xs font-semibold text-slate-700">
                Total de atestados registrados: {consolidatedList.length}
              </span>
              <Button
                type="button"
                size="sm"
                onClick={() => setShowAddForm(!showAddForm)}
                className="h-8 text-xs bg-blue-900 hover:bg-blue-950 text-white font-semibold"
              >
                <Plus className="h-3.5 w-3.5 mr-1" />
                {showAddForm ? 'Fechar Formulário' : 'Registrar Atestado'}
              </Button>
            </div>
          )}

          {/* Formulário de Registro com Upload / Câmera */}
          {showAddForm && (canManage || isSelfEmployee) && (
            <form
              onSubmit={handleSaveAtestado}
              className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-blue-950 flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-blue-800" />
                  Novo Atestado Médico
                </h4>
                <Badge
                  variant="outline"
                  className="text-[10px] bg-white border-blue-200 text-blue-900"
                >
                  Saúde Ocupacional
                </Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Data do Atestado *</Label>
                  <Input
                    type="date"
                    value={dataAtestado}
                    onChange={(e) => setDataAtestado(e.target.value)}
                    required
                    className="h-9 text-xs bg-white"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Dias de Afastamento *
                  </Label>
                  <Input
                    type="number"
                    min="0"
                    value={diasAfastamento}
                    onChange={(e) => setDiasAfastamento(e.target.value)}
                    placeholder="Ex: 1 (0 para comparecimento)"
                    required
                    className="h-9 text-xs bg-white"
                  />
                  <span className="text-[10px] text-slate-400">
                    0 = Atestado de horas/comparecimento
                  </span>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">CID (opcional)</Label>
                  <Input
                    value={cid}
                    onChange={(e) => setCid(e.target.value)}
                    placeholder="Ex: J06.9, M54.5"
                    className="h-9 text-xs bg-white uppercase font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Médico / CRM (opcional)
                  </Label>
                  <Input
                    value={medicoCrm}
                    onChange={(e) => setMedicoCrm(e.target.value)}
                    placeholder="Ex: CRM/SP 123456"
                    className="h-9 text-xs bg-white"
                  />
                </div>

                {/* Bloco de UPLOAD E CÂMERA */}
                <div className="sm:col-span-2 space-y-2 p-3 bg-white rounded-lg border border-slate-200">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-slate-900">
                      Anexo do Atestado (PDF, Foto ou Câmera) *
                    </Label>
                    <span className="text-[10px] text-slate-500 font-medium">Até 10MB</span>
                  </div>

                  {/* Ações de captura */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setLiveCameraOpen(true)}
                      className="h-9 text-xs border-blue-300 text-blue-900 hover:bg-blue-50 flex items-center justify-center gap-1.5 font-semibold"
                    >
                      <Camera className="h-4 w-4 text-blue-700" />
                      Câmera ao Vivo
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => nativeCameraInputRef.current?.click()}
                      className="h-9 text-xs border-teal-300 text-teal-900 hover:bg-teal-50 flex items-center justify-center gap-1.5 font-semibold"
                    >
                      <Camera className="h-4 w-4 text-teal-700" />
                      Câmera do Celular (Nativa)
                    </Button>
                  </div>

                  {/* Input de arquivo tradicional */}
                  <div className="pt-1">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/pdf,image/jpeg,image/png,image/webp"
                      onChange={handleFileInputChange}
                      className="hidden"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full h-8 text-xs text-slate-600 border border-dashed border-slate-300 hover:border-slate-400 flex items-center justify-center gap-1.5"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Ou selecionar arquivo do computador / galeria (PDF/JPG/PNG/WEBP até 10MB)
                    </Button>
                  </div>

                  {/* Inputs ocultos de câmera nativa */}
                  <input
                    ref={nativeCameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleNativeCameraChange}
                    className="hidden"
                  />

                  {/* Preview do arquivo ou foto selecionada */}
                  {(selectedFile || livePreviewUrl) && (
                    <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-md flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 truncate">
                        {livePreviewUrl ? (
                          <img
                            src={livePreviewUrl}
                            alt="Preview do atestado"
                            className="w-10 h-10 object-cover rounded border border-slate-200 shrink-0"
                          />
                        ) : (
                          <FileText className="w-6 h-6 text-blue-700 shrink-0" />
                        )}
                        <div className="truncate">
                          <p className="font-semibold text-slate-800 truncate">
                            {selectedFile?.name || 'Foto capturada pela câmera'}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {selectedFile
                              ? `${(selectedFile.size / 1024).toFixed(1)} KB`
                              : 'Imagem pronta'}
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSelectedFile(null)
                          setLiveCapturedBlob(null)
                          if (livePreviewUrl) URL.revokeObjectURL(livePreviewUrl)
                          setLivePreviewUrl(null)
                        }}
                        className="h-7 text-xs text-rose-600 hover:bg-rose-50 px-2"
                      >
                        Remover
                      </Button>
                    </div>
                  )}
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Observações Gerais</Label>
                  <Textarea
                    rows={2}
                    value={observacoes}
                    onChange={(e) => setObservacoes(e.target.value)}
                    placeholder="Detalhes adicionais, recomendações médicas ou encaminhamentos..."
                    className="text-xs bg-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={resetForm}
                  className="text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={saving}
                  size="sm"
                  className="text-xs bg-blue-900 hover:bg-blue-950 text-white font-semibold"
                >
                  {saving ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 mr-1 animate-spin" /> Registrando...
                    </>
                  ) : (
                    'Salvar Atestado'
                  )}
                </Button>
              </div>
            </form>
          )}

          {/* Listagem de Atestados */}
          <div className="space-y-2.5 pt-2">
            {loadingCerts ? (
              <div className="text-center py-6 text-xs text-slate-400">
                <RefreshCw className="h-5 w-5 mx-auto animate-spin mb-1 text-blue-800" />
                Carregando atestados...
              </div>
            ) : consolidatedList.length === 0 ? (
              <div className="text-center py-8 text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
                <FileText className="h-8 w-8 mx-auto text-slate-300 mb-1" />
                <p className="text-xs font-medium">Nenhum atestado médico registrado.</p>
                {(canManage || isSelfEmployee) && (
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Clique em &quot;Registrar Atestado&quot; para enviar comprovantes médicos e
                    afastamentos.
                  </p>
                )}
              </div>
            ) : (
              consolidatedList.map((item) => {
                return (
                  <div
                    key={item.id}
                    className="p-3 bg-white hover:bg-slate-50/80 transition-colors rounded-xl border border-slate-200 shadow-2xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 text-xs">
                            Data: {formatDate(item.data)}
                          </span>
                          <Badge
                            variant="outline"
                            className="bg-blue-50 text-blue-900 border-blue-200 text-[10px] font-semibold"
                          >
                            {item.dias > 0
                              ? `${item.dias} dia(s) afastado`
                              : 'Atestado de comparecimento (0 dias)'}
                          </Badge>
                          {item.cid && (
                            <span className="text-[10px] font-mono bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded border border-slate-200 font-semibold">
                              CID: {item.cid}
                            </span>
                          )}
                          {item.visto ? (
                            <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-semibold gap-1">
                              <Check className="h-3 w-3 text-emerald-600" />
                              Ciência da Gestão {item.visto_por ? `(${item.visto_por})` : ''}
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="bg-amber-50 text-amber-800 border-amber-300 text-[10px] font-semibold"
                            >
                              Aguardando Ciência
                            </Badge>
                          )}
                        </div>

                        {item.medico_crm && (
                          <div className="text-[11px] text-slate-600">
                            Médico: <span className="font-medium">{item.medico_crm}</span>
                          </div>
                        )}

                        {item.observacao && (
                          <div className="text-xs text-slate-700">{item.observacao}</div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.arquivoUrl && (
                          <Button
                            variant="outline"
                            size="sm"
                            asChild
                            className="h-7 px-2 text-[11px] text-blue-900 border-blue-200 hover:bg-blue-50"
                          >
                            <a href={item.arquivoUrl} target="_blank" rel="noopener noreferrer">
                              <ExternalLink className="h-3 w-3 mr-1" />
                              Ver Documento
                            </a>
                          </Button>
                        )}

                        {canManage && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              handleDeleteAtestado(item.id, item.source === 'medical_certificates')
                            }
                            className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                            title="Remover atestado"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          <DialogFooter className="pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="text-xs"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Câmera ao vivo */}
      <LiveCameraCaptureModal
        open={liveCameraOpen}
        onClose={() => setLiveCameraOpen(false)}
        onCapture={handleCaptureLive}
        title="Fotografar Atestado Médico (Câmera ao Vivo)"
      />
    </>
  )
}
