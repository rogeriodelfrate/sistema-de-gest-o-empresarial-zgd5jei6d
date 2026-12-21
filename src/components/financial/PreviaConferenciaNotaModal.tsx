/**
 * Prévia de Conferência da Nota Fiscal (client-side, v0.0.927).
 *
 * Modal de PRÉVIA que aparece sempre ANTES de qualquer emissão (NFS-e, NF-e,
 * fluxo bipartida de 2 passos e substitutiva). Mostra fielmente o que será
 * enviado ao Focus: emitente, tomador, itens/serviços, totais, tributos
 * (CSOSN/alíquotas), NCM/CFOP e — para substitutiva — a referência à nota
 * substituída. 100% visualização: NENHUMA chamada de backend, NENHUMA gravação.
 * 'Voltar para corrigir' apenas fecha; 'Confirmar e Emitir' chama o callback
 * do chamador, que executa a emissão exatamente como hoje.
 *
 * A prévia é gerada dos MESMOS dados que o chamador usa (invoice + itens
 * carregados do banco na fonte), para ser uma conferência real, não maquete.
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
import { Badge } from '@/components/ui/badge'
import { Loader2, Eye, AlertTriangle, Building2, User, Package, Wrench } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import type { InvoiceModel } from '@/types/erp'
import { formatCurrency, formatCPFCNPJ } from '@/lib/formatters'

export type PreviaTargetTipo = 'produto' | 'servico' | 'ambos' | 'substitutiva'

export interface PreviaItem {
  descricao: string
  quantidade: number
  valorUnitario: number
  total: number
  ncm?: string
  cfop?: string
  csosn?: string
  codigoMunicipal?: string
}

export interface PreviaConferenciaNotaModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  invoice: InvoiceModel | null
  targetTipo: PreviaTargetTipo
  /** Único botão que dispara a emissão — o chamador executa o fluxo de hoje */
  onConfirmarEmitir: () => void | Promise<void>
  /** Substitutiva: referência/texto da nota substituída */
  referenciaSubstituida?: string
  /** Substitutiva: discriminação editável que irá na nota */
  discriminacaoSubstitutiva?: string
}

interface EmitenteInfo {
  razaoSocial: string
  cnpj: string
  ie: string
  im: string
  regime: string
}

function carregarEmitente(inv: InvoiceModel | null): EmitenteInfo {
  const cs = (inv as any)?.expand?.company_settings || null
  const campo = (v: unknown) =>
    v !== undefined && v !== null && String(v).trim() !== '' ? String(v) : '—'
  return {
    razaoSocial: campo(cs?.empresa_razao_social ?? (inv as any)?.empresa_razao_social),
    cnpj: campo(cs?.empresa_cnpj ?? (inv as any)?.empresa_cnpj),
    ie: campo(cs?.empresa_ie ?? (inv as any)?.empresa_ie),
    im: campo(cs?.empresa_im ?? (inv as any)?.empresa_im),
    regime: campo(cs?.regime_tributario ?? (inv as any)?.regime_tributario),
  }
}

function maskCnpjCpf(doc: string): string {
  if (!doc || doc === '—') return '—'
  return formatCPFCNPJ(doc) || doc || '—'
}

export function PreviaConferenciaNotaModal({
  open,
  onOpenChange,
  invoice,
  targetTipo,
  onConfirmarEmitir,
  referenciaSubstituida,
  discriminacaoSubstitutiva,
}: PreviaConferenciaNotaModalProps) {
  const [itens, setItens] = useState<any[]>([])
  const [carregandoItens, setCarregandoItens] = useState(false)
  const [emitindo, setEmitindo] = useState(false)
  // Fatura-FONTE da prévia: para NFS-e de fatura bipartida, a filha de serviços
  // (fatura_pai + nota_divisao='desdobrada_servico') — nunca a mãe de materiais.
  const [faturaNota, setFaturaNota] = useState<InvoiceModel | null>(null)

  // RESOLUÇÃO DA FATURA-FONTE (fix REC-161-SRV): fatura bipartida — a NFS-e de
  // serviços é a FILHA (fatura_pai + nota_divisao='desdobrada_servico'), não a
  // mãe. A prévia deve ler itens/valores da fatura que o backend de fato emite
  // (a filha de serviços), nunca os materiais da mãe. Fatura sem filha de
  // serviços (ou já sendo a filha): segue exatamente como antes.
  useEffect(() => {
    if (!open || !invoice?.id || targetTipo !== 'servico') {
      setFaturaNota(null)
      return
    }
    let cancelled = false
    pb.collection('invoices')
      .getFirstListItem(`fatura_pai = "${invoice.id}" && nota_divisao = "desdobrada_servico"`)
      .then((filha: any) => {
        if (!cancelled) setFaturaNota(filha as InvoiceModel)
      })
      .catch(() => {
        if (!cancelled) setFaturaNota(null)
      })
    return () => {
      cancelled = true
    }
  }, [open, invoice?.id, targetTipo])

  // Carrega os itens da fatura-FONTE DIRETO DO BANCO — a MESMA fonte de cálculo
  // que o backend (route_provider_emit) usa na emissão (invoice_items por
  // fatura). Somente leitura; falha silenciosa mostra totais da fatura como
  // fallback.
  useEffect(() => {
    if (!open || !invoice?.id) return
    const fonte = faturaNota || invoice
    let cancelled = false
    setCarregandoItens(true)
    setItens([])
    pb.collection('invoice_items')
      .getFullList({
        filter: `fatura = "${fonte.id}"`,
        sort: 'created',
        $autoCancel: false,
      })
      .then((rows: any[]) => {
        if (!cancelled) setItens(rows || [])
      })
      .catch(() => {
        if (!cancelled) setItens([])
      })
      .finally(() => {
        if (!cancelled) setCarregandoItens(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, invoice?.id, faturaNota])

  useEffect(() => {
    if (open) setEmitindo(false)
  }, [open])

  const emitente = useMemo(() => carregarEmitente(invoice), [invoice])

  const tomador = useMemo(() => {
    const c: any = (invoice as any)?.expand?.cliente || null
    const campo = (v: unknown) =>
      v !== undefined && v !== null && String(v).trim() !== '' ? String(v) : ''
    return {
      nome: campo(c?.nome_razao ?? (invoice as any)?.cliente_nome),
      documento: maskCnpjCpf(
        campo(c?.cnpj_cpf ?? c?.documento ?? (invoice as any)?.cliente_documento),
      ),
      endereco: campo(c?.logradouro),
      cidade: campo(c?.cidade),
      uf: campo(c?.uf ?? c?.estado),
      cep: campo(c?.cep),
      email: campo(c?.email),
      ie: campo(c?.inscricao_estadual),
    }
  }, [invoice])

  /** Itens que vão na nota conforme o tipo alvo (produto | serviço | ambos) */
  const itensDaNota = useMemo<PreviaItem[]>(() => {
    const mapear = (rows: any[]) =>
      rows.map((it: any) => ({
        descricao: String(it.nome_item || '—'),
        quantidade: Number(it.quantidade ?? 1) || 0,
        valorUnitario: Number(it.preco_unitario ?? 0) || 0,
        total: Number(it.subtotal ?? it.preco_unitario ?? 0) || 0,
        ncm: it.ncm ? String(it.ncm) : undefined,
        cfop: it.cfop ? String(it.cfop) : undefined,
        csosn: it.csosn ? String(it.csosn) : it.cst ? String(it.cst) : undefined,
        codigoMunicipal: it.codigo_municipal
          ? String(it.codigo_municipal)
          : it.codigo_servico_municipal
            ? String(it.codigo_servico_municipal)
            : undefined,
      }))

    const rows = itens
    const alvo = targetTipo
    if (alvo === 'produto') {
      const filtrados = rows.filter((it: any) => {
        const isProd =
          String(it.item_tipo || it.tipo || '').toLowerCase() !== 'servico' && it.ncm ? true : false
        return isProd
      })
      return mapear(filtrados.length > 0 ? filtrados : rows)
    }
    if (alvo === 'servico') {
      const filtrados = rows.filter((it: any) => {
        const isServ = String(it.item_tipo || it.tipo || '').toLowerCase() === 'servico' || !it.ncm
        return isServ
      })
      return mapear(filtrados.length > 0 ? filtrados : rows)
    }
    return mapear(rows)
  }, [itens, targetTipo])

  const totalItens = useMemo(() => itensDaNota.reduce((acc, i) => acc + i.total, 0), [itensDaNota])

  const totalFallback = useMemo(() => {
    const fonte = faturaNota || invoice
    if (!fonte) return 0
    if (targetTipo === 'produto') return Number(fonte.valor_produtos || 0)
    if (targetTipo === 'servico') return Number(fonte.valor_servicos || 0)
    return Number(fonte.valor || 0)
  }, [invoice, faturaNota, targetTipo])

  const valorTotal = totalItens > 0 ? totalItens : totalFallback

  const isServico = targetTipo === 'servico' || targetTipo === 'substitutiva'
  const isProduto = targetTipo === 'produto'
  const isAmbos = targetTipo === 'ambos'

  // DESCONTO DO CABEÇALHO (modelo v0.0.1111): a fonte única é o campo
  // invoices.valor_desconto da PRÓPRIA fatura (mesma fonte que o backend de
  // emissão, route_provider_emit, aplica: vDesc distribuído nos itens da NF-e;
  // desconto incondicionado + ISS sobre o líquido na NFS-e). NADA é recalculado
  // da proposta. Fatura sem desconto (0/vazio): nenhuma linha nova aparece.
  const descontoCabecalho = useMemo(() => {
    const d = Number(((faturaNota || invoice) as any)?.valor_desconto ?? 0)
    return Number.isFinite(d) && d > 0 ? Math.round(d * 100) / 100 : 0
  }, [invoice, faturaNota])

  // Rateio do desconto entre os LADOS da fatura (NF-e materiais x NFS-e
  // serviços), espelhando __ratearDescontoCabecalhoGrupos do backend: fração
  // proporcional ao valor CHEIO de cada lado, com o resíduo de arredondamento
  // absorvido pelo lado de serviços (o último). Fatura de lado único recebe o
  // desconto inteiro; sem itens carregados, o cabeçalho inteiro é exibido.
  const { cheioProdLado, cheioSrvLado } = useMemo(() => {
    let p = 0
    let s = 0
    for (const it of itens) {
      const sub =
        Number(
          it.subtotal ?? (Number(it.quantidade ?? 1) || 0) * (Number(it.preco_unitario ?? 0) || 0),
        ) || 0
      const tipoStr = String(it.item_tipo || it.tipo || '').toLowerCase()
      if (tipoStr === 'servico' || !it.ncm) s += sub
      else p += sub
    }
    return { cheioProdLado: Math.round(p * 100) / 100, cheioSrvLado: Math.round(s * 100) / 100 }
  }, [itens])

  const descontoNota = useMemo(() => {
    if (!(descontoCabecalho > 0)) return 0
    if (isAmbos || !(totalItens > 0)) return descontoCabecalho
    const cheioTotalSides = Math.round((cheioProdLado + cheioSrvLado) * 100) / 100
    if (!(cheioTotalSides > 0)) return descontoCabecalho
    const descProd = Math.round(((descontoCabecalho * cheioProdLado) / cheioTotalSides) * 100) / 100
    const descSrv = Math.round((descontoCabecalho - descProd) * 100) / 100
    const descLado = isProduto ? descProd : descSrv
    const cheioLado = isProduto ? cheioProdLado : cheioSrvLado
    return Math.max(0, Math.min(descLado, cheioLado))
  }, [descontoCabecalho, isAmbos, isProduto, totalItens, cheioProdLado, cheioSrvLado])

  const valorLiquido = useMemo(
    () => Math.round((valorTotal - descontoNota) * 100) / 100,
    [valorTotal, descontoNota],
  )

  const aliquotaSimples = useMemo(() => {
    const cs: any = (invoice as any)?.expand?.company_settings || null
    return Number(cs?.simples_aliquota_efetiva ?? 0) || 0
  }, [invoice])

  const handleConfirmar = async () => {
    setEmitindo(true)
    try {
      await onConfirmarEmitir()
    } finally {
      setEmitindo(false)
    }
  }

  const tituloTipo =
    targetTipo === 'produto'
      ? 'NF-e de Materiais (Modelo 55)'
      : targetTipo === 'servico'
        ? 'NFS-e de Serviços'
        : targetTipo === 'ambos'
          ? 'NF-e + NFS-e (Divisão Fiscal)'
          : 'NFS-e Substitutiva'

  return (
    <Dialog open={open} onOpenChange={(o) => !emitindo && onOpenChange(o)}>
      <DialogContent className="max-w-3xl max-h-[88dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900 text-base">
            <Eye className="h-4 w-4 text-cyan-700" />
            Prévia de Conferência — {tituloTipo}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Fatura <strong>{(faturaNota || invoice)?.numero || '—'}</strong>. Confira abaixo
            EXATAMENTE o que será enviado ao provedor fiscal.{' '}
            <strong>Nada é gravado nem transmitido</strong> até você clicar em "Confirmar e Emitir".
          </DialogDescription>
        </DialogHeader>

        {carregandoItens && (
          <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Carregando itens da fatura para conferência...
          </div>
        )}

        {/* EMITENTE */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-slate-500 tracking-wide">
            <Building2 className="h-3 w-3" /> Emitente
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1 text-xs text-slate-800">
            <span className="font-semibold sm:col-span-2">{emitente.razaoSocial}</span>
            <span className="font-mono">{emitente.cnpj}</span>
            <span>IE: {emitente.ie}</span>
            <span>IM: {emitente.im}</span>
            <span>{emitente.regime}</span>
          </div>
        </div>

        {/* TOMADOR */}
        <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-slate-500 tracking-wide">
            <User className="h-3 w-3" /> Tomador (Cliente)
          </p>
          {tomador.nome ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1 text-xs text-slate-800">
              <span className="font-semibold sm:col-span-2">{tomador.nome}</span>
              <span className="font-mono">{tomador.documento}</span>
              {tomador.endereco !== '—' && (
                <span className="sm:col-span-2">
                  {tomador.endereco}
                  {tomador.cidade !== '—'
                    ? ` — ${tomador.cidade}${tomador.uf !== '—' ? `/${tomador.uf}` : ''}`
                    : ''}
                </span>
              )}
              {tomador.cep !== '—' && <span>CEP: {tomador.cep}</span>}
              {tomador.ie !== '—' && <span>IE: {tomador.ie}</span>}
              {tomador.email !== '—' && (
                <span className="sm:col-span-2 break-all">{tomador.email}</span>
              )}
            </div>
          ) : (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">
              Tomador não carregado — confira o cadastro do cliente na fatura antes de emitir.
            </p>
          )}
        </div>

        {/* SUBSTITUTIVA: referência à nota substituída */}
        {targetTipo === 'substitutiva' && (
          <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-3 space-y-1 text-xs">
            <p className="font-bold text-cyan-900">Substituição de nota (tpAtoDPS=4)</p>
            <p className="text-cyan-900 leading-relaxed">
              Nota substituída:{' '}
              <strong>
                {referenciaSubstituida || invoice?.numero_provedor || invoice?.numero || '—'}
              </strong>
            </p>
            {discriminacaoSubstitutiva && (
              <p className="text-cyan-900 leading-relaxed whitespace-pre-line">
                <span className="font-semibold">Discriminação que irá na nota:</span>
                {'\n'}
                {discriminacaoSubstitutiva}
              </p>
            )}
          </div>
        )}

        {/* ITENS */}
        <div className="rounded-lg border border-slate-200 overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-2 bg-slate-100 border-b border-slate-200">
            {isProduto ? (
              <Package className="h-3 w-3 text-amber-700" />
            ) : isServico ? (
              <Wrench className="h-3 w-3 text-blue-700" />
            ) : (
              <Package className="h-3 w-3 text-slate-600" />
            )}
            <p className="text-[11px] font-bold uppercase text-slate-600 tracking-wide">
              {isAmbos ? 'Itens da fatura (NF-e + NFS-e)' : 'Itens/Serviços da nota'}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-3 py-1.5">Descrição</th>
                  <th className="px-2 py-1.5 text-right">Qtd</th>
                  <th className="px-2 py-1.5 text-right">Vlr Unit.</th>
                  <th className="px-2 py-1.5 text-right">Total</th>
                  <th className="px-2 py-1.5">Tributos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {itensDaNota.map((it, i) => (
                  <tr key={i}>
                    <td className="px-3 py-1.5 text-slate-800 leading-snug">{it.descricao}</td>
                    <td className="px-2 py-1.5 text-right font-mono text-slate-700">
                      {it.quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono text-slate-700">
                      {formatCurrency(it.valorUnitario)}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono font-semibold text-slate-900">
                      {formatCurrency(it.total)}
                    </td>
                    <td className="px-2 py-1.5">
                      <div className="flex flex-wrap gap-1">
                        {it.ncm && (
                          <Badge variant="outline" className="text-[9px] px-1 py-0">
                            NCM {it.ncm}
                          </Badge>
                        )}
                        {it.cfop && (
                          <Badge variant="outline" className="text-[9px] px-1 py-0">
                            CFOP {it.cfop}
                          </Badge>
                        )}
                        {it.csosn && (
                          <Badge variant="outline" className="text-[9px] px-1 py-0">
                            CSOSN {it.csosn}
                          </Badge>
                        )}
                        {it.codigoMunicipal && (
                          <Badge variant="outline" className="text-[9px] px-1 py-0">
                            Cód. mun. {it.codigoMunicipal}
                          </Badge>
                        )}
                        {!it.ncm && !it.cfop && !it.csosn && !it.codigoMunicipal && (
                          <span className="text-slate-400">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {itensDaNota.length === 0 && !carregandoItens && (
                  <tr>
                    <td colSpan={5} className="px-3 py-4 text-center text-slate-400">
                      Nenhum item na fatura — a emissão pode ser bloqueada por falta de itens.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 space-y-1">
            {descontoNota > 0 ? (
              <div className="flex justify-between items-center">
                <span className="text-[11px] font-semibold text-slate-600">
                  Valor cheio dos itens
                </span>
                <span className="font-mono text-slate-900">{formatCurrency(valorTotal)}</span>
              </div>
            ) : null}
            {descontoNota > 0 ? (
              <div className="flex justify-between items-center">
                <span className="text-[11px] font-semibold text-slate-600">
                  Desconto {isAmbos ? '(rateado materiais/serviços)' : ''}
                </span>
                <span className="font-mono font-semibold text-red-600">
                  − {formatCurrency(descontoNota)}
                </span>
              </div>
            ) : null}
            <div className="flex justify-between items-center">
              <span className="text-[11px] font-semibold text-slate-600">
                {descontoNota > 0 ? 'Valor líquido da nota' : 'Valor total da nota'}
              </span>
              <span className="font-mono font-bold text-slate-900">
                {formatCurrency(descontoNota > 0 ? valorLiquido : valorTotal)}
              </span>
            </div>
            {descontoNota > 0 ? (
              <p className="text-[10px] text-slate-400 leading-tight text-right">
                Desconto incondicionado do cabeçalho da fatura (campo valor_desconto) — mesmo
                cálculo da emissão: ISS e ICMS sobre o líquido.
              </p>
            ) : null}
          </div>
        </div>

        {/* TRIBUTOS */}
        <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5">
          <p className="text-[11px] font-bold uppercase text-slate-500 tracking-wide">
            Tributos e regime
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1 text-xs text-slate-800">
            <span>Regime: {emitente.regime}</span>
            {aliquotaSimples > 0 && (
              <span>Alíquota efetiva Simples: {aliquotaSimples.toFixed(2)}%</span>
            )}
            {isProduto && <span>CSOSN: 102 (Simples Nacional, CRT=1)</span>}
            {isServico && (
              <span>
                ISS: conforme retenção configurada na emissão (1 = não retido / 2 = retido pelo
                tomador)
              </span>
            )}
            {isAmbos && (
              <>
                <span>NF-e: Simples Nacional, CSOSN 102</span>
                <span>NFS-e: código municipal por item (07498 em SP)</span>
              </>
            )}
          </div>
          <p className="text-[10px] text-slate-400 leading-tight">
            Valores de tributos calculados pelo backend no ato da transmissão (mesma fonte de
            cálculo da emissão — esta prévia não recalcula nada).
          </p>
        </div>

        <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 flex items-start gap-2">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-600 mt-0.5 shrink-0" />
          <p className="text-[11px] text-slate-600 leading-relaxed">
            Emissão de nota fiscal com validade jurídica. Após autorizar, o cancelamento depende de
            prazo junto à SEFAZ/prefeitura. <strong>Confira tomador, itens e valores</strong> antes
            de confirmar.
          </p>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={emitindo} onClick={() => onOpenChange(false)}>
            Voltar para corrigir
          </Button>
          <Button
            className="bg-cyan-700 hover:bg-cyan-800 text-white font-semibold"
            disabled={emitindo || carregandoItens}
            onClick={handleConfirmar}
          >
            {emitindo ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                Enviando...
              </>
            ) : (
              <>
                <Eye className="h-4 w-4 mr-1.5" />
                Confirmar e Emitir
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
