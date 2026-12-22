/**
 * ESPELHO COMPLETO DA NOTA FISCAL — FIAÇÃO REAL (v0.0.1156).
 *
 * O modal consulta POST /backend/v1/fiscal/espelho (route_fiscal_espelho.js,
 * somente leitura: não chama provedor, não consome DPS/RPS, não grava nada)
 * e RENDERIZA a resposta real do endpoint — nada é recalculado nesta tela.
 *
 * Contrato da resposta (hook deployado):
 *   { invoice_id, numero_fatura, status_fatura, is_bipartida,
 *     fatura: { valorProdutos, valorServicos, valorDesconto, valorFrete,
 *               valorTotal, totalDevido, notaDivisao },
 *     duplicatas: [{ numero, vencimento, valor }],
 *     notas: [ { tipo: 'NF-e'|'NFS-e', modelo, faturaOrigem, cabecalho,
 *                emitente, destinatario|tomador, itens, totais, conferencia } ],
 *     aviso }
 *
 * GATE: a transmissão SÓ acontece quando o usuário clica "Aprovar e Emitir"
 * aqui dentro (chama onConfirmarEmitir — o fluxo existente, inalterado).
 * "Voltar/Corrigir" fecha sem emitir. Se o endpoint falhar, o botão fica
 * bloqueado — não existe emissão sem conferência.
 */
import { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Loader2, Eye, AlertTriangle, ShieldCheck, CheckCircle2, XCircle } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import type { InvoiceModel } from '@/types/erp'
import { formatCurrency } from '@/lib/formatters'
import {
  EspelhoSecao,
  EspelhoCampo,
  EspelhoGrid,
  EspelhoLinha,
  EspelhoItemNfe,
  EspelhoItemNfse,
} from './EspelhoNotaMirror'

export type PreviaTargetTipo = 'produto' | 'servico' | 'ambos' | 'substitutiva'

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

/* eslint-disable @typescript-eslint/no-explicit-any */
interface EspelhoBloco {
  tipo: string // 'NF-e' | 'NFS-e'
  modelo?: string
  faturaOrigem?: string
  cabecalho?: Record<string, any>
  emitente?: Record<string, any>
  destinatario?: Record<string, any>
  tomador?: Record<string, any>
  itens?: any[]
  totais?: Record<string, any>
  conferencia?: Record<string, any>
}

interface EspelhoResponse {
  invoice_id?: string
  numero_fatura?: string
  status_fatura?: string
  is_bipartida?: boolean
  fatura?: Record<string, any>
  duplicatas?: any[]
  notas?: EspelhoBloco[]
  aviso?: string
  error?: string
}

const fmt = (v: any): string => {
  const n = Number(v)
  return Number.isFinite(n) ? formatCurrency(n) : '—'
}
const txt = (v: any): string =>
  v === undefined || v === null || String(v).trim() === '' ? '—' : String(v)

export function PreviaConferenciaNotaModal({
  open,
  onOpenChange,
  invoice,
  targetTipo,
  onConfirmarEmitir,
  referenciaSubstituida,
  discriminacaoSubstitutiva,
}: PreviaConferenciaNotaModalProps) {
  const [carregando, setCarregando] = useState(false)
  const [emitindo, setEmitindo] = useState(false)
  const [erro, setErro] = useState('')
  const [espelho, setEspelho] = useState<EspelhoResponse | null>(null)

  useEffect(() => {
    if (open) setEmitindo(false)
  }, [open])

  // Busca o ESPELHO REAL no backend (somente leitura — nada é transmitido).
  useEffect(() => {
    if (!open || !invoice?.id) return
    let cancelled = false
    setCarregando(true)
    setErro('')
    setEspelho(null)

    const token = pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : ''
    pb.send('/backend/v1/fiscal/espelho', {
      method: 'POST',
      headers: { Authorization: token },
      body: { invoice_id: invoice.id },
    })
      .then((res: any) => {
        if (cancelled) return
        if (res && Array.isArray(res.notas) && res.notas.length > 0) {
          setEspelho(res as EspelhoResponse)
        } else {
          setErro((res && res.error) || 'Não foi possível montar o espelho da nota.')
        }
      })
      .catch((err: any) => {
        if (cancelled) return
        setErro(
          err?.data?.error ||
            err?.response?.data?.error ||
            err?.message ||
            'Falha ao montar o espelho da nota.',
        )
      })
      .finally(() => {
        if (!cancelled) setCarregando(false)
      })

    return () => {
      cancelled = true
    }
  }, [open, invoice?.id])

  const handleConfirmar = async () => {
    setEmitindo(true)
    try {
      await onConfirmarEmitir()
    } finally {
      setEmitindo(false)
    }
  }

  const renderNota = (nota: EspelhoBloco, indice: number) => {
    const isNfe = String(nota.tipo).toUpperCase() === 'NF-E' || nota.tipo === 'NF-e'
    const itens = Array.isArray(nota.itens) ? nota.itens : []
    const tot = nota.totais || {}
    const conf = nota.conferencia || {}
    const emit = nota.emitente || {}
    // NF-e usa `destinatario`; NFS-e usa `tomador` — mesma pessoa, campos iguais.
    const dest = nota.destinatario || nota.tomador || {}
    const cab = nota.cabecalho || {}

    return (
      <div key={indice} className="space-y-2.5">
        {(espelho?.notas?.length ?? 0) > 1 && (
          <p className="text-xs font-bold text-slate-700 uppercase tracking-wide pt-1">
            {indice + 1}ª nota — {isNfe ? 'NF-e Materiais' : 'NFS-e Serviços'}
          </p>
        )}

        {/* DADOS DA NOTA */}
        <EspelhoSecao titulo="Dados da Nota" defaultOpen={indice === 0}>
          <EspelhoGrid>
            {isNfe ? (
              <>
                <EspelhoCampo
                  rotulo="Número oficial"
                  valor={cab.numeroNfeOficial || 'gerado na emissão'}
                />
                <EspelhoCampo rotulo="Série" valor={cab.serieNfeOficial} />
              </>
            ) : (
              <>
                <EspelhoCampo
                  rotulo="Número do DPS"
                  valor={
                    cab.numeroDps
                      ? String(cab.numeroDps)
                      : txt(cab.numeroDpsObservacao || 'gerado na emissão (não reservado)')
                  }
                />
                <EspelhoCampo
                  rotulo="RPS (previsão)"
                  valor={cab.numeroRpsPrevisao || 'gerado na emissão'}
                />
                <EspelhoCampo rotulo="Série" valor={cab.serie} />
              </>
            )}
            <EspelhoCampo rotulo="Modelo" valor={nota.modelo} />
            <EspelhoCampo rotulo="Natureza da operação" valor={cab.naturezaOperacao} full />
          </EspelhoGrid>
        </EspelhoSecao>

        {/* EMITENTE */}
        <EspelhoSecao titulo="Emitente" defaultOpen={indice === 0}>
          <EspelhoGrid>
            <EspelhoCampo rotulo="Razão social" valor={emit.razaoSocial} destaque full />
            <EspelhoCampo rotulo="CNPJ" valor={emit.cnpj} />
            <EspelhoCampo rotulo="IE" valor={emit.inscricaoEstadual} />
            {emit.inscricaoMunicipal && (
              <EspelhoCampo rotulo="IM" valor={emit.inscricaoMunicipal} />
            )}
            <EspelhoCampo rotulo="Regime tributário" valor={emit.regime} />
            {Number(emit.aliquotaSimplesEfetiva) > 0 && (
              <EspelhoCampo
                rotulo="Alíquota efetiva SN"
                valor={`${Number(emit.aliquotaSimplesEfetiva).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`}
              />
            )}
          </EspelhoGrid>
          {!isNfe && txt(emit.regApTribSNObservacao) !== '—' && (
            <p className="text-[10px] text-slate-500 leading-snug mt-1">
              {emit.regApTribSNObservacao}
            </p>
          )}
        </EspelhoSecao>

        {/* DESTINATÁRIO / TOMADOR */}
        <EspelhoSecao titulo={isNfe ? 'Destinatário' : 'Tomador'} defaultOpen={indice === 0}>
          <EspelhoGrid>
            <EspelhoCampo rotulo="Nome / Razão social" valor={dest.nome} destaque full />
            <EspelhoCampo rotulo="CNPJ/CPF" valor={dest.documento} />
            <EspelhoCampo rotulo="Tipo" valor={dest.tipo} />
            <EspelhoCampo rotulo="IE" valor={dest.inscricaoEstadual} />
            <EspelhoCampo
              rotulo="Logradouro"
              valor={[dest.logradouro, dest.numero, dest.complemento].filter(Boolean).join(', ')}
              full
            />
            <EspelhoCampo rotulo="Bairro" valor={dest.bairro} />
            <EspelhoCampo rotulo="CEP" valor={dest.cep} />
            <EspelhoCampo rotulo="Município" valor={dest.cidade} />
            <EspelhoCampo rotulo="UF" valor={dest.uf} />
            <EspelhoCampo rotulo="IBGE" valor={dest.municipioIbge} />
            {!isNfe && (
              <>
                <EspelhoCampo
                  rotulo="Município da prestação"
                  valor={dest.municipioPrestacaoCidade}
                />
                <EspelhoCampo rotulo="IBGE da prestação" valor={dest.municipioPrestacaoIbge} />
                <EspelhoCampo rotulo="Tipo contribuinte ICMS" valor={dest.tipoContribuinteIcms} />
              </>
            )}
          </EspelhoGrid>
        </EspelhoSecao>

        {/* ITENS */}
        <EspelhoSecao
          titulo={
            isNfe ? `Itens — Produtos (${itens.length})` : `Itens — Serviços (${itens.length})`
          }
          defaultOpen={indice === 0}
        >
          <div className="divide-y divide-slate-100">
            {itens.length === 0 && (
              <p className="text-xs text-slate-400 py-2">Nenhum item neste bloco.</p>
            )}
            {itens.map((it: any, i: number) =>
              isNfe ? (
                <EspelhoItemNfe
                  key={i}
                  indice={i}
                  codigo={it.cst}
                  descricao={txt(it.descricao)}
                  ncm={it.ncm}
                  cfop={it.cfop}
                  csosn={it.cst}
                  quantidade={Number(it.quantidade ?? 0) || 0}
                  valorUnitario={Number(it.valorUnitario ?? 0) || 0}
                  desconto={Number(it.vDesc ?? 0) || 0}
                  total={Number(it.total ?? 0) || 0}
                />
              ) : (
                <EspelhoItemNfse
                  key={i}
                  indice={i}
                  descricao={txt(it.descricao)}
                  codigoMunicipal={it.codigoMunicipal}
                  lc116={it.lc116}
                  quantidade={Number(it.quantidade ?? 1) || 1}
                  valorUnitario={Number(it.valorUnitario ?? 0) || 0}
                  total={Number(it.total ?? 0) || 0}
                />
              ),
            )}
          </div>
        </EspelhoSecao>

        {/* TOTAIS */}
        <EspelhoSecao titulo="Totais" defaultOpen={indice === 0}>
          <div className="space-y-1">
            <EspelhoLinha
              rotulo={isNfe ? 'Valor dos produtos' : 'Valor dos serviços'}
              valor={fmt(tot.somaItensCheios)}
            />
            {Number(tot.valorDesconto || tot.descontoLadoServicoEmit || 0) > 0 && (
              <EspelhoLinha
                rotulo="Desconto (por item — vDesc)"
                valor={'− ' + fmt(tot.valorDesconto ?? tot.descontoLadoServicoEmit)}
                cor="text-red-600"
              />
            )}
            {isNfe && Number(tot.valorFrete) > 0 && (
              <EspelhoLinha rotulo="Frete" valor={fmt(tot.valorFrete)} />
            )}
            <EspelhoLinha rotulo="TOTAL DA NOTA" valor={fmt(tot.totalNota)} forte />
            {!isNfe && txt(tot.regime) !== '—' && (
              <EspelhoLinha rotulo="Regime" valor={txt(tot.regime)} />
            )}
          </div>
          {txt(conf.formula) !== '—' && (
            <div
              className={
                'mt-2 rounded-md border p-2 flex items-start gap-2 text-[11px] leading-snug ' +
                (conf.conferido
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-900')
              }
            >
              {conf.conferido ? (
                <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 shrink-0 text-emerald-600" />
              ) : (
                <XCircle className="h-3.5 w-3.5 mt-0.5 shrink-0 text-red-600" />
              )}
              <div>
                <p className="font-semibold">
                  {conf.conferido ? 'Conferência OK' : 'Divergência detectada'}
                  {Number(conf.diferenca) !== 0 && Number.isFinite(Number(conf.diferenca))
                    ? ` (diferença ${fmt(conf.diferenca)})`
                    : ''}
                </p>
                <p className="font-mono text-[10px]">{conf.formula}</p>
              </div>
            </div>
          )}
        </EspelhoSecao>
      </div>
    )
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !emitindo && onOpenChange(o)}>
      <DialogContent className="max-w-3xl max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900 text-base">
            <Eye className="h-4 w-4 text-cyan-700" />
            Espelho da Nota — Conferência completa
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Fatura <strong>{espelho?.numero_fatura || invoice?.numero || '—'}</strong>
            {espelho?.is_bipartida && ' (bipartida — duas notas)'} · status{' '}
            {espelho?.status_fatura || invoice?.status || '—'}. Todos os campos abaixo vêm do
            endpoint de espelho (mesmos dados da emissão). <strong>Nada é transmitido</strong> até
            você clicar em "Aprovar e Emitir".
          </DialogDescription>
        </DialogHeader>

        {carregando && (
          <div className="flex items-center gap-2 text-xs text-slate-500 py-4">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Montando o espelho com os dados reais da fatura...
          </div>
        )}

        {erro && (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
            <div className="text-xs text-amber-900 leading-relaxed">
              <p className="font-bold">Espelho indisponível</p>
              <p>{erro}</p>
              <p className="text-[10px] mt-1 text-amber-700">
                Nenhuma transmissão acontece sem aprovação no espelho — o botão de emitir permanece
                bloqueado até o espelho carregar.
              </p>
            </div>
          </div>
        )}

        {!carregando && !erro && espelho && (
          <div className="space-y-2">
            {espelho.notas?.map((n, i) => renderNota(n, i))}

            {/* DUPLICATAS / COBRANÇA (vêm no topo da resposta, uma vez só) */}
            {Array.isArray(espelho.duplicatas) && espelho.duplicatas.length > 0 && (
              <EspelhoSecao titulo="Duplicatas / Cobrança">
                <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">
                  {espelho.duplicatas.length} parcela(s)
                </p>
                <div className="divide-y divide-slate-100">
                  {espelho.duplicatas.map((p: any, i: number) => (
                    <EspelhoLinha
                      key={i}
                      rotulo={`Parcela ${p.numero} — venc. ${txt(p.vencimento)}`}
                      valor={fmt(p.valor)}
                      forte={i === espelho.duplicatas!.length - 1}
                    />
                  ))}
                </div>
              </EspelhoSecao>
            )}

            {/* RESUMO DA FATURA */}
            {espelho.fatura && (
              <div className="rounded-lg border border-slate-300 bg-slate-50 p-3 space-y-1">
                <p className="text-[11px] font-bold uppercase text-slate-600 tracking-wide">
                  Resumo da fatura{espelho.is_bipartida ? ' — duas notas' : ''}
                </p>
                {Number(espelho.fatura.valorProdutos) > 0 && (
                  <EspelhoLinha
                    rotulo="NF-e Materiais (líquido)"
                    valor={fmt(espelho.fatura.valorProdutos)}
                  />
                )}
                {Number(espelho.fatura.valorServicos) > 0 && (
                  <EspelhoLinha
                    rotulo="NFS-e Serviços (líquido)"
                    valor={fmt(espelho.fatura.valorServicos)}
                  />
                )}
                {Number(espelho.fatura.valorDesconto) > 0 && (
                  <EspelhoLinha
                    rotulo="Desconto total"
                    valor={'− ' + fmt(espelho.fatura.valorDesconto)}
                    cor="text-red-600"
                  />
                )}
                {Number(espelho.fatura.valorFrete) > 0 && (
                  <EspelhoLinha rotulo="Frete" valor={fmt(espelho.fatura.valorFrete)} />
                )}
                <EspelhoLinha
                  rotulo="TOTAL DA FATURA"
                  valor={fmt(espelho.fatura.totalDevido ?? espelho.fatura.valorTotal)}
                  forte
                />
                {Number(espelho.fatura.valorTotal) > 0 &&
                  Number(espelho.fatura.totalDevido) > 0 &&
                  Number(espelho.fatura.valorTotal) !== Number(espelho.fatura.totalDevido) && (
                    <p className="text-[10px] text-slate-500">
                      Valor gravado na fatura: {fmt(espelho.fatura.valorTotal)} · total devido
                      (blocos líquidos): {fmt(espelho.fatura.totalDevido)}
                    </p>
                  )}
              </div>
            )}

            <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 flex items-start gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 mt-0.5 shrink-0" />
              <p className="text-[11px] text-slate-600 leading-relaxed">
                {espelho.aviso ||
                  'Espelho de conferência — nenhum número de DPS/RPS consumido, nenhuma transmissão ao provedor realizada.'}{' '}
                Após autorizar, o cancelamento depende de prazo junto à SEFAZ/prefeitura.
              </p>
            </div>

            {/* Substitutiva: dados conhecidos no frontend (o endpoint espelha a fatura; o
                tpAtoDPS=4 e a discriminação entram apenas na emissão real) */}
            {targetTipo === 'substitutiva' && (
              <div className="rounded-md border border-cyan-200 bg-cyan-50 p-2 space-y-1 text-[11px] text-cyan-900">
                <p className="font-bold">Substituição de nota (tpAtoDPS=4)</p>
                <p>
                  Nota substituída:{' '}
                  <strong>
                    {referenciaSubstituida || invoice?.numero_provedor || invoice?.numero}
                  </strong>
                </p>
                {discriminacaoSubstitutiva && (
                  <p className="whitespace-pre-line">{discriminacaoSubstitutiva}</p>
                )}
              </div>
            )}
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={emitindo} onClick={() => onOpenChange(false)}>
            Voltar / Corrigir
          </Button>
          <Button
            className="bg-cyan-700 hover:bg-cyan-800 text-white font-semibold"
            disabled={emitindo || carregando || !espelho || Boolean(erro)}
            onClick={handleConfirmar}
          >
            {emitindo ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                Enviando...
              </>
            ) : (
              <>
                <ShieldCheck className="h-4 w-4 mr-1.5" />
                Aprovar e Emitir
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
