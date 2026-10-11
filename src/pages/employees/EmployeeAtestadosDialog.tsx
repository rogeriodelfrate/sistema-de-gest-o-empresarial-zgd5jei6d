import React, { useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { sanitizeRelation, sanitizeDate } from '@/lib/pocketbase/payload'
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
  Download,
} from 'lucide-react'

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
  const [showAddForm, setShowAddForm] = useState(false)
  const [saving, setSaving] = useState(false)

  // Formulário de novo atestado
  const [dataEmissao, setDataEmissao] = useState(new Date().toISOString().split('T')[0])
  const [diasAfastamento, setDiasAfastamento] = useState<string>('1')
  const [cid, setCid] = useState('')
  const [medicoCrm, setMedicoCrm] = useState('')
  const [motivo, setMotivo] = useState('')
  const [observacoes, setObservacoes] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)

  const resetForm = () => {
    setDataEmissao(new Date().toISOString().split('T')[0])
    setDiasAfastamento('1')
    setCid('')
    setMedicoCrm('')
    setMotivo('')
    setObservacoes('')
    setSelectedFile(null)
    setShowAddForm(false)
  }

  const handleSaveAtestado = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!employee) return

    if (!dataEmissao) {
      toast({
        title: 'Atenção',
        description: 'Informe a data de emissão do atestado.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSaving(true)
      const formData = new FormData()
      const cleanEmpId = sanitizeRelation(employee.id) || employee.id
      formData.append('funcionario', cleanEmpId)
      const cleanDataEmissao = sanitizeDate(dataEmissao) || dataEmissao
      formData.append('data_emissao', cleanDataEmissao)
      if (diasAfastamento) {
        formData.append('dias_afastamento', diasAfastamento)
      }
      if (cid.trim()) formData.append('cid', cid.trim().toUpperCase())
      if (medicoCrm.trim()) formData.append('medico_crm', medicoCrm.trim())
      if (motivo.trim()) formData.append('motivo', motivo.trim())
      if (observacoes.trim()) formData.append('observacoes', observacoes.trim())
      if (selectedFile) {
        formData.append('arquivo', selectedFile)
      }

      await pb.collection('employee_atestados').create(formData)
      toast({
        title: 'Atestado médico anexado!',
        description: `Documento arquivado no histórico de ${employee.nome}.`,
      })
      resetForm()
      onAtestadosUpdated()
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao anexar atestado',
        description: err?.message || 'Falha ao salvar o atestado.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteAtestado = async (atestadoId: string) => {
    if (!window.confirm('Tem certeza que deseja remover este registro de atestado médico?')) return
    try {
      await pb.collection('employee_atestados').delete(atestadoId)
      toast({ title: 'Atestado removido com sucesso.' })
      onAtestadosUpdated()
    } catch (err: any) {
      toast({
        title: 'Erro ao remover atestado',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const getFileUrl = (item: EmployeeAtestadoModel) => {
    if (!item.arquivo) return null
    return pb.files.getUrl(item, item.arquivo)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
            <FileText className="h-5 w-5 text-blue-900" />
            Atestados Médicos &amp; Afastamentos — {employee?.nome}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Registro cronológico de atestados médicos com upload do documento, controle de dias de
            afastamento e CID.
          </DialogDescription>
        </DialogHeader>

        {/* Botão de adicionar atestado (gestão OU o próprio funcionário anexando) */}
        {(canManage || isSelfEmployee) && (
          <div className="flex justify-between items-center border-b border-slate-200 pb-3">
            <span className="text-xs font-semibold text-slate-700">
              Total de atestados anexados: {atestados.length}
            </span>
            <Button
              type="button"
              size="sm"
              onClick={() => setShowAddForm(!showAddForm)}
              className="h-8 text-xs bg-blue-900 hover:bg-blue-950 text-white"
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              {showAddForm ? 'Fechar Formulário' : 'Anexar Atestado'}
            </Button>
          </div>
        )}

        {/* Formulário de Upload */}
        {showAddForm && (canManage || isSelfEmployee) && (
          <form
            onSubmit={handleSaveAtestado}
            className="p-4 bg-slate-50 rounded-lg border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-blue-950">
                Cadastrar Atestado Médico
              </h4>
              <Badge variant="outline" className="text-[10px]">
                Saúde Ocupacional
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data de Emissão *</Label>
                <Input
                  type="date"
                  value={dataEmissao}
                  onChange={(e) => setDataEmissao(e.target.value)}
                  required
                  className="h-8 text-xs bg-white"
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
                  placeholder="Ex: 3"
                  required
                  className="h-8 text-xs bg-white"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">CID (opcional)</Label>
                <Input
                  value={cid}
                  onChange={(e) => setCid(e.target.value)}
                  placeholder="Ex: J06.9"
                  className="h-8 text-xs bg-white uppercase font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Médico / CRM (opcional)
                </Label>
                <Input
                  value={medicoCrm}
                  onChange={(e) => setMedicoCrm(e.target.value)}
                  placeholder="Ex: Dr. Silva - CRM 12345/SP"
                  className="h-8 text-xs bg-white"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Motivo / Descrição Sumária
                </Label>
                <Input
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  placeholder="Ex: Consulta médica, sintomas gripais, repouso pós-procedimento..."
                  className="h-8 text-xs bg-white"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Arquivo do Atestado (PDF, Foto ou Imagem)
                </Label>
                <Input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    setSelectedFile(f || null)
                  }}
                  className="h-9 text-xs bg-white file:text-xs file:font-medium file:bg-slate-100 file:border-0 file:rounded-md file:px-2 file:py-1 file:mr-2"
                />
                <span className="text-[10px] text-slate-500">
                  Formatos aceitos: PDF, JPEG, PNG, WEBP (até 10MB).
                </span>
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Observações Gerais</Label>
                <Textarea
                  rows={2}
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder="Observações internas..."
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
                {saving ? 'Anexando...' : 'Salvar Atestado'}
              </Button>
            </div>
          </form>
        )}

        {/* Listagem de Atestados */}
        <div className="space-y-2.5 pt-2">
          {atestados.length === 0 ? (
            <div className="text-center py-8 text-slate-400 bg-slate-50 rounded-lg border border-slate-200">
              <FileText className="h-8 w-8 mx-auto text-slate-300 mb-1" />
              <p className="text-xs font-medium">Nenhum atestado médico registrado.</p>
              {(canManage || isSelfEmployee) && (
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Clique em &quot;Anexar Atestado&quot; para enviar comprovantes médicos e
                  afastamentos.
                </p>
              )}
            </div>
          ) : (
            atestados.map((item) => {
              const fileUrl = getFileUrl(item)
              return (
                <div
                  key={item.id}
                  className="p-3 bg-white hover:bg-slate-50/80 transition-colors rounded-lg border border-slate-200 shadow-2xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900 text-xs">
                          Emissão: {formatDate(item.data_emissao)}
                        </span>
                        <Badge
                          variant="outline"
                          className="bg-blue-50 text-blue-900 border-blue-200 text-[10px] font-semibold"
                        >
                          {item.dias_afastamento && item.dias_afastamento > 0
                            ? `${item.dias_afastamento} dia(s) afastado`
                            : 'Atestado de comparecimento (0 dias)'}
                        </Badge>
                        {item.cid && (
                          <span className="text-[10px] font-mono bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded border border-slate-200 font-semibold">
                            CID: {item.cid}
                          </span>
                        )}
                      </div>

                      {item.motivo && (
                        <div className="text-xs font-medium text-slate-700">{item.motivo}</div>
                      )}

                      {item.medico_crm && (
                        <div className="text-[11px] text-slate-500">Médico: {item.medico_crm}</div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {fileUrl && (
                        <Button
                          variant="outline"
                          size="sm"
                          asChild
                          className="h-7 px-2 text-[11px] text-blue-900 border-blue-200 hover:bg-blue-50"
                        >
                          <a href={fileUrl} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="h-3 w-3 mr-1" />
                            Ver Arquivo
                          </a>
                        </Button>
                      )}

                      {canManage && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteAtestado(item.id)}
                          className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                          title="Remover atestado"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {item.observacoes && (
                    <div className="text-[11px] text-slate-500 italic bg-slate-50 p-1.5 rounded">
                      Obs: {item.observacoes}
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>

        <DialogFooter className="pt-4 border-t border-slate-100">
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
  )
}
