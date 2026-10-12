import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from '@/components/ui/card'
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
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  ShieldCheck,
  CheckCircle2,
  Clock,
  Search,
  FileText,
  Lock,
  ArrowLeft,
  Calendar,
  AlertTriangle,
  Loader2,
  HelpCircle,
  ExternalLink,
} from 'lucide-react'
import { rdLogoUrl } from '@/assets/logo'
import {
  LgpdTitularTipo,
  LgpdCategoriaPedido,
  LgpdRequestModel,
  PrivacyPolicyModel,
} from '@/types/erp'
import {
  createLgpdRequest,
  getLgpdRequestByProtocolo,
  getActivePrivacyPolicy,
  getLgpdDeadlineStatus,
} from '@/services/lgpdService'
import { PrivacyPolicyViewerDialog } from '@/components/privacy/PrivacyPolicyViewerDialog'

export const PublicLgpdChannelPage: React.FC = () => {
  // Estado do formulário de abertura de solicitação
  const [nomeTitular, setNomeTitular] = useState('')
  const [tipoTitular, setTipoTitular] = useState<LgpdTitularTipo>('cliente')
  const [contato, setContato] = useState('')
  const [categoriaPedido, setCategoriaPedido] = useState<LgpdCategoriaPedido>('acesso_dados')
  const [descricao, setDescricao] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [createdRequest, setCreatedRequest] = useState<LgpdRequestModel | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  // Estado da aba de consulta por protocolo
  const [searchProtocolo, setSearchProtocolo] = useState('')
  const [searching, setSearching] = useState(false)
  const [searchedRequest, setSearchedRequest] = useState<LgpdRequestModel | null>(null)
  const [searchNotFound, setSearchNotFound] = useState(false)

  // Estado da Política de Privacidade
  const [activePolicy, setActivePolicy] = useState<PrivacyPolicyModel | null>(null)
  const [viewingPolicy, setViewingPolicy] = useState(false)

  useEffect(() => {
    getActivePrivacyPolicy().then((p) => {
      if (p) setActivePolicy(p)
    })
  }, [])

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)

    if (!nomeTitular.trim() || !contato.trim() || !descricao.trim()) {
      setErrorMessage('Por favor, preencha todos os campos obrigatórios.')
      return
    }

    setSubmitting(true)
    try {
      const res = await createLgpdRequest({
        nome_titular: nomeTitular,
        tipo_titular: tipoTitular,
        contato,
        categoria_pedido: categoriaPedido,
        descricao,
      })
      setCreatedRequest(res)
      setNomeTitular('')
      setContato('')
      setDescricao('')
    } catch (err: unknown) {
      console.error('Erro ao registrar solicitação LGPD:', err)
      setErrorMessage(
        'Ocorreu um erro ao enviar sua solicitação. Por favor, verifique sua conexão ou tente mais tarde.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleSearchProtocolo = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!searchProtocolo.trim()) return

    setSearching(true)
    setSearchNotFound(false)
    setSearchedRequest(null)

    try {
      const res = await getLgpdRequestByProtocolo(searchProtocolo.trim())
      if (res) {
        setSearchedRequest(res)
      } else {
        setSearchNotFound(true)
      }
    } catch {
      setSearchNotFound(true)
    } finally {
      setSearching(false)
    }
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'aberta':
        return (
          <Badge className="bg-blue-100 text-blue-800 border-blue-200">Recebida / Aberta</Badge>
        )
      case 'em_analise':
        return (
          <Badge className="bg-amber-100 text-amber-900 border-amber-300">Em Análise Técnica</Badge>
        )
      case 'atendida':
        return (
          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300">
            Solicitação Atendida
          </Badge>
        )
      case 'recusada':
        return (
          <Badge className="bg-red-100 text-red-800 border-red-300">
            Solicitação Não Aprovada / Recusada
          </Badge>
        )
      default:
        return <Badge variant="outline">{status}</Badge>
    }
  }

  const getCategoriaLabel = (cat: string) => {
    switch (cat) {
      case 'acesso_dados':
        return 'Confirmação e Acesso aos Dados'
      case 'correcao':
        return 'Correção de Dados Incompletos ou Inexatos'
      case 'exclusao':
        return 'Anonimização, Bloqueio ou Exclusão'
      case 'portabilidade':
        return 'Portabilidade dos Dados'
      case 'revogacao_consentimento':
        return 'Revogação do Consentimento'
      case 'outra':
        return 'Outras Solicitações ou Dúvidas LGPD'
      default:
        return cat
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      {/* Barra superior de identificação */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link
            to="/login"
            className="flex items-center gap-2.5 text-slate-800 hover:text-blue-700 transition-colors"
          >
            <div className="h-8 w-8 rounded-lg bg-white p-0.5 flex items-center justify-center border border-slate-200 shadow-2xs overflow-hidden">
              <img src={rdLogoUrl} alt="Logo RD" className="max-h-full max-w-full object-contain" />
            </div>
            <div>
              <span className="font-bold text-sm block leading-tight text-slate-900">
                RD Engenharia &amp; Segurança
              </span>
              <span className="text-[10px] text-slate-500 font-medium">
                Canal Oficial do Titular de Dados (LGPD)
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            {activePolicy && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setViewingPolicy(true)}
                className="text-xs text-slate-700 border-slate-300 h-8 gap-1.5"
              >
                <FileText className="w-3.5 h-3.5 text-blue-600" />
                Política de Privacidade
              </Button>
            )}
            <Link to="/login">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-xs text-slate-600 h-8 gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Voltar ao Login
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Conteúdo principal */}
      <main className="max-w-4xl w-full mx-auto px-4 py-8 flex-1">
        {/* Banner Institucional LGPD */}
        <div className="mb-6 bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white rounded-2xl p-6 shadow-md border border-slate-800">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-300 text-xs font-semibold border border-blue-400/30">
                <ShieldCheck className="w-3.5 h-3.5" />
                Lei Geral de Proteção de Dados (Lei nº 13.709/2018)
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                Canal de Atendimento ao Titular de Dados
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
                Este canal foi criado para que clientes, colaboradores, parceiros e fornecedores
                possam exercer seus direitos de privacidade com total segurança, transparência e sem
                burocracia.
              </p>
            </div>
            <div className="bg-white/10 backdrop-blur-xs rounded-xl p-3 border border-white/10 shrink-0 text-center text-xs">
              <Clock className="w-5 h-5 mx-auto text-amber-400 mb-1" />
              <span className="font-bold block text-white">Prazo Legal LGPD</span>
              <span className="text-[11px] text-slate-300">Resposta em até 15 dias</span>
            </div>
          </div>
        </div>

        {/* Abas: Registrar Nova Solicitação ou Consultar Protocolo */}
        <Tabs defaultValue="nova" className="space-y-6">
          <TabsList className="grid w-full grid-cols-2 bg-slate-200/80 p-1 rounded-xl">
            <TabsTrigger value="nova" className="text-xs sm:text-sm font-semibold py-2">
              <FileText className="w-4 h-4 mr-2 text-blue-600" />
              Nova Solicitação
            </TabsTrigger>
            <TabsTrigger value="consultar" className="text-xs sm:text-sm font-semibold py-2">
              <Search className="w-4 h-4 mr-2 text-blue-600" />
              Acompanhar por Protocolo
            </TabsTrigger>
          </TabsList>

          {/* ABA 1: FORMULÁRIO PÚBLICO DE NOVA SOLICITAÇÃO */}
          <TabsContent value="nova">
            {createdRequest ? (
              <Card className="border-emerald-200 bg-emerald-50/40 shadow-sm animate-in fade-in-50">
                <CardHeader className="text-center pb-3">
                  <div className="mx-auto w-12 h-12 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600 mb-2">
                    <CheckCircle2 className="w-7 h-7" />
                  </div>
                  <CardTitle className="text-xl font-bold text-emerald-950">
                    Solicitação Registrada com Sucesso!
                  </CardTitle>
                  <CardDescription className="text-emerald-800 text-xs sm:text-sm">
                    Guarde o número do seu protocolo para acompanhar o andamento do pedido.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 max-w-lg mx-auto">
                  <div className="p-4 bg-white rounded-xl border border-emerald-200 text-center shadow-xs">
                    <span className="text-xs text-slate-500 font-medium uppercase tracking-wider block">
                      Número do Protocolo
                    </span>
                    <span className="font-mono text-2xl font-black text-slate-900 tracking-wide select-all block mt-1">
                      {createdRequest.protocolo}
                    </span>
                    <span className="inline-block mt-2 text-xs bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full font-medium">
                      Prazo legal estimado: até{' '}
                      {new Date(createdRequest.prazo_legal).toLocaleDateString('pt-BR')}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 space-y-2 bg-white/80 p-4 rounded-xl border border-emerald-100">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Titular:</span>
                      <strong className="text-slate-800">{createdRequest.nome_titular}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Contato:</span>
                      <strong className="text-slate-800">{createdRequest.contato}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Categoria:</span>
                      <strong className="text-slate-800">
                        {getCategoriaLabel(createdRequest.categoria_pedido)}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Data de Abertura:</span>
                      <strong className="text-slate-800">
                        {new Date(createdRequest.data_abertura).toLocaleString('pt-BR')}
                      </strong>
                    </div>
                  </div>

                  <p className="text-xs text-slate-500 text-center leading-relaxed">
                    Nossa equipe de Proteção de Dados (DPO) já recebeu sua manifestação e entrará em
                    contato pelo número ou e-mail informado dentro do prazo legal.
                  </p>

                  <div className="pt-2 flex flex-col sm:flex-row gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setCreatedRequest(null)}
                      className="flex-1 text-xs"
                    >
                      Registrar Outro Pedido
                    </Button>
                    <Link to="/login" className="flex-1">
                      <Button
                        type="button"
                        className="w-full text-xs bg-slate-900 hover:bg-slate-800 text-white"
                      >
                        Concluir e Voltar
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <Card className="border-slate-200 shadow-sm bg-white">
                <CardHeader className="pb-4">
                  <CardTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <Lock className="w-5 h-5 text-blue-600" />
                    Formulário de Solicitação do Titular
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Preencha os dados abaixo com precisão. Não é necessário possuir login no
                    sistema.
                  </CardDescription>
                </CardHeader>

                <form onSubmit={handleSubmitRequest}>
                  <CardContent className="space-y-4">
                    {errorMessage && (
                      <Alert variant="destructive" className="py-2.5">
                        <AlertTriangle className="h-4 w-4" />
                        <AlertDescription className="text-xs">{errorMessage}</AlertDescription>
                      </Alert>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Nome Completo */}
                      <div className="space-y-1.5">
                        <Label htmlFor="nome" className="text-xs font-semibold text-slate-700">
                          Nome Completo do Titular *
                        </Label>
                        <Input
                          id="nome"
                          type="text"
                          placeholder="Ex: João da Silva Santos"
                          value={nomeTitular}
                          onChange={(e) => setNomeTitular(e.target.value)}
                          required
                          className="h-10 text-xs sm:text-sm"
                        />
                      </div>

                      {/* Tipo de Vínculo */}
                      <div className="space-y-1.5">
                        <Label htmlFor="tipo" className="text-xs font-semibold text-slate-700">
                          Relação com a RD Engenharia *
                        </Label>
                        <Select
                          value={tipoTitular}
                          onValueChange={(v) => setTipoTitular(v as LgpdTitularTipo)}
                        >
                          <SelectTrigger id="tipo" className="h-10 text-xs sm:text-sm">
                            <SelectValue placeholder="Selecione..." />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="cliente">Cliente / Contratante</SelectItem>
                            <SelectItem value="funcionario">
                              Colaborador / Técnico / Ex-funcionário
                            </SelectItem>
                            <SelectItem value="fornecedor">
                              Fornecedor / Prestador de Serviço
                            </SelectItem>
                            <SelectItem value="outro">Outro interessado</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Contato (E-mail ou Telefone/WhatsApp) */}
                      <div className="space-y-1.5">
                        <Label htmlFor="contato" className="text-xs font-semibold text-slate-700">
                          E-mail ou Telefone/WhatsApp de Contato *
                        </Label>
                        <Input
                          id="contato"
                          type="text"
                          placeholder="ex: joao@email.com ou (11) 98765-4321"
                          value={contato}
                          onChange={(e) => setContato(e.target.value)}
                          required
                          className="h-10 text-xs sm:text-sm"
                        />
                        <span className="text-[10px] text-slate-500 block">
                          Será utilizado para enviarmos a resposta formal da sua solicitação.
                        </span>
                      </div>

                      {/* Categoria do Pedido */}
                      <div className="space-y-1.5">
                        <Label htmlFor="categoria" className="text-xs font-semibold text-slate-700">
                          Direito a Ser Exercido (Categoria) *
                        </Label>
                        <Select
                          value={categoriaPedido}
                          onValueChange={(v) => setCategoriaPedido(v as LgpdCategoriaPedido)}
                        >
                          <SelectTrigger id="categoria" className="h-10 text-xs sm:text-sm">
                            <SelectValue placeholder="Selecione o direito..." />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="acesso_dados">
                              Acesso aos Meus Dados Pessoais
                            </SelectItem>
                            <SelectItem value="correcao">
                              Correção de Dados Incompletos ou Inexatos
                            </SelectItem>
                            <SelectItem value="exclusao">
                              Eliminação, Bloqueio ou Anonimização
                            </SelectItem>
                            <SelectItem value="portabilidade">Portabilidade dos Dados</SelectItem>
                            <SelectItem value="revogacao_consentimento">
                              Revogação de Consentimento
                            </SelectItem>
                            <SelectItem value="outra">Outra Dúvida ou Reclamação LGPD</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Descrição Detalhada */}
                    <div className="space-y-1.5">
                      <Label htmlFor="descricao" className="text-xs font-semibold text-slate-700">
                        Descrição do Pedido *
                      </Label>
                      <Textarea
                        id="descricao"
                        rows={5}
                        placeholder="Descreva detalhadamente qual informação você precisa, quais dados necessitam de retificação ou qual medida deseja solicitar..."
                        value={descricao}
                        onChange={(e) => setDescricao(e.target.value)}
                        required
                        className="text-xs sm:text-sm"
                      />
                      <span className="text-[10px] text-slate-500 block">
                        Por motivos de segurança, poderemos solicitar documentos adicionais para
                        comprovar a titularidade dos dados antes da disponibilização.
                      </span>
                    </div>

                    {/* Aviso de Confidencialidade e Encarregado */}
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-start gap-2.5 text-xs text-slate-600">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <div>
                          <strong>Compromisso de Sigilo:</strong> As informações enviadas neste
                          formulário serão utilizadas única e exclusivamente para o processamento e
                          resposta à sua solicitação LGPD, sob a responsabilidade do Encarregado
                          (DPO) da RD Engenharia e Segurança:{' '}
                          <strong>Rogério Delfrate Estevão de Almeida</strong> (
                          <em>rogerio.delfrate@rd-engseg.com</em>).
                        </div>
                      </div>
                    </div>
                  </CardContent>

                  <CardFooter className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t bg-slate-50/50">
                    <span className="text-xs text-slate-500 font-medium">
                      * Todos os campos são de preenchimento obrigatório.
                    </span>

                    <Button
                      type="submit"
                      disabled={submitting}
                      className="w-full sm:w-auto bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs sm:text-sm px-6 h-10 shadow-sm"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Gerando Protocolo...
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4 mr-2" />
                          Enviar Solicitação LGPD
                        </>
                      )}
                    </Button>
                  </CardFooter>
                </form>
              </Card>
            )}
          </TabsContent>

          {/* ABA 2: CONSULTA POR PROTOCOLO */}
          <TabsContent value="consultar">
            <Card className="border-slate-200 shadow-sm bg-white">
              <CardHeader className="pb-4">
                <CardTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Search className="w-5 h-5 text-blue-600" />
                  Consultar Andamento da Solicitação
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Digite o número do protocolo recebido no momento da abertura do chamado.
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <form onSubmit={handleSearchProtocolo} className="flex gap-2">
                  <Input
                    type="text"
                    placeholder="Ex: LGPD-2026-XXXX"
                    value={searchProtocolo}
                    onChange={(e) => setSearchProtocolo(e.target.value.toUpperCase())}
                    className="h-10 text-xs sm:text-sm font-mono uppercase"
                  />
                  <Button
                    type="submit"
                    disabled={searching || !searchProtocolo.trim()}
                    className="bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm h-10 px-5 shrink-0"
                  >
                    {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Consultar'}
                  </Button>
                </form>

                {searchNotFound && (
                  <Alert variant="destructive" className="py-3">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle className="text-xs font-bold">Protocolo Não Encontrado</AlertTitle>
                    <AlertDescription className="text-xs">
                      Não encontramos nenhuma solicitação com o protocolo digitado. Verifique os
                      dígitos e tente novamente.
                    </AlertDescription>
                  </Alert>
                )}

                {searchedRequest && (
                  <div className="mt-4 p-5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-4 animate-in fade-in-50">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-3">
                      <div>
                        <span className="text-xs text-slate-500 font-medium">Protocolo</span>
                        <div className="font-mono text-lg font-bold text-slate-900">
                          {searchedRequest.protocolo}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {getStatusBadge(searchedRequest.status)}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="bg-white p-3 rounded-lg border border-slate-200">
                        <span className="text-slate-500 block mb-0.5">Titular</span>
                        <span className="font-semibold text-slate-800">
                          {searchedRequest.nome_titular}
                        </span>
                      </div>
                      <div className="bg-white p-3 rounded-lg border border-slate-200">
                        <span className="text-slate-500 block mb-0.5">Abertura</span>
                        <span className="font-semibold text-slate-800">
                          {new Date(searchedRequest.data_abertura).toLocaleDateString('pt-BR')}
                        </span>
                      </div>
                      <div className="bg-white p-3 rounded-lg border border-slate-200">
                        <span className="text-slate-500 block mb-0.5">Prazo Legal Limite</span>
                        <span className="font-semibold text-slate-800">
                          {new Date(searchedRequest.prazo_legal).toLocaleDateString('pt-BR')}
                        </span>
                      </div>
                    </div>

                    <div className="bg-white p-3 rounded-lg border border-slate-200 text-xs space-y-1">
                      <span className="text-slate-500 font-medium block">Categoria do Pedido:</span>
                      <p className="font-semibold text-slate-800">
                        {getCategoriaLabel(searchedRequest.categoria_pedido)}
                      </p>
                    </div>

                    {searchedRequest.resposta ? (
                      <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            Resposta Oficial do Encarregado (DPO):
                          </span>
                          {searchedRequest.data_resposta && (
                            <span className="text-[11px] text-emerald-700 font-mono">
                              {new Date(searchedRequest.data_resposta).toLocaleDateString('pt-BR')}
                            </span>
                          )}
                        </div>
                        <p className="text-slate-800 whitespace-pre-wrap leading-relaxed bg-white p-3 rounded-lg border border-emerald-100">
                          {searchedRequest.resposta}
                        </p>
                      </div>
                    ) : (
                      <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs flex items-center gap-2.5 text-blue-900">
                        <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                        <span>
                          Sua solicitação está sob análise da nossa equipe de conformidade. A
                          resposta será disponibilizada aqui e no seu contato dentro do prazo legal.
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>

      {/* Rodapé com DPO info */}
      <footer className="bg-white border-t border-slate-200 py-6 text-center text-xs text-slate-500">
        <div className="max-w-4xl mx-auto px-4 space-y-2">
          <div className="inline-flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 text-slate-700 font-medium">
            <span>RD Engenharia e Segurança</span>
            <span className="hidden sm:inline text-slate-300">•</span>
            <span>
              Encarregado pelo Tratamento de Dados Pessoais (DPO):{' '}
              <strong className="text-slate-900">Rogério Delfrate Estevão de Almeida</strong>
            </span>
            <span className="hidden sm:inline text-slate-300">•</span>
            <a
              href="mailto:rogerio.delfrate@rd-engseg.com"
              className="font-semibold text-blue-700 hover:text-blue-800 underline underline-offset-2"
            >
              rogerio.delfrate@rd-engseg.com
            </a>
          </div>
          <p className="text-[11px] text-slate-400">
            Atendimento em estrita observância à Lei Geral de Proteção de Dados Pessoais (Lei nº
            13.709/2018).
          </p>
        </div>
      </footer>

      {/* Modal de Leitura da Política de Privacidade */}
      {activePolicy && (
        <PrivacyPolicyViewerDialog
          open={viewingPolicy}
          onOpenChange={setViewingPolicy}
          policy={activePolicy}
        />
      )}
    </div>
  )
}
