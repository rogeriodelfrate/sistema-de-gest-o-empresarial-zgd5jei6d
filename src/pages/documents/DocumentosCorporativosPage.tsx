import React, { useState, useEffect, useMemo, useRef } from 'react'
import { useSearchParams, useNavigate, Link } from 'react-router-dom'
import {
  FileText,
  Upload,
  Download,
  Trash2,
  Calendar,
  Building,
  HardHat,
  Award,
  FileCheck2,
  AlertCircle,
  Plus,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  ShieldCheck,
  Search,
  Filter,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import {
  CorporateDocumentCategoria,
  CorporateDocumentModel,
  CORPORATE_CATEGORIAS_CONFIG,
  listCorporateDocuments,
  createCorporateDocument,
  deleteCorporateDocument,
  resolveCorporateDocUrl,
} from '@/services/corporateDocumentsService'
import { formatDate } from '@/lib/formatters'

export default function DocumentosCorporativosPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { user, isAdmin, isGestor, isSupervisor, isCoordenador, hasRole, hasPermission } = useAuth()
  const { toast } = useToast()

  const canManageDocs = Boolean(
    isAdmin ||
    isGestor ||
    isSupervisor ||
    isCoordenador ||
    hasRole('Supervisor') ||
    hasPermission('configuracoes', 'editar') ||
    hasPermission('funcionarios', 'editar'),
  )

  const categoriaParam = searchParams.get('categoria') as CorporateDocumentCategoria | null
  const tabVal =
    categoriaParam &&
    ['crea', 'empresa', 'seguranca_trabalho', 'certidoes'].includes(categoriaParam)
      ? categoriaParam
      : 'crea'

  const [activeTab, setActiveTab] = useState<CorporateDocumentCategoria>(tabVal)
  const [documents, setDocuments] = useState<CorporateDocumentModel[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')

  // Modal de Upload
  const [uploadModalOpen, setUploadModalOpen] = useState(false)
  const [uploadSubmitting, setUploadSubmitting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [formTitulo, setFormTitulo] = useState('')
  const [formCategoria, setFormCategoria] = useState<CorporateDocumentCategoria>(activeTab)
  const [formSubtipo, setFormSubtipo] = useState('')
  const [formDataEmissao, setFormDataEmissao] = useState('')
  const [formDataValidade, setFormDataValidade] = useState('')
  const [formOrgaoEmissor, setFormOrgaoEmissor] = useState('')
  const [formNumeroRegistro, setFormNumeroRegistro] = useState('')
  const [formObservacoes, setFormObservacoes] = useState('')
  const [formArquivo, setFormArquivo] = useState<File | null>(null)

  // Sincronizar activeTab quando o parâmetro de query mudar
  useEffect(() => {
    if (
      categoriaParam &&
      ['crea', 'empresa', 'seguranca_trabalho', 'certidoes'].includes(categoriaParam)
    ) {
      if (categoriaParam !== activeTab) {
        setActiveTab(categoriaParam)
      }
    }
  }, [categoriaParam])

  const handleTabChange = (novaCat: string) => {
    const cat = novaCat as CorporateDocumentCategoria
    setActiveTab(cat)
    setSearchParams({ categoria: cat })
  }

  const loadData = async () => {
    setLoading(true)
    try {
      const docs = await listCorporateDocuments()
      setDocuments(docs)
    } catch (err) {
      console.error(err)
      toast({
        title: 'Erro ao carregar documentos',
        description: 'Não foi possível carregar a listagem de anexos corporativos.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const currentCategoryConfig = CORPORATE_CATEGORIAS_CONFIG[activeTab]

  const filteredDocs = useMemo(() => {
    return documents.filter((d) => {
      if (d.categoria !== activeTab) return false
      if (!searchTerm.trim()) return true
      const term = searchTerm.toLowerCase()
      return (
        d.titulo.toLowerCase().includes(term) ||
        (d.subtipo && d.subtipo.toLowerCase().includes(term)) ||
        (d.orgao_emissor && d.orgao_emissor.toLowerCase().includes(term)) ||
        (d.numero_registro && d.numero_registro.toLowerCase().includes(term)) ||
        (d.observacoes && d.observacoes.toLowerCase().includes(term))
      )
    })
  }, [documents, activeTab, searchTerm])

  const handleOpenUpload = (cat?: CorporateDocumentCategoria) => {
    const targetCat = cat || activeTab
    setFormCategoria(targetCat)
    setFormTitulo('')
    setFormSubtipo('')
    setFormDataEmissao('')
    setFormDataValidade('')
    setFormOrgaoEmissor(
      targetCat === 'crea'
        ? 'CREA-SP'
        : targetCat === 'certidoes'
          ? 'Receita Federal / PGFN'
          : targetCat === 'empresa'
            ? 'JUCESP'
            : 'SST / MTE',
    )
    setFormNumeroRegistro('')
    setFormObservacoes('')
    setFormArquivo(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
    setUploadModalOpen(true)
  }

  const handleSaveUpload = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formTitulo.trim()) {
      toast({
        title: 'Título obrigatório',
        description: 'Informe uma identificação para o documento/anexo.',
        variant: 'destructive',
      })
      return
    }

    setUploadSubmitting(true)
    try {
      await createCorporateDocument({
        titulo: formTitulo,
        categoria: formCategoria,
        subtipo: formSubtipo || undefined,
        data_emissao: formDataEmissao || undefined,
        data_validade: formDataValidade || undefined,
        orgao_emissor: formOrgaoEmissor || undefined,
        numero_registro: formNumeroRegistro || undefined,
        observacoes: formObservacoes || undefined,
        arquivoFile: formArquivo,
        criado_por: user?.id,
      })

      toast({
        title: 'Documento anexado com sucesso!',
        description: `O anexo "${formTitulo}" foi salvo na categoria ${CORPORATE_CATEGORIAS_CONFIG[formCategoria].badge}.`,
      })
      setUploadModalOpen(false)
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar documento',
        description: err?.message || 'Falha ao salvar o arquivo.',
        variant: 'destructive',
      })
    } finally {
      setUploadSubmitting(false)
    }
  }

  const handleDelete = async (doc: CorporateDocumentModel) => {
    if (!window.confirm(`Confirma a exclusão do anexo "${doc.titulo}"?`)) {
      return
    }
    const ok = await deleteCorporateDocument(doc.id)
    if (ok) {
      toast({ title: 'Documento excluído com sucesso.' })
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id))
    } else {
      toast({
        title: 'Erro ao excluir',
        description: 'Não foi possível remover o documento.',
        variant: 'destructive',
      })
    }
  }

  return (
    <div className="space-y-4 pb-12 max-w-5xl mx-auto">
      {/* Barra de navegação e voltar ao menu inicial mobile se aplicável */}
      <div className="flex items-center justify-between pb-2 border-b border-slate-200">
        <Link
          to="/inicio?bloco=documentos"
          className="flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-900 py-1"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Voltar ao Menu de Documentos</span>
        </Link>
        <Badge
          variant="outline"
          className="text-slate-600 bg-slate-50 border-slate-300 font-mono text-[11px]"
        >
          {documents.length} anexo(s) cadastrado(s)
        </Badge>
      </div>

      {/* Cabeçalho Oficial */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-850 to-teal-950 p-5 rounded-2xl text-white shadow-sm border border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="p-2 rounded-xl bg-teal-500/20 text-teal-300 border border-teal-500/30">
                <FileText className="h-5 w-5" />
              </span>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight">
                Documentos Corporativos da Empresa
              </h1>
              <Badge className="bg-teal-500/20 text-teal-200 border-teal-500/40 text-xs font-bold">
                Cadastros &amp; Órgãos
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Prontuário digital de regularidade corporativa: CREA, atos constitutivos da empresa,
              laudos de SST/NRs e certidões negativas de débitos (CNDs).
            </p>
          </div>

          <Button
            type="button"
            onClick={() => handleOpenUpload(activeTab)}
            className="h-11 px-4 bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs sm:text-sm shadow-md flex items-center gap-2 shrink-0 active:scale-95"
          >
            <Plus className="h-4 w-4" />
            <span>Novo Anexo / Upload</span>
          </Button>
        </div>
      </div>

      {/* Tabs com as 4 categorias oficiais com alvos ergonomicos >=48px */}
      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full space-y-4">
        <TabsList className="bg-slate-200/80 p-1.5 w-full grid grid-cols-2 sm:grid-cols-4 h-auto min-h-[52px] rounded-xl gap-1">
          <TabsTrigger
            value="crea"
            className="min-h-[46px] text-xs font-bold data-[state=active]:bg-white data-[state=active]:text-teal-900 rounded-lg flex items-center justify-center gap-1.5"
          >
            <Award className="h-4 w-4 shrink-0 text-teal-700" />
            <span className="truncate">CREA</span>
            <Badge
              variant="outline"
              className="text-[10px] px-1 py-0 ml-1 bg-teal-50 text-teal-700 border-teal-300"
            >
              {documents.filter((d) => d.categoria === 'crea').length}
            </Badge>
          </TabsTrigger>

          <TabsTrigger
            value="empresa"
            className="min-h-[46px] text-xs font-bold data-[state=active]:bg-white data-[state=active]:text-teal-900 rounded-lg flex items-center justify-center gap-1.5"
          >
            <Building className="h-4 w-4 shrink-0 text-emerald-700" />
            <span className="truncate">Empresa</span>
            <Badge
              variant="outline"
              className="text-[10px] px-1 py-0 ml-1 bg-emerald-50 text-emerald-700 border-emerald-300"
            >
              {documents.filter((d) => d.categoria === 'empresa').length}
            </Badge>
          </TabsTrigger>

          <TabsTrigger
            value="seguranca_trabalho"
            className="min-h-[46px] text-xs font-bold data-[state=active]:bg-white data-[state=active]:text-teal-900 rounded-lg flex items-center justify-center gap-1.5"
          >
            <HardHat className="h-4 w-4 shrink-0 text-amber-700" />
            <span className="truncate">Seg. Trabalho</span>
            <Badge
              variant="outline"
              className="text-[10px] px-1 py-0 ml-1 bg-amber-50 text-amber-700 border-amber-300"
            >
              {documents.filter((d) => d.categoria === 'seguranca_trabalho').length}
            </Badge>
          </TabsTrigger>

          <TabsTrigger
            value="certidoes"
            className="min-h-[46px] text-xs font-bold data-[state=active]:bg-white data-[state=active]:text-teal-900 rounded-lg flex items-center justify-center gap-1.5"
          >
            <FileCheck2 className="h-4 w-4 shrink-0 text-blue-700" />
            <span className="truncate">Certidões</span>
            <Badge
              variant="outline"
              className="text-[10px] px-1 py-0 ml-1 bg-blue-50 text-blue-700 border-blue-300"
            >
              {documents.filter((d) => d.categoria === 'certidoes').length}
            </Badge>
          </TabsTrigger>
        </TabsList>

        {/* Card Informativo da Categoria Selecionada */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              {currentCategoryConfig.titulo}
              <Badge
                variant="outline"
                className="text-[10px] font-semibold border-teal-300 text-teal-800 bg-teal-50"
              >
                {currentCategoryConfig.badge}
              </Badge>
            </h2>
            <p className="text-xs text-slate-500">{currentCategoryConfig.descricao}</p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-full sm:w-60">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filtrar nesta categoria..."
                className="h-9 pl-8 text-xs bg-white border-slate-200"
              />
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => handleOpenUpload(activeTab)}
              className="h-9 px-3 bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shrink-0"
            >
              <Plus className="h-3.5 w-3.5 mr-1" /> Anexar
            </Button>
          </div>
        </div>

        {/* Listagem de Documentos */}
        <div className="space-y-3 pt-1">
          {filteredDocs.map((doc) => {
            const fileUrl = resolveCorporateDocUrl(doc)
            const isVencido =
              doc.data_validade &&
              new Date(doc.data_validade) < new Date(new Date().setHours(0, 0, 0, 0))

            return (
              <Card
                key={doc.id}
                className="border-slate-200/90 shadow-xs hover:border-slate-300 transition-all bg-white"
              >
                <CardContent className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900 text-sm sm:text-base leading-snug">
                          {doc.titulo}
                        </span>
                        {doc.subtipo && (
                          <Badge
                            variant="outline"
                            className="text-[10px] font-medium border-slate-300 text-slate-600 bg-slate-50"
                          >
                            {doc.subtipo}
                          </Badge>
                        )}
                        {doc.data_validade && (
                          <Badge
                            className={`text-[10px] font-bold ${
                              isVencido
                                ? 'bg-rose-100 text-rose-800 border-rose-300'
                                : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            }`}
                          >
                            {isVencido ? 'Vencido' : 'Válido até ' + formatDate(doc.data_validade)}
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-3 text-xs text-slate-500 flex-wrap">
                        {doc.orgao_emissor && (
                          <span>
                            Órgão: <strong className="text-slate-700">{doc.orgao_emissor}</strong>
                          </span>
                        )}
                        {doc.numero_registro && (
                          <span>
                            Registro:{' '}
                            <strong className="text-slate-700 font-mono">
                              {doc.numero_registro}
                            </strong>
                          </span>
                        )}
                        {doc.data_emissao && (
                          <span>
                            Emissão:{' '}
                            <span className="font-mono">{formatDate(doc.data_emissao)}</span>
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400">
                          Cadastrado em {formatDate(doc.created)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {fileUrl ? (
                        <a
                          href={fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-9 px-3 rounded-lg border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs"
                          title="Visualizar anexo digital"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Baixar / Ver</span>
                        </a>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic">Sem arquivo</span>
                      )}

                      {canManageDocs && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDelete(doc)}
                          className="h-9 w-9 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          title="Excluir documento"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {doc.observacoes && (
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-100 text-xs text-slate-600 leading-relaxed">
                      {doc.observacoes}
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}

          {!loading && filteredDocs.length === 0 && (
            <div className="py-12 px-4 rounded-xl border-2 border-dashed border-slate-200 text-center space-y-3 bg-white">
              <div className="h-12 w-12 rounded-full bg-teal-50 border border-teal-200 text-teal-600 flex items-center justify-center mx-auto">
                <Upload className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-800">
                  Nenhum documento anexado em {currentCategoryConfig.titulo}
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Utilize o botão abaixo para anexar certidões, ARTs, comprovantes ou contratos
                  desta categoria.
                </p>
              </div>
              <Button
                type="button"
                onClick={() => handleOpenUpload(activeTab)}
                className="h-11 min-h-[48px] px-5 bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs rounded-xl shadow-xs"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                Fazer Upload do Primeiro Anexo
              </Button>
            </div>
          )}
        </div>
      </Tabs>

      {/* Modal de Upload de Anexo Corporativo */}
      <Dialog open={uploadModalOpen} onOpenChange={setUploadModalOpen}>
        <DialogContent className="max-w-md w-full">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Upload className="h-5 w-5 text-teal-600" />
              Anexar Documento Corporativo
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveUpload} className="space-y-3.5 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Categoria do Documento *
              </Label>
              <Select value={formCategoria} onValueChange={(val: any) => setFormCategoria(val)}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="crea">CREA &amp; Responsabilidade Técnica</SelectItem>
                  <SelectItem value="empresa">Documentos da Empresa (Societário / CNPJ)</SelectItem>
                  <SelectItem value="seguranca_trabalho">
                    Segurança do Trabalho (Laudos, EPIs, NRs)
                  </SelectItem>
                  <SelectItem value="certidoes">Certidões (CNDs)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Título / Identificação do Anexo *
              </Label>
              <Input
                value={formTitulo}
                onChange={(e) => setFormTitulo(e.target.value)}
                placeholder="Ex.: Certidão de Registro e Quitação CREA 2025"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Subtipo / Especificação
              </Label>
              <Select value={formSubtipo} onValueChange={(val) => setFormSubtipo(val)}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione um subtipo sugerido..." />
                </SelectTrigger>
                <SelectContent>
                  {CORPORATE_CATEGORIAS_CONFIG[formCategoria].subtiposSugeridos.map((st) => (
                    <SelectItem key={st} value={st} className="text-xs">
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Órgão Emissor</Label>
                <Input
                  value={formOrgaoEmissor}
                  onChange={(e) => setFormOrgaoEmissor(e.target.value)}
                  placeholder="Ex.: CREA-SP, RFB, JUCESP"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Número do Registro / ART
                </Label>
                <Input
                  value={formNumeroRegistro}
                  onChange={(e) => setFormNumeroRegistro(e.target.value)}
                  placeholder="Ex.: 2025/123456"
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data de Emissão</Label>
                <Input
                  type="date"
                  value={formDataEmissao}
                  onChange={(e) => setFormDataEmissao(e.target.value)}
                  className="h-9 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Data de Validade (se houver)
                </Label>
                <Input
                  type="date"
                  value={formDataValidade}
                  onChange={(e) => setFormDataValidade(e.target.value)}
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Arquivo / Documento (PDF, Imagem)
              </Label>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"
                onChange={(e) => setFormArquivo(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-600 file:mr-2.5 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-teal-50 file:text-teal-700 hover:file:bg-teal-100 cursor-pointer"
              />
              <span className="text-[10px] text-slate-400 block">Tamanho máximo: 20 MB.</span>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Observações adicionais</Label>
              <textarea
                value={formObservacoes}
                onChange={(e) => setFormObservacoes(e.target.value)}
                placeholder="Ex.: Renovação efetuada em taxa única, responsável técnico Eng. Rogério."
                rows={2}
                className="w-full text-xs p-2 rounded-md border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setUploadModalOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={uploadSubmitting}
                className="bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
              >
                {uploadSubmitting ? 'Salvando...' : 'Salvar Documento'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
