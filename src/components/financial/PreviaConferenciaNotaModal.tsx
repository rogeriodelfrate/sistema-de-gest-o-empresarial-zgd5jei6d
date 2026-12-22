/**
 * ESPELHO COMPLETO DA NOTA FISCAL (v0.0.1154).
 *
 * Substitui a prévia-simples: em vez de recalcular nada na tela, o espelho
 * EXIBE o payload real montado no backend — mesma fonte que a emissão usa.
 * Antes de abrir, o modal consulta POST /backend/v1/fiscal/espelho (novo
 * endpoint ONLY-PREVIEW do route_provider_emit) com mode:'espelho', que
 * roda a MESMA montagem de payload da emissão (bipartida, desconto por item,
 * grupos LC 116) e DEVOLVE o payload sem transmitir nada.
 *
 * Layout por seções colapsáveis como a nota real (DANFE / NFS-e nacional):
 * Emitente, Destinatário/Tomador, Dados da nota, Itens (com NCM/CFOP/CST),
 * Totais, Duplicatas/parcelas, Informações complementares.
 *
 * GATE: a transmissão SÓ acontece quando o usuário clica "Aprovar e Emitir"
 * aqui dentro (chama onConfirmarEmitir — o fluxo existente, inalterado).
 * "Voltar/Corrigir" fecha sem emitir.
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
import { Loader2, Eye, AlertTriangle, ShieldCheck } from 'lucide-react'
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
interface EspelhoNota {
  tipo: 'nfe' | 'nfse'
  titulo: string
  natureza_operacao?: string
  dadosNota: Record<string, any>
  emitente: Record<string, any>
  destinatario: Record<string, any>
  itens: any[]
  totais: Record<string, any>
  cobranca?: Record<string, any>
  informacoes?: Record<string, any>
}

interface EspelhoResponse {
  ok: boolean
  fatura_numero?: string
  notas?: EspelhoNota[]
  resumo?: Record<string, any>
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

  // Busca o PAYLOAD REAL do backend (modo espelho — nada é transmitido).
  // Fonte de verdade única: a mesma montagem que a emissão transmite.
  useEffect(() => {
    if (!open || !invoice?.id) return
    let cancelled = false
    setCarregando(true)
    setErro('')
    setEspelho(null)

    const token = pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : ''
    const body: Record<string, any> = {
      mode: 'espelho',
      invoice_id: invoice.id,
      target_tipo: targetTipo === 'substitutiva' ? 'servico' : targetTipo,
    }
    if (targetTipo === 'substitutiva') {
      body.substituicao = {
        tpAtoDPS: 4,
        ref_substituida: referenciaSubstituida || invoice.numero_provedor || invoice.numero || '',
        discriminacao: discriminacaoSubstitutiva || '',
      }
    }

    pb.send('/backend/v1/fiscal/espelho', {
      method: 'POST',
      headers: { Authorization: token },
      body,
    })
      .then((res: any) => {
        if (cancelled) return
        if (res && res.ok && Array.isArray(res.notas) && res.notas.length > 0) {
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
  }, [open, invoice?.id, targetTipo, referenciaSubstituida, discriminacaoSubstitutiva])

  const handleConfirmar = async () => {
    setEmitindo(true)
    try {
      await onConfirmarEmitir()
    } finally {
      setEmitindo(false)
    }
  }

  const renderNota = (nota: EspelhoNota, indice: number) => {
    const isNfe = nota.tipo === 'nfe'
    const itens = Array.isArray(nota.itens) ? nota.itens : []
    const tot = nota.totais || {}
    const cob = nota.cobranca || {}
    const inf = nota.informacoes || {}
    const emit = nota.emitente || {}
    const dest = nota.destinatario || {}
    const dados = nota.dadosNota || {}

    return (
      <div key={indice} className="space-y-2.5">
        {espelho && espelho.notas && espelho.notas.length > 1 && (
          <p className="text-xs font-bold text-slate-700 uppercase tracking-wide pt-1">
            {indice + 1}ª nota — {nota.titulo}
          </p>
        )}

        {/* DADOS DA NOTA */}
        <EspelhoSecao titulo="Dados da Nota" defaultOpen={indice === 0}>
          <EspelhoGrid>
            <EspelhoCampo rotulo="Número" valor={dados.numero || 'gerado na emissão'} />
            <EspelhoCampo rotulo="Série" valor={dados.serie} />
            <EspelhoCampo rotulo="Modelo" valor={dados.modelo} />
            <EspelhoCampo rotulo="Natureza da operação" valor={dados.natureza_operacao} full />
            <EspelhoCampo rotulo="Data de emissão" valor={dados.data_emissao} />
            <EspelhoCampo rotulo="Competência" valor={dados.competencia} />
            {isNfe && <EspelhoCampo rotulo="Tipo (tpNF)" valor={dados.tpNF} />}
            {isNfe && <EspelhoCampo rotulo="Formato (tpImp)" valor={dados.tpImp} />}
          </EspelhoGrid>
        </EspelhoSecao>

        {/* EMITENTE */}
        <EspelhoSecao titulo="Emitente" defaultOpen={indice === 0}>
          <EspelhoGrid>
            <EspelhoCampo rotulo="Razão social" valor={emit.razao_social} destaque full />
            <EspelhoCampo rotulo="CNPJ" valor={emit.cnpj} />
            <EspelhoCampo rotulo="IE" valor={emit.inscricao_estadual} />
            {emit.inscricao_municipal && (
              <EspelhoCampo rotulo="IM" valor={emit.inscricao_municipal} />
            )}
            <EspelhoCampo rotulo="Regime tributário" valor={emit.regime_tributario} />
            <EspelhoCampo rotulo="Logradouro" valor={emit.logradouro} full />
            <EspelhoCampo
              rotulo="Cidade / UF"
              valor={`${txt(emit.municipio_nome)} / ${txt(emit.uf)}`}
            />
            <EspelhoCampo rotulo="CEP" valor={emit.cep} />
            <EspelhoCampo rotulo="Telefone" valor={emit.telefone} />
          </EspelhoGrid>
        </EspelhoSecao>

        {/* DESTINATÁRIO / TOMADOR */}
        <EspelhoSecao titulo={isNfe ? 'Destinatário' : 'Tomador'} defaultOpen={indice === 0}>
          <EspelhoGrid>
            <EspelhoCampo
              rotulo={isNfe ? 'Razão social' : 'Nome / Razão social'}
              valor={dest.razao_social}
              destaque
              full
            />
            <EspelhoCampo rotulo={isNfe ? 'CNPJ/CPF' : 'CPF/CNPJ'} valor={dest.cnpj_cpf} />
            <EspelhoCampo rotulo="IE" valor={dest.inscricao_estadual} />
            {dest.email && <EspelhoCampo rotulo="E-mail" valor={dest.email} />}
            <EspelhoCampo rotulo="Logradouro" valor={dest.logradouro} full />
            <EspelhoCampo rotulo="Bairro" valor={dest.bairro} />
            <EspelhoCampo rotulo="CEP" valor={dest.cep} />
            <EspelhoCampo rotulo="Município" valor={dest.municipio_nome} />
            <EspelhoCampo rotulo="UF" valor={dest.uf} />
            <EspelhoCampo rotulo="IBGE" valor={dest.codigo_municipio} />
            {!isNfe && (
              <EspelhoCampo rotulo="Município da prestação" valor={inf.municipio_prestacao} />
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
                  codigo={it.codigo_emissao}
                  descricao={txt(it.descricao)}
                  ncm={it.ncm}
                  cfop={it.cfop}
                  csosn={it.csosn || it.cst}
                  quantidade={Number(it.quantidade ?? 0) || 0}
                  valorUnitario={Number(it.valor_unitario ?? 0) || 0}
                  desconto={Number(it.desconto ?? 0) || 0}
                  total={Number(it.valor_total ?? 0) || 0}
                />
              ) : (
                <EspelhoItemNfse
                  key={i}
                  indice={i}
                  descricao={txt(it.descricao)}
                  codigoMunicipal={it.codigo_tributario_municipal || it.codigo_municipal}
                  lc116={it.lc116}
                  quantidade={Number(it.quantidade ?? 1) || 1}
                  valorUnitario={Number(it.valor_unitario ?? 0) || 0}
                  total={Number(it.valor_total ?? 0) || 0}
                />
              ),
            )}
          </div>
        </EspelhoSecao>

        {/* TOTAIS */}
        <EspelhoSecao titulo="Totais" defaultOpen={indice === 0}>
          <div className="space-y-1">
            <EspelhoLinha
              rotulo="Valor dos produtos/serviços"
              valor={fmt(tot.valor_produtos_ou_servicos)}
            />
            {Number(tot.desconto) > 0 && (
              <EspelhoLinha rotulo="Desconto" valor={'− ' + fmt(tot.desconto)} cor="text-red-600" />
            )}
            <EspelhoLinha rotulo="TOTAL DA NOTA" valor={fmt(tot.total_nota)} forte />
            {isNfe && Number(tot.frete) > 0 && (
              <EspelhoLinha rotulo="Frete" valor={fmt(tot.frete)} />
            )}
            {isNfe && Number(tot.base_calculo_icms) > 0 && (
              <EspelhoLinha rotulo="Base de cálculo ICMS" valor={fmt(tot.base_calculo_icms)} />
            )}
            {isNfe && <EspelhoLinha rotulo="CSOSN" valor={txt(tot.csosn_padrao)} />}
            {!isNfe && Number(tot.iss) > 0 && <EspelhoLinha rotulo="ISS" valor={fmt(tot.iss)} />}
            {!isNfe && txt(tot.regime_apsn) !== '—' && (
              <EspelhoLinha rotulo="RegApTribSN" valor={txt(tot.regime_apsn)} />
            )}
            {!isNfe && txt(tot.iss_retido) !== '—' && (
              <EspelhoLinha rotulo="ISS retido" valor={txt(tot.iss_retido)} />
            )}
            {!isNfe && txt(tot.codigo_tributario_municipal) !== '—' && (
              <EspelhoLinha
                rotulo="Código tributário municipal"
                valor={txt(tot.codigo_tributario_municipal)}
              />
            )}
          </div>
        </EspelhoSecao>

        {/* DUPLICATAS / COBRANÇA */}
        {cob.parcelas && cob.parcelas.length > 0 && (
          <EspelhoSecao titulo="Duplicatas / Cobrança">
            <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">
              {txt(cob.forma_pagamento)} — {cob.parcelas.length} parcela(s)
            </p>
            <div className="divide-y divide-slate-100">
              {cob.parcelas.map((p: any, i: number) => (
                <EspelhoLinha
                  key={i}
                  rotulo={`Parcela ${p.numero} — venc. ${p.vencimento}`}
                  valor={fmt(p.valor)}
                  forte={i === cob.parcelas.length - 1}
                />
              ))}
            </div>
          </EspelhoSecao>
        )}

        {/* INFORMAÇÕES COMPLEMENTARES */}
        <EspelhoSecao titulo="Informações complementares">
          <EspelhoCampo rotulo="Observações" valor={inf.observacoes} full />
          {inf.substituicao && (
            <div className="rounded-md border border-cyan-200 bg-cyan-50 p-2 mt-1 space-y-1 text-[11px] text-cyan-900">
              <p className="font-bold">Substituição de nota (tpAtoDPS=4)</p>
              <p>
                Nota substituída: <strong>{txt(inf.substituicao.ref_substituida)}</strong>
              </p>
              {inf.substituicao.discriminacao && (
                <p className="whitespace-pre-line">{inf.substituicao.discriminacao}</p>
              )}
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
            Fatura <strong>{(espelho?.fatura_numero as any) || invoice?.numero || '—'}</strong>.
            Todos os campos abaixo são os MESMOS que serão transmitidos ao provedor fiscal (payload
            real da emissão). <strong>Nada é transmitido</strong> até você clicar em "Aprovar e
            Emitir".
          </DialogDescription>
        </DialogHeader>

        {carregando && (
          <div className="flex items-center gap-2 text-xs text-slate-500 py-4">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Montando o espelho com o payload real da emissão...
          </div>
        )}

        {erro && (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
            <div className="text-xs text-amber-900 leading-relaxed">
              <p className="font-bold">Espelho indisponível</p>
              <p>{erro}</p>
              <p className="text-[10px] mt-1 text-amber-700">
                Nenhuma transmissão acontece sem aprovação no espelho.
              </p>
            </div>
          </div>
        )}

        {!carregando && !erro && espelho && (
          <div className="space-y-2">
            {espelho.notas?.map((n, i) => renderNota(n, i))}

            {/* RESUMO DA FATURA (bipartida) */}
            {espelho.resumo && (
              <div className="rounded-lg border border-slate-300 bg-slate-50 p-3 space-y-1">
                <p className="text-[11px] font-bold uppercase text-slate-600 tracking-wide">
                  Resumo da fatura — duas notas
                </p>
                {espelho.resumo.nfe && (
                  <EspelhoLinha rotulo="NF-e Materiais" valor={fmt(espelho.resumo.nfe)} />
                )}
                {espelho.resumo.nfse && (
                  <EspelhoLinha rotulo="NFS-e Serviços" valor={fmt(espelho.resumo.nfse)} />
                )}
                <EspelhoLinha rotulo="TOTAL DA FATURA" valor={fmt(espelho.resumo.total)} forte />
              </div>
            )}

            <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 flex items-start gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 mt-0.5 shrink-0" />
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Espelho montado pelo MESMO código de montagem da emissão (route_provider_emit) —
                nenhum valor é recalculado nesta tela. Após autorizar, o cancelamento depende de
                prazo junto à SEFAZ/prefeitura.
              </p>
            </div>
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
