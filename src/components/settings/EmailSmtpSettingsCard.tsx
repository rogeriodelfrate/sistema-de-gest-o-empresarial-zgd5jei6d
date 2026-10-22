import React, { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/hooks/use-toast'
import {
  Mail,
  Server,
  Lock,
  Eye,
  EyeOff,
  Send,
  Save,
  CheckCircle2,
  AlertTriangle,
  Info,
  Loader2,
  ShieldAlert,
  ExternalLink,
} from 'lucide-react'
import {
  getSmtpSettings,
  saveSmtpSettings,
  testSmtpSettings,
} from '@/services/emailSettingsService'
import type { EmailSecurityType, SmtpStatusResponse } from '@/types/erp'

interface EmailSmtpSettingsCardProps {
  isAdminOrGestor: boolean
}

export function EmailSmtpSettingsCard({ isAdminOrGestor }: EmailSmtpSettingsCardProps) {
  const { toast } = useToast()

  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)

  // Form state
  const [active, setActive] = useState(false)
  const [activeLoaded, setActiveLoaded] = useState(false)
  const [host, setHost] = useState('smtp.gmail.com')
  const [port, setPort] = useState(587)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [senderName, setSenderName] = useState('RD ENGENHARIA E SEGURANÇA')
  const [senderEmail, setSenderEmail] = useState('')
  const [notificationEmails, setNotificationEmails] = useState('')
  const [security, setSecurity] = useState<EmailSecurityType>('TLS')

  // Status info from backend
  const [hasStoredPassword, setHasStoredPassword] = useState(false)
  const [lastTestAt, setLastTestAt] = useState('')
  const [lastTestStatus, setLastTestStatus] = useState<'sucesso' | 'falha' | ''>('')
  const [lastTestMessage, setLastTestMessage] = useState('')

  // Campo de teste
  const [targetTestEmail, setTargetTestEmail] = useState('')
  const [testResult, setTestResult] = useState<{
    success?: boolean
    message?: string
    error?: string
    rawError?: string
  } | null>(null)

  const loadData = async () => {
    setLoading(true)
    try {
      const data: SmtpStatusResponse = await getSmtpSettings()
      if (data) {
        setActive(Boolean(data.active))
        setActiveLoaded(true)
        setHost(data.host || 'smtp.gmail.com')
        setPort(data.port || 587)
        setUsername(data.username || '')
        setHasStoredPassword(Boolean(data.has_password))
        setSenderName(data.sender_name || 'RD ENGENHARIA E SEGURANÇA')
        setSenderEmail(data.sender_email || '')
        setNotificationEmails(data.notification_emails || '')
        setSecurity(data.security || 'TLS')
        setLastTestAt(data.last_test_at || '')
        setLastTestStatus((data.last_test_status as any) || '')
        setLastTestMessage(data.last_test_message || '')

        // Se ainda não tiver remetente preenchido, sugere o próprio username
        if (!data.sender_email && data.username) {
          setSenderEmail(data.username)
        }
      }
    } catch (err: any) {
      console.error('Erro ao carregar configurações de SMTP:', err)
      toast({
        title: 'Aviso',
        description: 'Não foi possível carregar as configurações de SMTP existentes.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (isAdminOrGestor) {
      loadData()
    }
  }, [isAdminOrGestor])

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!isAdminOrGestor) return

    if (!host.trim()) {
      toast({
        title: 'Host obrigatório',
        description: 'Informe o servidor SMTP (ex: smtp.gmail.com).',
        variant: 'destructive',
      })
      return
    }

    if (!username.trim()) {
      toast({
        title: 'Usuário obrigatório',
        description: 'Informe o e-mail completo da sua conta do Google Workspace.',
        variant: 'destructive',
      })
      return
    }

    setSaving(true)
    try {
      const payload: any = {
        host: host.trim(),
        port: Number(port) || 587,
        username: username.trim(),
        sender_name: senderName.trim(),
        sender_email: senderEmail.trim() || username.trim(),
        notification_emails: notificationEmails.trim(),
        security,
        active: Boolean(active),
      }

      // Se o usuário digitou uma nova senha, envia
      if (password.trim()) {
        payload.password = password.trim()
      }

      const res = await saveSmtpSettings(payload)
      if (res.ok) {
        toast({
          title: 'Configurações salvas!',
          description: 'Os parâmetros do servidor SMTP foram salvos com sucesso.',
        })
        setPassword('') // Limpa campo de digitação por segurança
        setHasStoredPassword(true)
        if (res.data?.last_test_at !== undefined) {
          setLastTestAt(res.data.last_test_at || '')
          setLastTestStatus((res.data.last_test_status as any) || '')
          setLastTestMessage(res.data.last_test_message || '')
        }
      } else {
        toast({
          title: 'Erro ao salvar',
          description: res.message || 'Falha ao registrar configurações.',
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar',
        description: err?.message || 'Falha de comunicação com o servidor.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleTestEmail = async () => {
    if (!targetTestEmail.trim() || !targetTestEmail.includes('@')) {
      toast({
        title: 'E-mail de destino inválido',
        description: 'Preencha o campo de e-mail de teste com um endereço válido.',
        variant: 'destructive',
      })
      return
    }

    if (!hasStoredPassword && !password.trim()) {
      toast({
        title: 'Senha necessária',
        description: 'Informe a Senha de App de 16 dígitos para realizar o teste de conexão.',
        variant: 'destructive',
      })
      return
    }

    setTesting(true)
    setTestResult(null)

    try {
      const res = await testSmtpSettings({
        target_email: targetTestEmail.trim(),
        host: host.trim(),
        port: Number(port) || 587,
        username: username.trim(),
        password: password.trim() || undefined,
        security,
        sender_name: senderName.trim(),
        sender_email: senderEmail.trim() || username.trim(),
      })

      if (res.ok) {
        setTestResult({
          success: true,
          message: res.message,
        })
        setLastTestStatus('sucesso')
        setLastTestAt(new Date().toISOString())
        setLastTestMessage(res.message || 'E-mail enviado com sucesso')
        toast({
          title: 'E-mail de teste enviado! ✅',
          description: `Mensagem entregue com sucesso para ${targetTestEmail.trim()}.`,
        })
      } else {
        setTestResult({
          success: false,
          error: res.error,
          rawError: res.raw_error,
        })
        setLastTestStatus('falha')
        setLastTestAt(new Date().toISOString())
        setLastTestMessage(res.error || 'Falha no teste')
        toast({
          title: 'Falha no teste de envio ⚠️',
          description: res.error || 'Verifique as credenciais e configurações.',
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        error: err?.message || 'Falha desconhecida no teste.',
      })
      toast({
        title: 'Erro no teste',
        description: err?.message || 'Falha ao conectar ao servidor.',
        variant: 'destructive',
      })
    } finally {
      setTesting(false)
    }
  }

  if (!isAdminOrGestor) {
    return (
      <Card className="border-amber-200 bg-amber-50">
        <CardContent className="pt-6 flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h4 className="text-sm font-semibold text-amber-900">Acesso Restrito</h4>
            <p className="text-xs text-amber-800">
              Apenas usuários com perfil <strong>Administrador</strong> ou <strong>Gestor</strong>{' '}
              podem configurar e testar o servidor SMTP da empresa.
            </p>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      {/* Bloco de Instruções Didáticas para Google Workspace */}
      <Card className="border-teal-200 bg-teal-50/70 shadow-xs">
        <CardContent className="pt-5 pb-5">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-teal-600 text-white rounded-lg shrink-0 mt-0.5">
              <Mail className="h-5 w-5" />
            </div>
            <div className="space-y-2 text-xs text-slate-700 leading-relaxed">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-sm font-bold text-teal-950 flex items-center gap-1.5">
                  Como configurar o SMTP do Google Workspace (Gmail Corporativo)
                </h3>
                <a
                  href="https://myaccount.google.com/apppasswords"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-800 hover:text-teal-950 underline"
                >
                  <span>Gerar Senha de App no Google</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <ol className="list-decimal list-inside space-y-1 text-slate-700">
                <li>
                  Acesse sua conta Google e certifique-se de que a{' '}
                  <strong>Verificação em 2 etapas</strong> está ativada.
                </li>
                <li>
                  Vá para <strong>myaccount.google.com/apppasswords</strong> e crie uma nova Senha
                  de App (ex: nomeie como "Sistema ERP RD").
                </li>
                <li>
                  Copie o código gerado de <strong>16 caracteres</strong> (sem espaços) e cole no
                  campo <strong>Senha de App</strong> abaixo.
                </li>
                <li>
                  Parâmetros padrão do Google: Servidor <strong>smtp.gmail.com</strong>, porta{' '}
                  <strong>587 com TLS</strong> (ou porta 465 com SSL), usuário = seu endereço
                  completo de e-mail corporativo.
                </li>
                <li>
                  Ao ativar e salvar, todo o sistema passará a emitir e-mails por essa conta
                  (recuperação de senhas, propostas comerciais com aceite digital etc.).
                </li>
              </ol>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Formulário Principal de Configuração */}
      <form onSubmit={handleSave} className="space-y-6">
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Server className="h-4 w-4 text-teal-700" />
                  Servidor SMTP Personalizado
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Defina as credenciais para entrega dos e-mails transacionais do sistema.
                </CardDescription>
              </div>

              {/* Status Badge */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-600">Serviço ativo:</span>
                <Switch
                  checked={active}
                  onCheckedChange={setActive}
                  className="data-[state=checked]:bg-teal-700"
                />
                <Badge
                  variant="outline"
                  className={
                    active
                      ? 'bg-teal-50 text-teal-800 border-teal-300 font-semibold'
                      : 'bg-slate-100 text-slate-600 border-slate-300'
                  }
                >
                  {active ? 'Ativo (Google SMTP)' : 'Inativo (Padrão do Servidor)'}
                </Badge>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-5 space-y-4">
            {loading ? (
              <div className="py-8 flex items-center justify-center text-xs text-slate-500 gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-teal-700" />
                Carregando configurações...
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Host */}
                  <div className="space-y-1.5 md:col-span-2">
                    <Label className="text-xs font-semibold text-slate-700">
                      Servidor SMTP (Host) *
                    </Label>
                    <Input
                      value={host}
                      onChange={(e) => setHost(e.target.value)}
                      placeholder="smtp.gmail.com"
                      required
                      className="h-9 text-xs font-mono"
                    />
                    <p className="text-[10px] text-slate-500">
                      Para Google Workspace e Gmail comum, utilize sempre{' '}
                      <strong>smtp.gmail.com</strong>.
                    </p>
                  </div>

                  {/* Porta */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-700">Porta *</Label>
                    <Input
                      type="number"
                      value={port}
                      onChange={(e) => setPort(parseInt(e.target.value, 10) || 587)}
                      placeholder="587"
                      required
                      className="h-9 text-xs font-mono"
                    />
                    <p className="text-[10px] text-slate-500">Padrão TLS: 587 • Padrão SSL: 465</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Usuário */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-700">
                      Usuário SMTP (E-mail Completo) *
                    </Label>
                    <Input
                      type="email"
                      value={username}
                      onChange={(e) => {
                        setUsername(e.target.value)
                        if (!senderEmail) setSenderEmail(e.target.value)
                      }}
                      placeholder="seu-email@suaempresa.com.br"
                      required
                      className="h-9 text-xs"
                    />
                    <p className="text-[10px] text-slate-500">
                      Endereço corporativo completo da caixa de e-mail no Google.
                    </p>
                  </div>

                  {/* Senha de App */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                        <span>Senha de App (16 caracteres) *</span>
                        <a
                          href="https://myaccount.google.com/apppasswords"
                          target="_blank"
                          rel="noreferrer"
                          className="text-[10px] text-teal-700 hover:underline font-normal inline-flex items-center gap-0.5 ml-1"
                        >
                          (gerar no Google)
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      </Label>
                      {hasStoredPassword && (
                        <span className="text-[10px] text-emerald-700 font-semibold flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> Senha gravada no banco
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <Input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          hasStoredPassword
                            ? '•••••••••••••••• (deixe em branco para manter a salva)'
                            : 'Cole a Senha de App gerada no Google'
                        }
                        className="h-9 text-xs pr-10 font-mono tracking-wider"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                        tabIndex={-1}
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-500">
                      Não utilize a senha comum da conta Google: acesse{' '}
                      <a
                        href="https://myaccount.google.com/apppasswords"
                        target="_blank"
                        rel="noreferrer"
                        className="text-teal-700 font-medium underline"
                      >
                        myaccount.google.com/apppasswords
                      </a>
                      , gere uma Senha de App de 16 caracteres (sem espaços) e salve.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
                  {/* Nome do Remetente */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-700">
                      Nome Exibido do Remetente
                    </Label>
                    <Input
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                      placeholder="RD ENGENHARIA E SEGURANÇA"
                      className="h-9 text-xs font-medium"
                    />
                    <p className="text-[10px] text-slate-500">
                      Nome que o cliente verá na caixa de entrada.
                    </p>
                  </div>

                  {/* E-mail do Remetente */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-700">
                      E-mail do Remetente
                    </Label>
                    <Input
                      type="email"
                      value={senderEmail}
                      onChange={(e) => setSenderEmail(e.target.value)}
                      placeholder="contato@rd-engseg.com"
                      className="h-9 text-xs"
                    />
                    <p className="text-[10px] text-slate-500">Normalmente igual ao usuário SMTP.</p>
                  </div>

                  {/* Tipo de Segurança */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-700">
                      Criptografia / Segurança
                    </Label>
                    <select
                      value={security}
                      onChange={(e) => {
                        const val = e.target.value as EmailSecurityType
                        setSecurity(val)
                        if (val === 'SSL' && port === 587) setPort(465)
                        if (val === 'TLS' && port === 465) setPort(587)
                      }}
                      className="w-full h-9 px-3 text-xs border border-slate-200 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
                    >
                      <option value="TLS">TLS / STARTTLS (Porta 587 — Recomendado)</option>
                      <option value="SSL">SSL Direto (Porta 465)</option>
                      <option value="NONE">Nenhuma (Não recomendado)</option>
                    </select>
                    <p className="text-[10px] text-slate-500">
                      O Google Workspace aceita TLS (587) e SSL (465).
                    </p>
                  </div>
                </div>

                {/* Destinatários dos Avisos e Alertas do Sistema */}
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-teal-700 shrink-0" />
                    <Label className="text-xs font-bold text-slate-900">
                      Destinatários dos Avisos Automáticos (CNH e Seguros da Frota)
                    </Label>
                  </div>
                  <Input
                    value={notificationEmails}
                    onChange={(e) => setNotificationEmails(e.target.value)}
                    placeholder="rogerio.delfrate@rd-engseg.com, frotas@rd-engseg.com"
                    className="h-9 text-xs bg-white"
                  />
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Informe os e-mails que receberão diariamente os alertas de{' '}
                    <strong>vencimento de CNH de motoristas</strong> e{' '}
                    <strong>apólices de seguro da frota</strong> (separe múltiplos e-mails por
                    vírgula). Se deixado em branco, o sistema usará o e-mail do Admin/DPO (
                    <code>rogerio.delfrate@rd-engseg.com</code>).
                  </p>
                </div>

                {/* Histórico do Último Teste */}
                {lastTestAt && (
                  <div
                    className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
                      lastTestStatus === 'sucesso'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-rose-50 border-rose-200 text-rose-900'
                    }`}
                  >
                    {lastTestStatus === 'sucesso' ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5">
                      <div className="font-semibold flex items-center gap-2">
                        <span>
                          Último teste: {lastTestStatus === 'sucesso' ? 'Sucesso ✅' : 'Falhou ⚠️'}
                        </span>
                        <span className="text-[11px] font-normal opacity-75">
                          {new Date(lastTestAt).toLocaleString('pt-BR')}
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed opacity-90">{lastTestMessage}</p>
                    </div>
                  </div>
                )}

                {/* Botão Salvar */}
                <div className="flex justify-end pt-2">
                  <Button
                    type="submit"
                    disabled={saving}
                    className="bg-teal-700 hover:bg-teal-800 text-white font-semibold text-xs h-9 px-5 shadow-xs"
                  >
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                    ) : (
                      <Save className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    {saving ? 'Salvando Configuração...' : 'Salvar Configuração'}
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </form>

      {/* Card de Teste de Envio */}
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="pb-3 border-b border-slate-100">
          <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Send className="h-4 w-4 text-teal-700" />
            Teste de Conexão e Envio em Tempo Real
          </CardTitle>
          <CardDescription className="text-xs text-slate-500">
            Envie uma mensagem de verificação para qualquer e-mail para validar a conexão com o
            Google Workspace.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-4 space-y-4">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="flex-1 space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                E-mail de Destino para o Teste
              </Label>
              <Input
                type="email"
                value={targetTestEmail}
                onChange={(e) => setTargetTestEmail(e.target.value)}
                placeholder="Ex: seu-email-pessoal@gmail.com ou contato@empresa.com"
                className="h-9 text-xs"
              />
            </div>
            <div className="flex items-end">
              <Button
                type="button"
                onClick={handleTestEmail}
                disabled={testing || loading}
                className="h-9 text-xs bg-slate-900 hover:bg-slate-800 text-white font-semibold px-4 w-full sm:w-auto shrink-0"
              >
                {testing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5 text-teal-400" />
                ) : (
                  <Send className="h-3.5 w-3.5 mr-1.5 text-teal-400" />
                )}
                {testing ? 'Conectando e Enviando...' : 'Enviar E-mail de Teste'}
              </Button>
            </div>
          </div>

          {/* Feedback Visual do Teste */}
          {testResult && (
            <div
              className={`p-3.5 rounded-lg border text-xs space-y-1.5 animate-in fade-in ${
                testResult.success
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                  : 'bg-rose-50 border-rose-300 text-rose-950'
              }`}
            >
              <div className="flex items-center gap-2 font-bold">
                {testResult.success ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>Conexão Estabelecida com Sucesso! ✅</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-4 w-4 text-rose-600" />
                    <span>Erro na Conexão SMTP ⚠️</span>
                  </>
                )}
              </div>

              {testResult.message && (
                <p className="text-[12px] leading-relaxed text-emerald-800">{testResult.message}</p>
              )}

              {testResult.error && (
                <p className="text-[12px] leading-relaxed text-rose-900 font-medium">
                  {testResult.error}
                </p>
              )}

              {testResult.rawError && (
                <details className="text-[10px] text-slate-500 pt-1 cursor-pointer">
                  <summary className="hover:underline">Ver detalhe técnico do servidor</summary>
                  <pre className="p-2 bg-white/70 border border-slate-200 rounded mt-1 font-mono text-[10px] overflow-x-auto text-slate-800 whitespace-pre-wrap">
                    {testResult.rawError}
                  </pre>
                </details>
              )}
            </div>
          )}

          <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
            <Info className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <span>
              O teste valida o handshake TLS com o servidor do Google, autentica suas credenciais e
              envia uma mensagem completa de confirmação.
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
