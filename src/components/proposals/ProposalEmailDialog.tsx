import { useState, useEffect } from 'react'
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
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import {
  Mail,
  Send,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  FileText,
  History,
  ExternalLink,
  Download,
} from 'lucide-react'
import { toast } from '@/hooks/use-toast'
import { ProposalModel, ProposalEmailHistoryItem } from '@/types/erp'
import { sendProposalEmailFromAssistant } from '@/services/assistantActionsService'
import { generateProposalPdfBlob } from '@/services/proposalPdfExport'
import { formatDateTime } from '@/lib/formatters'
import pb from '@/lib/pocketbase/client'
import { getAuthBearerToken } from '@/lib/authedRequest'

interface ProposalEmailDialogProps {
  proposal: ProposalModel | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: () => void
}

export function ProposalEmailDialog({
  proposal,
  open,
  onOpenChange,
  onSuccess,
}: ProposalEmailDialogProps) {
  const [recipientEmail, setRecipientEmail] = useState('')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [updateStatus, setUpdateStatus] = useState(true)
  const [sending, setSending] = useState(false)
  const [generatingPdf, setGeneratingPdf] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [emailHistory, setEmailHistory] = useState<ProposalEmailHistoryItem[]>([])
  const [lastErrorDetails, setLastErrorDetails] = useState<string | null>(null)
  const [smtpWarningBanner, setSmtpWarningBanner] = useState<{
    inactive: boolean
    lastSuccessAt?: string
    message: string
  } | null>(null)

  // Preencher dados ao abrir o diálogo
  useEffect(() => {
    if (proposal && open) {
      const clientEmail = proposal.expand?.cliente?.email || ''
      setRecipientEmail(clientEmail)
      setSubject(`Proposta Comercial ${proposal.numero} - RD ENGENHARIA E SEGURANÇA`)
      setMessage(
        `Olá,\n\nSegue em anexo e para análise a nossa Proposta Comercial oficial referente aos sistemas e serviços solicitados. Você pode aprová-la ou recusá-la diretamente online com validade jurídica pelo link seguro enviado.\n\nQualquer dúvida, estamos à inteira disposição!`,
      )
      setUpdateStatus(proposal.status === 'Rascunho')
      setShowHistory(false)
      setLastErrorDetails(null)
      setSmtpWarningBanner(null)

      // Verificar status prévio do SMTP para avisar proativamente antes do envio
      // Gate $apis.requireAuth: exige "Bearer <token>" (token puro do SDK é rejeitado com 401)
      pb.send<any>('/backend/v1/settings/smtp', {
        method: 'GET',
        headers: { Authorization: getAuthBearerToken() },
      })
        .then((cfg) => {
          if (cfg && cfg.configured && !cfg.active) {
            let info = 'O envio via SMTP próprio está desativado.'
            if (cfg.last_test_status === 'sucesso' && cfg.last_test_at) {
              try {
                const dt = new Date(cfg.last_test_at)
                const formatted = dt.toLocaleString('pt-BR', {
                  timeZone: 'America/Sao_Paulo',
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })
                info = `O teste do seu SMTP foi aprovado com sucesso em ${formatted}. Para liberar o envio de propostas, acesse Configurações > E-mail (SMTP), ative a chave "Serviço ativo" e salve.`
              } catch (_) {
                info =
                  'O teste do seu SMTP foi aprovado com sucesso. Para liberar o envio de propostas, acesse Configurações > E-mail (SMTP), ative a chave "Serviço ativo" e salve.'
              }
            } else {
              info =
                'O envio de e-mails via SMTP próprio está desativado. Acesse Configurações > E-mail (SMTP), ative a chave "Serviço ativo" e salve.'
            }
            setSmtpWarningBanner({
              inactive: true,
              lastSuccessAt: cfg.last_test_at,
              message: info,
            })
          }
        })
        .catch(() => {})

      // Carregar histórico atualizado da proposta
      let hist: ProposalEmailHistoryItem[] = []
      try {
        const raw = (proposal as any).historico_envios_email
        if (Array.isArray(raw)) {
          hist = raw
        } else if (typeof raw === 'string' && raw.trim()) {
          hist = JSON.parse(raw)
        }
      } catch (_) {
        hist = []
      }
      setEmailHistory(hist)
    }
  }, [proposal, open])

  if (!proposal) return null

  const clientName =
    proposal.expand?.cliente?.nome_razao ||
    proposal.expand?.cliente?.nome_fantasia ||
    'Cliente não selecionado'

  const handleDownloadPdf = async () => {
    try {
      setGeneratingPdf(true)
      const blob = await generateProposalPdfBlob(proposal.id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `Proposta_${proposal.numero}.pdf`
      link.click()
      URL.revokeObjectURL(url)
      toast({
        title: 'PDF gerado!',
        description: `Download da Proposta ${proposal.numero} iniciado.`,
      })
    } catch (err: any) {
      toast({
        title: 'Erro ao gerar PDF',
        description: err?.message || 'Falha ao processar o layout do documento.',
        variant: 'destructive',
      })
    } finally {
      setGeneratingPdf(false)
    }
  }

  const handleSend = async () => {
    const trimmedEmail = recipientEmail.trim()
    if (!trimmedEmail) {
      toast({
        title: 'E-mail obrigatório',
        description: 'Por favor informe o endereço de e-mail do destinatário.',
        variant: 'destructive',
      })
      return
    }

    if (!trimmedEmail.includes('@') || !trimmedEmail.includes('.')) {
      toast({
        title: 'E-mail inválido',
        description: 'Digite um endereço de e-mail válido.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSending(true)
      setLastErrorDetails(null)

      const res = await sendProposalEmailFromAssistant({
        proposalId: proposal.id,
        recipientEmail: trimmedEmail,
        subject: subject.trim(),
        message: message.trim(),
        updateStatusToEnviada: updateStatus,
      })

      if (res.ok) {
        toast({
          title: 'E-mail enviado com sucesso!',
          description: `A proposta ${proposal.numero} foi encaminhada para ${trimmedEmail}.`,
        })

        // Atualizar lista local de histórico
        if (res.data?.historico_envios) {
          setEmailHistory(res.data.historico_envios)
        }

        if (onSuccess) {
          onSuccess()
        }
        onOpenChange(false)
      } else {
        const errorMsg =
          res.message ||
          'Não foi possível enviar o e-mail. Verifique a configuração SMTP em Configurações.'
        setLastErrorDetails(errorMsg)

        // Atualizar lista local de histórico com a tentativa registrada
        if (res.data?.historico_envios) {
          setEmailHistory(res.data.historico_envios)
        }

        toast({
          title: 'Falha no envio de e-mail',
          description: errorMsg,
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      const errorMsg =
        err?.message || 'Ocorreu um erro inesperado ao conectar ao servidor de e-mail.'
      setLastErrorDetails(errorMsg)
      toast({
        title: 'Erro ao enviar e-mail',
        description: errorMsg,
        variant: 'destructive',
      })
    } finally {
      setSending(false)
    }
  }

  const publicLink = `${window.location.origin}/proposta/${proposal.public_token || proposal.id}`

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[92vh] flex flex-col p-6 overflow-hidden">
        <DialogHeader className="pb-3 border-b">
          <div className="flex items-center justify-between pr-6">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-400 rounded-lg">
                <Mail className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold flex items-center gap-2">
                  Enviar Proposta por E-mail
                  <Badge variant="outline" className="font-mono text-xs">
                    {proposal.numero}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Cliente: <strong className="text-foreground">{clientName}</strong>
                </DialogDescription>
              </div>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1">
          {/* Alternar Visualização: Formulário vs Histórico */}
          <div className="flex items-center justify-between pb-1">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant={!showHistory ? 'default' : 'outline'}
                size="sm"
                className="h-8 text-xs"
                onClick={() => setShowHistory(false)}
              >
                <Send className="h-3.5 w-3.5 mr-1" />
                Dados do Envio
              </Button>
              <Button
                type="button"
                variant={showHistory ? 'default' : 'outline'}
                size="sm"
                className="h-8 text-xs relative"
                onClick={() => setShowHistory(true)}
              >
                <History className="h-3.5 w-3.5 mr-1" />
                Histórico de Envios
                {emailHistory.length > 0 && (
                  <Badge
                    variant="secondary"
                    className="ml-1.5 h-4 px-1 text-[10px] bg-slate-200 dark:bg-slate-700"
                  >
                    {emailHistory.length}
                  </Badge>
                )}
              </Button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs text-teal-700 border-teal-200 hover:bg-teal-50 dark:text-teal-400 dark:border-teal-900"
              onClick={handleDownloadPdf}
              disabled={generatingPdf}
            >
              {generatingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
              ) : (
                <Download className="h-3.5 w-3.5 mr-1" />
              )}
              Baixar PDF Oficial
            </Button>
          </div>

          {!showHistory ? (
            <div className="space-y-4">
              {/* Destinatário */}
              <div className="space-y-1.5">
                <Label
                  htmlFor="recipientEmail"
                  className="text-xs font-semibold flex items-center justify-between"
                >
                  <span>E-mail do Cliente (Destinatário) *</span>
                  {proposal.expand?.cliente?.email && (
                    <span className="text-[11px] font-normal text-muted-foreground">
                      (cadastrado no cliente)
                    </span>
                  )}
                </Label>
                <Input
                  id="recipientEmail"
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="cliente@exemplo.com.br"
                  className="h-9 text-sm"
                />
              </div>

              {/* Assunto */}
              <div className="space-y-1.5">
                <Label htmlFor="subject" className="text-xs font-semibold">
                  Assunto da Mensagem
                </Label>
                <Input
                  id="subject"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Assunto do e-mail..."
                  className="h-9 text-sm"
                />
              </div>

              {/* Mensagem adicional */}
              <div className="space-y-1.5">
                <Label htmlFor="message" className="text-xs font-semibold">
                  Mensagem Complementar (opcional)
                </Label>
                <Textarea
                  id="message"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Escreva uma mensagem personalizada para o cliente..."
                  rows={4}
                  className="text-xs resize-none"
                />
              </div>

              {/* Aviso prévio caso o SMTP esteja inativo mas já validado no teste */}
              {!lastErrorDetails && smtpWarningBanner && (
                <div className="p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-lg text-xs space-y-2 text-amber-950 dark:text-amber-200">
                  <div className="flex items-start gap-2 font-semibold">
                    <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <span>Atenção: Serviço SMTP Desativado</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-amber-900 dark:text-amber-300">
                    {smtpWarningBanner.message}
                  </p>
                  <div className="pt-1 flex flex-wrap items-center gap-3">
                    <a
                      href="/configuracoes"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-semibold text-teal-800 dark:text-teal-400 underline hover:text-teal-950 inline-flex items-center gap-1"
                    >
                      <span>Abrir Configurações &gt; E-mail (SMTP)</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              )}

              {/* Aviso em caso de falha recente de SMTP com orientação prática */}
              {lastErrorDetails && (
                <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-900 rounded-lg text-xs space-y-2 text-rose-950 dark:text-rose-200">
                  <div className="flex items-start gap-2 font-semibold">
                    <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <span>Diagnóstico de Envio:</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-rose-900 dark:text-rose-300">
                    {lastErrorDetails}
                  </p>
                  <div className="pt-1 flex flex-wrap items-center gap-3">
                    <a
                      href="/configuracoes"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-semibold text-rose-700 dark:text-rose-400 underline hover:text-rose-900 inline-flex items-center gap-1"
                    >
                      <span>Abrir Configurações &gt; E-mail (SMTP)</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <a
                      href="https://myaccount.google.com/apppasswords"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 underline hover:text-amber-900 inline-flex items-center gap-1"
                    >
                      <span>Gerar Senha de App no Google</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              )}

              {/* Card explicativo com link da proposta */}
              <div className="p-3 bg-slate-50 dark:bg-slate-900 border rounded-lg text-xs space-y-2">
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium">
                  <FileText className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                  <span>Conteúdo &amp; Link Interativo de Aprovação:</span>
                </div>
                <p className="text-muted-foreground text-[11px] leading-relaxed">
                  O cliente receberá um e-mail estruturado em HTML com todos os dados da proposta,
                  incluindo valor total, escopo e botão direto para aprovação online com validade
                  jurídica.
                </p>
                <div className="flex items-center gap-1.5 pt-1">
                  <a
                    href={publicLink}
                    target="_blank"
                    rel="noreferrer"
                    className="text-teal-600 dark:text-teal-400 hover:underline inline-flex items-center gap-1 text-[11px] font-medium"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Abrir link público de resposta
                  </a>
                </div>
              </div>

              {/* Toggle de mudar status */}
              {proposal.status === 'Rascunho' && (
                <div className="flex items-center justify-between p-3 bg-teal-50/50 dark:bg-teal-950/20 border border-teal-100 dark:border-teal-900/50 rounded-lg">
                  <div className="space-y-0.5">
                    <Label htmlFor="updateStatus" className="text-xs font-medium cursor-pointer">
                      Mudar status para &quot;Enviada&quot;
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      A proposta sai de rascunho e passa a aguardar resposta do cliente.
                    </p>
                  </div>
                  <Switch
                    id="updateStatus"
                    checked={updateStatus}
                    onCheckedChange={setUpdateStatus}
                  />
                </div>
              )}
            </div>
          ) : (
            /* Visualização do Histórico */
            <div className="space-y-3">
              {emailHistory.length === 0 ? (
                <div className="py-8 text-center text-muted-foreground text-xs border border-dashed rounded-lg">
                  <Mail className="h-8 w-8 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                  Nenhum envio de e-mail registrado ainda para esta proposta.
                </div>
              ) : (
                <div className="space-y-2">
                  {emailHistory.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-3 bg-card border rounded-lg text-xs space-y-1.5 shadow-sm"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 font-semibold text-foreground">
                          {item.sucesso ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                          )}
                          <span>{item.destinatario}</span>
                        </div>
                        <Badge
                          variant={item.sucesso ? 'secondary' : 'destructive'}
                          className="text-[10px] h-5"
                        >
                          {item.sucesso ? 'Enviado' : 'Falha'}
                        </Badge>
                      </div>

                      <div className="text-[11px] text-muted-foreground flex items-center justify-between">
                        <span>
                          Data: <strong>{formatDateTime(item.data_envio)}</strong>
                        </span>
                        {item.enviado_por && (
                          <span>
                            Por: <strong>{item.enviado_por}</strong>
                          </span>
                        )}
                      </div>

                      {item.assunto && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 italic">
                          &quot;{item.assunto}&quot;
                        </p>
                      )}

                      {item.erro && (
                        <p className="text-[10px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 p-1.5 rounded">
                          Erro: {item.erro}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="pt-3 border-t flex sm:justify-between items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={sending}
          >
            Fechar
          </Button>

          {!showHistory && (
            <Button
              type="button"
              size="sm"
              onClick={handleSend}
              disabled={sending}
              className="bg-teal-600 hover:bg-teal-700 text-white font-semibold"
            >
              {sending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  Enviando E-mail...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 mr-1.5" />
                  Enviar E-mail Agora
                </>
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
export default ProposalEmailDialog
