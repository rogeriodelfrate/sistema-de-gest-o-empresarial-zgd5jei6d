import React, { useRef, useState } from 'react'
import { Camera, Loader2, AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { resolveBackendBaseUrl } from '@/lib/backendUrlRuntime'
import { comprimirImagemParaArquivo } from '@/lib/imagem'
import { formatCurrency } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { toast } from '@/hooks/use-toast'

// ————————————————————————————————————————————————————————————————
// Leitura de comprovante por foto (Fase 2) — módulo isolado.
// Não altera funções validadas: este componente é EXTENSÃO no modal
// de baixa existente. Fluxo: foto → upload em invoices.comprovante_foto
// → leitura via agente nativo Skip Cloud → conferência lado a lado
// → a baixa só é gravada com confirmação explícita do usuário.
// ————————————————————————————————————————————————————————————————

export interface ComprovanteExtraido {
  valor: number | null
  data_pagamento: string | null
  forma_pagamento: string | null
  pagador: string | null
  banco_emissor: string | null
  confianca: string | null
  observacoes: string | null
  campos_nao_lidos: string[] | null
}

interface ComprovanteBaixaSectionProps {
  invoiceId: string
  expectedValor: number
  expectedCliente: string
  expectedVencimento: string
  formaAtual: string
  onExtracted: (dados: ComprovanteExtraido) => void
  onFormaChange: (forma: string) => void
  hasAttachment: boolean
}

export function mapFormaLida(forma: string | null): string | null {
  if (!forma) return null
  const f = forma.toLowerCase()
  if (f.includes('pix')) return 'PIX'
  if (f.includes('boleto')) return 'Boleto Bancário'
  if (f.includes('ted') || f.includes('transfer')) return 'Transferência Bancária / TED'
  if (f.includes('débito') || f.includes('debito')) return 'Cartão de Débito'
  if (
    f.includes('cartão') ||
    f.includes('cartao') ||
    f.includes('crédito') ||
    f.includes('credito')
  )
    return 'Cartão de Crédito'
  if (f.includes('dinheiro') || f.includes('espécie') || f.includes('especie')) return 'Dinheiro'
  if (f.includes('cheque')) return 'Cheque'
  return null
}

interface DivergenciaCtx {
  dados: ComprovanteExtraido
  expectedValor: number
  expectedCliente: string
  expectedVencimento: string
  formaAtual: string
}

/** Compara a leitura com o lançamento. Usada no card de conferência e no
 * rodapé do modal ("Aceitar com divergência") — fonte única da regra. */
export function calcularDivergencias({
  dados,
  expectedValor,
  expectedCliente,
  expectedVencimento,
  formaAtual,
}: DivergenciaCtx): string[] {
  const divergencias: string[] = []
  if (dados.valor !== null && Math.abs(dados.valor - expectedValor) > 0.01) {
    divergencias.push(
      `Valor lido ${formatCurrency(dados.valor)} difere do lançamento ${formatCurrency(expectedValor)}`,
    )
  }
  if (dados.data_pagamento) {
    const mesLido = dados.data_pagamento.slice(0, 7)
    const mesVenc = (expectedVencimento || '').slice(0, 7)
    if (mesVenc && mesLido !== mesVenc) {
      divergencias.push(
        `Data do pagamento (${dados.data_pagamento.split('-').reverse().join('/')}) fora da competência do vencimento (${expectedVencimento.split('-').reverse().join('/')})`,
      )
    }
  }
  if (dados.pagador && expectedCliente) {
    const norm = (s: string) =>
      s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, '')
    const p = norm(dados.pagador)
    const c = norm(expectedCliente)
    if (!p.includes(c) && !c.includes(p) && p.length > 2) {
      divergencias.push(`Pagador lido "${dados.pagador}" difere do cliente "${expectedCliente}"`)
    }
  }
  const formaMapeada = mapFormaLida(dados.forma_pagamento)
  if (formaMapeada && formaAtual && formaMapeada !== formaAtual) {
    divergencias.push(
      `Forma de pagamento lida (${formaMapeada}) difere da selecionada (${formaAtual})`,
    )
  }
  return divergencias
}

export const ComprovanteBaixaSection: React.FC<ComprovanteBaixaSectionProps> = ({
  invoiceId,
  expectedValor,
  expectedCliente,
  expectedVencimento,
  formaAtual,
  onExtracted,
  onFormaChange,
  hasAttachment,
}) => {
  const inputRef = useRef<HTMLInputElement>(null)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoUrl, setPhotoUrl] = useState<string>('')
  const [uploading, setUploading] = useState(false)
  const [reading, setReading] = useState(false)
  const [extraido, setExtraido] = useState<ComprovanteExtraido | null>(null)
  const [lidaForma, setLidaForma] = useState<string | null>(null)
  // Erro da leitura exibido DENTRO do modal (regra do projeto: erros de
  // endpoint em modal — toast sozinho não cumpre a regra).
  const [erroLeitura, setErroLeitura] = useState<string>('')

  // Foto ilegível: o agente devolveu null em TODOS os campos-chave — nada foi
  // lido. Não é "sem divergência": avisa e deixa o usuário concluir manualmente.
  // (Declarado ANTES de divergencias — leitura após declaração é TDZ/ReferenceError.)
  const leituraVazia = Boolean(
    extraido &&
    extraido.valor === null &&
    !extraido.data_pagamento &&
    !extraido.pagador &&
    !extraido.forma_pagamento,
  )

  const divergencias =
    extraido && !leituraVazia
      ? calcularDivergencias({
          dados: extraido,
          expectedValor,
          expectedCliente,
          expectedVencimento,
          formaAtual,
        })
      : []

  const uploadFoto = async (file: File): Promise<string> => {
    const formData = new FormData()
    formData.append('comprovante_foto', file)
    const record = await pb.collection('invoices').update(invoiceId, formData)
    const filename = record['comprovante_foto'] as unknown as string
    const baseUrl = await resolveBackendBaseUrl()
    return `${baseUrl}/api/files/invoices/${invoiceId}/${filename}`
  }

  const lerComprovante = async () => {
    if (!photoFile) return
    setReading(true)
    setErroLeitura('')
    try {
      const baseUrl = await resolveBackendBaseUrl()
      // Mesmo formato do assistente (AssistantPage): "Bearer <token>" — token
      // puro já fez o gate $apis.requireAuth() rejeitar em produção.
      const token = pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : ''
      const res = await fetch(`${baseUrl}/backend/v1/comprovantes/ler`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: token,
        },
        body: JSON.stringify({ invoice_id: invoiceId, force: true }),
      })
      if (!res.ok) {
        const txt = await res.text().catch(() => '')
        throw new Error(`Falha na leitura (${res.status}): ${txt.slice(0, 140)}`)
      }
      const dados = (await res.json()) as ComprovanteExtraido
      setExtraido(dados)
      const formaMapped = mapFormaLida(dados.forma_pagamento)
      setLidaForma(formaMapped)
      if (formaMapped) onFormaChange(formaMapped)
      onExtracted(dados)
      toast({ title: 'Comprovante lido — confira os dados antes de confirmar a baixa' })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setErroLeitura(msg)
      toast({
        title: 'Erro ao ler comprovante',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setReading(false)
    }
  }

  const handleSelectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      // Compressão ANTES do upload (mesma utilitária dos outros fluxos de
      // leitura): o anexo comprimido fica dentro do limite da API de IA
      // quando o hook re-envia a foto ao agente pela URL do arquivo.
      const comprimido = await comprimirImagemParaArquivo(file)
      setPhotoFile(comprimido)
      setPhotoUrl(URL.createObjectURL(comprimido))
      setExtraido(null)
      setLidaForma(null)
      setErroLeitura('')
      await uploadFoto(comprimido)
    } catch (err) {
      toast({
        title: 'Erro ao anexar foto',
        description: err instanceof Error ? err.message : String(err),
        variant: 'destructive',
      })
      setPhotoFile(null)
      setPhotoUrl('')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div className="space-y-3 pt-2 border-t border-dashed border-slate-300">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleSelectFile}
        data-testid="input-comprovante-foto"
      />

      {!photoUrl ? (
        <Button
          type="button"
          variant="outline"
          className="w-full h-11 text-xs font-semibold border-dashed"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? (
            <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
          ) : (
            <Camera className="h-4 w-4 mr-1.5 text-teal-700" />
          )}
          {uploading ? 'Anexando…' : 'Anexar comprovante (foto)'}
        </Button>
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <img
              src={photoUrl}
              alt="Comprovante anexado"
              className="h-16 w-16 rounded border border-slate-200 object-cover cursor-pointer"
              onClick={() => inputRef.current?.click()}
            />
            <div className="flex-1 text-[11px] text-slate-500">
              {photoFile ? photoFile.name : 'Comprovante anexado'}
              <div className="text-[10px] text-slate-400">Toque na imagem para trocar a foto</div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-11 text-[11px] font-semibold"
              disabled={uploading || reading || !photoFile}
              onClick={lerComprovante}
            >
              {reading ? (
                <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 mr-1 text-teal-700" />
              )}
              {reading ? 'Lendo…' : extraido ? 'Reler' : 'Ler comprovante'}
            </Button>
          </div>

          {extraido && (
            <div className="space-y-2.5">
              {/* LADO A LADO: extraído vs lançamento */}
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 overflow-hidden text-[11px]">
                <div className="bg-slate-50 px-2.5 py-2 space-y-1.5">
                  <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    Lido do comprovante
                  </div>
                  <div>
                    <span className="text-slate-400 block">Valor</span>
                    <span className="font-mono font-bold text-slate-900">
                      {extraido.valor !== null ? formatCurrency(extraido.valor) : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Data</span>
                    <span className="font-semibold text-slate-900">
                      {extraido.data_pagamento
                        ? extraido.data_pagamento.split('-').reverse().join('/')
                        : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Forma</span>
                    <span className="font-semibold text-slate-900">
                      {lidaForma || extraido.forma_pagamento || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Pagador</span>
                    <span className="font-semibold text-slate-900 break-words">
                      {extraido.pagador || '—'}
                    </span>
                  </div>
                  {extraido.banco_emissor && (
                    <div>
                      <span className="text-slate-400 block">Banco</span>
                      <span className="font-semibold text-slate-900">{extraido.banco_emissor}</span>
                    </div>
                  )}
                </div>
                <div className="bg-white px-2.5 py-2 space-y-1.5 border-l border-slate-200">
                  <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    Lançamento a receber
                  </div>
                  <div>
                    <span className="text-slate-400 block">Valor</span>
                    <span className="font-mono font-bold text-emerald-700">
                      {formatCurrency(expectedValor)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Vencimento</span>
                    <span className="font-semibold text-slate-900">
                      {expectedVencimento ? expectedVencimento.split('-').reverse().join('/') : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Forma</span>
                    <span className="font-semibold text-slate-900">{formaAtual || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Cliente</span>
                    <span className="font-semibold text-slate-900 break-words">
                      {expectedCliente}
                    </span>
                  </div>
                </div>
              </div>

              {/* DIVERGÊNCIAS — não bloqueiam, exigem decisão */}
              {divergencias.length > 0 && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-800">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Divergências encontradas ({divergencias.length}) — confirme se deseja prosseguir
                  </div>
                  <ul className="list-disc list-inside text-[10.5px] text-amber-900 space-y-0.5">
                    {divergencias.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                </div>
              )}

              {leituraVazia && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-800">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Não foi possível ler os dados desta foto
                  </div>
                  <p className="text-[10.5px] text-amber-900">
                    Tente refazer a foto com melhor iluminação/enquadramento ou toque em "Reler".
                    Você também pode concluir a baixa manualmente — o comprovante fica anexado à
                    fatura de qualquer forma.
                  </p>
                </div>
              )}

              {divergencias.length === 0 && !leituraVazia && (
                <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Dados do comprovante conferem com o lançamento
                </div>
              )}

              {(extraido.observacoes || extraido.campos_nao_lidos?.length) && (
                <div className="text-[10.5px] text-slate-500 leading-relaxed">
                  {extraido.observacoes && <p>Obs.: {extraido.observacoes}</p>}
                  {extraido.campos_nao_lidos?.length ? (
                    <p>Não lido na imagem: {extraido.campos_nao_lidos.join(', ')}</p>
                  ) : null}
                  {extraido.confianca && (
                    <p>
                      Confiança da leitura: <strong>{extraido.confianca}</strong>
                    </p>
                  )}
                </div>
              )}

              <p className="text-[10px] text-slate-400 leading-snug">
                A baixa só é gravada quando você tocar em "Confirmar Recebimento" — a leitura nunca
                grava sozinha.
              </p>
            </div>
          )}
        </div>
      )}
      {/* ERRO DE LEITURA — dentro do modal; nunca bloqueia a baixa manual */}
      {erroLeitura && (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 space-y-1"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-red-800">
            <AlertTriangle className="h-3.5 w-3.5" />
            Falha ao ler o comprovante
          </div>
          <p className="text-[10.5px] text-red-900 break-words">{erroLeitura}</p>
          <p className="text-[10.5px] text-red-800">
            Você ainda pode concluir a baixa manualmente pelo botão "Confirmar Recebimento" — a foto
            permanece anexada à fatura.
          </p>
        </div>
      )}
      {hasAttachment && !photoUrl && (
        <p className="text-[10px] text-teal-700 font-medium">
          Esta fatura já possui comprovante anexado de uma baixa anterior.
        </p>
      )}
    </div>
  )
}

export default ComprovanteBaixaSection
