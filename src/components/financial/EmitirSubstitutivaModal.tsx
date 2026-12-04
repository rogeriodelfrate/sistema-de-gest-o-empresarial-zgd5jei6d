/**
 * EmitirSubstitutivaModal — NFS-e Substitutiva (Padrão Nacional, tpAtoDPS=4).
 *
 * Abre pré-preenchido com os dados da nota ORIGINAL (cliente, código do serviço,
 * valor total) e uma discriminação/descrição EDITÁVEL. Exige justificativa.
 * Confirmar chama a rota backend POST /backend/v1/fiscal/nfse/substitutiva com o
 * id da nota original + nova_discriminacao + justificativa; o retorno (ok ou
 * erro) é exibido no próprio modal. Autenticação via fetch com header
 * "Bearer <token>" explícito (v0.0.872) — o token PURO injetado pelo pb.send
 * fez o gate $apis.requireAuth() da rota rejeitar com 401 (mesma causa do 401
 * de emissão corrigido na v0.0.871; padrão da rota de comprovante).
 */
import { useEffect, useMemo, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { Loader2, FileEdit, CheckCircle2, AlertTriangle, ExternalLink } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { resolveBackendBaseUrl } from '@/lib/backendUrlRuntime'
import type { InvoiceModel } from '@/types/erp'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { PreviaConferenciaNotaModal } from '@/components/financial/PreviaConferenciaNotaModal'

const SUBSTITUTIVA_ENDPOINT = '/backend/v1/fiscal/nfse/substitutiva'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** NOTA ORIGINAL autorizada que será substituída */
  invoice: InvoiceModel
  /** Chamado após sucesso (para recarregar a lista) */
  onSucesso?: () => void
}

interface SubstitutivaResponse {
  ok?: boolean
  dry_run?: boolean
  mensagem?: string
  /** campo padrão das rotas do projeto (hook: negar/status/rejeicao) */
  error?: string
  /** PocketBase devolve o motivo em message quando o hook usa e.json(status, {...}) */
  message?: string
  erro?: string
  detalhe?: string
  status?: string
  motivo?: string
  ref_focus?: string
  ambiente?: string
  caminho?: string
  forma_substituicao?: string
  substituta_id?: string
  numero_substituta?: string
  url_pdf?: string
}

/**
 * REGRA PERMANENTE DO USUÁRIO: erros de endpoint aparecem com a MENSAGEM REAL no
 * modal — nunca "Something went wrong" genérico. O pb.send lança ClientResponseError
 * quando o status não é 2xx: o body JSON do hook (error/message/erro/motivo) fica em
 * e.response; o e.message do SDK é justamente o genérico "Something went wrong."
 */
function extrairMensagemErro(e: any, json?: SubstitutivaResponse | null): string {
  // ClientResponseError: o body JSON do hook pode chegar em e.response (objeto) ou,
  // em algumas versões do SDK, serializado em e.response.data — cobrir os dois.
  const doBody = json || e?.response || e?.response?.data || {}
  const candidatos = [
    doBody?.error,
    doBody?.erro,
    doBody?.motivo,
    doBody?.message,
    doBody?.mensagem,
    doBody?.detalhe,
    typeof doBody === 'string' ? doBody : '',
    e?.originalError?.message,
    e?.data?.message,
  ].filter(
    (v) => typeof v === 'string' && v.trim() !== '' && !/^something went wrong/i.test(v.trim()),
  )
  if (candidatos.length > 0) return String(candidatos[0])
  // Último recurso antes do genérico: URL da rota dá contexto mínimo do que falhou
  const rota = e?.url || e?.config?.url || ''
  if (rota) return `Erro do backend (rota ${rota}, status ${e?.status ?? '?'})`
  return e?.message || 'Erro desconhecido ao chamar o backend'
}

function clienteNome(inv: InvoiceModel): string {
  const viaExpand = (inv as any)?.expand?.cliente?.nome_razao
  if (viaExpand) return String(viaExpand)
  return ''
}

function codigoServico(inv: InvoiceModel): string {
  const itens = Array.isArray((inv as any)?.expand?.fatura_itens)
    ? (inv as any).expand.fatura_itens
    : []
  const cands = [
    (inv as any)?.codigo_servico_municipal,
    (inv as any)?.item_lista_servico,
    (inv as any)?.codigo_tributario_municipio,
    // mesmo fallback do hook (fonte da verdade): invoice_items.codigo_municipal
    itens[0]?.codigo_municipal,
    itens[0]?.codigo_servico_municipal,
    itens[0]?.item_codigo_tributario,
    itens[0]?.codigo_tributario,
  ].filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
  return String(cands[0] ?? '')
}

function discriminacaoOriginal(inv: InvoiceModel): string {
  const itens = Array.isArray((inv as any)?.expand?.fatura_itens)
    ? (inv as any).expand.fatura_itens
    : []
  if (itens.length > 0) {
    return itens
      .map((it: any) => {
        const desc = String(it.descricao || it.item_descricao || '').trim()
        const qtd = Number(it.quantidade ?? 1) || 1
        const vu = Number(it.valor_unitario ?? it.valor ?? 0)
        if (!desc) return ''
        return qtd > 1 || vu > 0 ? `${qtd}x ${desc} — ${formatCurrency(vu * qtd)}` : desc
      })
      .filter(Boolean)
      .join('\n')
  }
  return String((inv as any)?.discriminacao || (inv as any)?.observacoes || '')
}

export function EmitirSubstitutivaModal({ open, onOpenChange, invoice, onSucesso }: Props) {
  const [discriminacao, setDiscriminacao] = useState('')
  const [justificativa, setJustificativa] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [resultado, setResultado] = useState<SubstitutivaResponse | null>(null)
  const [erroRede, setErroRede] = useState<string | null>(null)

  const original = useMemo(() => {
    const refs = String(invoice?.numero_provedor || invoice?.numero || '')
      .split(';')
      .map((r) => r.trim())
      .filter(Boolean)
    return {
      id: invoice?.id || '',
      numero: String(invoice?.numero || ''),
      refFiscal: refs[0] || '',
      cliente: clienteNome(invoice),
      codigo: codigoServico(invoice),
      valor: Number(invoice?.valor ?? 0),
      data: invoice?.created ? formatDate(invoice.created) : '',
      ambiente: (invoice as any)?.ambiente || '',
      discriminacao: discriminacaoOriginal(invoice),
    }
  }, [invoice])

  // Reset a cada abertura: pré-preenche com dados da original
  useEffect(() => {
    if (open) {
      setDiscriminacao(original.discriminacao)
      setJustificativa('')
      setResultado(null)
      setErroRede(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, invoice?.id])

  const podeEnviar =
    !enviando &&
    discriminacao.trim().length > 0 &&
    justificativa.trim().length > 0 &&
    original.id !== ''

  const handleConfirmar = async () => {
    setEnviando(true)
    setResultado(null)
    setErroRede(null)
    try {
      let json: SubstitutivaResponse | null = null
      // Mesmo formato da rota de comprovante (ComprovanteBaixaSection):
      // "Bearer <token>" explícito — o token puro do pb.send fez o gate
      // $apis.requireAuth() rejeitar com 401.
      const token = pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : ''
      try {
        const baseUrl = await resolveBackendBaseUrl()
        const res = await fetch(`${baseUrl}${SUBSTITUTIVA_ENDPOINT}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: token,
          },
          body: JSON.stringify({
            invoice_id: original.id,
            nova_discriminacao: discriminacao.trim(),
            justificativa: justificativa.trim(),
          }),
        })
        json = (await res.json().catch(() => null)) as SubstitutivaResponse | null
        if (!res.ok) {
          const msgBase = extrairMensagemErro(null, json)
          setResultado(json)
          setErroRede(`Falha na emissão (status ${res.status}): ${msgBase}`)
          return
        }
      } catch (e: any) {
        // 4xx/5xx: o body JSON do hook vem em e.response — extrair a mensagem real
        json = (e?.response as SubstitutivaResponse) || null
        setErroRede(extrairMensagemErro(e, json))
        setResultado(json)
        return
      }
      if (json && json.ok === false) {
        setResultado(json)
        setErroRede(extrairMensagemErro(null, json))
      } else {
        setResultado(json)
        onSucesso?.()
      }
    } catch (e: any) {
      setErroRede(extrairMensagemErro(e))
    } finally {
      setEnviando(false)
    }
  }

  /**
   * Estado PENDENTE (v0.0.883): o hook responde ok:true com status
   * 'processando_autorizacao' quando o Focus aceitou a nota e está processando.
   * Isso é uma pendência EM ANDAMENTO — nunca erro vermelho. O sistema consulta
   * o provedor sozinho (consulta em massa) e atualiza a fatura pré-criada.
   */
  const pendenciaProcessando = Boolean(
    resultado && String(resultado.status || '') === 'processando_autorizacao',
  )

  // Prévia de conferência (v0.0.930): "Confirmar substitutiva" abre a prévia;
  // só o "Confirmar e Emitir" da prévia chama handleConfirmar (transmissão).
  const [previaAberta, setPreviasAberta] = useState(false)
  useEffect(() => {
    if (!open) setPreviasAberta(false)
  }, [open])
  const sucesso = Boolean(
    resultado &&
    resultado.ok !== false &&
    !erroRede &&
    !pendenciaProcessando &&
    (resultado.dry_run || !!resultado.numero_substituta || !resultado.status),
  )

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !enviando && onOpenChange(o)}>
        <DialogContent className="max-w-2xl max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900 text-base">
              <FileEdit className="h-4 w-4 text-cyan-700" />
              Emitir NFS-e Substitutiva — REC {original.numero}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Substituição formal (Padrão Nacional NFS-e, tpAtoDPS=4) da nota{' '}
              <strong>{original.refFiscal || original.numero}</strong>. A nota original é marcada
              como substituída no histórico. Confira o ambiente antes de confirmar.
            </DialogDescription>
          </DialogHeader>

          {/* Dados da original (somente leitura) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-2 rounded border border-slate-200 bg-slate-50">
              <p className="text-[10px] uppercase text-slate-400 font-semibold">Cliente</p>
              <p className="font-semibold text-slate-800 leading-tight">
                {original.cliente || '—'}
              </p>
            </div>
            <div className="p-2 rounded border border-slate-200 bg-slate-50">
              <p className="text-[10px] uppercase text-slate-400 font-semibold">
                Código do serviço
              </p>
              <p className="font-mono font-semibold text-slate-800">{original.codigo || '—'}</p>
            </div>
            <div className="p-2 rounded border border-slate-200 bg-slate-50">
              <p className="text-[10px] uppercase text-slate-400 font-semibold">Valor total</p>
              <p className="font-bold text-slate-900 font-mono">{formatCurrency(original.valor)}</p>
            </div>
            <div className="p-2 rounded border border-slate-200 bg-slate-50">
              <p className="text-[10px] uppercase text-slate-400 font-semibold">Emissão</p>
              <p className="font-semibold text-slate-800">{original.data || '—'}</p>
            </div>
          </div>

          {/* Formulário */}
          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="substitutiva-discriminacao" className="text-xs font-semibold">
                Discriminação / descrição do serviço (editável)
              </Label>
              <Textarea
                id="substitutiva-discriminacao"
                value={discriminacao}
                onChange={(e) => setDiscriminacao(e.target.value)}
                rows={5}
                className="text-xs min-h-[100px] leading-relaxed resize-y"
                placeholder="Texto que irá na discriminação da nota substitutiva..."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="substitutiva-justificativa" className="text-xs font-semibold">
                Justificativa da substituição <span className="text-rose-600">*</span>
              </Label>
              <Input
                id="substitutiva-justificativa"
                value={justificativa}
                onChange={(e) => setJustificativa(e.target.value)}
                maxLength={300}
                placeholder="Ex.: Correção do texto da discriminação da nota original"
              />
              <p className="text-[11px] text-slate-400">
                Obrigatória — fica registrada no histórico da nota e nas observações da
                substitutiva.
              </p>
            </div>
          </div>

          {/* Retorno — sucesso ou erro exibidos no próprio modal */}
          {sucesso && resultado && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 space-y-1">
              <p className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                {resultado.dry_run
                  ? 'Dry-run validado: payload aceito, NADA foi emitido'
                  : 'Substitutiva emitida com sucesso'}
              </p>
              {resultado.mensagem && <p className="leading-relaxed">{resultado.mensagem}</p>}
              <p className="text-[11px]">
                Caminho: {resultado.caminho || resultado.forma_substituicao || 'tpAtoDPS=4'} ·
                Ambiente: {resultado.ambiente || '—'}
                {resultado.numero_substituta ? ` · NFS-e nº ${resultado.numero_substituta}` : ''}
              </p>
              {resultado.url_pdf && (
                <a
                  href={resultado.url_pdf}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-emerald-800 underline"
                >
                  <ExternalLink className="h-3 w-3" />
                  Ver PDF da nota
                </a>
              )}
            </div>
          )}
          {pendenciaProcessando && resultado && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
              <p className="flex items-center gap-1.5 font-semibold">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600" />
                Substitutiva EM PROCESSAMENTO na prefeitura
              </p>
              <p className="leading-relaxed">
                O Focus NFe recebeu a nota e está processando a autorização. A fatura substitutiva
                <strong> já está gravada no sistema</strong> (status Rascunho — situação fiscal
                Pendente) e o sistema consulta o provedor automaticamente: quando a autorização
                sair, a nota é atualizada sozinha. Não emita novamente para esta nota original.
              </p>
              <p className="text-[11px] break-words opacity-80">
                status: processando_autorizacao
                {resultado?.ref_focus ? ` · ref: ${resultado.ref_focus}` : ''}
                {resultado?.ambiente ? ` · ambiente: ${resultado.ambiente}` : ''}
              </p>
            </div>
          )}
          {!sucesso && !pendenciaProcessando && (erroRede || resultado) && (
            <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 space-y-1">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                Falha ao emitir a substitutiva
              </p>
              <p className="leading-relaxed break-words">
                {erroRede || extrairMensagemErro(null, resultado) || 'Erro desconhecido'}
              </p>
              {(resultado?.status || resultado?.ref_focus) && (
                <p className="text-[11px] break-words opacity-80">
                  {resultado?.status ? `status: ${resultado.status}` : ''}
                  {resultado?.ref_focus
                    ? `${resultado?.status ? ' · ' : ''}ref: ${resultado.ref_focus}`
                    : ''}
                </p>
              )}
              {resultado?.detalhe && (
                <p className="text-[11px] break-words opacity-80">{resultado.detalhe}</p>
              )}
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button variant="outline" disabled={enviando} onClick={() => onOpenChange(false)}>
              {sucesso || pendenciaProcessando ? 'Fechar' : 'Cancelar'}
            </Button>
            {!sucesso && !pendenciaProcessando && (
              <Button
                className="bg-cyan-700 hover:bg-cyan-800 text-white font-semibold"
                disabled={!podeEnviar}
                onClick={() => setPreviasAberta(true)}
              >
                {enviando ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : (
                  <FileEdit className="h-4 w-4 mr-1.5" />
                )}
                Confirmar substitutiva
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Prévia de conferência (v0.0.930): aparece ANTES da transmissão ao Focus,
          mostrando a referência da nota que está sendo substituída. */}
      <PreviaConferenciaNotaModal
        open={previaAberta}
        onOpenChange={(o) => {
          if (!o) setPreviasAberta(false)
        }}
        invoice={invoice}
        targetTipo="substitutiva"
        referenciaSubstituida={original.refFiscal || original.numero}
        discriminacaoSubstitutiva={discriminacao}
        onConfirmarEmitir={async () => {
          setPreviasAberta(false)
          await handleConfirmar()
        }}
      />
    </>
  )
}
