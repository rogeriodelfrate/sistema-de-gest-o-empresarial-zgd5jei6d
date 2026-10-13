import React, { useState } from 'react'
import {
  FileText,
  Upload,
  Calendar,
  AlertTriangle,
  Clock,
  ExternalLink,
  Trash2,
  Plus,
} from 'lucide-react'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  PartnerDocumentModel,
  PartnerDocumentType,
  PartnerEmployeeModel,
  PartnerCompanyModel,
} from '@/types/erp'
import {
  savePartnerDocument,
  deletePartnerDocument,
  getPartnerDocumentFileUrl,
  evaluatePartnerDocValidity,
} from '@/services/partnerService'
import { formatDate } from '@/lib/formatters'
import { useToast } from '@/hooks/use-toast'

export const PARTNER_DOC_TYPES: PartnerDocumentType[] = [
  'NR-35',
  'NR-10',
  'NR-18',
  'NR-06',
  'ASO',
  'CNH',
  'Ficha de Integração',
  'Outros',
]

interface PartnerDocumentsModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  company: PartnerCompanyModel
  employee?: PartnerEmployeeModel | null
  isResponsavel?: boolean
  documents: PartnerDocumentModel[]
  canManage: boolean
  onDocumentsChanged: () => void
}

export function PartnerDocumentsModal({
  open,
  onOpenChange,
  company,
  employee,
  isResponsavel = false,
  documents,
  canManage,
  onDocumentsChanged,
}: PartnerDocumentsModalProps) {
  const { toast } = useToast()

  // Formulário de novo anexo
  const [showAddForm, setShowAddForm] = useState(false)
  const [tipoDocumento, setTipoDocumento] = useState<PartnerDocumentType>('NR-35')
  const [titulo, setTitulo] = useState('')
  const [numeroCertificado, setNumeroCertificado] = useState('')
  const [dataEmissao, setDataEmissao] = useState('')
  const [dataValidade, setDataValidade] = useState('')
  const [observacoes, setObservacoes] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const subjectTitle = isResponsavel
    ? `Responsável: ${company.responsavel_nome}`
    : employee
      ? `Colaborador: ${employee.nome_completo}`
      : 'Documentos'

  const subjectSubtitle = isResponsavel
    ? `Empresa: ${company.nome_fantasia || company.razao_social} (Responsável Legal)`
    : employee
      ? `Função: ${employee.funcao} • Empresa: ${company.nome_fantasia || company.razao_social}`
      : ''

  const handleSaveDoc = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!titulo.trim()) {
      toast({
        title: 'Título obrigatório',
        description: 'Informe uma identificação ou título para o documento.',
        variant: 'destructive',
      })
      return
    }

    setSaving(true)
    try {
      await savePartnerDocument({
        empresa: company.id,
        colaborador: employee ? employee.id : undefined,
        is_responsavel: isResponsavel,
        tipo_documento: tipoDocumento,
        titulo: titulo.trim(),
        numero_certificado: numeroCertificado.trim() || undefined,
        data_emissao: dataEmissao || undefined,
        data_validade: dataValidade || undefined,
        observacoes: observacoes.trim() || undefined,
        arquivoFile: selectedFile || undefined,
      })

      toast({
        title: 'Documento anexado!',
        description: `${tipoDocumento} anexado com sucesso.`,
      })

      // Limpar formulário
      setTitulo('')
      setNumeroCertificado('')
      setDataEmissao('')
      setDataValidade('')
      setObservacoes('')
      setSelectedFile(null)
      setShowAddForm(false)
      onDocumentsChanged()
    } catch (err: any) {
      console.error('Erro ao anexar documento:', err)
      toast({
        title: 'Erro ao anexar documento',
        description: err?.message || 'Falha ao salvar o documento.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (docId: string) => {
    if (!window.confirm('Deseja realmente excluir este anexo de documento?')) return
    setDeletingId(docId)
    try {
      const ok = await deletePartnerDocument(docId)
      if (ok) {
        toast({ title: 'Documento removido' })
        onDocumentsChanged()
      } else {
        toast({
          title: 'Erro ao remover',
          description: 'Não foi possível remover o documento.',
          variant: 'destructive',
        })
      }
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col p-0">
        <DialogHeader className="p-5 pb-3 border-b border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <div>
              <DialogTitle className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
                <FileText className="h-5 w-5 text-teal-600 shrink-0" />
                <span>Documentos &amp; NRs</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-600 mt-1 font-medium">
                {subjectTitle}
              </DialogDescription>
              {subjectSubtitle && (
                <p className="text-[11px] text-slate-400 mt-0.5">{subjectSubtitle}</p>
              )}
            </div>

            {canManage && !showAddForm && (
              <Button
                type="button"
                onClick={() => setShowAddForm(true)}
                size="sm"
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold shrink-0"
              >
                <Plus className="h-4 w-4 mr-1" />
                Anexar documento
              </Button>
            )}
          </div>
        </DialogHeader>

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Formulário inline para Anexar Documento */}
          {showAddForm && (
            <form
              onSubmit={handleSaveDoc}
              className="bg-slate-50 p-4 rounded-xl border border-teal-200/80 space-y-3 animate-in fade-in"
            >
              <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                <h4 className="text-xs font-bold text-teal-900 uppercase tracking-wider flex items-center gap-1.5">
                  <Upload className="h-3.5 w-3.5 text-teal-700" />
                  Novo Anexo de Documento / NR
                </h4>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowAddForm(false)}
                  className="h-6 text-xs text-slate-500 hover:text-slate-800"
                >
                  Cancelar
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Tipo de Documento *
                  </Label>
                  <Select
                    value={tipoDocumento}
                    onValueChange={(v) => {
                      setTipoDocumento(v as PartnerDocumentType)
                      if (!titulo || PARTNER_DOC_TYPES.includes(titulo as any)) {
                        setTitulo(v)
                      }
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs bg-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PARTNER_DOC_TYPES.map((t) => (
                        <SelectItem key={t} value={t}>
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Título / Identificação *
                  </Label>
                  <Input
                    type="text"
                    required
                    placeholder="Ex: Certificado NR-35 Trabalho em Altura"
                    value={titulo}
                    onChange={(e) => setTitulo(e.target.value)}
                    className="h-9 text-xs bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Nº Certificado / Registro
                  </Label>
                  <Input
                    type="text"
                    placeholder="Ex: CERT-2026-987"
                    value={numeroCertificado}
                    onChange={(e) => setNumeroCertificado(e.target.value)}
                    className="h-9 text-xs bg-white font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Data de Emissão</Label>
                  <Input
                    type="date"
                    value={dataEmissao}
                    onChange={(e) => setDataEmissao(e.target.value)}
                    className="h-9 text-xs bg-white"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Data de Validade</Label>
                  <Input
                    type="date"
                    value={dataValidade}
                    onChange={(e) => setDataValidade(e.target.value)}
                    className="h-9 text-xs bg-white"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Arquivo do Documento (PDF, PNG ou JPG)
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="file"
                    accept=".pdf,image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        setSelectedFile(e.target.files[0])
                      }
                    }}
                    className="text-xs bg-white file:text-xs file:font-semibold file:bg-teal-50 file:text-teal-800 file:border-0 file:rounded-md file:px-2.5 file:py-1 cursor-pointer"
                  />
                </div>
                <p className="text-[10px] text-slate-500">
                  Formatos aceitos: PDF, PNG, JPG (máx. 15MB)
                </p>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Observações (opcional)
                </Label>
                <Textarea
                  placeholder="Ex: Realizado na instituição X, carga horária 8h..."
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  rows={2}
                  className="text-xs bg-white resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAddForm(false)}
                  className="text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={saving}
                  size="sm"
                  className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                >
                  <Upload className="h-3.5 w-3.5 mr-1.5" />
                  {saving ? 'Anexando...' : 'Salvar Anexo'}
                </Button>
              </div>
            </form>
          )}

          {/* Lista de Documentos */}
          {documents.length === 0 ? (
            <div className="p-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 space-y-2">
              <FileText className="h-10 w-10 text-slate-300 mx-auto" />
              <h5 className="text-xs font-bold text-slate-700">Nenhum documento anexado ainda</h5>
              <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
                {canManage
                  ? 'Use o botão "Anexar documento" acima para registrar NRs (NR-35, NR-10), ASO, CNH ou certificados com controle de validade.'
                  : 'Nenhum certificado ou documento cadastrado para esta pessoa.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {documents.map((doc) => {
                const validity = evaluatePartnerDocValidity(doc.data_validade)
                const fileUrl = getPartnerDocumentFileUrl(doc)

                return (
                  <div
                    key={doc.id}
                    className={`p-3.5 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      validity.isVencido
                        ? 'bg-rose-50/70 border-rose-200'
                        : validity.isVencendo30
                          ? 'bg-amber-50/70 border-amber-200'
                          : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
                    }`}
                  >
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge
                          variant="outline"
                          className="text-[10px] bg-slate-100 text-slate-800 border-slate-300 font-bold"
                        >
                          {doc.tipo_documento}
                        </Badge>
                        <h5 className="text-xs font-black text-slate-900 truncate">{doc.titulo}</h5>

                        {/* Alerta Visual de Validade */}
                        {validity.isVencido ? (
                          <Badge className="bg-rose-600 text-white text-[10px] font-bold flex items-center gap-1 shadow-2xs">
                            <AlertTriangle className="h-3 w-3" />
                            Vencido há {Math.abs(validity.diasRestantes || 0)}d
                          </Badge>
                        ) : validity.isVencendo30 ? (
                          <Badge className="bg-amber-500 text-slate-950 text-[10px] font-bold flex items-center gap-1 shadow-2xs">
                            <Clock className="h-3 w-3" />
                            Vence em {validity.diasRestantes}d
                          </Badge>
                        ) : doc.data_validade ? (
                          <Badge
                            variant="outline"
                            className="bg-emerald-50 text-emerald-800 border-emerald-300 text-[10px] font-semibold"
                          >
                            Válido
                          </Badge>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
                        {doc.numero_certificado && (
                          <span className="font-mono text-slate-700">
                            Nº: <strong>{doc.numero_certificado}</strong>
                          </span>
                        )}
                        {doc.data_emissao && (
                          <span className="flex items-center gap-1">
                            <Calendar className="h-3 w-3 text-slate-400" />
                            Emissão: {formatDate(doc.data_emissao)}
                          </span>
                        )}
                        {doc.data_validade && (
                          <span
                            className={`flex items-center gap-1 ${
                              validity.isVencido
                                ? 'text-rose-700 font-bold'
                                : validity.isVencendo30
                                  ? 'text-amber-800 font-bold'
                                  : 'text-slate-600'
                            }`}
                          >
                            <Calendar className="h-3 w-3 text-slate-400" />
                            Validade: {formatDate(doc.data_validade)}
                          </span>
                        )}
                      </div>

                      {doc.observacoes && (
                        <p className="text-[11px] text-slate-500 italic line-clamp-2">
                          {doc.observacoes}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200">
                      {fileUrl ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          asChild
                          className="h-8 text-xs text-teal-800 border-teal-300 hover:bg-teal-50"
                        >
                          <a href={fileUrl} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                            Visualizar
                          </a>
                        </Button>
                      ) : (
                        <span className="text-[10px] text-slate-400 italic">Sem arquivo</span>
                      )}

                      {canManage && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={deletingId === doc.id}
                          onClick={() => handleDelete(doc.id)}
                          className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          title="Excluir anexo"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <DialogFooter className="p-3 px-5 border-t border-slate-100 bg-slate-50/50">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs"
          >
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
