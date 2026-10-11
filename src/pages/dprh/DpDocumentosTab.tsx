import React, { useState, useEffect } from 'react'
import {
  FileText,
  Plus,
  Trash2,
  ExternalLink,
  AlertTriangle,
  Clock,
  ShieldCheck,
  Search,
  Filter,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { sanitizeRelation, sanitizeDate } from '@/lib/pocketbase/payload'
import { EmployeeModel, EmployeeDocumentModel } from '@/types/erp'
import { formatDate } from '@/lib/formatters'

const TIPOS_DOCUMENTOS = [
  'RG / Identidade',
  'CPF',
  'CNH (Habilitação)',
  'CTPS Digital / Física',
  'Título de Eleitor',
  'Comprovante de Residência',
  'Certidão de Nascimento / Casamento',
  'ASO Admissional / Periódico',
  'Certificado de Curso / NR',
  'Diploma / Certificado Escolar',
  'Cartão do SUS / Vacinação',
  'Outro Documento',
]

interface DpDocumentosTabProps {
  employees: EmployeeModel[]
  canManage: boolean
  currentEmployeeId?: string
}

export function DpDocumentosTab({ employees, canManage, currentEmployeeId }: DpDocumentosTabProps) {
  const { toast } = useToast()
  const [documents, setDocuments] = useState<EmployeeDocumentModel[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(currentEmployeeId || 'todos')
  const [search, setSearch] = useState('')
  const [tipoFilter, setTipoFilter] = useState<string>('todos')
  const [showAddDialog, setShowAddDialog] = useState(false)
  const [saving, setSaving] = useState(false)

  // Form states
  const [funcionarioId, setFuncionarioId] = useState<string>(currentEmployeeId || '')
  const [tipoDocumento, setTipoDocumento] = useState<string>('RG / Identidade')
  const [titulo, setTitulo] = useState('')
  const [numeroRegistro, setNumeroRegistro] = useState('')
  const [dataEmissao, setDataEmissao] = useState('')
  const [dataValidade, setDataValidade] = useState('')
  const [observacoes, setObservacoes] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)

  const loadDocuments = async () => {
    setLoading(true)
    try {
      let filter = ''
      if (selectedEmployeeId && selectedEmployeeId !== 'todos') {
        filter = `funcionario = "${selectedEmployeeId}"`
      }
      const records = await pb.collection('employee_documents').getFullList<EmployeeDocumentModel>({
        filter,
        sort: '-created',
        expand: 'funcionario',
      })
      setDocuments(records)
    } catch (err) {
      console.error('Erro ao carregar documentos:', err)
      toast({
        title: 'Erro ao carregar',
        description: 'Não foi possível carregar os documentos.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadDocuments()
  }, [selectedEmployeeId])

  const handleSaveDocument = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!funcionarioId) {
      toast({
        title: 'Selecione o colaborador',
        description: 'O colaborador é obrigatório para registrar o documento.',
        variant: 'destructive',
      })
      return
    }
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
      const formData = new FormData()
      const cleanFuncId = sanitizeRelation(funcionarioId)
      if (cleanFuncId) formData.append('funcionario', cleanFuncId)
      formData.append('tipo_documento', tipoDocumento)
      formData.append('titulo', titulo.trim())
      if (numeroRegistro.trim()) formData.append('numero_registro', numeroRegistro.trim())
      const cleanDataEmissao = sanitizeDate(dataEmissao)
      if (cleanDataEmissao) formData.append('data_emissao', cleanDataEmissao)
      const cleanDataValidade = sanitizeDate(dataValidade)
      if (cleanDataValidade) formData.append('data_validade', cleanDataValidade)
      if (observacoes.trim()) formData.append('observacoes', observacoes.trim())
      if (selectedFile) formData.append('arquivo', selectedFile)

      await pb.collection('employee_documents').create(formData)

      toast({
        title: 'Documento registrado',
        description: 'O documento foi salvo e anexado à ficha do colaborador com sucesso.',
      })

      // Reset
      setTitulo('')
      setNumeroRegistro('')
      setDataEmissao('')
      setDataValidade('')
      setObservacoes('')
      setSelectedFile(null)
      setShowAddDialog(false)
      loadDocuments()
    } catch (err) {
      console.error('Erro ao carregar documentos:', err)
      toast({
        title: 'Erro ao carregar',
        description: 'Não foi possível carregar os documentos.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteDocument = async (id: string) => {
    if (!confirm('Deseja realmente remover este documento? Esta ação não pode ser desfeita.'))
      return
    try {
      await pb.collection('employee_documents').delete(id)
      toast({
        title: 'Documento excluído',
        description: 'O registro foi removido com sucesso.',
      })
      loadDocuments()
    } catch (err) {
      console.error('Erro ao deletar documento:', err)
      toast({
        title: 'Erro ao excluir',
        description: 'Não foi possível remover o documento.',
        variant: 'destructive',
      })
    }
  }

  const getFileUrl = (doc: EmployeeDocumentModel) => {
    if (!doc.arquivo) return null
    return pb.files.getURL(doc, doc.arquivo)
  }

  // Filtragem
  const filteredDocuments = documents.filter((doc) => {
    const empNome = doc.expand?.funcionario?.nome || ''
    const matchesSearch =
      !search.trim() ||
      doc.titulo.toLowerCase().includes(search.toLowerCase()) ||
      doc.tipo_documento.toLowerCase().includes(search.toLowerCase()) ||
      (doc.numero_registro && doc.numero_registro.toLowerCase().includes(search.toLowerCase())) ||
      empNome.toLowerCase().includes(search.toLowerCase())

    const matchesTipo = tipoFilter === 'todos' || doc.tipo_documento === tipoFilter

    return matchesSearch && matchesTipo
  })

  return (
    <div className="space-y-4">
      {/* Barra superior de ações e filtros */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              type="text"
              placeholder="Buscar documento, colaborador, registro..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>

          <div className="w-48">
            <Select value={selectedEmployeeId} onValueChange={setSelectedEmployeeId}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Filtrar por Colaborador" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os Colaboradores</SelectItem>
                {employees.map((emp) => (
                  <SelectItem key={emp.id} value={emp.id}>
                    {emp.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="w-48">
            <Select value={tipoFilter} onValueChange={setTipoFilter}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Tipo de Documento" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os Tipos</SelectItem>
                {TIPOS_DOCUMENTOS.map((tipo) => (
                  <SelectItem key={tipo} value={tipo}>
                    {tipo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {canManage && (
          <Button
            type="button"
            onClick={() => setShowAddDialog(true)}
            size="sm"
            className="h-9 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold shrink-0"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Novo Documento
          </Button>
        )}
      </div>

      {/* Grid de Documentos */}
      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500 bg-white rounded-xl border border-slate-200">
          Carregando documentos dos colaboradores...
        </div>
      ) : filteredDocuments.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-xl border border-slate-200 space-y-2">
          <FileText className="h-10 w-10 text-slate-300 mx-auto" />
          <h4 className="text-sm font-semibold text-slate-700">Nenhum documento encontrado</h4>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {canManage
              ? 'Clique no botão "+ Novo Documento" para registrar RG, CPF, CNH, ASO ou outros arquivos na pasta digital do colaborador.'
              : 'Nenhum documento cadastrado até o momento.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredDocuments.map((doc) => {
            const fileUrl = getFileUrl(doc)
            const empNome = doc.expand?.funcionario?.nome || 'Colaborador não identificado'

            // Checagem de validade
            let isVencido = false
            let isVencendo30 = false
            let diasRestantes: number | null = null

            if (doc.data_validade) {
              const valDate = new Date(doc.data_validade.split('T')[0] + 'T00:00:00').getTime()
              const today = new Date().setHours(0, 0, 0, 0)
              diasRestantes = Math.ceil((valDate - today) / (1000 * 60 * 60 * 24))
              if (diasRestantes < 0) {
                isVencido = true
              } else if (diasRestantes <= 30) {
                isVencendo30 = true
              }
            }

            return (
              <div
                key={doc.id}
                className={`p-4 rounded-xl border transition-all flex flex-col justify-between ${
                  isVencido
                    ? 'bg-rose-50/60 border-rose-300 shadow-2xs'
                    : isVencendo30
                      ? 'bg-amber-50/60 border-amber-300 shadow-2xs'
                      : 'bg-white border-slate-200 shadow-2xs hover:shadow-xs'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Badge
                        variant="outline"
                        className="text-[10px] bg-slate-50 text-slate-700 border-slate-200 font-semibold"
                      >
                        {doc.tipo_documento}
                      </Badge>
                      <h4 className="font-bold text-slate-900 text-sm mt-1">{doc.titulo}</h4>
                      <p className="text-xs font-semibold text-teal-800">{empNome}</p>
                    </div>

                    {isVencido ? (
                      <Badge className="bg-rose-600 text-white text-[10px] shrink-0 font-bold flex items-center gap-1">
                        <AlertTriangle className="h-3 w-3" />
                        Vencido
                      </Badge>
                    ) : isVencendo30 ? (
                      <Badge className="bg-amber-600 text-white text-[10px] shrink-0 font-bold flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        Vence em {diasRestantes}d
                      </Badge>
                    ) : doc.data_validade ? (
                      <Badge
                        variant="outline"
                        className="bg-emerald-50 text-emerald-800 border-emerald-300 text-[10px]"
                      >
                        Válido
                      </Badge>
                    ) : null}
                  </div>

                  <div className="text-[11px] text-slate-600 space-y-1 bg-slate-50/80 p-2.5 rounded-lg border border-slate-100">
                    {doc.numero_registro && (
                      <div>
                        <span className="text-slate-400 font-normal">Nº / Registro: </span>
                        <span className="font-mono font-semibold text-slate-800">
                          {doc.numero_registro}
                        </span>
                      </div>
                    )}
                    {doc.data_emissao && (
                      <div>
                        <span className="text-slate-400 font-normal">Emissão: </span>
                        <span>{formatDate(doc.data_emissao)}</span>
                      </div>
                    )}
                    {doc.data_validade && (
                      <div>
                        <span className="text-slate-400 font-normal">Validade: </span>
                        <strong
                          className={
                            isVencido
                              ? 'text-rose-700 underline'
                              : isVencendo30
                                ? 'text-amber-700 font-bold'
                                : 'text-slate-800'
                          }
                        >
                          {formatDate(doc.data_validade)}
                        </strong>
                      </div>
                    )}
                    {doc.observacoes && (
                      <div className="italic text-slate-500 pt-0.5 border-t border-slate-200/50">
                        {doc.observacoes}
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 mt-2 border-t border-slate-100 flex items-center justify-between">
                  {fileUrl ? (
                    <Button
                      variant="outline"
                      size="sm"
                      asChild
                      className="h-8 px-2.5 text-xs text-teal-800 border-teal-200 hover:bg-teal-50"
                    >
                      <a href={fileUrl} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="h-3.5 w-3.5 mr-1" />
                        Abrir Arquivo
                      </a>
                    </Button>
                  ) : (
                    <span className="text-[11px] text-slate-400 italic">Sem anexo digital</span>
                  )}

                  {canManage && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDeleteDocument(doc.id)}
                      className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600"
                      title="Excluir documento"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Modal de cadastro de documento */}
      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileText className="h-5 w-5 text-teal-600" />
              Novo Documento do Colaborador
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Faça upload de certidões, documentos pessoais, CNH, ASO ou registros funcionais.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveDocument} className="space-y-3 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Colaborador *</Label>
              <Select value={funcionarioId} onValueChange={setFuncionarioId} required>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o colaborador" />
                </SelectTrigger>
                <SelectContent>
                  {employees.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.nome} ({emp.cargo})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Tipo de Documento *</Label>
                <Select value={tipoDocumento} onValueChange={setTipoDocumento} required>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIPOS_DOCUMENTOS.map((tipo) => (
                      <SelectItem key={tipo} value={tipo}>
                        {tipo}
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
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  placeholder="Ex: CNH Categoria B, ASO Periódico 2026..."
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Número do Registro</Label>
                <Input
                  value={numeroRegistro}
                  onChange={(e) => setNumeroRegistro(e.target.value)}
                  placeholder="Ex: 12345678900"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data de Emissão</Label>
                <Input
                  type="date"
                  value={dataEmissao}
                  onChange={(e) => setDataEmissao(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">
                  Data de Validade (se houver vencimento)
                </Label>
                <Input
                  type="date"
                  value={dataValidade}
                  onChange={(e) => setDataValidade(e.target.value)}
                  className="h-9 text-xs"
                />
                <span className="text-[10px] text-amber-800">
                  O sistema gerará alerta visual com 30 dias de antecedência do vencimento.
                </span>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">
                  Arquivo Digital (PDF ou Imagem)
                </Label>
                <Input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="h-9 text-xs file:text-xs file:bg-slate-100 file:border-0 file:rounded-md file:px-2 file:py-1"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">Observações</Label>
                <Textarea
                  rows={2}
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder="Detalhes sobre emissor, restrições ou notas internas..."
                  className="text-xs"
                />
              </div>
            </div>

            <DialogFooter className="pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowAddDialog(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saving}
                size="sm"
                className="text-xs bg-teal-700 hover:bg-teal-800 text-white font-semibold"
              >
                {saving ? 'Gravando...' : 'Salvar Documento'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
