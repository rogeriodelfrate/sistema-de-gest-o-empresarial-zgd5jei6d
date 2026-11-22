import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import {
  FileText,
  Upload,
  Calendar,
  Building,
  HardHat,
  Award,
  FileCheck2,
  ArrowLeft,
  ExternalLink,
  Search,
  RefreshCw,
  AlertCircle,
  Folder,
  FileSpreadsheet,
  FileImage,
  FileType,
  Share2,
} from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { useToast } from '@/hooks/use-toast'
import { DriveCorporateDoc, listDriveCorporateDocs } from '@/services/driveCorporateDocsService'
import { formatDate } from '@/lib/formatters'
import CompartilharDocumentosDialog, {
  CompartilharDoc,
} from '@/components/documents/CompartilharDocumentosDialog'

type Aba = 'crea' | 'empresa' | 'seguranca_trabalho' | 'certidoes'

const ABAS: Array<{
  id: Aba
  titulo: string
  descricao: string
  pastaDrive: string
  icone: React.ReactNode
  badgeClass: string
}> = [
  {
    id: 'crea',
    titulo: 'CREA & Responsabilidade Técnica',
    descricao: 'ARTs, registro de responsabilidade técnica, anuidade e certidões do conselho.',
    pastaDrive: 'CREA',
    icone: <Award className="h-4 w-4 shrink-0 text-teal-700" />,
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-300',
  },
  {
    id: 'empresa',
    titulo: 'Documentos da Empresa',
    descricao: 'Contrato social, alterações, cartão CNPJ, inscrições e alvarás.',
    pastaDrive: 'Empresa',
    icone: <Building className="h-4 w-4 shrink-0 text-emerald-700" />,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-300',
  },
  {
    id: 'seguranca_trabalho',
    titulo: 'Segurança do Trabalho',
    descricao: 'Laudos técnicos, programas de prevenção, NRs, EPIs e treinamentos.',
    pastaDrive: 'Segurança do Trabalho',
    icone: <HardHat className="h-4 w-4 shrink-0 text-amber-700" />,
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-300',
  },
  {
    id: 'certidoes',
    titulo: 'Certidões (CNDs)',
    descricao: 'Certidões de regularidade fiscal, trabalhista e capacidade técnica.',
    pastaDrive: 'Capacidade Técnica',
    icone: <FileCheck2 className="h-4 w-4 shrink-0 text-blue-700" />,
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-300',
  },
]

const TIPO_ICONE: Record<DriveCorporateDoc['tipo'], React.ReactNode> = {
  pasta: <Folder className="h-4 w-4 text-slate-400" />,
  pdf: <FileText className="h-4 w-4 text-rose-500" />,
  documento: <FileType className="h-4 w-4 text-blue-500" />,
  planilha: <FileSpreadsheet className="h-4 w-4 text-emerald-600" />,
  apresentacao: <FileType className="h-4 w-4 text-orange-500" />,
  imagem: <FileImage className="h-4 w-4 text-violet-500" />,
  arquivo: <FileText className="h-4 w-4 text-slate-400" />,
}

function formatarTamanho(bytes: number): string {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function DocumentosCorporativosPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { toast } = useToast()

  const categoriasValidas = ABAS.map((a) => a.id)
  const categoriaParam = searchParams.get('categoria') as Aba | null
  const tabInicial: Aba =
    categoriaParam && categoriasValidas.includes(categoriaParam) ? categoriaParam : 'crea'

  const [activeTab, setActiveTab] = useState<Aba>(tabInicial)
  const [docsPorAba, setDocsPorAba] = useState<Record<Aba, DriveCorporateDoc[]>>({
    crea: [],
    empresa: [],
    seguranca_trabalho: [],
    certidoes: [],
  })
  const [loadingAba, setLoadingAba] = useState<Record<Aba, boolean>>({
    crea: true,
    empresa: true,
    seguranca_trabalho: true,
    certidoes: true,
  })
  const [erroAba, setErroAba] = useState<Record<Aba, string>>({
    crea: '',
    empresa: '',
    seguranca_trabalho: '',
    certidoes: '',
  })
  const [searchTerm, setSearchTerm] = useState('')

  // Compartilhar (WhatsApp link pronto / E-mail via SMTP no backend)
  const [docCompartilhar, setDocCompartilhar] = useState<CompartilharDoc | null>(null)
  const [shareOpen, setShareOpen] = useState(false)

  const carregarAba = useCallback(
    async (aba: Aba, silencioso = false) => {
      setLoadingAba((prev) => ({ ...prev, [aba]: true }))
      setErroAba((prev) => ({ ...prev, [aba]: '' }))
      try {
        const docs = await listDriveCorporateDocs(aba)
        setDocsPorAba((prev) => ({ ...prev, [aba]: docs }))
      } catch (err: unknown) {
        const msg = (err as Error)?.message || 'Falha ao consultar o Google Drive.'
        setErroAba((prev) => ({ ...prev, [aba]: msg }))
        setDocsPorAba((prev) => ({ ...prev, [aba]: [] }))
        if (!silencioso) {
          toast({
            title: 'Erro ao carregar documentos',
            description: msg,
            variant: 'destructive',
          })
        }
      } finally {
        setLoadingAba((prev) => ({ ...prev, [aba]: false }))
      }
    },
    [toast],
  )

  useEffect(() => {
    // Cada aba carrega AO VIVO a SUA pasta respectiva — independente das outras
    ABAS.forEach((aba) => carregarAba(aba.id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleTabChange = (novaCat: string) => {
    const aba = novaCat as Aba
    setActiveTab(aba)
    setSearchParams({ categoria: aba })
    // Se a pasta ainda não foi carregada (ou falhou), tenta de novo ao abrir a aba
    if (!loadingAba[aba] && docsPorAba[aba].length === 0 && !erroAba[aba]) {
      carregarAba(aba)
    }
  }

  const currentAbaConfig = ABAS.find((a) => a.id === activeTab)!

  const docsDaAba = useMemo(() => {
    const docs = docsPorAba[activeTab]
    if (!searchTerm.trim()) return docs
    const term = searchTerm.toLowerCase()
    return docs.filter((d) => d.titulo.toLowerCase().includes(term))
  }, [docsPorAba, activeTab, searchTerm])

  const renderConteudoAba = (aba: Aba) => {
    const loading = loadingAba[aba]
    const erro = erroAba[aba]
    const docs = docsDaAba
    const isActive = aba === activeTab

    if (loading && isActive) {
      return (
        <div className="space-y-2">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-16 rounded-xl bg-slate-100 border border-slate-200 animate-pulse"
            />
          ))}
        </div>
      )
    }

    if (erro && docs.length === 0) {
      return (
        <div className="py-10 px-4 rounded-xl border-2 border-dashed border-rose-200 bg-rose-50/50 text-center space-y-3">
          <AlertCircle className="h-8 w-8 text-rose-500 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-800">
              Não foi possível ler a pasta "{currentAbaConfig.pastaDrive}"
            </h3>
            <p className="text-xs text-rose-700 max-w-md mx-auto">{erro}</p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => carregarAba(aba)}
            className="h-9 text-xs font-bold"
          >
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Tentar novamente
          </Button>
        </div>
      )
    }

    if (docs.length === 0) {
      return (
        <div className="py-12 px-4 rounded-xl border-2 border-dashed border-slate-200 text-center space-y-3 bg-white">
          <div className="h-12 w-12 rounded-full bg-teal-50 border border-teal-200 text-teal-600 flex items-center justify-center mx-auto">
            <Upload className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-800">
              Nenhum documento na pasta "{currentAbaConfig.pastaDrive}" do Drive
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Adicione arquivos diretamente na pasta do Google Drive para que apareçam aqui.
            </p>
          </div>
        </div>
      )
    }

    return (
      <div className="space-y-2.5">
        {docs.map((doc) => (
          <Card
            key={doc.id}
            className="border-slate-200/90 shadow-xs hover:border-slate-300 transition-all bg-white"
          >
            <CardContent className="p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <span className="mt-0.5 shrink-0">
                    {TIPO_ICONE[doc.tipo] || TIPO_ICONE.arquivo}
                  </span>
                  <div className="min-w-0 space-y-1">
                    <span className="font-bold text-slate-900 text-sm sm:text-base leading-snug block break-words">
                      {doc.titulo}
                    </span>
                    <div className="flex items-center gap-2.5 text-[11px] text-slate-500 flex-wrap">
                      {doc.data_modificacao && (
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          <span className="font-mono">
                            {formatDate(doc.data_modificacao.split('T')[0])}
                          </span>
                        </span>
                      )}
                      {doc.tamanho_bytes > 0 && (
                        <span className="font-mono">{formatarTamanho(doc.tamanho_bytes)}</span>
                      )}
                      <Badge variant="outline" className="text-[10px] px-1 py-0 bg-slate-50">
                        {doc.tipo}
                      </Badge>
                    </div>
                  </div>
                </div>

                <a
                  href={doc.link_visualizacao}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 px-3 rounded-lg border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs shrink-0"
                  title="Abrir no Google Drive (visualização)"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Ver no Drive</span>
                </a>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setDocCompartilhar({ titulo: doc.titulo, link: doc.link_visualizacao })
                    setShareOpen(true)
                  }}
                  className="h-9 px-3 rounded-lg border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs shrink-0"
                  title="Compartilhar por WhatsApp ou E-mail"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Compartilhar</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-4 pb-12 max-w-5xl mx-auto">
      {/* Barra de navegação */}
      <div className="flex items-center justify-between pb-2 border-b border-slate-200">
        <Link
          to="/inicio?bloco=documentos"
          className="flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-900 py-1"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Voltar ao Menu de Documentos</span>
        </Link>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => carregarAba(activeTab)}
          className="h-8 text-xs text-slate-500 hover:text-teal-700"
          title="Atualizar a leitura ao vivo da pasta"
        >
          <RefreshCw className="h-3.5 w-3.5 mr-1" /> Atualizar
        </Button>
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
                Google Drive
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Prontuário digital de regularidade corporativa, lido ao vivo das pastas oficiais do
              Google Drive: CREA, Empresa, Segurança do Trabalho e Capacidade Técnica (Certidões).
            </p>
          </div>
        </div>
      </div>

      {/* Tabs — cada aba espelha SOMENTE a sua pasta do Drive */}
      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full space-y-4">
        <TabsList className="bg-slate-200/80 p-1.5 w-full grid grid-cols-2 sm:grid-cols-4 h-auto min-h-[52px] rounded-xl gap-1">
          {ABAS.map((aba) => (
            <TabsTrigger
              key={aba.id}
              value={aba.id}
              className="min-h-[46px] text-xs font-bold data-[state=active]:bg-white data-[state=active]:text-teal-900 rounded-lg flex items-center justify-center gap-1.5"
            >
              {aba.icone}
              <span className="truncate">
                {aba.id === 'seguranca_trabalho' ? 'Seg. Trabalho' : aba.titulo}
              </span>
              <Badge variant="outline" className={`text-[10px] px-1 py-0 ml-1 ${aba.badgeClass}`}>
                {loadingAba[aba.id] ? '…' : docsPorAba[aba.id].length}
              </Badge>
            </TabsTrigger>
          ))}
        </TabsList>

        {/* Card Informativo da Categoria Selecionada */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
              {currentAbaConfig.titulo}
              <Badge
                variant="outline"
                className="text-[10px] font-semibold border-teal-300 text-teal-800 bg-teal-50"
              >
                Pasta: {currentAbaConfig.pastaDrive}
              </Badge>
            </h2>
            <p className="text-xs text-slate-500">{currentAbaConfig.descricao}</p>
          </div>

          <div className="relative w-full sm:w-60">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filtrar nesta categoria..."
              className="h-9 pl-8 text-xs bg-white border-slate-200"
            />
          </div>
        </div>

        {ABAS.map((aba) => (
          <TabsContent key={aba.id} value={aba.id} className="mt-0 space-y-3 pt-1">
            {renderConteudoAba(aba.id)}
          </TabsContent>
        ))}
      </Tabs>

      {/* Diálogo Compartilhar (WhatsApp link pronto + E-mail real via SMTP) */}
      <CompartilharDocumentosDialog
        doc={docCompartilhar}
        open={shareOpen}
        onOpenChange={setShareOpen}
        onEnviado={(dest) => {
          toast({
            title: 'E-mail enviado',
            description: `Documento "${docCompartilhar?.titulo ?? ''}" enviado para ${dest}.`,
          })
        }}
      />

      {/* Rodapé explicativo */}
      <p className="text-[11px] text-slate-400 text-center max-w-lg mx-auto leading-relaxed">
        Esta tela reflete AO VIVO o conteúdo das pastas oficiais do Google Drive. Para adicionar ou
        remover documentos, gerencie os arquivos diretamente na pasta correspondente no Drive.
      </p>
    </div>
  )
}
