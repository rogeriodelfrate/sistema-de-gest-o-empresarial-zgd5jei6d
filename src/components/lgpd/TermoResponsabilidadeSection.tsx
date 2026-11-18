import React, { useState, useEffect, useMemo, useCallback } from 'react'
import {
  FileCheck2,
  Send,
  Mail,
  MessageSquare,
  Copy,
  Check,
  Search,
  RefreshCw,
  Plus,
  Eye,
  Clock,
  CheckCircle2,
  XCircle,
  Building2,
  User,
  ExternalLink,
  Edit3,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { lgpdTermoService, LgpdTermoEnvio, LgpdTermoTemplate } from '@/services/lgpdTermoService'

interface ClienteOption {
  id: string
  nome_fantasia?: string
  nome_razao?: string
  documento?: string
}

export function TermoResponsabilidadeSection() {
  const { toast } = useToast()

  const [envios, setEnvios] = useState<LgpdTermoEnvio[]>([])
  const [template, setTemplate] = useState<LgpdTermoTemplate | null>(null)
  const [clientes, setClientes] = useState<ClienteOption[]>([])
  const [loading, setLoading] = useState(false)

  // Filtros
  const [searchTerm, setSearchTerm] = useState('')
  const [filterStatus, setFilterStatus] = useState<string>('todos')
  const [filterCliente, setFilterCliente] = useState<string>('todos')

  // Modal Novo Envio
  const [newModalOpen, setNewModalOpen] = useState(false)
  const [pessoaNome, setPessoaNome] = useState('')
  const [pessoaEmail, setPessoaEmail] = useState('')
  const [pessoaTelefone, setPessoaTelefone] = useState('')
  const [pessoaCargo, setPessoaCargo] = useState('')
  const [clienteId, setClienteId] = useState('')
  const [observacoes, setObservacoes] = useState('')
  const [enviarEmailDireto, setEnviarEmailDireto] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  // Modal Detalhes do Envio
  const [detailEnvio, setDetailEnvio] = useState<LgpdTermoEnvio | null>(null)
  const [detailModalOpen, setDetailModalOpen] = useState(false)

  // Modal Editor do Template
  const [editTemplateOpen, setEditTemplateOpen] = useState(false)
  const [editTitulo, setEditTitulo] = useState('')
  const [editVersao, setEditVersao] = useState('')
  const [editConteudo, setEditConteudo] = useState('')
  const [savingTemplate, setSavingTemplate] = useState(false)

  // Copiado
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [enviosResult, tplData, clientesRecords] = await Promise.all([
        lgpdTermoService.listEnvios(),
        lgpdTermoService.getTemplateVigente(),
        pb.collection('customers').getList<ClienteOption>(1, 200, {
          fields: 'id,nome_fantasia,nome_razao,documento',
          sort: 'nome_fantasia,nome_razao',
        }),
      ])

      setEnvios(enviosResult.items)
      setTemplate(tplData)
      setClientes(clientesRecords.items)

      if (tplData) {
        setEditTitulo(tplData.titulo)
        setEditVersao(tplData.versao)
        setEditConteudo(tplData.conteudo)
      }
    } catch (err) {
      console.error('Erro ao carregar dados dos termos LGPD:', err)
      toast({
        variant: 'destructive',
        title: 'Erro de carregamento',
        description: 'Não foi possível carregar os termos de responsabilidade.',
      })
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    loadData()
  }, [loadData])

  // Contadores
  const stats = useMemo(() => {
    let enviados = 0
    let visualizados = 0
    let aceitos = 0
    let recusados = 0

    envios.forEach((e) => {
      if (e.status === 'enviado') enviados++
      else if (e.status === 'visualizado') visualizados++
      else if (e.status === 'aceito') aceitos++
      else if (e.status === 'recusado') recusados++
    })

    return {
      total: envios.length,
      enviados,
      visualizados,
      aceitos,
      recusados,
    }
  }, [envios])

  // Filtros aplicados
  const filteredEnvios = useMemo(() => {
    return envios.filter((e) => {
      if (filterStatus !== 'todos' && e.status !== filterStatus) return false
      if (filterCliente !== 'todos' && e.cliente !== filterCliente) return false

      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase()
        const matchNome = e.nome_pessoa?.toLowerCase().includes(term)
        const matchEmail = e.email_pessoa?.toLowerCase().includes(term)
        const matchCli = (e.cliente_nome || '').toLowerCase().includes(term)
        if (!matchNome && !matchEmail && !matchCli) return false
      }

      return true
    })
  }, [envios, filterStatus, filterCliente, searchTerm])

  const handleOpenNewModal = () => {
    setPessoaNome('')
    setPessoaEmail('')
    setPessoaTelefone('')
    setPessoaCargo('')
    setClienteId('')
    setObservacoes('')
    setEnviarEmailDireto(true)
    setNewModalOpen(true)
  }

  const handleCreateEnvio = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!pessoaNome.trim()) {
      toast({
        variant: 'destructive',
        title: 'Nome obrigatório',
        description: 'Informe o nome completo do funcionário/terceiro.',
      })
      return
    }
    if (!pessoaEmail.trim()) {
      toast({
        variant: 'destructive',
        title: 'E-mail obrigatório',
        description: 'Informe o e-mail que receberá o código e o termo.',
      })
      return
    }
    if (!clienteId) {
      toast({
        variant: 'destructive',
        title: 'Cliente obrigatório',
        description: 'Selecione o cliente onde essa pessoa atua/trabalha.',
      })
      return
    }

    const clienteSelecionado = clientes.find((c) => c.id === clienteId)
    const clienteNome = clienteSelecionado
      ? clienteSelecionado.nome_fantasia || clienteSelecionado.nome_razao || 'Cliente'
      : undefined

    setSubmitting(true)
    try {
      const result = await lgpdTermoService.criarOuEnviarTermo({
        nome_pessoa: pessoaNome.trim(),
        email_pessoa: pessoaEmail.trim(),
        telefone_pessoa: pessoaTelefone.trim() || undefined,
        cargo_funcao: pessoaCargo.trim() || undefined,
        cliente_id: clienteId,
        cliente_nome: clienteNome,
        observacoes: observacoes.trim() || undefined,
        enviar_email: enviarEmailDireto,
      })

      setNewModalOpen(false)
      await loadData()

      toast({
        title: 'Termo Registrado com Sucesso!',
        description: result.data.email_enviado
          ? `Link e e-mail enviados para ${pessoaEmail.trim()}.`
          : 'Termo registrado. Você pode compartilhar o link via WhatsApp ou e-mail.',
      })

      // Encontrar registro recém-criado para abrir detalhes
      const rec = await pb
        .collection('lgpd_termo_envios')
        .getOne<LgpdTermoEnvio>(result.data.id)
        .catch(() => null)

      if (rec) {
        setDetailEnvio(rec)
        setDetailModalOpen(true)
      }
    } catch (err: unknown) {
      console.error('Erro ao criar envio do termo:', err)
      const msg = err instanceof Error ? err.message : 'Falha ao registrar envio.'
      toast({
        variant: 'destructive',
        title: 'Erro ao registrar envio',
        description: msg,
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleReenviarEmail = async (envio: LgpdTermoEnvio) => {
    try {
      const res = await lgpdTermoService.reenviarEmail(envio.id)
      toast({
        title: 'E-mail reenviado!',
        description: res.message,
      })
      loadData()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Não foi possível reenviar o e-mail.'
      toast({
        variant: 'destructive',
        title: 'Falha no reenvio',
        description: msg,
      })
    }
  }

  const handleCopyLink = async (link: string, id: string) => {
    try {
      await navigator.clipboard.writeText(link)
      setCopiedId(id)
      toast({
        title: 'Link copiado!',
        description: 'Link do termo copiado para a área de transferência.',
      })
      setTimeout(() => setCopiedId(null), 2500)
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao copiar',
        description: 'Copie manualmente o link.',
      })
    }
  }

  const handleOpenWhatsApp = (envio: LgpdTermoEnvio) => {
    const waUrl = lgpdTermoService.buildWhatsAppLink({
      nome_pessoa: envio.nome_pessoa,
      telefone_pessoa: envio.telefone_pessoa,
      cliente_nome: envio.cliente_nome,
      token: envio.token,
    })
    window.open(waUrl, '_blank', 'noopener,noreferrer')
  }

  const handleSaveTemplate = async () => {
    if (!editTitulo.trim() || !editConteudo.trim()) {
      toast({
        variant: 'destructive',
        title: 'Campos obrigatórios',
        description: 'Título e conteúdo são obrigatórios.',
      })
      return
    }

    setSavingTemplate(true)
    try {
      const updated = await lgpdTermoService.salvarTemplate({
        titulo: editTitulo.trim(),
        versao: editVersao.trim() || '1.0',
        conteudo: editConteudo.trim(),
      })
      setTemplate(updated)
      setEditTemplateOpen(false)
      toast({
        title: 'Modelo Atualizado!',
        description: `Versão ${updated.versao} definida como modelo vigente.`,
      })
    } catch (err: unknown) {
      console.error('Erro ao salvar template:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar',
        description: 'Não foi possível salvar o modelo do termo.',
      })
    } finally {
      setSavingTemplate(false)
    }
  }

  const formatDateTime = (iso?: string) => {
    if (!iso) return ''
    try {
      const d = new Date(iso)
      if (isNaN(d.getTime())) return iso
      return d.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    } catch {
      return iso
    }
  }

  const getPublicLink = (token: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    return `${origin}/termo-lgpd/${token}`
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'enviado':
        return (
          <Badge className="bg-blue-100 text-blue-800 border-blue-200 gap-1">
            <Send className="w-3 h-3" /> Enviado
          </Badge>
        )
      case 'visualizado':
        return (
          <Badge className="bg-amber-100 text-amber-900 border-amber-300 gap-1">
            <Eye className="w-3 h-3" /> Visualizado
          </Badge>
        )
      case 'aceito':
        return (
          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 gap-1">
            <CheckCircle2 className="w-3 h-3" /> Aceito
          </Badge>
        )
      case 'recusado':
        return (
          <Badge className="bg-red-100 text-red-800 border-red-300 gap-1">
            <XCircle className="w-3 h-3" /> Recusado
          </Badge>
        )
      default:
        return <Badge variant="outline">{status}</Badge>
    }
  }

  return (
    <div className="space-y-4">
      {/* Header da Seção */}
      <Card className="border-slate-200 bg-gradient-to-r from-blue-50/70 via-white to-slate-50 shadow-xs">
        <CardHeader className="p-4 sm:p-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-5 h-5 text-blue-700" />
                <CardTitle className="text-lg font-bold text-slate-900">
                  Termo de Responsabilidade e Confidencialidade LGPD
                </CardTitle>
                <Badge className="bg-blue-100 text-blue-800 border-blue-200 text-xs">
                  Terceiros &amp; Funcionários de Clientes
                </Badge>
              </div>
              <CardDescription className="text-xs sm:text-sm text-slate-600 max-w-3xl">
                Prevenção contra eventuais vazamentos e uso indevido de imagens e dados pessoais de
                moradores/usuários no âmbito das ordens de serviço. Cada funcionário de cliente
                recebe um link único com validação por código no e-mail (mesmo modelo das propostas
                comerciais), registrando ciência com data, hora, IP e versão do termo.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEditTemplateOpen(true)}
                className="text-xs gap-1.5 border-slate-300"
              >
                <Edit3 className="w-3.5 h-3.5 text-slate-600" />
                Revisar Texto do Termo (v{template?.versao || '1.0'})
              </Button>

              <Button
                type="button"
                size="sm"
                onClick={handleOpenNewModal}
                className="bg-blue-700 hover:bg-blue-800 text-white text-xs gap-1.5 shadow-xs font-semibold"
              >
                <Plus className="w-4 h-4" />
                Novo Envio de Termo
              </Button>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* Cards de Métricas */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card className="p-3.5 bg-white border-slate-200">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            Total de Envios
          </span>
          <span className="text-2xl font-black text-slate-900 mt-1 block">{stats.total}</span>
        </Card>

        <Card className="p-3.5 bg-blue-50/50 border-blue-200">
          <span className="text-[11px] font-semibold text-blue-700 uppercase tracking-wider block">
            Aguardando Acesso
          </span>
          <span className="text-2xl font-black text-blue-900 mt-1 block">{stats.enviados}</span>
        </Card>

        <Card className="p-3.5 bg-amber-50/50 border-amber-200">
          <span className="text-[11px] font-semibold text-amber-800 uppercase tracking-wider block">
            Visualizados (Pendente)
          </span>
          <span className="text-2xl font-black text-amber-950 mt-1 block">
            {stats.visualizados}
          </span>
        </Card>

        <Card className="p-3.5 bg-emerald-50/50 border-emerald-200">
          <span className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wider block">
            Aceitos (Ciência Confirmada)
          </span>
          <span className="text-2xl font-black text-emerald-950 mt-1 block">{stats.aceitos}</span>
        </Card>

        <Card className="p-3.5 bg-red-50/50 border-red-200">
          <span className="text-[11px] font-semibold text-red-700 uppercase tracking-wider block">
            Recusados
          </span>
          <span className="text-2xl font-black text-red-950 mt-1 block">{stats.recusados}</span>
        </Card>
      </div>

      {/* Tabela de Envios e Histórico */}
      <Card className="border-slate-200 bg-white shadow-xs">
        <CardHeader className="p-4 border-b">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-blue-700" />
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Rastreio e Auditoria dos Termos de Terceiros
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Histórico de envios, visualizações e aceites com carimbo de data, hora e e-mail
                  validado.
                </CardDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-44 sm:w-56">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-3 text-slate-400" />
                <Input
                  type="text"
                  placeholder="Buscar nome, e-mail, cliente..."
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
                  <SelectItem value="enviado">Enviado</SelectItem>
                  <SelectItem value="visualizado">Visualizado</SelectItem>
                  <SelectItem value="aceito">Aceito</SelectItem>
                  <SelectItem value="recusado">Recusado</SelectItem>
                </SelectContent>
              </Select>

              <Select value={filterCliente} onValueChange={setFilterCliente}>
                <SelectTrigger className="w-40 h-9 text-xs">
                  <SelectValue placeholder="Cliente" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos Clientes</SelectItem>
                  {clientes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome_fantasia || c.nome_razao}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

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
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50/70">
                <TableRow>
                  <TableHead className="text-xs font-bold">Pessoa (Terceiro)</TableHead>
                  <TableHead className="text-xs font-bold">Cliente Vinculado</TableHead>
                  <TableHead className="text-xs font-bold">Status</TableHead>
                  <TableHead className="text-xs font-bold">Envio</TableHead>
                  <TableHead className="text-xs font-bold">Visualização</TableHead>
                  <TableHead className="text-xs font-bold">Aceite / Ciência</TableHead>
                  <TableHead className="text-xs font-bold">Versão</TableHead>
                  <TableHead className="text-xs font-bold text-right pr-4">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8 text-xs text-slate-500">
                      <RefreshCw className="w-5 h-5 mx-auto animate-spin mb-2 text-blue-600" />
                      Carregando termos...
                    </TableCell>
                  </TableRow>
                ) : filteredEnvios.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-10 text-xs text-slate-500">
                      Nenhum termo de responsabilidade encontrado para os filtros selecionados.
                      <div className="mt-3">
                        <Button
                          type="button"
                          size="sm"
                          onClick={handleOpenNewModal}
                          className="text-xs bg-blue-700 hover:bg-blue-800 text-white gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" /> Enviar Primeiro Termo
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredEnvios.map((item) => {
                    const clientName = item.cliente_nome || 'Cliente não identificado'
                    const publicLink = getPublicLink(item.token)

                    return (
                      <TableRow key={item.id} className="hover:bg-slate-50/60">
                        <TableCell className="py-3">
                          <div className="font-semibold text-xs text-slate-900 flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            {item.nome_pessoa}
                          </div>
                          <div className="text-[11px] text-slate-500 pl-5">{item.email_pessoa}</div>
                          {item.cargo_funcao && (
                            <div className="text-[10px] text-slate-400 pl-5">
                              {item.cargo_funcao}
                            </div>
                          )}
                        </TableCell>

                        <TableCell className="py-3">
                          <div className="text-xs font-medium text-slate-800 flex items-center gap-1">
                            <Building2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                            <span className="truncate max-w-[200px]" title={clientName}>
                              {clientName}
                            </span>
                          </div>
                        </TableCell>

                        <TableCell className="py-3">{getStatusBadge(item.status)}</TableCell>

                        <TableCell className="py-3 text-xs text-slate-600">
                          {formatDateTime(item.data_envio)}
                        </TableCell>

                        <TableCell className="py-3 text-xs">
                          {item.data_visualizacao ? (
                            <span className="text-amber-800 font-medium">
                              {formatDateTime(item.data_visualizacao)}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">Não aberto</span>
                          )}
                        </TableCell>

                        <TableCell className="py-3 text-xs">
                          {item.data_aceite ? (
                            <div className="text-emerald-800 font-semibold flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              {formatDateTime(item.data_aceite)}
                            </div>
                          ) : item.status === 'recusado' ? (
                            <span className="text-red-700 font-medium text-xs">Recusado</span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">Pendente</span>
                          )}
                        </TableCell>

                        <TableCell className="py-3 text-xs text-slate-500">
                          v{item.versao_termo}
                        </TableCell>

                        <TableCell className="py-3 text-right pr-4">
                          <div className="flex items-center justify-end gap-1">
                            {/* WhatsApp wa.me */}
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleOpenWhatsApp(item)}
                              title="Abrir no WhatsApp com mensagem pronta e link"
                              className="h-8 px-2 text-emerald-700 border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span className="sr-only sm:not-sr-only sm:ml-1 text-[11px]">
                                WhatsApp
                              </span>
                            </Button>

                            {/* Copiar Link */}
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleCopyLink(publicLink, item.id)}
                              title="Copiar Link do Termo"
                              className="h-8 px-2 text-slate-700 border-slate-300 hover:bg-slate-100"
                            >
                              {copiedId === item.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span className="sr-only sm:not-sr-only sm:ml-1 text-[11px]">
                                {copiedId === item.id ? 'Copiado' : 'Link'}
                              </span>
                            </Button>

                            {/* Ver detalhes */}
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setDetailEnvio(item)
                                setDetailModalOpen(true)
                              }}
                              title="Ver Detalhes do Envio e Auditoria"
                              className="h-8 px-2 text-blue-700 hover:bg-blue-50"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Modal: Novo Envio */}
      <Dialog open={newModalOpen} onOpenChange={setNewModalOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-blue-700" />
              Novo Envio de Termo de Responsabilidade LGPD
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Vincule a pessoa ao cliente correspondente. Um link exclusivo com validação OTP será
              gerado.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateEnvio} className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Cliente Vinculado (Onde a pessoa atua) *
                </Label>
                <Select value={clienteId} onValueChange={setClienteId}>
                  <SelectTrigger className="text-xs">
                    <SelectValue placeholder="Selecione o cliente..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {clientes.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="text-xs">
                        {c.nome_fantasia || c.nome_razao} {c.documento ? `(${c.documento})` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-slate-500">
                  O nome do cliente aparecerá no preâmbulo do termo assinado.
                </p>
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Nome Completo da Pessoa *
                </Label>
                <Input
                  type="text"
                  placeholder="Ex: Carlos Eduardo de Oliveira"
                  value={pessoaNome}
                  onChange={(e) => setPessoaNome(e.target.value)}
                  className="text-xs"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  E-mail da Pessoa (Receberá código) *
                </Label>
                <Input
                  type="email"
                  placeholder="carlos@empresa.com.br"
                  value={pessoaEmail}
                  onChange={(e) => setPessoaEmail(e.target.value)}
                  className="text-xs"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  WhatsApp / Celular (opcional)
                </Label>
                <Input
                  type="tel"
                  placeholder="(11) 98765-4321"
                  value={pessoaTelefone}
                  onChange={(e) => setPessoaTelefone(e.target.value)}
                  className="text-xs"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Cargo / Função</Label>
                <Input
                  type="text"
                  placeholder="Ex: Síndico, Zelador, Vigilante, Gerente Predial..."
                  value={pessoaCargo}
                  onChange={(e) => setPessoaCargo(e.target.value)}
                  className="text-xs"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Observações Internas (opcional)
                </Label>
                <Textarea
                  rows={2}
                  placeholder="Ex: Acesso concedido para visualização de relatórios e fotos de OS..."
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  className="text-xs"
                />
              </div>
            </div>

            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-900 space-y-2">
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={enviarEmailDireto}
                  onChange={(e) => setEnviarEmailDireto(e.target.checked)}
                  className="rounded text-blue-700 focus:ring-blue-600"
                />
                Disparar e-mail automaticamente agora via SMTP Google Workspace
              </label>
              <p className="text-[11px] text-blue-800 leading-relaxed">
                Mesmo desmarcado, você poderá compartilhar o link via WhatsApp (wa.me) ou copiar o
                link direto a qualquer momento.
              </p>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setNewModalOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={submitting}
                className="bg-blue-700 hover:bg-blue-800 text-white text-xs gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                {submitting ? 'Gerando Termo...' : 'Gerar e Enviar Termo'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal: Detalhes do Envio e Opções de Compartilhamento */}
      {detailEnvio && (
        <Dialog open={detailModalOpen} onOpenChange={setDetailModalOpen}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-lg font-bold text-slate-900 flex items-center justify-between">
                <span>Rastreio do Termo: {detailEnvio.nome_pessoa}</span>
                {getStatusBadge(detailEnvio.status)}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Auditoria de envio, visualização e aceite formal do termo de responsabilidade.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2 text-xs">
              {/* Informações Principais */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
                <div>
                  <span className="text-slate-500 block text-[11px]">Cliente</span>
                  <strong className="text-slate-900 text-xs">{detailEnvio.cliente_nome}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">E-mail</span>
                  <strong className="text-slate-900 text-xs">{detailEnvio.email_pessoa}</strong>
                </div>
                {detailEnvio.cargo_funcao && (
                  <div>
                    <span className="text-slate-500 block text-[11px]">Cargo / Função</span>
                    <strong className="text-slate-900 text-xs">{detailEnvio.cargo_funcao}</strong>
                  </div>
                )}
                {detailEnvio.telefone_pessoa && (
                  <div>
                    <span className="text-slate-500 block text-[11px]">Telefone</span>
                    <strong className="text-slate-900 text-xs">
                      {detailEnvio.telefone_pessoa}
                    </strong>
                  </div>
                )}
                <div>
                  <span className="text-slate-500 block text-[11px]">Versão do Termo</span>
                  <strong className="text-slate-900 text-xs">v{detailEnvio.versao_termo}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Data de Envio</span>
                  <strong className="text-slate-900 text-xs">
                    {formatDateTime(detailEnvio.data_envio)}
                  </strong>
                </div>
              </div>

              {/* Rastreio Temporal */}
              <div className="space-y-2 border-t pt-3">
                <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-blue-700" />
                  Linha do Tempo de Ciência
                </h4>

                <div className="space-y-2">
                  <div className="flex items-center justify-between p-2 rounded bg-blue-50/60 border border-blue-100">
                    <span className="text-slate-700">1. Termo gerado e enviado</span>
                    <span className="font-semibold text-blue-900">
                      {formatDateTime(detailEnvio.data_envio)}
                    </span>
                  </div>

                  <div
                    className={`flex items-center justify-between p-2 rounded border ${detailEnvio.data_visualizacao ? 'bg-amber-50/60 border-amber-200' : 'bg-slate-50 border-slate-200 text-slate-400'}`}
                  >
                    <span>2. Primeira visualização no link público</span>
                    <span className="font-semibold">
                      {detailEnvio.data_visualizacao
                        ? formatDateTime(detailEnvio.data_visualizacao)
                        : 'Ainda não visualizado'}
                    </span>
                  </div>

                  <div
                    className={`flex items-center justify-between p-2 rounded border ${detailEnvio.data_aceite ? 'bg-emerald-50/70 border-emerald-200' : 'bg-slate-50 border-slate-200 text-slate-400'}`}
                  >
                    <span>3. Aceite formal com validação OTP no e-mail</span>
                    <span className="font-semibold">
                      {detailEnvio.data_aceite
                        ? formatDateTime(detailEnvio.data_aceite)
                        : detailEnvio.status === 'recusado'
                          ? 'Recusado pelo destinatário'
                          : 'Aguardando validação'}
                    </span>
                  </div>
                </div>

                {detailEnvio.data_aceite && (
                  <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-200 text-emerald-950 space-y-1">
                    <div className="flex items-center gap-1.5 font-bold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                      Termo Aceito e Válido para Fins Jurídicos
                    </div>
                    {detailEnvio.ip_aceite && (
                      <p className="text-[11px] text-emerald-900">
                        IP do Aceite: <span className="font-mono">{detailEnvio.ip_aceite}</span>
                      </p>
                    )}
                    {detailEnvio.user_agent_aceite && (
                      <p className="text-[10px] text-emerald-800 break-all">
                        Dispositivo: {detailEnvio.user_agent_aceite}
                      </p>
                    )}
                  </div>
                )}

                {detailEnvio.motivo_recusa && (
                  <div className="p-3 bg-red-50 rounded-lg border border-red-200 text-red-950 space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-red-800">
                      <AlertCircle className="w-4 h-4 text-red-700" />
                      Motivo da Recusa Informado:
                    </div>
                    <p className="text-xs text-red-900 italic">{detailEnvio.motivo_recusa}</p>
                  </div>
                )}
              </div>

              {/* Ações de Compartilhamento e Reenvio */}
              <div className="border-t pt-3 space-y-2">
                <h4 className="font-bold text-slate-900">Compartilhar Link com a Pessoa</h4>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    readOnly
                    value={getPublicLink(detailEnvio.token)}
                    className="text-xs font-mono bg-slate-50"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleCopyLink(getPublicLink(detailEnvio.token), detailEnvio.id)}
                    className="text-xs shrink-0 gap-1"
                  >
                    {copiedId === detailEnvio.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    Copiar Link
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleOpenWhatsApp(detailEnvio)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs gap-1.5"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Abrir no WhatsApp (wa.me)
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleReenviarEmail(detailEnvio)}
                    className="text-xs gap-1.5 text-blue-700 border-blue-300 hover:bg-blue-50"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Reenviar por E-mail
                  </Button>

                  <a
                    href={getPublicLink(detailEnvio.token)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Button type="button" variant="ghost" size="sm" className="text-xs gap-1">
                      <ExternalLink className="w-3.5 h-3.5" />
                      Visualizar Página Pública
                    </Button>
                  </a>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDetailModalOpen(false)}
                className="text-xs"
              >
                Fechar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Modal: Editar Texto do Termo (Configurável pelo Usuário) */}
      <Dialog open={editTemplateOpen} onOpenChange={setEditTemplateOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Edit3 className="w-5 h-5 text-blue-700" />
              Editar Texto do Termo de Responsabilidade LGPD
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              O texto será apresentado aos funcionários de clientes e terceiros. Termos já assinados
              mantêm a versão histórica arquivada para auditoria.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Título do Termo *</Label>
                <Input
                  type="text"
                  value={editTitulo}
                  onChange={(e) => setEditTitulo(e.target.value)}
                  className="text-xs font-medium"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Versão *</Label>
                <Input
                  type="text"
                  placeholder="1.0"
                  value={editVersao}
                  onChange={(e) => setEditVersao(e.target.value)}
                  className="text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Texto Completo do Termo *
              </Label>
              <Textarea
                rows={16}
                value={editConteudo}
                onChange={(e) => setEditConteudo(e.target.value)}
                className="text-xs font-mono leading-relaxed"
              />
              <p className="text-[11px] text-slate-500">
                O preâmbulo com nome do terceiro, cliente e empresa é montado automaticamente antes
                deste texto.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditTemplateOpen(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={savingTemplate}
              onClick={handleSaveTemplate}
              className="bg-blue-700 hover:bg-blue-800 text-white text-xs gap-1.5"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              {savingTemplate ? 'Salvando...' : 'Salvar e Atualizar Versão'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
