import React, { useState, useEffect } from 'react'
import {
  FileText,
  Plus,
  Users,
  Upload,
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
  FileCheck,
  Send,
  AlertCircle,
  FileSignature,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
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
import { formatDate } from '@/lib/formatters'
import type { EmployeeModel } from '@/types/erp'
import {
  listRhDocuments,
  createRhDocument,
  assignDocumentToEmployees,
  listAllAssignments,
  uploadPhysicalSignedAssignment,
  getRhDocumentFileUrl,
  getAssignmentFileUrl,
  RhDocumentModel,
  RhDocumentAssignmentModel,
} from '@/services/rhDocumentsService'

interface DpContratosManuaisTabProps {
  employees: EmployeeModel[]
  canManage: boolean
  onUpdated?: () => void
}

export function DpContratosManuaisTab({
  employees,
  canManage,
  onUpdated,
}: DpContratosManuaisTabProps) {
  const { toast } = useToast()

  const [documents, setDocuments] = useState<RhDocumentModel[]>([])
  const [assignments, setAssignments] = useState<RhDocumentAssignmentModel[]>([])
  const [loading, setLoading] = useState(true)

  // Modais
  const [createDocModalOpen, setCreateDocModalOpen] = useState(false)
  const [assignModalOpen, setAssignModalOpen] = useState(false)
  const [uploadFisicoModalOpen, setUploadFisicoModalOpen] = useState(false)

  // Formulário de Criação de Documento
  const [novoDoc, setNovoDoc] = useState({
    titulo: '',
    tipo: 'contrato' as 'contrato' | 'manual' | 'termo' | 'outro',
    versao: '1.0',
    conteudo: '',
  })
  const [docArquivo, setDocArquivo] = useState<File | null>(null)
  const [savingDoc, setSavingDoc] = useState(false)

  // Formulário de Atribuição a Colaboradores
  const [selectedDocId, setSelectedDocId] = useState<string>('')
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([])
  const [obsAtribuicao, setObsAtribuicao] = useState('')
  const [assigning, setAssigning] = useState(false)

  // Formulário de Upload Físico Digitalizado
  const [selectedAssignment, setSelectedAssignment] = useState<RhDocumentAssignmentModel | null>(
    null,
  )
  const [arquivoFisico, setArquivoFisico] = useState<File | null>(null)
  const [obsFisico, setObsFisico] = useState('')
  const [uploadingFisico, setUploadingFisico] = useState(false)

  const loadData = async () => {
    try {
      setLoading(true)
      const [docs, assigns] = await Promise.all([listRhDocuments(), listAllAssignments()])
      setDocuments(docs)
      setAssignments(assigns)
    } catch (err) {
      console.warn('Erro ao carregar contratos e manuais:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleCreateDocument = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!novoDoc.titulo.trim()) {
      toast({
        title: 'Título obrigatório',
        description: 'Informe o título do documento ou manual.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSavingDoc(true)
      const created = await createRhDocument({
        titulo: novoDoc.titulo.trim(),
        tipo: novoDoc.tipo,
        versao: novoDoc.versao.trim() || '1.0',
        conteudo: novoDoc.conteudo.trim() || undefined,
        arquivo: docArquivo,
        ativo: true,
      })

      toast({
        title: 'Documento criado!',
        description: `"${created.titulo}" v${created.versao} cadastrado com sucesso.`,
      })

      setCreateDocModalOpen(false)
      setNovoDoc({ titulo: '', tipo: 'contrato', versao: '1.0', conteudo: '' })
      setDocArquivo(null)
      await loadData()
      onUpdated?.()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao criar documento'
      toast({ title: 'Erro ao cadastrar', description: msg, variant: 'destructive' })
    } finally {
      setSavingDoc(false)
    }
  }

  const handleAssignDocument = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedDocId) {
      toast({
        title: 'Documento obrigatório',
        description: 'Selecione o documento a ser atribuído.',
        variant: 'destructive',
      })
      return
    }
    if (selectedEmployeeIds.length === 0) {
      toast({
        title: 'Selecione colaboradores',
        description: 'Escolha ao menos um colaborador para receber a designação.',
        variant: 'destructive',
      })
      return
    }

    try {
      setAssigning(true)
      const count = await assignDocumentToEmployees(
        selectedDocId,
        selectedEmployeeIds,
        obsAtribuicao.trim() || undefined,
      )

      toast({
        title: 'Documento atribuído!',
        description: `${count} designação(ões) gerada(s). Os colaboradores receberão o alerta de leitura e aceite.`,
      })

      setAssignModalOpen(false)
      setSelectedDocId('')
      setSelectedEmployeeIds([])
      setObsAtribuicao('')
      await loadData()
      onUpdated?.()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao atribuir'
      toast({ title: 'Erro na atribuição', description: msg, variant: 'destructive' })
    } finally {
      setAssigning(false)
    }
  }

  const handleUploadFisico = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedAssignment || !arquivoFisico) {
      toast({
        title: 'Arquivo obrigatório',
        description: 'Selecione a via física assinada digitalizada.',
        variant: 'destructive',
      })
      return
    }

    try {
      setUploadingFisico(true)
      await uploadPhysicalSignedAssignment(
        selectedAssignment.id,
        arquivoFisico,
        obsFisico.trim() || undefined,
      )

      toast({
        title: 'Arquivo físico arquivado!',
        description: 'Status atualizado para Físico Digitalizado com sucesso.',
      })

      setUploadFisicoModalOpen(false)
      setSelectedAssignment(null)
      setArquivoFisico(null)
      setObsFisico('')
      await loadData()
      onUpdated?.()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha no upload'
      toast({ title: 'Erro ao arquivar', description: msg, variant: 'destructive' })
    } finally {
      setUploadingFisico(false)
    }
  }

  const toggleEmployeeSelection = (id: string) => {
    setSelectedEmployeeIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  const selectAllEmployees = () => {
    setSelectedEmployeeIds(employees.map((e) => e.id))
  }

  const clearEmployeeSelection = () => {
    setSelectedEmployeeIds([])
  }

  const activeEmployees = employees.filter((e) => e.status !== 'Desligado')

  return (
    <div className="space-y-6">
      {/* CABEÇALHO DA SEÇÃO DE CONTRATOS & MANUAIS */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-white rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <FileSignature className="h-5 w-5 text-blue-900" />
            Contratos de Trabalho &amp; Manuais Corporativos
          </h3>
          <p className="text-xs text-slate-500">
            Cadastre modelos de contratos, código de conduta, manuais de integração e termos com
            controle de versão, distribuição a colaboradores e registro de aceite digital ou upload
            físico.
          </p>
        </div>

        {canManage && (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSelectedDocId(documents[0]?.id || '')
                setSelectedEmployeeIds([])
                setAssignModalOpen(true)
              }}
              className="h-8 text-xs border-blue-300 text-blue-900 hover:bg-blue-50"
            >
              <Send className="h-3.5 w-3.5 mr-1" />
              Direcionar a Colaboradores
            </Button>
            <Button
              size="sm"
              onClick={() => setCreateDocModalOpen(true)}
              className="h-8 text-xs bg-blue-900 hover:bg-blue-950 text-white font-semibold"
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              Novo Documento
            </Button>
          </div>
        )}
      </div>

      {/* LISTA DE MODELOS / DOCUMENTOS CADASTRADOS */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Catálogo de Documentos ({documents.length})
          </h4>
          <Button
            size="sm"
            variant="ghost"
            onClick={loadData}
            className="h-7 w-7 p-0 text-slate-500"
            title="Recarregar"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400 bg-white rounded-xl border border-slate-200">
            <RefreshCw className="h-6 w-6 mx-auto animate-spin mb-2 text-blue-900" />
            Carregando catálogo de contratos e manuais...
          </div>
        ) : documents.length === 0 ? (
          <Card className="border-slate-200">
            <CardContent className="p-8 text-center text-xs text-slate-500">
              <FileText className="h-8 w-8 mx-auto text-slate-300 mb-2" />
              <p className="font-semibold text-slate-800">Nenhum contrato ou manual cadastrado.</p>
              <p className="text-slate-400 mt-0.5">
                Clique em &quot;Novo Documento&quot; para cadastrar contratos CLT, manuais de
                integração ou termos de confidencialidade.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {documents.map((doc) => {
              const fileUrl = getRhDocumentFileUrl(doc)
              const countDesignados = assignments.filter((a) => a.documento === doc.id).length
              const countAceitos = assignments.filter(
                (a) =>
                  a.documento === doc.id &&
                  (a.status === 'aceito' || a.status === 'fisico_digitalizado'),
              ).length

              return (
                <div
                  key={doc.id}
                  className="p-4 bg-white rounded-xl border border-slate-200 hover:border-blue-300 transition-all shadow-2xs space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-semibold uppercase ${
                          doc.tipo === 'contrato'
                            ? 'bg-blue-50 text-blue-900 border-blue-200'
                            : doc.tipo === 'manual'
                              ? 'bg-purple-50 text-purple-900 border-purple-200'
                              : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                        }`}
                      >
                        {doc.tipo}
                      </Badge>
                      <Badge className="bg-slate-100 text-slate-800 border-slate-200 font-mono text-[10px]">
                        v{doc.versao}
                      </Badge>
                    </div>

                    <h5 className="font-bold text-slate-900 text-sm leading-snug">{doc.titulo}</h5>

                    {doc.conteudo && (
                      <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">
                        {doc.conteudo}
                      </p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        Designados: <strong>{countDesignados}</strong>
                      </span>
                      <span>
                        Assinados/Vistos:{' '}
                        <strong className="text-emerald-700">{countAceitos}</strong>
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {fileUrl && (
                        <Button
                          variant="outline"
                          size="sm"
                          asChild
                          className="flex-1 h-7 text-[11px] text-blue-900 border-blue-200 hover:bg-blue-50"
                        >
                          <a href={fileUrl} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="h-3 w-3 mr-1" />
                            Ver Arquivo
                          </a>
                        </Button>
                      )}
                      {canManage && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setSelectedDocId(doc.id)
                            setSelectedEmployeeIds([])
                            setAssignModalOpen(true)
                          }}
                          className="h-7 text-[11px] text-blue-900 hover:bg-blue-50 px-2"
                        >
                          <Send className="h-3 w-3 mr-1" /> Atribuir
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* LISTAGEM DE DESIGNAÇÕES & STATUS (PENDENTE / ACEITO / FÍSICO DIGITALIZADO) */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Acompanhamento de Designações aos Colaboradores ({assignments.length})
          </h4>
        </div>

        {assignments.length === 0 ? (
          <Card className="border-slate-200">
            <CardContent className="p-6 text-center text-xs text-slate-400">
              Nenhum colaborador recebeu designação de contrato ou manual até o momento.
            </CardContent>
          </Card>
        ) : (
          <Card className="border-slate-200 shadow-2xs overflow-hidden">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Colaborador</th>
                      <th className="px-4 py-3">Documento &amp; Versão</th>
                      <th className="px-4 py-3">Envio</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3">Data Aceite / Assinatura</th>
                      <th className="px-4 py-3 text-right">Comprovante / Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {assignments.map((asg) => {
                      const emp =
                        asg.expand?.funcionario?.nome ||
                        employees.find((e) => e.id === asg.funcionario)?.nome ||
                        'Colaborador'
                      const cargo =
                        asg.expand?.funcionario?.cargo ||
                        employees.find((e) => e.id === asg.funcionario)?.cargo ||
                        ''
                      const doc =
                        asg.expand?.documento?.titulo ||
                        documents.find((d) => d.id === asg.documento)?.titulo ||
                        'Documento'
                      const versao =
                        asg.versao_aceita ||
                        asg.expand?.documento?.versao ||
                        documents.find((d) => d.id === asg.documento)?.versao ||
                        '1.0'
                      const compFisicoUrl = getAssignmentFileUrl(asg)

                      return (
                        <tr key={asg.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900">{emp}</div>
                            {cargo && <div className="text-[10px] text-slate-500">{cargo}</div>}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-800">{doc}</div>
                            <span className="font-mono text-[10px] text-slate-500">v{versao}</span>
                          </td>
                          <td className="px-4 py-3 text-slate-600 font-mono text-[11px]">
                            {asg.enviado_em ? formatDate(asg.enviado_em) : '—'}
                          </td>
                          <td className="px-4 py-3 text-center">
                            {asg.status === 'aceito' ? (
                              <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-semibold gap-1">
                                <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                                Aceite Digital
                              </Badge>
                            ) : asg.status === 'fisico_digitalizado' ? (
                              <Badge className="bg-blue-100 text-blue-900 border-blue-300 text-[10px] font-semibold gap-1">
                                <FileCheck className="h-3 w-3 text-blue-700" />
                                Físico Digitalizado
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="bg-amber-50 text-amber-800 border-amber-300 text-[10px] font-semibold gap-1"
                              >
                                <Clock className="h-3 w-3 text-amber-600" />
                                Pendente
                              </Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-700 text-xs">
                            {asg.aceito_em ? (
                              <span className="font-mono">{formatDate(asg.aceito_em)}</span>
                            ) : (
                              <span className="text-slate-400 italic">Aguardando leitura</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {/* Comprovante Físico ou Assinatura Digital */}
                              {compFisicoUrl && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  asChild
                                  className="h-7 px-2 text-[11px] text-blue-900 border-blue-200 hover:bg-blue-50"
                                >
                                  <a href={compFisicoUrl} target="_blank" rel="noopener noreferrer">
                                    <ExternalLink className="h-3 w-3 mr-1" />
                                    Ver Físico
                                  </a>
                                </Button>
                              )}
                              {asg.assinatura_url && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    const w = window.open('')
                                    w?.document.write(
                                      `<img src="${asg.assinatura_url}" style="max-width:100%; height:auto;" />`,
                                    )
                                  }}
                                  className="h-7 px-2 text-[11px] text-emerald-800 border-emerald-200 hover:bg-emerald-50"
                                >
                                  Ver Assinatura
                                </Button>
                              )}

                              {/* Upload de versão física digitalizada */}
                              {canManage && asg.status !== 'fisico_digitalizado' && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setSelectedAssignment(asg)
                                    setArquivoFisico(null)
                                    setObsFisico('')
                                    setUploadFisicoModalOpen(true)
                                  }}
                                  className="h-7 px-2 text-[11px] text-purple-900 border-purple-200 hover:bg-purple-50"
                                  title="Fazer upload da via impressa assinada à mão"
                                >
                                  <Upload className="h-3 w-3 mr-1" />
                                  Upload Físico
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* MODAL 1: CRIAR NOVO DOCUMENTO */}
      <Dialog open={createDocModalOpen} onOpenChange={setCreateDocModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileText className="h-5 w-5 text-blue-900" />
              Novo Documento / Modelo de Contrato
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Cadastre o documento com conteúdo em texto livre ou anexo de PDF/Doc.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateDocument} className="space-y-3.5 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Título do Documento *</Label>
              <Input
                value={novoDoc.titulo}
                onChange={(e) => setNovoDoc({ ...novoDoc, titulo: e.target.value })}
                placeholder="Ex: Contrato de Trabalho CLT - Padrão 44h"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Tipo de Documento *</Label>
                <Select
                  value={novoDoc.tipo}
                  onValueChange={(val: any) => setNovoDoc({ ...novoDoc, tipo: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="contrato">Contrato de Trabalho</SelectItem>
                    <SelectItem value="manual">Manual / Guia de Integração</SelectItem>
                    <SelectItem value="termo">Termo / Código de Conduta</SelectItem>
                    <SelectItem value="outro">Outro Documento</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Versão *</Label>
                <Input
                  value={novoDoc.versao}
                  onChange={(e) => setNovoDoc({ ...novoDoc, versao: e.target.value })}
                  placeholder="Ex: 1.0"
                  required
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Arquivo do Documento (PDF até 15MB)
              </Label>
              <Input
                type="file"
                accept="application/pdf,image/*,.docx"
                onChange={(e) => setDocArquivo(e.target.files?.[0] || null)}
                className="h-9 text-xs file:text-xs file:font-semibold"
              />
              <span className="text-[10px] text-slate-500">
                Opcional se você preencher o texto integral abaixo.
              </span>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Conteúdo do Documento (Texto para Leitura na Tela)
              </Label>
              <Textarea
                rows={5}
                value={novoDoc.conteudo}
                onChange={(e) => setNovoDoc({ ...novoDoc, conteudo: e.target.value })}
                placeholder="Cole aqui as cláusulas, regras do manual ou termos para rolagem e leitura pelo colaborador..."
                className="text-xs font-mono"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCreateDocModalOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={savingDoc}
                size="sm"
                className="text-xs bg-blue-900 hover:bg-blue-950 text-white font-semibold"
              >
                {savingDoc ? 'Cadastrando...' : 'Salvar Documento'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: DIRECIONAR / ATRIBUIR A COLABORADORES */}
      <Dialog open={assignModalOpen} onOpenChange={setAssignModalOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Send className="h-5 w-5 text-blue-900" />
              Direcionar Documento a Colaboradores
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Selecione o documento e os colaboradores que deverão realizar a leitura e assinar o
              aceite.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAssignDocument} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Documento a Distribuir *
              </Label>
              <Select value={selectedDocId} onValueChange={setSelectedDocId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o documento..." />
                </SelectTrigger>
                <SelectContent>
                  {documents.map((d) => (
                    <SelectItem key={d.id} value={d.id} className="text-xs">
                      {d.titulo} (v{d.versao}) — {d.tipo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-700">
                  Colaboradores Destinatários ({selectedEmployeeIds.length} selecionado(s)) *
                </Label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={selectAllEmployees}
                    className="text-[11px] text-blue-900 hover:underline font-medium"
                  >
                    Marcar Todos
                  </button>
                  <span className="text-slate-300">•</span>
                  <button
                    type="button"
                    onClick={clearEmployeeSelection}
                    className="text-[11px] text-slate-500 hover:underline"
                  >
                    Limpar
                  </button>
                </div>
              </div>

              <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg p-2 divide-y divide-slate-100 bg-slate-50/50">
                {activeEmployees.map((emp) => {
                  const isChecked = selectedEmployeeIds.includes(emp.id)
                  return (
                    <label
                      key={emp.id}
                      className="flex items-center gap-2.5 py-1.5 px-2 hover:bg-white rounded cursor-pointer text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleEmployeeSelection(emp.id)}
                        className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
                      />
                      <div className="flex-1">
                        <span className="font-semibold text-slate-800">{emp.nome}</span>
                        {emp.cargo && (
                          <span className="text-[10px] text-slate-400 ml-1.5">({emp.cargo})</span>
                        )}
                      </div>
                      <Badge variant="outline" className="text-[9px] py-0">
                        {emp.tipo_contrato || 'CLT'}
                      </Badge>
                    </label>
                  )
                })}
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Observações / Orientações do DP (opcional)
              </Label>
              <Textarea
                rows={2}
                value={obsAtribuicao}
                onChange={(e) => setObsAtribuicao(e.target.value)}
                placeholder="Ex: Leitura obrigatória até sexta-feira com registro da assinatura eletrônica."
                className="text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAssignModalOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={assigning || selectedEmployeeIds.length === 0 || !selectedDocId}
                size="sm"
                className="text-xs bg-blue-900 hover:bg-blue-950 text-white font-semibold"
              >
                {assigning
                  ? 'Distribuindo...'
                  : `Atribuir a ${selectedEmployeeIds.length} Colaborador(es)`}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: UPLOAD DE VERSÃO FÍSICA DIGITALIZADA */}
      <Dialog open={uploadFisicoModalOpen} onOpenChange={setUploadFisicoModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Upload className="h-5 w-5 text-purple-800" />
              Upload de Documento Físico Assinado
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Anexe a folha impressa digitalizada com assinatura física para arquivamento no
              prontuário.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUploadFisico} className="space-y-3.5 pt-2">
            <div className="p-3 bg-purple-50 rounded-lg border border-purple-200 text-xs space-y-1">
              <p className="font-semibold text-purple-950">
                Colaborador:{' '}
                {selectedAssignment?.expand?.funcionario?.nome ||
                  employees.find((e) => e.id === selectedAssignment?.funcionario)?.nome}
              </p>
              <p className="text-[11px] text-purple-800">
                Documento:{' '}
                {selectedAssignment?.expand?.documento?.titulo ||
                  documents.find((d) => d.id === selectedAssignment?.documento)?.titulo}
              </p>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Arquivo Digitalizado (PDF ou Foto até 15MB) *
              </Label>
              <Input
                type="file"
                accept="application/pdf,image/*"
                onChange={(e) => setArquivoFisico(e.target.files?.[0] || null)}
                required
                className="h-9 text-xs file:text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Observações de Arquivamento
              </Label>
              <Textarea
                rows={2}
                value={obsFisico}
                onChange={(e) => setObsFisico(e.target.value)}
                placeholder="Ex: Documento físico original arquivado na pasta DP - gaveta 2."
                className="text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setUploadFisicoModalOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={uploadingFisico || !arquivoFisico}
                size="sm"
                className="text-xs bg-purple-800 hover:bg-purple-900 text-white font-semibold"
              >
                {uploadingFisico ? 'Enviando...' : 'Salvar e Concluir'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
