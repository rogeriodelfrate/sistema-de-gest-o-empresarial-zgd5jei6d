import { useCallback, useEffect, useMemo, useState } from 'react'
import { useToast } from '@/hooks/use-toast'
import { authedSend } from '@/lib/authedRequest'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { AlertTriangle, CheckCircle2, Loader2, Undo2 } from 'lucide-react'
import type { InvoiceModel, InvoiceItemModel } from '@/types/erp'

interface Props {
  invoice: InvoiceModel | null
  /** Itens da fatura; quando omitidos, o modal busca invoice_items da fatura diretamente. */
  invoiceItems?: InvoiceItemModel[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onDevolucaoAutorizada?: () => void
}

interface ItemDevolucao {
  id: string
  nome: string
  quantidadeOriginal: number
  precoUnitario: number
  quantidade: string
}

function round2(v: number) {
  return Math.round((Number(v) || 0) * 100) / 100
}

// Contrato REAL do hook route_fiscal_devolucao.js (sucesso 200/202):
// { ok: true, status: 'autorizado'|'processando_autorizacao', pendencia?: true,
//   finalizado?: true (só consulta), invoice_id, numero, valor, message }
// Erros (400/404/409/422/500): authedSend lança Error com o corpo embutido —
// aqui extraímos o campo `error` do JSON que o hook devolve.
interface RespostaDevolucao {
  ok: boolean
  status?: string
  pendencia?: boolean
  finalizado?: boolean
  error?: string
  message?: string
  numero?: string
  invoice_id?: string
}

function mensagemDeErro(err: unknown): string {
  const base = err instanceof Error ? err.message : 'Falha na comunicação com o backend.'
  const m = base.match(/\{[\s\S]*\}/)
  if (m) {
    try {
      const parsed = JSON.parse(m[0]) as Partial<RespostaDevolucao>
      if (parsed && parsed.error) return parsed.error
    } catch {
      // corpo não é JSON — usa a mensagem bruta
    }
  }
  return base
}

function carregarItens(itensItem: InvoiceItemModel[]): ItemDevolucao[] {
  const itens = Array.isArray(itensItem) ? itensItem : []
  return itens.map((it) => ({
    id: it.id,
    nome: it.nome_item || 'Item',
    quantidadeOriginal: Number(it.quantidade) || 0,
    precoUnitario: Number(it.preco_unitario || 0),
    quantidade: '',
  }))
}

export function EmitirDevolucaoModal({
  invoice,
  invoiceItems,
  open,
  onOpenChange,
  onDevolucaoAutorizada,
}: Props) {
  const [modo, setModo] = useState<'integral' | 'parcial'>('integral')
  const [itens, setItens] = useState<ItemDevolucao[]>([])
  const [enviando, setEnviando] = useState(false)
  const [pendencia, setPendencia] = useState<null | { numero: string }>(null)
  const [erros, setErros] = useState<Record<string, string>>({})
  const { toast } = useToast()

  // Os itens da fatura chegam como prop OU são buscados sob demanda (invoice_items
  // da fatura via SDK) quando InvoicesList não os tem em mãos.
  useEffect(() => {
    if (!open || !invoice) return
    if (Array.isArray(invoiceItems) && invoiceItems.length > 0) {
      setItens(carregarItens(invoiceItems))
      return
    }
    let ativo = true
    pb.collection('invoice_items')
      .getFullList<InvoiceItemModel>({
        filter: `fatura = "${invoice.id}"`,
        sort: 'created',
        $autoCancel: false,
      })
      .then((regs) => {
        if (ativo) setItens(carregarItens(regs))
      })
      .catch(() => {
        if (ativo) setItens([])
      })
    return () => {
      ativo = false
    }
  }, [open, invoice, invoiceItems])

  const resetar = useCallback(() => {
    setModo('integral')
    setPendencia(null)
    setErros({})
    setItens([])
  }, [])

  const totalParcial = useMemo(
    () =>
      round2(
        itens.reduce((acc, it) => {
          const q = modo === 'integral' ? it.quantidadeOriginal : Number(it.quantidade)
          return acc + (Number.isFinite(q) && q > 0 ? q * it.precoUnitario : 0)
        }, 0),
      ),
    [itens, modo],
  )

  const temErroValidacao = itens.some((it) => {
    if (modo !== 'parcial') return false
    const q = Number(it.quantidade)
    return it.quantidade !== '' && (!Number.isFinite(q) || q < 0 || q > it.quantidadeOriginal)
  })

  const podeEnviar =
    !enviando &&
    !temErroValidacao &&
    itens.some((it) =>
      modo === 'integral'
        ? it.quantidadeOriginal > 0
        : Number(it.quantidade) > 0 && Number(it.quantidade) <= it.quantidadeOriginal,
    )

  function setQuantidade(itemId: string, valor: string) {
    setErros((prev) => {
      const next = { ...prev }
      delete next[itemId]
      return next
    })
    setItens((prev) =>
      prev.map((it) => (it.id === itemId ? { ...it, quantidade: valor.replace(',', '.') } : it)),
    )
  }

  function validarQuantidades(): boolean {
    if (modo === 'integral') return true
    const novosErros: Record<string, string> = {}
    for (const it of itens) {
      const q = Number(it.quantidade)
      if (it.quantidade !== '' && (!Number.isFinite(q) || q < 0)) {
        novosErros[it.id] = 'Quantidade inválida'
      } else if (q > it.quantidadeOriginal) {
        novosErros[it.id] =
          `Não pode exceder ${it.quantidadeOriginal} (quantidade da nota original)`
      }
    }
    setErros(novosErros)
    return Object.keys(novosErros).length === 0
  }

  async function enviarDevolucao() {
    if (!invoice || !validarQuantidades()) return
    setEnviando(true)
    try {
      const quantidades: Record<string, number> = {}
      if (modo === 'parcial') {
        for (const it of itens) {
          const q = Number(it.quantidade)
          if (Number.isFinite(q) && q > 0) quantidades[it.id] = q
        }
      }
      const data = await authedSend<RespostaDevolucao>('/backend/v1/fiscal/devolucao', {
        method: 'POST',
        body: JSON.stringify({ invoice_id: invoice.id, modo, quantidades }),
      })
      if (!data.ok) {
        toast({
          variant: 'destructive',
          title: 'Erro na devolução',
          description: data.error || 'Falha ao enviar devolução à SEFAZ.',
        })
        return
      }
      if (data.pendencia) {
        // 202 do hook: processando autorização — painel amarelo, NUNCA erro vermelho
        setPendencia({ numero: data.numero || invoice.numero })
        toast({
          title: 'Devolução em processamento',
          description:
            'A nota foi enviada à SEFAZ e está sendo autorizada. Acompanhe pela consulta.',
        })
      } else {
        toast({
          title: 'Devolução autorizada',
          description: 'Estorno financeiro e de estoque aplicados com sucesso.',
        })
        onDevolucaoAutorizada?.()
        onOpenChange(false)
      }
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Erro na devolução',
        description: mensagemDeErro(err),
      })
    } finally {
      setEnviando(false)
    }
  }

  async function consultarPendencia() {
    if (!pendencia || !invoice) return
    try {
      const data = await authedSend<RespostaDevolucao>('/backend/v1/fiscal/devolucao/consulta', {
        method: 'POST',
        body: JSON.stringify({ invoice_id: invoice.id }),
      })
      if (!data.ok) {
        toast({
          variant: 'destructive',
          title: 'Devolução rejeitada',
          description: data.error || 'A SEFAZ rejeitou a devolução.',
        })
        return
      }
      if (data.finalizado) {
        toast({ title: 'Devolução autorizada', description: 'Estornos aplicados.' })
        setPendencia(null)
        onDevolucaoAutorizada?.()
        onOpenChange(false)
      } else {
        toast({
          title: 'Ainda processando',
          description: 'A SEFAZ ainda não autorizou. Tente novamente em instantes.',
        })
      }
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Erro na consulta',
        description: mensagemDeErro(err),
      })
    }
  }

  if (!invoice) return null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Undo2 className="h-5 w-5" />
            Emitir devolução (estorno) — NF-e {invoice.numero}
          </DialogTitle>
          <DialogDescription>
            Emite uma NF-e de devolução (finalidade 4) referenciando a nota original. Ao autorizar,
            os estornos financeiro e de estoque são aplicados proporcionalmente.
          </DialogDescription>
        </DialogHeader>

        {/* AVISO PREVENTIVO (pedido do usuário — caso MEDCOF): impedir uso indevido em
            notas de TERCEIROS / "Operação Não Realizada" — caminho é cancelamento/SIPET. */}
        <Alert className="border-yellow-500 bg-yellow-50 text-yellow-900 dark:bg-yellow-950 dark:text-yellow-100">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Antes de continuar: este botão não serve para nota de terceiro</AlertTitle>
          <AlertDescription>
            A devolução/estorno serve APENAS para notas emitidas por nós, quando a mercadoria
            retorna. Se esta nota foi emitida por terceiro ou a operação não foi realizada
            (&quot;Operação Não Realizada&quot;), NÃO use este botão — o caminho é o cancelamento
            (dentro do prazo) ou o pedido extemporâneo via SIPET pelo emissor.
          </AlertDescription>
        </Alert>

        {pendencia ? (
          <div className="space-y-4">
            <Alert className="border-yellow-500 bg-yellow-50 text-yellow-900 dark:bg-yellow-950 dark:text-yellow-100">
              <Loader2 className="h-4 w-4 animate-spin" />
              <AlertTitle>Devolução em processamento</AlertTitle>
              <AlertDescription>
                A NF-e de devolução {pendencia.numero} foi enviada à SEFAZ e está em processamento.
                Não houve erro — aguarde a autorização e consulte novamente.
              </AlertDescription>
            </Alert>
            <DialogFooter>
              <Button onClick={consultarPendencia} disabled={enviando}>
                <CheckCircle2 className="mr-2 h-4 w-4" />
                Consultar novamente
              </Button>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Fechar
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-3">
              <Label>Modo de devolução</Label>
              <RadioGroup
                value={modo}
                onValueChange={(v) => setModo(v as 'integral' | 'parcial')}
                className="flex flex-col gap-2 sm:flex-row"
              >
                <div className="flex items-center space-x-2 rounded-md border p-3 sm:flex-1">
                  <RadioGroupItem value="integral" id="modo-integral" />
                  <Label htmlFor="modo-integral" className="cursor-pointer font-normal">
                    Integral — devolver todos os itens da nota
                  </Label>
                </div>
                <div className="flex items-center space-x-2 rounded-md border p-3 sm:flex-1">
                  <RadioGroupItem value="parcial" id="modo-parcial" />
                  <Label htmlFor="modo-parcial" className="cursor-pointer font-normal">
                    Parcial — escolher quantidade por item
                  </Label>
                </div>
              </RadioGroup>
            </div>

            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="text-right">Qtd. original</TableHead>
                    {modo === 'parcial' && (
                      <TableHead className="w-32 text-right">Qtd. a devolver</TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {itens.map((it) => (
                    <TableRow key={it.id}>
                      <TableCell>{it.nome}</TableCell>
                      <TableCell className="text-right">{it.quantidadeOriginal}</TableCell>
                      {modo === 'parcial' && (
                        <TableCell className="text-right">
                          <Input
                            id={`qtd-${it.id}`}
                            type="number"
                            inputMode="decimal"
                            min={0}
                            max={it.quantidadeOriginal}
                            step="any"
                            value={it.quantidade}
                            onChange={(ev) => setQuantidade(it.id, ev.target.value)}
                            aria-label={`Quantidade a devolver de ${it.nome}`}
                            className="text-right"
                          />
                          {erros[it.id] && (
                            <p className="mt-1 text-xs text-destructive">{erros[it.id]}</p>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <p className="text-sm text-muted-foreground">
              Valor total a devolver:{' '}
              <span className="font-semibold text-foreground">R$ {totalParcial.toFixed(2)}</span>
            </p>
          </div>
        )}

        {!pendencia && (
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={enviando}>
              Cancelar
            </Button>
            <Button onClick={enviarDevolucao} disabled={!podeEnviar}>
              {enviando ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Enviando…
                </>
              ) : (
                <>
                  <Undo2 className="mr-2 h-4 w-4" />
                  Emitir devolução
                </>
              )}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
