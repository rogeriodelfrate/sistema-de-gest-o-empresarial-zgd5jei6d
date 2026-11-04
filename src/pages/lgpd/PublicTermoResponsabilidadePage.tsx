// src/pages/lgpd/PublicTermoResponsabilidadePage.tsx
// Página pública de visualização e assinatura digital do Termo de Responsabilidade e Confidencialidade LGPD
// Destinado a funcionários de clientes/terceiros com acesso a imagens de segurança e dados pessoais

import React, { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  Shield,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Mail,
  KeyRound,
  FileText,
  Building2,
  UserCheck,
  Send,
  Loader2,
  XCircle,
  Lock,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { resolveCompanyLogoUrl, handleCompanyLogoError } from '@/lib/companyLogo'
import { lgpdTermoService, PublicTermoData } from '@/services/lgpdTermoService'
import { useToast } from '@/hooks/use-toast'

export default function PublicTermoResponsabilidadePage() {
  const { token } = useParams<{ token: string }>()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [termoData, setTermoData] = useState<PublicTermoData | null>(null)

  // Etapa do fluxo de aceite
  // 'visualizando' -> 'solicitar_codigo' -> 'validar_codigo' -> 'concluido'
  const [etapa, setEtapa] = useState<
    'visualizando' | 'solicitar_codigo' | 'validar_codigo' | 'concluido'
  >('visualizando')

  // Estado da assinatura/código
  const [solicitandoOtp, setSolicitandoOtp] = useState(false)
  const [validandoOtp, setValidandoOtp] = useState(false)
  const [respondendo, setRespondendo] = useState(false)

  const [sessaoToken, setSessaoToken] = useState<string>('')
  const [codigoOtp, setCodigoOtp] = useState<string>('')
  const [codigoValidado, setCodigoValidado] = useState(false)
  const [emailConfirmacao, setEmailConfirmacao] = useState<string>('')
  const [nomeConfirmado, setNomeConfirmado] = useState<string>('')
  const [declarouLido, setDeclarouLido] = useState(false)

  // Recusa
  const [dialogRecusaAberto, setDialogRecusaAberto] = useState(false)
  const [motivoRecusa, setMotivoRecusa] = useState('')
  const [recusando, setRecusando] = useState(false)

  const logoOficial = resolveCompanyLogoUrl(termoData?.empresa?.logo_url)

  useEffect(() => {
    if (!token) {
      setErrorMsg('Link inválido ou token ausente.')
      setLoading(false)
      return
    }

    async function carregarTermo() {
      try {
        setLoading(true)
        const data = await lgpdTermoService.getPublicTermo(token!)
        setTermoData(data)
        setNomeConfirmado(data.nome_pessoa || '')

        if (data.status === 'aceito') {
          setEtapa('concluido')
        }
      } catch (err: unknown) {
        console.error('Erro ao carregar termo:', err)
        const msg = err instanceof Error ? err.message : 'Termo não encontrado ou link expirado.'
        setErrorMsg(msg)
      } finally {
        setLoading(false)
      }
    }

    carregarTermo()
  }, [token])

  const handleSolicitarCodigo = async () => {
    if (!token) return
    try {
      setSolicitandoOtp(true)
      const res = await lgpdTermoService.solicitarCodigoOtp(token, emailConfirmacao || undefined)
      setSessaoToken(res.sessao_token)
      setEtapa('validar_codigo')
      toast({
        title: 'Código enviado por e-mail!',
        description: res.message,
      })
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao solicitar código.'
      toast({
        title: 'Erro ao enviar código',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setSolicitandoOtp(false)
    }
  }

  const handleValidarCodigo = async () => {
    if (!token || !codigoOtp.trim()) return
    try {
      setValidandoOtp(true)
      const res = await lgpdTermoService.validarCodigoOtp(token, codigoOtp.trim(), sessaoToken)
      setCodigoValidado(true)
      toast({
        title: 'Código autenticado com sucesso!',
        description: res.message,
      })
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Código inválido ou expirado.'
      toast({
        title: 'Falha na validação',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setValidandoOtp(false)
    }
  }

  const handleAceitarTermo = async () => {
    if (!token) return
    if (!nomeConfirmado.trim() || nomeConfirmado.trim().length < 3) {
      toast({
        title: 'Nome obrigatório',
        description: 'Por favor, confirme seu nome completo antes de assinar.',
        variant: 'destructive',
      })
      return
    }

    if (!declarouLido) {
      toast({
        title: 'Ciência obrigatória',
        description:
          'Você precisa marcar a caixa confirmando a leitura e concordância com o termo.',
        variant: 'destructive',
      })
      return
    }

    try {
      setRespondendo(true)
      const res = await lgpdTermoService.responderTermo(token, {
        acao: 'aceitar',
        nome_completo: nomeConfirmado.trim(),
        codigo: codigoOtp.trim(),
        sessao_token: sessaoToken,
      })

      setEtapa('concluido')
      if (termoData) {
        setTermoData({
          ...termoData,
          status: 'aceito',
          data_aceite: res.data.data_aceite || new Date().toISOString(),
          nome_pessoa: nomeConfirmado.trim(),
        })
      }

      toast({
        title: 'Termo assinado com sucesso!',
        description: 'Seu aceite legal foi registrado no sistema.',
      })
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao registrar aceite.'
      toast({
        title: 'Erro ao registrar aceite',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setRespondendo(false)
    }
  }

  const handleRecusarTermo = async () => {
    if (!token) return
    try {
      setRecusando(true)
      await lgpdTermoService.responderTermo(token, {
        acao: 'recusar',
        nome_completo: termoData?.nome_pessoa || 'Destinatário',
        motivo_recusa: motivoRecusa.trim() || 'Recusado pelo destinatário.',
      })

      setDialogRecusaAberto(false)
      if (termoData) {
        setTermoData({
          ...termoData,
          status: 'recusado',
          motivo_recusa: motivoRecusa.trim(),
        })
      }

      toast({
        title: 'Manifestação registrada',
        description: 'Sua recusa formal foi comunicada à equipe da RD Engenharia.',
      })
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao registrar recusa.'
      toast({
        title: 'Erro ao registrar recusa',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setRecusando(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <Loader2 className="w-10 h-10 animate-spin text-blue-600 mx-auto" />
          <p className="text-sm font-medium text-slate-600">
            Carregando Termo de Responsabilidade LGPD...
          </p>
        </div>
      </div>
    )
  }

  if (errorMsg || !termoData) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <Card className="max-w-md w-full shadow-lg border-red-200">
          <CardHeader className="text-center">
            <XCircle className="w-12 h-12 text-red-500 mx-auto mb-2" />
            <CardTitle className="text-lg text-slate-800">Termo Não Encontrado</CardTitle>
            <CardDescription className="text-slate-600">
              {errorMsg || 'Este link pode ser inválido, expirado ou ter sido removido.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="text-center text-xs text-slate-500">
            Se você recebeu este link por engano ou precisa de suporte, entre em contato com a
            equipe da RD Engenharia e Segurança.
          </CardContent>
        </Card>
      </div>
    )
  }

  const isAceito = termoData.status === 'aceito' || etapa === 'concluido'
  const isRecusado = termoData.status === 'recusado'

  return (
    <div className="min-h-screen bg-slate-100/80 py-8 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Cabeçalho Oficial com Logo */}
        <Card className="shadow-sm border-slate-200 overflow-hidden bg-white">
          <div className="bg-gradient-to-r from-blue-900 via-blue-800 to-slate-900 p-6 text-white flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="bg-white p-2 rounded-lg shadow-md max-w-[140px] flex items-center justify-center">
                <img
                  src={logoOficial}
                  onError={handleCompanyLogoError}
                  alt="RD Engenharia e Segurança"
                  className="max-h-12 w-auto object-contain"
                />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-bold tracking-tight">
                  RD ENGENHARIA E SEGURANÇA
                </h1>
                <p className="text-xs text-blue-200">
                  Gestão da Privacidade e Proteção de Dados (LGPD • Lei 13.709/2018)
                </p>
              </div>
            </div>

            <Badge
              variant="outline"
              className="bg-white/10 text-white border-white/20 text-xs px-3 py-1 flex items-center gap-1.5"
            >
              <Shield className="w-3.5 h-3.5" />
              Versão {termoData.versao_termo}
            </Badge>
          </div>

          {/* Dados do Destinatário */}
          <div className="p-4 sm:p-6 bg-slate-50/80 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
            <div className="flex items-start gap-2">
              <UserCheck className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
              <div>
                <span className="text-slate-500 font-medium">Destinatário:</span>
                <p className="font-semibold text-slate-800">{termoData.nome_pessoa}</p>
                {termoData.cargo_funcao && (
                  <p className="text-xs text-slate-500">{termoData.cargo_funcao}</p>
                )}
              </div>
            </div>

            {termoData.cliente_nome && (
              <div className="flex items-start gap-2">
                <Building2 className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                <div>
                  <span className="text-slate-500 font-medium">Cliente / Local de Operação:</span>
                  <p className="font-semibold text-slate-800">{termoData.cliente_nome}</p>
                </div>
              </div>
            )}

            <div className="flex items-start gap-2">
              <Mail className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
              <div>
                <span className="text-slate-500 font-medium">E-mail Cadastrado:</span>
                <p className="font-semibold text-slate-800 font-mono text-xs">
                  {termoData.email_mascarado}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <Clock className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
              <div>
                <span className="text-slate-500 font-medium">Situação:</span>
                <div className="mt-0.5">
                  {isAceito && (
                    <Badge className="bg-emerald-600 text-white hover:bg-emerald-700 flex items-center gap-1 w-fit">
                      <CheckCircle2 className="w-3 h-3" />
                      Assinado Digitalmente
                    </Badge>
                  )}
                  {isRecusado && (
                    <Badge variant="destructive" className="flex items-center gap-1 w-fit">
                      <AlertTriangle className="w-3 h-3" />
                      Recusado
                    </Badge>
                  )}
                  {!isAceito && !isRecusado && (
                    <Badge
                      variant="outline"
                      className="bg-amber-50 text-amber-800 border-amber-300 flex items-center gap-1 w-fit"
                    >
                      <Clock className="w-3 h-3 text-amber-600" />
                      Pendente de Assinatura
                    </Badge>
                  )}
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* Alerta de status se já aceito ou recusado */}
        {isAceito && (
          <Alert className="bg-emerald-50 border-emerald-200 text-emerald-900 shadow-sm">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            <AlertTitle className="text-emerald-900 font-bold">
              Termo Assinado e Registrado com Sucesso!
            </AlertTitle>
            <AlertDescription className="text-emerald-800 text-xs sm:text-sm mt-1">
              O seu aceite legal foi registrado em{' '}
              <strong>
                {termoData.data_aceite
                  ? new Date(termoData.data_aceite).toLocaleString('pt-BR')
                  : 'data recente'}
              </strong>
              . Uma via de confirmação foi encaminhada ao seu e-mail. Nenhuma ação adicional é
              necessária.
            </AlertDescription>
          </Alert>
        )}

        {isRecusado && (
          <Alert variant="destructive" className="shadow-sm">
            <AlertTriangle className="w-5 h-5" />
            <AlertTitle className="font-bold">Termo Recusado</AlertTitle>
            <AlertDescription className="text-xs sm:text-sm mt-1">
              Este termo foi recusado. Motivo registrado:{' '}
              <em>{termoData.motivo_recusa || 'Não informado.'}</em>
            </AlertDescription>
          </Alert>
        )}

        {/* Texto Completo do Termo */}
        <Card className="shadow-md border-slate-200 bg-white">
          <CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-4">
            <div className="flex items-center gap-2 text-slate-800">
              <FileText className="w-5 h-5 text-blue-600" />
              <CardTitle className="text-base sm:text-lg font-bold">
                {termoData.titulo_termo || 'Termo de Responsabilidade e Confidencialidade LGPD'}
              </CardTitle>
            </div>
            <CardDescription className="text-xs text-slate-500">
              Leia atentamente o texto abaixo antes de prosseguir com a validação do código.
            </CardDescription>
          </CardHeader>

          <CardContent className="p-6">
            <div className="bg-slate-50 rounded-lg p-5 border border-slate-200 max-h-[480px] overflow-y-auto text-xs sm:text-sm text-slate-700 leading-relaxed space-y-4 whitespace-pre-wrap font-sans select-text">
              {termoData.conteudo_termo}
            </div>

            <div className="mt-4 p-3 bg-blue-50/70 border border-blue-200 rounded-md text-xs text-blue-900 flex items-start gap-2">
              <Lock className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>
                <strong>Validação Segura:</strong> A assinatura digital deste termo é confirmada
                mediante código numérico enviado ao seu e-mail cadastrado, garantindo a
                rastreabilidade da ciência e autenticidade jurídica prevista no Art. 10 da MP
                2.200-2/2001 e na Lei 13.709/2018 (LGPD).
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Bloco de Assinatura / Aceite (quando pendente) */}
        {!isAceito && !isRecusado && (
          <Card className="shadow-md border-blue-200 bg-gradient-to-b from-white to-blue-50/30">
            <CardHeader className="pb-3 border-b border-blue-100">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-blue-600" />
                <CardTitle className="text-base font-bold text-slate-900">
                  Assinatura Digital com Validação por E-mail
                </CardTitle>
              </div>
              <CardDescription className="text-xs text-slate-600">
                Siga as etapas abaixo para confirmar sua identidade e formalizar seu compromisso.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-6 space-y-5">
              {/* Etapa 1: Solicitar código se ainda não gerou sessão */}
              {!sessaoToken && (
                <div className="space-y-4">
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                    <p className="text-xs sm:text-sm font-medium text-slate-800">
                      Para validar a assinatura, enviaremos um código de 6 dígitos para o e-mail:
                    </p>
                    <p className="text-sm sm:text-base font-mono font-bold text-blue-700 bg-white px-3 py-1.5 rounded border border-blue-200 w-fit">
                      {termoData.email_mascarado}
                    </p>
                    <p className="text-xs text-slate-500">
                      Se você tem acesso à caixa postal deste e-mail, clique no botão abaixo para
                      receber o código instantaneamente.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
                    <Button
                      onClick={handleSolicitarCodigo}
                      disabled={solicitandoOtp}
                      className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white font-medium flex items-center justify-center gap-2"
                    >
                      {solicitandoOtp ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Enviando código...
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4" />
                          Enviar Código de 6 Dígitos
                        </>
                      )}
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setDialogRecusaAberto(true)}
                      className="text-xs text-slate-500 hover:text-red-600 w-full sm:w-auto"
                    >
                      Não concordo / Recusar Termo
                    </Button>
                  </div>
                </div>
              )}

              {/* Etapa 2: Código gerado, aguardando validação */}
              {sessaoToken && (
                <div className="space-y-4">
                  <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <Label
                        htmlFor="codigoOtp"
                        className="text-xs sm:text-sm font-bold text-blue-900"
                      >
                        Insira o Código de 6 Dígitos recebido por e-mail:
                      </Label>
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        disabled={solicitandoOtp}
                        onClick={handleSolicitarCodigo}
                        className="text-xs text-blue-600 p-0 h-auto underline"
                      >
                        {solicitandoOtp ? 'Reenviando...' : 'Reenviar código'}
                      </Button>
                    </div>

                    <div className="flex items-center gap-2 max-w-xs">
                      <div className="relative flex-1">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <Input
                          id="codigoOtp"
                          value={codigoOtp}
                          onChange={(e) =>
                            setCodigoOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder="000000"
                          maxLength={6}
                          disabled={codigoValidado}
                          className="pl-9 font-mono tracking-widest text-base font-bold text-center"
                        />
                      </div>
                      {!codigoValidado && (
                        <Button
                          onClick={handleValidarCodigo}
                          disabled={validandoOtp || codigoOtp.length < 6}
                          className="bg-blue-600 hover:bg-blue-700 text-white shrink-0"
                        >
                          {validandoOtp ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Validar'}
                        </Button>
                      )}
                      {codigoValidado && (
                        <Badge className="bg-emerald-600 text-white h-9 px-3 flex items-center gap-1">
                          <CheckCircle2 className="w-4 h-4" />
                          Validado
                        </Badge>
                      )}
                    </div>
                  </div>

                  {/* Confirmação do Nome e Ciência */}
                  {codigoValidado && (
                    <div className="space-y-4 pt-2 border-t border-slate-200">
                      <div className="space-y-1.5">
                        <Label
                          htmlFor="nomeConfirmado"
                          className="text-xs font-semibold text-slate-700"
                        >
                          Seu Nome Completo (para o carimbo de autenticidade):
                        </Label>
                        <Input
                          id="nomeConfirmado"
                          value={nomeConfirmado}
                          onChange={(e) => setNomeConfirmado(e.target.value)}
                          placeholder="Digite seu nome completo"
                          className="bg-white"
                        />
                      </div>

                      <div className="flex items-start space-x-2 pt-1">
                        <Checkbox
                          id="declarouLido"
                          checked={declarouLido}
                          onCheckedChange={(c) => setDeclarouLido(Boolean(c))}
                          className="mt-0.5"
                        />
                        <Label
                          htmlFor="declarouLido"
                          className="text-xs sm:text-sm text-slate-700 font-normal leading-snug cursor-pointer"
                        >
                          Declaro que li e compreendi integralmente o{' '}
                          <strong>Termo de Responsabilidade e Confidencialidade LGPD</strong>, e
                          comprometo-me formalmente a não compartilhar ou divulgar imagens de
                          segurança, gravações ou dados pessoais obtidos no âmbito das atividades
                          desempenhadas.
                        </Label>
                      </div>

                      <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
                        <Button
                          onClick={handleAceitarTermo}
                          disabled={respondendo || !declarouLido || !nomeConfirmado.trim()}
                          className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-8 py-2.5 shadow-sm flex items-center justify-center gap-2"
                        >
                          {respondendo ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              Registrando Aceite...
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-5 h-5" />
                              Confirmar e Assinar Termo
                            </>
                          )}
                        </Button>

                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => setDialogRecusaAberto(true)}
                          className="text-xs text-slate-500 hover:text-red-600 w-full sm:w-auto"
                        >
                          Recusar Termo
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Rodapé Informativo da Empresa */}
        <div className="text-center text-xs text-slate-500 py-4 space-y-1">
          <p className="font-semibold text-slate-600">
            {termoData.empresa?.nome || 'RD ENGENHARIA E SEGURANÇA'} • CNPJ:{' '}
            {termoData.empresa?.cnpj || '06.349.753/0001-93'}
          </p>
          <p>
            DPO / Encarregado de Proteção de Dados: Rogério Delfrate Estevão de Almeida • São Paulo
            - SP
          </p>
          <p className="text-[11px] text-slate-400">
            Sistema de Gestão Empresarial RD • Registro de Conformidade LGPD
          </p>
        </div>
      </div>

      {/* Modal de Recusa */}
      <Dialog open={dialogRecusaAberto} onOpenChange={setDialogRecusaAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5" />
              Manifestação de Recusa do Termo
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              Caso você não concorde com os termos de confidencialidade e responsabilidade sobre o
              acesso a imagens e dados, informe o motivo para registro formal perante a RD
              Engenharia e o cliente.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            <Label htmlFor="motivoRecusa" className="text-xs font-semibold">
              Motivo da recusa (opcional):
            </Label>
            <Textarea
              id="motivoRecusa"
              value={motivoRecusa}
              onChange={(e) => setMotivoRecusa(e.target.value)}
              placeholder="Descreva o motivo pelo qual você não assinará este termo..."
              rows={3}
              className="text-xs"
            />
          </div>

          <DialogFooter className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDialogRecusaAberto(false)}
              disabled={recusando}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleRecusarTermo}
              disabled={recusando}
            >
              {recusando ? 'Gravando...' : 'Confirmar Recusa'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
