import { useEffect, useState } from 'react'
import { Download, FileText, Loader2, Percent, Trash2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import {
  COBERTURA_PARCEIROS,
  getCoberturaParceiro,
  listCoberturasByProposal,
  nomeArquivoCobertura,
  resolveCoberturaUrl,
  type CoberturaParceiro,
  type CoberturaRecord,
} from '@/services/coberturaParceiros'
import { gerarCoberturaDocx, type CoberturaDadosEntrada } from '@/services/coberturaDocxGenerator'
import type { ProposalModel } from '@/types/erp'

interface GerarCoberturaModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  proposal: ProposalModel
  onGerada?: (rec: CoberturaRecord) => void
}

const PARCEIRO_PADRAO: CoberturaParceiro =
  (COBERTURA_PARCEIROS.find((p) => p.padrao)?.id as CoberturaParceiro) ?? 'protege'

export function GerarCoberturaModal({
  open,
  onOpenChange,
  proposal,
  onGerada,
}: GerarCoberturaModalProps) {
  const { toast } = useToast()
  const [parceiro, setParceiro] = useState<CoberturaParceiro>(PARCEIRO_PADRAO)
  const [percentual, setPercentual] = useState('10')
  const [dataEmissao, setDataEmissao] = useState(new Date().toISOString().slice(0, 10))
  const [gerando, setGerando] = useState(false)
  const [geradas, setGeradas] = useState<CoberturaRecord[]>([])

  useEffect(() => {
    if (!open) return
    setDataEmissao(new Date().toISOString().slice(0, 10))
    setParceiro(PARCEIRO_PADRAO)
    let ativo = true
    listCoberturasByProposal(proposal.id).then((recs) => {
      if (ativo) setGeradas(recs)
    })
    return () => {
      ativo = false
    }
  }, [open, proposal.id])

  const parsePercentual = (): number => {
    const v = Number(percentual.replace(',', '.'))
    return Number.isFinite(v) ? v : NaN
  }

  const handleGerar = async () => {
    const percentualNum = parsePercentual()
    if (!Number.isFinite(percentualNum)) {
      toast({
        title: 'Percentual inválido',
        description: 'Digite o percentual a acrescentar.',
        variant: 'destructive',
      })
      return
    }
    if (!dataEmissao) {
      toast({ title: 'Data de emissão obrigatória', variant: 'destructive' })
      return
    }
    setGerando(true)
    try {
      const parceiroDef = getCoberturaParceiro(parceiro)
      const fator = 1 + percentualNum / 100
      const dados: CoberturaDadosEntrada = {
        clienteNome: proposal.cliente_nome || '',
        clienteEndereco: proposal.endereco_execucao || '',
        clienteContato: proposal.contato_aos_cuidados || '',
        propostaRef: proposal.numero || '',
        numeroProposta: proposal.numero || '',
        dataEmissao,
        itens: (proposal.items || []).map((it) => ({
          descricao: it.descricao || 'Item',
          unidade: it.unidade || 'un',
          quantidade: it.quantidade || 0,
          preco_unitario: (it.preco_unitario || 0) * fator,
          subtotal: (it.subtotal || 0) * fator,
        })),
        cenario24: '',
        cenario36: '',
        totalGeral: (proposal.total_geral || 0) * fator,
        condicoesPagamento: proposal.condicoes_pagamento_texto || '',
        condicoesValidade: 'Validade da proposta: 30 dias',
      }
      const resultado = await gerarCoberturaDocx(parceiroDef, proposal.numero, dados)

      const form = new FormData()
      form.append('proposta', proposal.id)
      form.append('parceiro', parceiro)
      form.append('parceiro_nome', parceiroDef.nome)
      form.append('percentual', String(percentualNum))
      form.append('data_emissao', dataEmissao)
      form.append('proposta_referencia_numero', proposal.numero || '')
      form.append('total_geral', String(dados.totalGeral))
      form.append('arquivo', resultado.blob, resultado.nomeArquivo)
      if (pb.authStore.record?.id) form.append('gerado_por', pb.authStore.record.id)
      const rec = (await pb
        .collection('proposal_coberturas')
        .create(form)) as unknown as CoberturaRecord

      setGeradas((prev) => [rec, ...prev])
      onGerada?.(rec)
      toast({
        title: 'Cobertura gerada',
        description: `${parceiroDef.nome} — ${resultado.nomeArquivo}`,
      })
    } catch (err) {
      console.error('Erro ao gerar cobertura:', err)
      toast({
        title: 'Erro ao gerar cobertura',
        description: String((err as Error).message || err),
        variant: 'destructive',
      })
    } finally {
      setGerando(false)
    }
  }

  const handleExcluir = async (rec: CoberturaRecord) => {
    try {
      await pb.collection('proposal_coberturas').delete(rec.id)
      setGeradas((prev) => prev.filter((r) => r.id !== rec.id))
    } catch (err) {
      console.error('Erro ao excluir cobertura:', err)
    }
  }

  const downloadName = (rec: CoberturaRecord): string =>
    nomeArquivoCobertura(getCoberturaParceiro(rec.parceiro), rec.proposta_referencia_numero || '')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Gerar Cobertura</DialogTitle>
          <DialogDescription>
            Espelho da proposta para empresa parceira. A proposta original não é alterada.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Parceiro</Label>
            <Select value={parceiro} onValueChange={(v) => setParceiro(v as CoberturaParceiro)}>
              <SelectTrigger>
                <SelectValue placeholder="Selecione o parceiro" />
              </SelectTrigger>
              <SelectContent>
                {COBERTURA_PARCEIROS.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.nome}
                    {p.padrao ? ' (padrão)' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="cobertura-ref">Proposta de referência</Label>
            <Input id="cobertura-ref" value={proposal.numero || proposal.id} readOnly />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="cobertura-percentual">Percentual a acrescentar</Label>
              <div className="relative">
                <Percent className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  id="cobertura-percentual"
                  className="pl-8"
                  inputMode="decimal"
                  value={percentual}
                  onChange={(e) => setPercentual(e.target.value)}
                  placeholder="Ex.: 10"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="cobertura-data">Data de emissão</Label>
              <Input
                id="cobertura-data"
                type="date"
                value={dataEmissao}
                onChange={(e) => setDataEmissao(e.target.value)}
              />
            </div>
          </div>

          {geradas.length > 0 && (
            <div className="space-y-2">
              <Label>Coberturas já geradas</Label>
              <div className="max-h-40 space-y-1 overflow-y-auto rounded border p-2">
                {geradas.map((rec) => (
                  <div key={rec.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate">
                      {rec.parceiro_nome || rec.parceiro} · {rec.percentual ?? 0}% ·{' '}
                      {rec.data_emissao || '—'}
                    </span>
                    <span className="flex gap-1">
                      <Button variant="ghost" size="sm" asChild>
                        <a href={resolveCoberturaUrl(rec)} download={downloadName(rec)}>
                          <Download className="h-4 w-4" />
                        </a>
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => handleExcluir(rec)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={gerando}>
            Cancelar
          </Button>
          <Button onClick={handleGerar} disabled={gerando}>
            {gerando ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <FileText className="mr-2 h-4 w-4" />
            )}
            {gerando ? 'Gerando…' : 'Gerar Cobertura'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
