import React, { useState, useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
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
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table'
import {
  ShieldCheck,
  Search,
  RefreshCw,
  Clock,
  AlertCircle,
  CheckCircle2,
  XCircle,
  FileText,
  Filter,
  Eye,
  Send,
  ExternalLink,
  UserCheck,
  Globe,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import { LgpdRequestModel, LgpdRequestStatus, PrivacyPolicyModel } from '@/types/erp'
import {
  listLgpdRequests,
  updateLgpdRequest,
  getActivePrivacyPolicy,
  getLgpdDeadlineStatus,
} from '@/services/lgpdService'
import { PrivacyPolicyViewerDialog } from '@/components/privacy/PrivacyPolicyViewerDialog'
import { TermoResponsabilidadeSection } from '@/components/lgpd/TermoResponsabilidadeSection'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

export const LgpdManagementPage: React.FC = () => {
  const { user, isAdmin, isGestor } = useAuth()
  const { toast } = useToast()

  const [requests, setRequests] = useState<LgpdRequestModel[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [filterStatus, setFilterStatus] = useState<string>('todos')
  const [filterTipo, setFilterTipo] = useState<string>('todos')

  // Solicitação em detalhe / resposta
  const [selectedRequest, setSelectedRequest] = useState<LgpdRequestModel | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editStatus, setEditStatus] = useState<LgpdRequestStatus>('aberta')
  const [editResposta, setEditResposta] = useState('')
  const [editObs, setEditObs] = useState('')
  const [saving, setSaving] = useState(false)

  // Visualizador da política de privacidade
  const [activePolicy, setActivePolicy] = useState<PrivacyPolicyModel | null>(null)
  const [policyViewerOpen, setPolicyViewerOpen] = useState(false)

  // Submenus (Configurações > LGPD & Privacidade) abrem direto no tópico via ?tab=termos|titulares
  const [searchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const abaAtiva = tabParam === 'titulares' || tabParam === 'termos' ? tabParam : 'termos'
  const [abaAtual, setAbaAtual] = useState<'termos' | 'titulares'>(abaAtiva)
  useEffect(() => {
    setAbaAtual(abaAtiva)
  }, [abaAtiva])

  const loadData = async () => {
    setLoading(true)
    try {
      const [reqList, pol] = await Promise.all([listLgpdRequests(), getActivePrivacyPolicy()])
      setRequests(reqList)
      if (pol) setActivePolicy(pol)
    } catch (err) {
      console.error('Erro ao carregar solicitações LGPD:', err)
      toast({
        variant: 'destructive',
        title: 'Erro de carregamento',
        description: 'Não foi possível carregar as solicitações LGPD.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleOpenDetail = (req: LgpdRequestModel) => {
    setSelectedRequest(req)
    setEditStatus(req.status)
    setEditResposta(req.resposta || '')
    setEditObs(req.observacoes_internas || '')
    setModalOpen(true)
  }

  const handleSaveResponse = async () => {
    if (!selectedRequest) return

    setSaving(true)
    try {
      const updated = await updateLgpdRequest(selectedRequest.id, {
        status: editStatus,
        resposta: editResposta,
        observacoes_internas: editObs,
        responsavel_atendimento_id: user?.id,
      })

      setRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
      setSelectedRequest(updated)
      toast({
        title: 'Solicitação Atualizada',
        description: `Protocolo ${updated.protocolo} atualizado com status "${editStatus}".`,
      })
      setModalOpen(false)
    } catch (err: unknown) {
      console.error('Erro ao atualizar solicitação LGPD:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar',
        description: 'Não foi possível salvar o atendimento da solicitação.',
      })
    } finally {
      setSaving(false)
    }
  }

  // Filtragem e busca
  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      // Filtro status
      if (filterStatus !== 'todos' && r.status !== filterStatus) return false

      // Filtro tipo titular
      if (filterTipo !== 'todos' && r.tipo_titular !== filterTipo) return false

      // Busca texto
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase()
        const matchProto = r.protocolo?.toLowerCase().includes(term)
        const matchNome = r.nome_titular?.toLowerCase().includes(term)
        const matchContato = r.contato?.toLowerCase().includes(term)
        const matchDesc = r.descricao?.toLowerCase().includes(term)
        if (!matchProto && !matchNome && !matchContato && !matchDesc) return false
      }

      return true
    })
  }, [requests, filterStatus, filterTipo, searchTerm])

  // Contadores gerais
  const stats = useMemo(() => {
    let abertas = 0
    let emAnalise = 0
    let atendidas = 0
    let vencidas = 0
    let vencendo = 0

    const today = new Date()
    today.setHours(0, 0, 0, 0)

    requests.forEach((r) => {
      if (r.status === 'aberta') abertas++
      if (r.status === 'em_analise') emAnalise++
      if (r.status === 'atendida') atendidas++

      const isFinished = r.status === 'atendida' || r.status === 'recusada'
      if (!isFinished && r.prazo_legal) {
        const deadline = new Date(`${r.prazo_legal}T00:00:00`)
        const diffDays = Math.ceil((deadline.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
        if (diffDays < 0) vencidas++
        else if (diffDays <= 3) vencendo++
      }
    })

    return {
      total: requests.length,
      abertas,
      emAnalise,
      atendidas,
      vencidas,
      vencendo,
    }
  }, [requests])

  const getStatusBadge = (status: LgpdRequestStatus) => {
    switch (status) {
      case 'aberta':
        return <Badge className="bg-blue-100 text-blue-800 border-blue-200">Aberta</Badge>
      case 'em_analise':
        return <Badge className="bg-amber-100 text-amber-900 border-amber-300">Em Análise</Badge>
      case 'atendida':
        return (
          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300">Atendida</Badge>
        )
      case 'recusada':
        return <Badge className="bg-red-100 text-red-800 border-red-300">Recusada</Badge>
      default:
        return <Badge variant="outline">{status}</Badge>
    }
  }

  const getCategoriaLabel = (cat: string) => {
    switch (cat) {
      case 'acesso_dados':
        return 'Acesso aos Dados'
      case 'correcao':
        return 'Correção de Dados'
      case 'exclusao':
        return 'Eliminação / Bloqueio'
      case 'portabilidade':
        return 'Portabilidade'
      case 'revogacao_consentimento':
        return 'Revogação Consentimento'
      case 'outra':
        return 'Outra'
      default:
        return cat
    }
  }

  return (
    <div className="space-y-6 p-4 sm:p-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Programa LGPD &amp; Canal do Titular
            </h1>
            <Badge variant="outline" className="text-xs bg-blue-50 text-blue-700 border-blue-300">
              Conformidade Lei 13.709/2018
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Gestão de termos de privacidade e atendimento tempestivo às solicitações de titulares de
            dados. Encarregado (DPO):{' '}
            <strong className="text-slate-800">Rogério Delfrate Estevão de Almeida</strong> (
            <a
              href="mailto:rogerio.delfrate@rd-engseg.com"
              className="text-blue-700 hover:underline"
            >
              rogerio.delfrate@rd-engseg.com
            </a>
            ) •{' '}
            <a
              href="https://rd-engseg.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-700 hover:underline inline-flex items-center gap-1"
            >
              <Globe className="w-3 h-3 inline" />
              Site institucional: rd-engseg.com
            </a>
            .
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activePolicy && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPolicyViewerOpen(true)}
              className="text-xs gap-1.5"
            >
              <FileText className="w-4 h-4 text-blue-600" />
              Ver Termo Vigente (v{activePolicy.versao})
            </Button>
          )}

          <a href="/lgpd" target="_blank" rel="noopener noreferrer">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-xs gap-1.5 border-slate-300"
            >
              <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
              Canal Público (/lgpd)
            </Button>
          </a>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadData}
            disabled={loading}
            className="text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {/* Navegação por Abas: Termos de Terceiros x Canal do Titular.
          Os submenus de Configurações > LGPD & Privacidade chegam com ?tab=termos
          ou ?tab=titulares para abrir direto no tópico. */}
      <Tabs
        value={abaAtual}
        onValueChange={(v) => setAbaAtual(v === 'titulares' ? 'titulares' : 'termos')}
        className="w-full space-y-4"
      >
        <TabsList className="grid w-full grid-cols-2 max-w-md bg-slate-100 p-1">
          <TabsTrigger
            value="termos"
            className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-blue-700 data-[state=active]:shadow-xs"
          >
            Termos de Responsabilidade
          </TabsTrigger>
          <TabsTrigger
            value="titulares"
            className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-blue-700 data-[state=active]:shadow-xs"
          >
            Canal do Titular &amp; Pedidos ({stats.abertas + stats.emAnalise})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="termos" className="space-y-4 m-0 focus-visible:outline-hidden">
          <TermoResponsabilidadeSection />
        </TabsContent>

        <TabsContent value="titulares" className="space-y-6 m-0 focus-visible:outline-hidden">
          {/* Cards de Métricas / Prazos */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <Card className="p-3.5 bg-white border-slate-200">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                Total de Pedidos
              </span>
              <span className="text-2xl font-black text-slate-900 mt-1 block">{stats.total}</span>
            </Card>

            <Card className="p-3.5 bg-blue-50/50 border-blue-200">
              <span className="text-[11px] font-semibold text-blue-700 uppercase tracking-wider block">
                Abertas
              </span>
              <span className="text-2xl font-black text-blue-900 mt-1 block">{stats.abertas}</span>
            </Card>

            <Card className="p-3.5 bg-amber-50/50 border-amber-200">
              <span className="text-[11px] font-semibold text-amber-800 uppercase tracking-wider block">
                Em Análise
              </span>
              <span className="text-2xl font-black text-amber-950 mt-1 block">
                {stats.emAnalise}
              </span>
            </Card>

            <Card className="p-3.5 bg-emerald-50/50 border-emerald-200">
              <span className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wider block">
                Atendidas
              </span>
              <span className="text-2xl font-black text-emerald-950 mt-1 block">
                {stats.atendidas}
              </span>
            </Card>

            <Card
              className={`p-3.5 border ${stats.vencendo > 0 ? 'bg-amber-100/60 border-amber-400' : 'bg-slate-50 border-slate-200'}`}
            >
              <span className="text-[11px] font-semibold text-amber-900 uppercase tracking-wider block flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                Vencendo (&le; 3d)
              </span>
              <span className="text-2xl font-black text-amber-950 mt-1 block">
                {stats.vencendo}
              </span>
            </Card>

            <Card
              className={`p-3.5 border ${stats.vencidas > 0 ? 'bg-red-50 border-red-300' : 'bg-slate-50 border-slate-200'}`}
            >
              <span className="text-[11px] font-semibold text-red-700 uppercase tracking-wider block flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 text-red-600" />
                Prazo Vencido
              </span>
              <span className="text-2xl font-black text-red-900 mt-1 block">{stats.vencidas}</span>
            </Card>
          </div>

          {/* Tabela de Solicitações e Filtros */}
          <Card className="border-slate-200 bg-white shadow-xs">
            <CardHeader className="p-4 border-b">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-blue-600" />
                  <div>
                    <CardTitle className="text-base font-bold text-slate-900">
                      Solicitações de Titulares
                    </CardTitle>
                    <CardDescription className="text-xs text-slate-500">
                      Prazo de atendimento estipulado no Art. 19 da LGPD (15 dias corridos).
                    </CardDescription>
                  </div>
                </div>

                {/* Filtros rápidos */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-48 sm:w-64">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-3 text-slate-400" />
                    <Input
                      type="text"
                      placeholder="Buscar protocolo, titular..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-8 h-9 text-xs"
                    />
                  </div>

                  <Select value={filterStatus} onValueChange={setFilterStatus}>
                    <SelectTrigger className="w-32 h-9 text-xs">
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos">Todos Status</SelectItem>
                      <SelectItem value="aberta">Aberta</SelectItem>
                      <SelectItem value="em_analise">Em Análise</SelectItem>
                      <SelectItem value="atendida">Atendida</SelectItem>
                      <SelectItem value="recusada">Recusada</SelectItem>
                    </SelectContent>
                  </Select>

                  <Select value={filterTipo} onValueChange={setFilterTipo}>
                    <SelectTrigger className="w-36 h-9 text-xs">
                      <SelectValue placeholder="Tipo Titular" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos">Todos Vínculos</SelectItem>
                      <SelectItem value="cliente">Cliente</SelectItem>
                      <SelectItem value="funcionario">Colaborador</SelectItem>
                      <SelectItem value="fornecedor">Fornecedor</SelectItem>
                      <SelectItem value="outro">Outro</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-0">
              <Table>
                <TableHeader className="bg-slate-50/70">
                  <TableRow>
                    <TableHead className="text-xs font-bold w-36">Protocolo</TableHead>
                    <TableHead className="text-xs font-bold">Titular / Contato</TableHead>
                    <TableHead className="text-xs font-bold">Vínculo</TableHead>
                    <TableHead className="text-xs font-bold">Direito / Pedido</TableHead>
                    <TableHead className="text-xs font-bold">Abertura</TableHead>
                    <TableHead className="text-xs font-bold">Prazo Legal (15d)</TableHead>
                    <TableHead className="text-xs font-bold">Status</TableHead>
                    <TableHead className="text-xs font-bold text-right pr-4">Ação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8 text-xs text-slate-500">
                        <RefreshCw className="w-5 h-5 mx-auto animate-spin mb-2 text-blue-600" />
                        Carregando solicitações LGPD...
                      </TableCell>
                    </TableRow>
                  ) : filteredRequests.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-10 text-xs text-slate-500">
                        Nenhuma solicitação encontrada para os filtros selecionados.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredRequests.map((req) => {
                      const isFinished = req.status === 'atendida' || req.status === 'recusada'
                      const deadlineInfo = getLgpdDeadlineStatus(req.prazo_legal, isFinished)

                      return (
                        <TableRow key={req.id} className="hover:bg-slate-50/80">
                          <TableCell className="font-mono text-xs font-bold text-slate-900">
                            {req.protocolo}
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="font-semibold text-slate-800">{req.nome_titular}</div>
                            <div className="text-[11px] text-slate-500">{req.contato}</div>
                          </TableCell>
                          <TableCell className="text-xs capitalize text-slate-600">
                            {req.tipo_titular}
                          </TableCell>
                          <TableCell className="text-xs text-slate-700">
                            {getCategoriaLabel(req.categoria_pedido)}
                          </TableCell>
                          <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                            {new Date(req.data_abertura).toLocaleDateString('pt-BR')}
                          </TableCell>
                          <TableCell className="text-xs whitespace-nowrap">
                            <div className="font-mono font-medium text-slate-700">
                              {req.prazo_legal
                                ? new Date(req.prazo_legal).toLocaleDateString('pt-BR')
                                : '-'}
                            </div>
                            <Badge
                              variant={deadlineInfo.variant}
                              className={`text-[10px] px-1.5 py-0 mt-0.5 border ${deadlineInfo.color}`}
                            >
                              {deadlineInfo.label}
                            </Badge>
                          </TableCell>
                          <TableCell>{getStatusBadge(req.status)}</TableCell>
                          <TableCell className="text-right pr-4">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleOpenDetail(req)}
                              className="h-8 text-xs gap-1 border-slate-300"
                            >
                              <Eye className="w-3.5 h-3.5 text-blue-600" />
                              Atender
                            </Button>
                          </TableCell>
                        </TableRow>
                      )
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Modal de Atendimento / Análise de Solicitação */}
      {selectedRequest && (
        <Dialog open={modalOpen} onOpenChange={setModalOpen}>
          <DialogContent className="max-w-2xl w-[95vw] max-h-[90vh] flex flex-col p-0 gap-0 overflow-hidden sm:rounded-xl">
            <DialogHeader className="p-5 border-b bg-slate-50">
              <div className="flex items-center justify-between">
                <div>
                  <DialogTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-blue-600" />
                    Atendimento LGPD: {selectedRequest.protocolo}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 mt-0.5">
                    Aberto em {new Date(selectedRequest.data_abertura).toLocaleString('pt-BR')} •
                    Prazo legal limite:{' '}
                    {new Date(selectedRequest.prazo_legal).toLocaleDateString('pt-BR')}
                  </DialogDescription>
                </div>
                {getStatusBadge(selectedRequest.status)}
              </div>
            </DialogHeader>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {/* Dados do Titular */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div>
                  <span className="text-slate-500 block">Titular:</span>
                  <span className="font-bold text-slate-800">{selectedRequest.nome_titular}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Contato:</span>
                  <span className="font-bold text-slate-800">{selectedRequest.contato}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Vínculo:</span>
                  <span className="font-bold text-slate-800 capitalize">
                    {selectedRequest.tipo_titular}
                  </span>
                </div>
              </div>

              {/* Pedido do Titular */}
              <div className="space-y-1.5">
                <span className="font-bold text-slate-800 block">
                  Direito Requerido: {getCategoriaLabel(selectedRequest.categoria_pedido)}
                </span>
                <div className="p-3 bg-slate-100/80 rounded-lg text-slate-700 whitespace-pre-wrap leading-relaxed border border-slate-200">
                  {selectedRequest.descricao}
                </div>
              </div>

              {/* Formulário de Resposta e Mudança de Status */}
              <div className="pt-2 border-t space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Status do Atendimento *
                    </Label>
                    <Select
                      value={editStatus}
                      onValueChange={(v) => setEditStatus(v as LgpdRequestStatus)}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="aberta">Aberta</SelectItem>
                        <SelectItem value="em_analise">Em Análise Técnica / Jurídica</SelectItem>
                        <SelectItem value="atendida">Atendida (Resposta Deferida)</SelectItem>
                        <SelectItem value="recusada">
                          Recusada (Indeferida com Justificativa)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Responsável Atual
                    </Label>
                    <div className="h-9 flex items-center px-3 bg-slate-100 rounded-md text-xs text-slate-700 font-medium">
                      <UserCheck className="w-3.5 h-3.5 mr-1.5 text-blue-600" />
                      {user?.name || user?.email || 'Usuário Atual'}
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Resposta Formal ao Titular (visível na consulta do protocolo) *
                  </Label>
                  <Textarea
                    rows={4}
                    placeholder="Escreva a resposta formal com as providências tomadas ou esclarecimentos sobre o direito exercido..."
                    value={editResposta}
                    onChange={(e) => setEditResposta(e.target.value)}
                    className="text-xs leading-relaxed"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Observações Internas da Empresa (sigiloso, não exibido ao titular)
                  </Label>
                  <Textarea
                    rows={2}
                    placeholder="Notas da auditoria interna, validação com advogado ou parecer técnico..."
                    value={editObs}
                    onChange={(e) => setEditObs(e.target.value)}
                    className="text-xs text-slate-600"
                  />
                </div>
              </div>
            </div>

            <DialogFooter className="p-4 border-t bg-slate-50 flex flex-row items-center justify-between">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={saving}
                onClick={handleSaveResponse}
                className="bg-blue-700 hover:bg-blue-800 text-white text-xs gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                {saving ? 'Gravando...' : 'Gravar Atendimento'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Modal de Leitura da Política de Privacidade Vigente */}
      {activePolicy && (
        <PrivacyPolicyViewerDialog
          open={policyViewerOpen}
          onOpenChange={setPolicyViewerOpen}
          policy={activePolicy}
        />
      )}
    </div>
  )
}
