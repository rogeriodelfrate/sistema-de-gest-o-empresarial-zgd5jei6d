import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { FiscalSettingsModel, InvoiceModel } from '@/types/erp'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { formatCPFCNPJ } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import { validarCoerenciaIeContribuinteDestinatario } from '@/lib/fiscalGuards'
import {
  PreviaConferenciaNotaModal,
  type PreviaTargetTipo,
} from '@/components/financial/PreviaConferenciaNotaModal'
import { isNotaFiscalParaModoFiscal } from '@/pages/financial/InvoicesList'
import {
  Receipt,
  CheckCircle2,
  AlertTriangle,
  Send,
  Save,
  Loader2,
  Key,
  Building,
  ShieldCheck,
  RefreshCw,
  Hash,
  CreditCard,
} from 'lucide-react'

// v0.0.1125 — formata a data/hora do ajuste manual da numeração de DPS (pt-BR)
function formatAdjustDate(value?: string): string {
  if (!value) return ''
  const d = new Date(value)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function FiscalModule() {
  const { isAdmin, isGestor } = useAuth()
  const canEditFiscal = Boolean(isAdmin || isGestor)
  const [settings, setSettings] = useState<FiscalSettingsModel | null>(null)
  const [draftInvoices, setDraftInvoices] = useState<InvoiceModel[]>([])
  const [previaOpen, setPreviaOpen] = useState(false)
  const [previaInvoice, setPreviaInvoice] = useState<InvoiceModel | null>(null)
  const [previaTipo, setPreviaTipo] = useState<PreviaTargetTipo>('produto')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testingConnection, setTestingConnection] = useState(false)
  const [emittingId, setEmittingId] = useState<string | null>(null)
  // v0.0.1126 — modal de confirmação de ajuste manual deliberado da numeração de DPS
  const [confirmAjusteOpen, setConfirmAjusteOpen] = useState(false)

  const { toast } = useToast()

  const [formData, setFormData] = useState({
    empresa_razao_social: 'RD ENGENHARIA E SEGURANÇA LTDA',
    empresa_cnpj: '34.324.237/0001-40',
    empresa_ie: '126.453.909.116',
    empresa_im: '554433',
    regime_tributario: 'Simples Nacional' as any,
    aliquota_padrao_icms: 18,
    aliquota_padrao_ipi: 0,
    provedor: 'nenhum' as 'nuvem_fiscal' | 'focus_nfe' | 'enotas' | 'nenhum',
    ambiente: 'homologacao' as 'producao' | 'homologacao',
    token_nuvem_fiscal: '',
    token_homologacao_focus: '',
    token_producao_focus: '',
    focus_account_token: '',
    client_id_focus: '',
    client_secret_focus: '',
    token_enotas: '',
    conectado: false,
    motivo_conexao: '',
    simples_anexo: 'Anexo III (Serviços)',
    simples_aliquota_efetiva: 6.0,
    simples_faixa_rbt12: 180000,
    cnae_principal: '43.21-5-00',
    cnaes_secundarios: ['43.22-3-01', '43.29-1-04', '71.12-0-00', '80.20-0-01', '95.21-5-00'],
    codigo_tributacao_municipal: '001',
    c_class_trib_nf: '000001',
    serie_nfse: '1',
    proximo_numero_nfse: 1,
    ultimo_numero_nfse_autorizado: 0,
    ultimo_numero_nfse_oficial: 0,
    serie_nfe: '1',
    proximo_numero_nfe: 1,
    ultimo_numero_nfe_autorizado: 0,
    banco_nome: 'Banco Itaú',
    banco_agencia: '0765',
    banco_conta: '38017-5',
    banco_chave_pix: '34.324.237/0001-40',
    banco_favorecido: 'RDE de Almeida Engenharia e Seguranca',
    dados_pagamento_nfe:
      'Dados para Pagamento: Bco Itau Ag 0765 C/C 38017-5 RDE de Almeida Engenharia e Seguranca CNPJ / PIX 34.324.237/0001-40',
    verificacao_automatica_numeracao: false,
    numeracao_ajuste_manual: false,
    numeracao_ajuste_manual_em: '',
  })
  const [novoCnae, setNovoCnae] = useState('')

  const loadData = async () => {
    setLoading(true)
    try {
      const [fsRes, draftsRes] = await Promise.all([
        pb.collection('fiscal_settings').getFullList<FiscalSettingsModel>({
          filter: 'singleton_key = "only"',
        }),
        pb.collection('invoices').getFullList<InvoiceModel>({
          filter:
            'status = "Rascunho" || (status = "Emitida" && (provedor = "" || provedor = "manual") && (numero_provedor = "" || numero_provedor = null))',
          sort: '-created',
          expand: 'cliente',
        }),
      ])

      if (fsRes.length > 0) {
        const s = fsRes[0]
        setSettings(s)
        setFormData({
          empresa_razao_social: s.empresa_razao_social || 'RD ENGENHARIA E SEGURANÇA LTDA',
          empresa_cnpj: formatCPFCNPJ(s.empresa_cnpj || '34.324.237/0001-40'),
          empresa_ie: s.empresa_ie || '126.453.909.116',
          empresa_im: s.empresa_im || '554433',
          regime_tributario: s.regime_tributario || 'Simples Nacional',
          aliquota_padrao_icms: s.aliquota_padrao_icms ?? 18,
          aliquota_padrao_ipi: s.aliquota_padrao_ipi ?? 0,
          provedor: s.provedor || 'nenhum',
          ambiente: s.ambiente || 'homologacao',
          token_nuvem_fiscal: s.token_nuvem_fiscal || '',
          token_homologacao_focus: s.token_homologacao_focus || '',
          token_producao_focus: s.token_producao_focus || s.client_id_focus || '',
          focus_account_token: '',
          client_id_focus: s.client_id_focus || '',
          client_secret_focus: s.client_secret_focus || '',
          token_enotas: s.token_enotas || '',
          conectado: Boolean(s.conectado),
          motivo_conexao: s.motivo_conexao || '',
          simples_anexo: s.simples_anexo || 'Anexo III (Serviços)',
          simples_aliquota_efetiva: s.simples_aliquota_efetiva ?? 6.0,
          simples_faixa_rbt12: s.simples_faixa_rbt12 ?? 180000,
          cnae_principal: s.cnae_principal || '43.21-5-00',
          cnaes_secundarios:
            Array.isArray(s.cnaes_secundarios) && s.cnaes_secundarios.length > 0
              ? s.cnaes_secundarios
              : ['43.22-3-01', '43.29-1-04', '71.12-0-00', '80.20-0-01', '95.21-5-00'],
          codigo_tributacao_municipal: (s as any).codigo_tributacao_municipal || '001',
          c_class_trib_nf:
            ((s as any).c_class_trib_nf === '62000010' ||
            (s as any).codigo_classificacao_tributaria_federal === '62000010'
              ? '000001'
              : (s as any).c_class_trib_nf || (s as any).codigo_classificacao_tributaria_federal) ||
            '000001',
          serie_nfse: s.serie_nfse || '1',
          proximo_numero_nfse: s.proximo_numero_nfse ?? 1,
          ultimo_numero_nfse_autorizado: s.ultimo_numero_nfse_autorizado ?? 0,
          ultimo_numero_nfse_oficial: s.ultimo_numero_nfse_oficial ?? 0,
          serie_nfe: s.serie_nfe || '1',
          proximo_numero_nfe: s.proximo_numero_nfe ?? 1,
          ultimo_numero_nfe_autorizado: s.ultimo_numero_nfe_autorizado ?? 0,
          banco_nome: (s as any).banco_nome || 'Banco Itaú',
          banco_agencia: (s as any).banco_agencia || '0765',
          banco_conta: (s as any).banco_conta || '38017-5',
          banco_chave_pix: (s as any).banco_chave_pix || '34.324.237/0001-40',
          banco_favorecido: (s as any).banco_favorecido || 'RDE de Almeida Engenharia e Seguranca',
          dados_pagamento_nfe:
            (s as any).dados_pagamento_nfe ||
            'Dados para Pagamento: Bco Itau Ag 0765 C/C 38017-5 RDE de Almeida Engenharia e Seguranca CNPJ / PIX 34.324.237/0001-40',
          verificacao_automatica_numeracao: false,
          numeracao_ajuste_manual: Boolean((s as any).numeracao_ajuste_manual),
          numeracao_ajuste_manual_em: (s as any).numeracao_ajuste_manual_em || '',
        })
      }
      // v0.0.915 — esta seção mostra SOMENTE notas fiscais pendentes de emissão:
      // fatura/recebimento REC-xxxx sem numero_provedor fica no Financeiro (painel
      // "Notas da Fatura" da fatura), nunca aqui.
      setDraftInvoices(draftsRes.filter(isNotaFiscalParaModoFiscal))
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao carregar dados fiscais', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // v0.0.1126 — confirmadoAjuste: true quando o usuário confirmou no modal que o
  // Próximo DPS menor que o Último autorizado é um ajuste manual DELIBERADO
  // (ex.: reinício da numeração após faixa duvidosa no provedor). Sem confirmação,
  // abre o modal em vez de salvar; recusa = nada é gravado.
  const handleSaveSettings = async (e?: React.FormEvent, confirmadoAjuste = false) => {
    if (e) e.preventDefault()

    const proximo = Number(formData.proximo_numero_nfse) || 0
    const ultimoAutorizado = Number(formData.ultimo_numero_nfse_autorizado) || 0
    if (ultimoAutorizado > 0 && proximo < ultimoAutorizado && !confirmadoAjuste) {
      // Não bloqueia: abre modal de confirmação do ajuste manual deliberado.
      setConfirmAjusteOpen(true)
      return
    }

    // v0.0.1125 — ajuste manual da numeração: quando o Próximo DPS salvo difere do
    // valor carregado do registro (ou o ajuste menor foi confirmado no modal),
    // marca o ajuste (bool + data/hora) em fiscal_settings. A guarda backend
    // (lib_numeracao_guard.js, v0.0.1124) protege por comparação de valores —
    // este registro é a trilha do ajuste manual.
    const proximoOriginal = Number(settings?.proximo_numero_nfse ?? formData.proximo_numero_nfse)
    const alterouProximo = proximo !== proximoOriginal
    const houveAjusteManual = confirmadoAjuste || alterouProximo
    const payload: Record<string, any> = {
      ...formData,
      numeracao_ajuste_manual: houveAjusteManual ? true : Boolean(formData.numeracao_ajuste_manual),
      numeracao_ajuste_manual_em: houveAjusteManual
        ? alterouProximo
          ? new Date().toISOString()
          : formData.numeracao_ajuste_manual_em || new Date().toISOString()
        : formData.numeracao_ajuste_manual_em || '',
    }

    setSaving(true)
    try {
      if (settings?.id) {
        await pb.collection('fiscal_settings').update(settings.id, payload)
      } else {
        await pb.collection('fiscal_settings').create({
          singleton_key: 'only',
          ...payload,
        })
      }
      toast({ title: 'Configurações fiscais salvas com sucesso!' })
      setConfirmAjusteOpen(false)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao salvar', description: err?.message, variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const handleTestConnection = async () => {
    // Primeiro salva as credenciais atuais
    await handleSaveSettings()

    setTestingConnection(true)
    try {
      const res = await pb.send('/backend/v1/fiscal/test-connection', {
        method: 'POST',
        body: formData,
        // Rotas custom com $apis.requireAuth exigem "Bearer <token>" — o token
        // puro do SDK é rejeitado com 401 (padrão v0.0.871/872).
        headers: {
          Authorization: pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : '',
        },
      })

      if (res.ok) {
        toast({
          title: 'Conexão Estabelecida com Sucesso!',
          description: res.message,
        })
        loadData()
      } else {
        toast({
          title: 'Falha no teste de conexão',
          description: res.error || 'Credenciais inválidas ou serviço inativo.',
          variant: 'destructive',
        })
        loadData()
      }
    } catch (err: any) {
      const msg = err?.data?.error || err?.message || 'Erro ao conectar ao provedor fiscal.'
      toast({
        title: 'Falha no teste de conexão',
        description: msg,
        variant: 'destructive',
      })
      loadData()
    } finally {
      setTestingConnection(false)
    }
  }

  // REGRA PERMANENTE: nenhum caminho de emissão pula o espelho de conferência.
  // "Emitir Agora" abre a PRÉVIA (espelho do endpoint fiscal/espelho, só leitura);
  // a transmissão /fiscal/emit acontece SÓ pelo "Aprovar e Emitir" dentro do modal.
  const abrirPreviaEmissao = async (inv: InvoiceModel) => {
    if (!formData.conectado || formData.provedor === 'nenhum') {
      toast({
        title: 'Provedor Inativo',
        description: 'Conecte um provedor antes de emitir notas reais.',
        variant: 'destructive',
      })
      return
    }

    setEmittingId(inv.id)
    try {
      // GUARDA FISCAL PRÉ-TRANSMISSÃO: se a fatura envolver materiais (NF-e), validar IE x Contribuinte ICMS
      try {
        const invRecord = await pb.collection('invoices').getOne(inv.id, {
          expand: 'cliente',
          $autoCancel: false,
        })
        const isProduto = invRecord.tipo === 'produto' || (invRecord.valor_produtos || 0) > 0
        if (isProduto) {
          let clienteObj = invRecord.expand?.cliente
          if (!clienteObj && invRecord.cliente) {
            clienteObj = await pb
              .collection('customers')
              .getOne(invRecord.cliente, { $autoCancel: false })
              .catch(() => null)
          }
          const checkGuardaIe = validarCoerenciaIeContribuinteDestinatario(clienteObj)
          if (!checkGuardaIe.valido && checkGuardaIe.erro) {
            toast({
              title: 'Emissão Fiscal Bloqueada (Guarda Fiscal)',
              description: checkGuardaIe.erro,
              variant: 'destructive',
            })
            return
          }
        }
      } catch (valErr) {
        console.warn('[FiscalModule] Aviso na validação pré-emissão:', valErr)
      }

      setPreviaInvoice(inv)
      setPreviaTipo(inv.tipo === 'servico' ? 'servico' : 'produto')
      setPreviaOpen(true)
    } finally {
      setEmittingId(null)
    }
  }

  // Chamado APENAS pelo botão "Aprovar e Emitir" dentro do espelho.
  const handleEmitDraft = async () => {
    if (!previaInvoice) return
    const invId = previaInvoice.id
    setEmittingId(invId)
    try {
      const res = await pb.send('/backend/v1/fiscal/emit', {
        method: 'POST',
        body: { invoice_id: invId },
        // "Bearer <token>" explícito: token puro do SDK é rejeitado pelo gate.
        headers: {
          Authorization: pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : '',
        },
      })

      if (res.ok) {
        toast({
          title: 'Nota Fiscal Emitida!',
          description: `Documento gerado: ${res.numero_provedor}`,
        })
        setPreviaOpen(false)
        loadData()
      } else {
        toast({
          title: 'Erro de Emissão',
          description: res.error,
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      const errDetail =
        err?.response?.data?.error ||
        err?.data?.error ||
        err?.response?.error ||
        err?.message ||
        'Não foi possível se comunicar com o servidor fiscal.'
      toast({ title: 'Erro na emissão fiscal', description: errDetail, variant: 'destructive' })
    } finally {
      setEmittingId(null)
    }
  }

  const isConnected = formData.conectado && formData.provedor !== 'nenhum'

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Módulo Fiscal &amp; Emissão de Documentos
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Integração com Nuvem Fiscal, Focus NFe e eNotas, dados da empresa emissora e lista de
            rascunhos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/notas-recebidas">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs font-semibold gap-1.5 border-sky-300 text-sky-900 bg-sky-50 hover:bg-sky-100 shadow-2xs"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-sky-700" />
              Ver Notas Recebidas (DF-e)
            </Button>
          </Link>
          {isConnected ? (
            <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 py-1 px-3 text-xs flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              Provedor Conectado ({formData.provedor.replace('_', ' ').toUpperCase()})
            </Badge>
          ) : (
            <Badge className="bg-amber-100 text-amber-800 border-amber-300 py-1 px-3 text-xs flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              Integração Fiscal Inativa
            </Badge>
          )}
        </div>
      </div>

      {/* Onboarding Notice Banner */}
      {!isConnected && (
        <Card className="border-amber-200 bg-amber-50/70 shadow-sm">
          <CardContent className="p-4 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 mt-0.5 shrink-0" />
            <div className="text-xs text-amber-900 space-y-1">
              <h4 className="font-bold text-amber-950">
                Integração Fiscal Preparada (Aguardando Credenciais)
              </h4>
              <p>
                O sistema está 100% pronto para emissão direta de notas via{' '}
                <strong>Nuvem Fiscal</strong>, <strong>Focus NFe</strong> ou <strong>eNotas</strong>
                . Até que você insira as chaves/tokens abaixo, todas as notas fiscais e faturas
                permanecerão salvas como <strong>Rascunho manual</strong>, permitindo emissão
                posterior com apenas um clique.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Form de Configuração do Provedor */}
      <form onSubmit={handleSaveSettings} className="space-y-6">
        {/* Escolha do Provedor */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Key className="h-4 w-4 text-teal-700" />
              1. Provedor de Emissão Fiscal
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Escolha a API autorizada para emissão de NF-e (Produtos) e NFS-e (Serviços).
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Nuvem Fiscal */}
              <div
                onClick={() => setFormData({ ...formData, provedor: 'nuvem_fiscal' })}
                className={`p-4 rounded-lg border-2 cursor-pointer transition-all ${
                  formData.provedor === 'nuvem_fiscal'
                    ? 'border-teal-700 bg-teal-50/50 shadow-sm'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-xs text-slate-900">Nuvem Fiscal</span>
                  <div
                    className={`h-3 w-3 rounded-full border ${formData.provedor === 'nuvem_fiscal' ? 'bg-teal-700 border-teal-700' : 'border-slate-300'}`}
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Emissão simplificada com suporte a NF-e e NFS-e Nacional.
                </p>
              </div>

              {/* Focus NFe */}
              <div
                onClick={() => setFormData({ ...formData, provedor: 'focus_nfe' })}
                className={`p-4 rounded-lg border-2 cursor-pointer transition-all ${
                  formData.provedor === 'focus_nfe'
                    ? 'border-teal-700 bg-teal-50/50 shadow-sm'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-xs text-slate-900">Focus NFe</span>
                  <div
                    className={`h-3 w-3 rounded-full border ${formData.provedor === 'focus_nfe' ? 'bg-teal-700 border-teal-700' : 'border-slate-300'}`}
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Gateway completo com ampla cobertura de prefeituras e SEFAZ.
                </p>
              </div>

              {/* eNotas */}
              <div
                onClick={() => setFormData({ ...formData, provedor: 'enotas' })}
                className={`p-4 rounded-lg border-2 cursor-pointer transition-all ${
                  formData.provedor === 'enotas'
                    ? 'border-teal-700 bg-teal-50/50 shadow-sm'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-xs text-slate-900">eNotas</span>
                  <div
                    className={`h-3 w-3 rounded-full border ${formData.provedor === 'enotas' ? 'bg-teal-700 border-teal-700' : 'border-slate-300'}`}
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Especializado em automação de notas de serviço e recorrência.
                </p>
              </div>
            </div>

            {/* Credenciais Específicas */}
            <div className="pt-2">
              <div className="space-y-1.5 mb-3">
                <Label className="text-xs font-semibold text-slate-700">Ambiente de Operação</Label>
                <Select
                  value={formData.ambiente}
                  onValueChange={(val: any) => setFormData({ ...formData, ambiente: val })}
                >
                  <SelectTrigger className="h-9 text-xs w-60">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="homologacao">
                      Homologação (Testes / Sem valor fiscal)
                    </SelectItem>
                    <SelectItem value="producao">Produção (Notas Oficiais SEFAZ)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {formData.provedor === 'nuvem_fiscal' && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    API Token Nuvem Fiscal (Bearer Key)
                  </Label>
                  <Input
                    type="password"
                    value={formData.token_nuvem_fiscal}
                    onChange={(e) =>
                      setFormData({ ...formData, token_nuvem_fiscal: e.target.value })
                    }
                    placeholder="Insira seu token da Nuvem Fiscal..."
                    className="h-9 text-xs font-mono"
                  />
                </div>
              )}

              {formData.provedor === 'focus_nfe' && (
                <div className="space-y-3">
                  <div className="rounded-md bg-sky-50 border border-sky-200 p-3 text-[11px] text-sky-900 leading-relaxed">
                    <span className="font-semibold text-sky-950 block mb-0.5">
                      Como obter seus tokens no Painel da Focus NFe:
                    </span>
                    Acesse o <strong>Painel da Focus NFe</strong> &gt; menu{' '}
                    <strong>Painel API</strong> &gt; <strong>Tokens</strong>. Copie o token de
                    homologação (para testes) e o token de produção (para emissão real). A Focus NFe
                    utiliza autenticação HTTP Basic com o token como usuário e senha em branco.
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold text-slate-700">
                          Token de Homologação (Focus NFe)
                        </Label>
                        <span className="text-[10px] text-slate-500 font-medium">Testes</span>
                      </div>
                      <Input
                        type="password"
                        value={formData.token_homologacao_focus}
                        onChange={(e) =>
                          setFormData({ ...formData, token_homologacao_focus: e.target.value })
                        }
                        placeholder="Token de Homologação (ex: wI8q...)"
                        className="h-9 text-xs font-mono"
                      />
                      <p className="text-[11px] text-slate-500">
                        Usado no ambiente de Homologação para testes (documentos sem validade
                        fiscal).
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold text-slate-700">
                          Token de Produção da Empresa (Focus NFe)
                        </Label>
                        <span className="text-[10px] text-emerald-600 font-semibold">
                          Emissão Oficial
                        </span>
                      </div>
                      <Input
                        type="password"
                        value={formData.token_producao_focus}
                        onChange={(e) =>
                          setFormData({ ...formData, token_producao_focus: e.target.value })
                        }
                        placeholder="Token de Produção da Empresa..."
                        className="h-9 text-xs font-mono"
                      />
                      <p className="text-[11px] text-slate-500">
                        Token da empresa emitente (usado no envio diário de NF-e e NFS-e).
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {formData.provedor === 'enotas' && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    API Key eNotas Gateway
                  </Label>
                  <Input
                    type="password"
                    value={formData.token_enotas}
                    onChange={(e) => setFormData({ ...formData, token_enotas: e.target.value })}
                    placeholder="Chave de API do eNotas..."
                    className="h-9 text-xs font-mono"
                  />
                </div>
              )}
            </div>

            {/* Status da Última Conexão / Diagnóstico */}
            {formData.motivo_conexao && (
              <div
                className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
                  isConnected
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50/70 border-amber-200 text-amber-900'
                }`}
              >
                {isConnected ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                )}
                <div className="space-y-0.5">
                  <div className="font-semibold">
                    {isConnected ? 'Status da Conexão: Ativa' : 'Diagnóstico da Conexão:'}
                  </div>
                  <div className="text-[11px] leading-relaxed break-words font-mono">
                    {formData.motivo_conexao}
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-3 pt-2">
              <Button
                type="button"
                onClick={handleTestConnection}
                disabled={testingConnection || formData.provedor === 'nenhum'}
                variant="outline"
                className="text-xs border-teal-300 text-teal-800 hover:bg-teal-50"
              >
                {testingConnection ? (
                  <>
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> Testando...
                  </>
                ) : (
                  <>
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Testar Conexão com Provedor
                  </>
                )}
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                ) : (
                  <Save className="h-3.5 w-3.5 mr-1.5" />
                )}
                Salvar Credenciais
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Controle de Séries e Numeração Fiscal (NFS-e e NF-e) */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Hash className="h-4 w-4 text-teal-700" />
                  2. Séries e Numeração Fiscal Oficial (NFS-e e NF-e)
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Gerencie as séries e a contagem sequencial para emissões fiscais. Os campos de
                  próxima nota são a fonte da verdade oficial e devem ser conferidos manualmente
                  antes de cada emissão.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg text-xs text-amber-950 leading-relaxed">
              <strong className="text-amber-900 font-semibold block mb-0.5">
                Conferência Manual de Numeração (Decisão Operacional):
              </strong>
              A verificação automática prévia de numeração na Focus/SEFAZ foi desativada por decisão
              do usuário em 27/10/2026. A conferência do próximo número sequencial (NFS-e e NF-e) é
              feita manualmente pelo usuário aqui antes de cada emissão. Ao autorizar cada nota com
              sucesso, o sistema avança o próximo número automaticamente.
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Bloco NFS-e (Serviços) */}
              <div className="p-3.5 border border-blue-200 rounded-lg bg-blue-50/40 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-blue-100">
                  <div className="font-bold text-xs text-blue-950 flex items-center gap-1.5">
                    <Badge
                      variant="outline"
                      className="border-blue-400 text-blue-900 bg-blue-100/60 text-[10px] font-bold"
                    >
                      NFS-e
                    </Badge>
                    <span>Serviços Municipais (Prefeitura de SP)</span>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 text-xs">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">Série RPS</Label>
                    <Input
                      disabled={!canEditFiscal}
                      value={formData.serie_nfse}
                      onChange={(e) => setFormData({ ...formData, serie_nfse: e.target.value })}
                      placeholder="Ex: 1 ou NFS"
                      className="h-8 text-xs font-mono font-bold disabled:opacity-60 disabled:bg-slate-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label
                      className="text-[11px] font-semibold text-slate-700 flex items-center justify-between"
                      title="Código de tributação municipal (3 dígitos — padrão NFS-e Nacional / cTribMun)"
                    >
                      <span>Cód. Trib. Mun.</span>
                    </Label>
                    <Input
                      disabled={!canEditFiscal}
                      maxLength={3}
                      value={formData.codigo_tributacao_municipal}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          codigo_tributacao_municipal: e.target.value
                            .replace(/\D/g, '')
                            .slice(0, 3),
                        })
                      }
                      placeholder="Ex: 001"
                      title="Código de tributação municipal (3 dígitos — padrão NFS-e Nacional)"
                      className="h-8 text-xs font-mono font-bold text-teal-800 disabled:opacity-60 disabled:bg-slate-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label
                      className="text-[11px] font-semibold text-slate-700 flex items-center justify-between"
                      title="Classificação Tributária Federal (cClassTrib / Reforma Tributária IBS/CBS — padrão 6 dígitos: 000001 Tributação Integral)"
                    >
                      <span>Trib. Fed. (cClassTrib)</span>
                    </Label>
                    <Input
                      disabled={!canEditFiscal}
                      maxLength={6}
                      value={formData.c_class_trib_nf}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          c_class_trib_nf: e.target.value.replace(/\D/g, '').slice(0, 6),
                        })
                      }
                      placeholder="Ex: 000001"
                      title="Classificação Tributária Federal cClassTrib para o bloco trib da NFS-e Nacional (exatamente 6 dígitos, ex: 000001)"
                      className="h-8 text-xs font-mono font-bold text-teal-800 disabled:opacity-60 disabled:bg-slate-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700 flex items-center justify-between">
                      <span>Próximo DPS (serviço)</span>
                      {!canEditFiscal && (
                        <span className="text-[9px] text-slate-400 font-normal">Apenas Admin</span>
                      )}
                    </Label>
                    <Input
                      type="number"
                      min={1}
                      disabled={!canEditFiscal}
                      value={formData.proximo_numero_nfse}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          proximo_numero_nfse: parseInt(e.target.value, 10) || 1,
                        })
                      }
                      title={
                        canEditFiscal
                          ? 'Defina o número do próximo DPS/RPS que será enviado ao Ambiente Nacional da NFS-e'
                          : 'Apenas administradores e gestores podem editar'
                      }
                      className="h-8 text-xs font-mono font-bold text-blue-900 disabled:opacity-60 disabled:bg-slate-100"
                    />
                    {formData.numeracao_ajuste_manual && (
                      <span
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-800 bg-amber-100/70 border border-amber-300 rounded px-1.5 py-0.5 w-fit"
                        title="Próximo DPS definido manualmente nesta tela — automações do sistema não reduzem este valor"
                      >
                        Ajuste manual
                        {formData.numeracao_ajuste_manual_em
                          ? ` em ${formatAdjustDate(formData.numeracao_ajuste_manual_em)}`
                          : ''}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1">
                    <Label
                      className="text-[11px] font-semibold text-slate-500"
                      title="Último RPS/DPS interno autorizado no emissor local"
                    >
                      Último DPS autorizado
                    </Label>
                    <div
                      className="h-8 px-2.5 flex items-center rounded border border-slate-200 bg-white/80 font-mono text-xs font-semibold text-slate-700"
                      title={`DPS/RPS interno: ${formData.ultimo_numero_nfse_autorizado > 0 ? formData.ultimo_numero_nfse_autorizado : 'Nenhum'}`}
                    >
                      {formData.ultimo_numero_nfse_autorizado > 0
                        ? formData.ultimo_numero_nfse_autorizado
                        : '—'}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label
                      className="text-[11px] font-semibold text-blue-800"
                      title="Número oficial da última NFS-e chancelado pela Prefeitura / Ambiente Nacional NFS-e"
                    >
                      Última Nota Oficial
                    </Label>
                    <div
                      className="h-8 px-2.5 flex items-center rounded border border-blue-200 bg-blue-50/70 font-mono text-xs font-bold text-blue-900"
                      title={`Número oficial da NFS-e chancelada pela Prefeitura/Receita Federal: ${formData.ultimo_numero_nfse_oficial > 0 ? formData.ultimo_numero_nfse_oficial : 'Nenhum'}`}
                    >
                      {formData.ultimo_numero_nfse_oficial > 0
                        ? formData.ultimo_numero_nfse_oficial
                        : '—'}
                    </div>
                  </div>
                </div>
                <div className="mt-2 pt-2 border-t border-blue-100/60 flex items-center justify-between text-[11px] text-blue-900/80">
                  <span>
                    Identificação NFS-e:{' '}
                    <strong>
                      {formData.ultimo_numero_nfse_autorizado > 0
                        ? `Último DPS autorizado: ${formData.ultimo_numero_nfse_autorizado} · Próximo DPS: ${formData.proximo_numero_nfse}`
                        : `Próximo DPS: ${formData.proximo_numero_nfse}`}
                    </strong>
                  </span>
                  <span>
                    Nota Oficial:{' '}
                    <strong>
                      {formData.ultimo_numero_nfse_oficial > 0
                        ? `Última Nota Oficial: ${formData.ultimo_numero_nfse_oficial}`
                        : 'Ainda não chancelada'}
                    </strong>
                  </span>
                </div>
              </div>

              {/* Bloco NF-e (Materiais/Produtos) */}
              <div className="p-3.5 border border-amber-200 rounded-lg bg-amber-50/40 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-amber-100">
                  <div className="font-bold text-xs text-amber-950 flex items-center gap-1.5">
                    <Badge
                      variant="outline"
                      className="border-amber-400 text-amber-900 bg-amber-100/60 text-[10px] font-bold"
                    >
                      NF-e
                    </Badge>
                    <span>Materiais / Comércio (SEFAZ Estadual)</span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">Série NF-e</Label>
                    <Input
                      disabled={!canEditFiscal}
                      value={formData.serie_nfe}
                      onChange={(e) => setFormData({ ...formData, serie_nfe: e.target.value })}
                      placeholder="Ex: 1"
                      className="h-8 text-xs font-mono font-bold disabled:opacity-60 disabled:bg-slate-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700 flex items-center justify-between">
                      <span>Próxima NF-e (materiais)</span>
                      {!canEditFiscal && (
                        <span className="text-[9px] text-slate-400 font-normal">Apenas Admin</span>
                      )}
                    </Label>
                    <Input
                      type="number"
                      min={1}
                      disabled={!canEditFiscal}
                      value={formData.proximo_numero_nfe}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          proximo_numero_nfe: parseInt(e.target.value, 10) || 1,
                        })
                      }
                      title={
                        canEditFiscal
                          ? 'Defina a numeração da próxima NF-e (fonte da verdade para continuidade de sistema anterior)'
                          : 'Apenas administradores e gestores podem editar'
                      }
                      className="h-8 text-xs font-mono font-bold text-amber-900 disabled:opacity-60 disabled:bg-slate-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-500">
                      Último Autorizado
                    </Label>
                    <div className="h-8 px-2.5 flex items-center rounded border border-slate-200 bg-white/80 font-mono text-xs font-semibold text-slate-700">
                      {formData.ultimo_numero_nfe_autorizado > 0
                        ? formData.ultimo_numero_nfe_autorizado
                        : '—'}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end pt-1 border-t border-slate-100">
              <Button
                type="submit"
                disabled={saving}
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                ) : (
                  <Save className="h-3.5 w-3.5 mr-1.5" />
                )}
                Salvar Numeração &amp; Séries
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Dados da Empresa Emissora */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900 flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Building className="h-4 w-4 text-teal-700" />
                3. Dados Fiscais &amp; Bancários da Empresa Emissora
              </span>
              <Button
                type="submit"
                size="sm"
                disabled={saving}
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs h-7"
              >
                {saving ? (
                  <Loader2 className="h-3 w-3 animate-spin mr-1" />
                ) : (
                  <Save className="h-3 w-3 mr-1" />
                )}
                Salvar Dados
              </Button>
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Razão Social</Label>
              <Input
                value={formData.empresa_razao_social}
                onChange={(e) => setFormData({ ...formData, empresa_razao_social: e.target.value })}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">CNPJ</Label>
              <Input
                value={formData.empresa_cnpj}
                onChange={(e) =>
                  setFormData({ ...formData, empresa_cnpj: formatCPFCNPJ(e.target.value) })
                }
                className="h-9 text-xs font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Inscrição Estadual (IE)
              </Label>
              <Input
                value={formData.empresa_ie}
                onChange={(e) => setFormData({ ...formData, empresa_ie: e.target.value })}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Inscrição Municipal (IM)
              </Label>
              <Input
                value={formData.empresa_im}
                onChange={(e) => setFormData({ ...formData, empresa_im: e.target.value })}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Regime Tributário (Item 12)
              </Label>
              <Select
                value={formData.regime_tributario}
                onValueChange={(val: any) => setFormData({ ...formData, regime_tributario: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Simples Nacional">Simples Nacional</SelectItem>
                  <SelectItem value="Lucro Presumido">Lucro Presumido</SelectItem>
                  <SelectItem value="Lucro Real">Lucro Real</SelectItem>
                  <SelectItem value="MEI">MEI (Microempreendedor)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Item 12: Adequação ao Simples Nacional */}
            {formData.regime_tributario === 'Simples Nacional' && (
              <>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-blue-900">
                    Anexo do Simples Nacional (Item 12)
                  </Label>
                  <Select
                    value={formData.simples_anexo}
                    onValueChange={(val: any) => setFormData({ ...formData, simples_anexo: val })}
                  >
                    <SelectTrigger className="h-9 text-xs border-blue-300">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Anexo I (Comércio)">
                        Anexo I (Comércio - Venda Materiais)
                      </SelectItem>
                      <SelectItem value="Anexo II (Indústria)">Anexo II (Indústria)</SelectItem>
                      <SelectItem value="Anexo III (Serviços)">
                        Anexo III (Serviços Instalação / CFTV)
                      </SelectItem>
                      <SelectItem value="Anexo IV (Construção/Vigilância)">
                        Anexo IV (Construção Civil)
                      </SelectItem>
                      <SelectItem value="Anexo V (Tecnologia/Engenharia)">
                        Anexo V (Engenharia & TI)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-blue-900">
                    Alíquota Efetiva do Simples (%)
                  </Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={formData.simples_aliquota_efetiva}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        simples_aliquota_efetiva: parseFloat(e.target.value) || 0,
                      })
                    }
                    placeholder="Ex: 6.00"
                    className="h-9 text-xs font-mono font-bold text-blue-900 border-blue-300"
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Alíquota ICMS Padrão (%)
              </Label>
              <Input
                type="number"
                step="0.1"
                value={formData.aliquota_padrao_icms}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    aliquota_padrao_icms: parseFloat(e.target.value) || 0,
                  })
                }
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Alíquota IPI Padrão (%)
              </Label>
              <Input
                type="number"
                step="0.1"
                value={formData.aliquota_padrao_ipi}
                onChange={(e) =>
                  setFormData({ ...formData, aliquota_padrao_ipi: parseFloat(e.target.value) || 0 })
                }
                className="h-9 text-xs"
              />
            </div>

            {/* Dados Bancários & PIX para Informações Complementares da NF-e */}
            <div className="md:col-span-3 space-y-3 pt-4 border-t border-slate-100 bg-slate-50/60 p-3.5 rounded-lg border border-slate-200">
              <div>
                <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <CreditCard className="h-3.5 w-3.5 text-teal-700" />
                  Dados Bancários &amp; PIX para Pagamento no DANFE (NF-e de Materiais)
                </Label>
                <p className="text-[11px] text-slate-500">
                  Esses dados são impressos automaticamente nas{' '}
                  <strong>Informações Complementares</strong> do DANFE da NF-e junto aos vencimentos
                  (modelo aprovado da NF-e 24689).
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-slate-700">Banco</Label>
                  <Input
                    value={formData.banco_nome}
                    onChange={(e) => setFormData({ ...formData, banco_nome: e.target.value })}
                    placeholder="Ex: Banco Itaú"
                    className="h-8 text-xs bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-slate-700">Agência</Label>
                  <Input
                    value={formData.banco_agencia}
                    onChange={(e) => setFormData({ ...formData, banco_agencia: e.target.value })}
                    placeholder="Ex: 0765"
                    className="h-8 text-xs font-mono bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-slate-700">Conta Corrente</Label>
                  <Input
                    value={formData.banco_conta}
                    onChange={(e) => setFormData({ ...formData, banco_conta: e.target.value })}
                    placeholder="Ex: 38017-5"
                    className="h-8 text-xs font-mono bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-slate-700">
                    Chave PIX / CNPJ
                  </Label>
                  <Input
                    value={formData.banco_chave_pix}
                    onChange={(e) => setFormData({ ...formData, banco_chave_pix: e.target.value })}
                    placeholder="Ex: 34.324.237/0001-40"
                    className="h-8 text-xs font-mono bg-white"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">
                  Favorecido / Titular
                </Label>
                <Input
                  value={formData.banco_favorecido}
                  onChange={(e) => setFormData({ ...formData, banco_favorecido: e.target.value })}
                  placeholder="Ex: RDE de Almeida Engenharia e Seguranca"
                  className="h-8 text-xs bg-white"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700 flex items-center justify-between">
                  <span>Texto Personalizado para o DANFE (opcional)</span>
                  <span className="text-[10px] text-slate-400 font-normal">
                    Se vazio, será montado automaticamente com os campos acima
                  </span>
                </Label>
                <Input
                  value={formData.dados_pagamento_nfe}
                  onChange={(e) =>
                    setFormData({ ...formData, dados_pagamento_nfe: e.target.value })
                  }
                  placeholder="Ex: Dados para Pagamento: Bco Itau Ag 0765 C/C 38017-5 RDE de Almeida Engenharia e Seguranca CNPJ / PIX 34.324.237/0001-40"
                  className="h-8 text-xs font-mono text-slate-700 bg-white"
                />
              </div>
            </div>

            {/* CNAEs da Empresa Emissora para vinculação nos Serviços */}
            <div className="md:col-span-3 space-y-3 pt-3 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-xs font-semibold text-slate-900">
                    CNAEs Cadastrados da Empresa (Atividades Econômicas)
                  </Label>
                  <p className="text-[11px] text-slate-500">
                    CNAEs autorizados no CNPJ para emissão de NFS-e municipal. Aparecerão como
                    sugestão rápida no cadastro de serviços.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-teal-800">CNAE Principal</Label>
                  <Input
                    value={formData.cnae_principal}
                    onChange={(e) => setFormData({ ...formData, cnae_principal: e.target.value })}
                    placeholder="Ex: 43.21-5-00"
                    className="h-9 text-xs font-mono font-bold text-teal-900 border-teal-300"
                  />
                  <span className="text-[10px] text-slate-400">Atividade principal do CNPJ</span>
                </div>

                <div className="md:col-span-2 space-y-2">
                  <Label className="text-xs font-semibold text-slate-700">CNAEs Secundários</Label>
                  <div className="flex flex-wrap gap-1.5 items-center">
                    {formData.cnaes_secundarios.map((c, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 bg-slate-100 text-slate-800 text-xs px-2.5 py-1 rounded font-mono border border-slate-200"
                      >
                        {c}
                        <button
                          type="button"
                          onClick={() => {
                            setFormData({
                              ...formData,
                              cnaes_secundarios: formData.cnaes_secundarios.filter(
                                (_, i) => i !== idx,
                              ),
                            })
                          }}
                          className="text-slate-400 hover:text-rose-600 ml-1"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>

                  <div className="flex gap-2 items-center pt-1">
                    <Input
                      value={novoCnae}
                      onChange={(e) => setNovoCnae(e.target.value)}
                      placeholder="Ex: 80.20-0-01"
                      className="h-8 text-xs font-mono max-w-[200px]"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (
                          novoCnae.trim() &&
                          !formData.cnaes_secundarios.includes(novoCnae.trim())
                        ) {
                          setFormData({
                            ...formData,
                            cnaes_secundarios: [...formData.cnaes_secundarios, novoCnae.trim()],
                          })
                          setNovoCnae('')
                        }
                      }}
                      className="h-8 text-xs"
                    >
                      + Adicionar CNAE
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </form>

      {/* v0.0.1126 — Modal de confirmação de ajuste manual deliberado da numeração
          de DPS: Próximo DPS menor que o Último autorizado pode colidir com número
          já chancelado no provedor; o usuário decide consciente. Recusar = nada salva. */}
      <Dialog
        open={confirmAjusteOpen}
        onOpenChange={(open) => !open && setConfirmAjusteOpen(false)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm font-bold text-amber-900">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Ajuste manual de numeração de DPS — confirmar?
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 space-y-2 pt-1">
              <span className="block">
                Próximo DPS (
                <strong className="font-mono">{Number(formData.proximo_numero_nfse) || 0}</strong>)
                é menor que o Último DPS autorizado (
                <strong className="font-mono">
                  {Number(formData.ultimo_numero_nfse_autorizado) || 0}
                </strong>
                ).
              </span>
              <span className="block">
                Isso caracteriza um ajuste manual deliberado da numeração (ex.: reinício após faixa
                duvidosa no provedor) e pode <strong>colidir com número já autorizado</strong> no
                Ambiente Nacional. As automações do sistema não reduzirão este valor (guarda
                backend), e a marca "Ajuste manual" com data/hora será registrada.
              </span>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => setConfirmAjusteOpen(false)}
            >
              Cancelar (não salvar)
            </Button>
            <Button
              type="button"
              disabled={saving}
              onClick={() => handleSaveSettings(undefined, true)}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
              ) : (
                <Save className="h-3.5 w-3.5 mr-1.5" />
              )}
              Confirmar e salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Lista de Faturas em Rascunho Prontas para Emissão */}
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-sm font-semibold text-slate-900">
              Faturas Pendentes de Emissão Fiscal
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Notas fiscais (Rascunho ou Emitidas sem registro fiscal) prontas para transmissão ao
              provedor. REC com lado fiscal preparado (status Pendente) aparece aqui para emissão
              direta; REC antiga sem lado fiscal nenhum segue exclusivamente no Financeiro ("Notas
              da Fatura").
            </CardDescription>
          </div>
          <span className="text-xs font-semibold text-slate-600">
            {draftInvoices.length} pendente(s)
          </span>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Número</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Status / Fin.</th>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3 text-right">Valor</th>
                  <th className="px-4 py-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {draftInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3.5 font-mono font-semibold text-teal-900">
                      {inv.numero}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-800">
                      {inv.expand?.cliente?.nome_razao || '-'}
                    </td>
                    <td className="px-4 py-3.5 uppercase text-slate-500">
                      {inv.tipo === 'servico' ? 'NFS-e (Serviço)' : 'NF-e (Produto)'}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-col gap-1 items-start">
                        <span className="text-[11px] font-medium text-slate-600">
                          {inv.status || 'Rascunho'}
                        </span>
                        {inv.lancamento_financeiro_auto && (
                          <Badge
                            className="bg-emerald-50 text-emerald-800 border border-emerald-300 text-[10px] gap-1 font-semibold"
                            title={
                              inv.financeiro_status_detalhe ||
                              'Receita lançada automaticamente no Financeiro'
                            }
                          >
                            <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                            Financeiro: lançado automaticamente
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-slate-500">{formatDate(inv.data_emissao)}</td>
                    <td className="px-4 py-3.5 text-right font-bold text-slate-900 font-mono">
                      {formatCurrency(inv.valor)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Button
                        size="sm"
                        disabled={emittingId === inv.id || !isConnected}
                        onClick={() => abrirPreviaEmissao(inv)}
                        className={`h-7 text-xs ${
                          isConnected
                            ? 'bg-teal-700 hover:bg-teal-800 text-white'
                            : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                        }`}
                        title={
                          isConnected ? 'Emitir nota agora' : 'Conecte um provedor para habilitar'
                        }
                      >
                        {emittingId === inv.id ? (
                          <Loader2 className="h-3 w-3 animate-spin mr-1" />
                        ) : (
                          <Send className="h-3 w-3 mr-1" />
                        )}
                        Emitir Agora
                      </Button>
                    </td>
                  </tr>
                ))}
                {!loading && draftInvoices.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      Nenhuma fatura pendente de transmissão fiscal.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* ESPELHO DE CONFERÊNCIA PRÉ-EMISSÃO — único caminho para transmitir */}
      <PreviaConferenciaNotaModal
        open={previaOpen}
        onOpenChange={setPreviaOpen}
        invoice={previaInvoice}
        targetTipo={previaTipo}
        onConfirmarEmitir={handleEmitDraft}
      />
    </div>
  )
}
