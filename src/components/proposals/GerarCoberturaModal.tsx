import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Download, FileText, Loader2, Percent, Trash2 } from 'lucide-react'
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
import {
  gerarCoberturaProtegeDocx,
  type CoberturaDadosEntrada,
} from '@/services/coberturaProtegeNativo'
import { gerarCoberturaReadyDocx } from '@/services/coberturaReadyNativo'
import { carregarDadosParceiroDoLayout, PARCEIRO_VAZIO } from '@/services/coberturaParceiroDados'
import {
  buildCoberturaDadosFromProposal,
  fetchItensCobertura,
} from '@/services/coberturaDadosProposta'
import type { ProposalModel } from '@/types/erp'
import {
  fetchProximoNumeroCobertura,
  comitarContadorCobertura,
  formatarNumeroCobertura,
  extrairNumeroProposta,
  COBERTURA_STEP_NUMERO,
} from '@/services/coberturaNumeracao'

interface GerarCoberturaModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  proposal: ProposalModel
  onGerada?: (rec: CoberturaRecord) => void
}

const PARCEIRO_PADRAO: CoberturaParceiro =
  (COBERTURA_PARCEIROS.find((p) => p.padrao)?.id as CoberturaParceiro) ?? 'protege'

/** Chave do localStorage que guarda a última escolha de layout de cobertura. */
const LAYOUT_STORAGE_KEY = 'cobertura_layout_selecionado'

function lerLayoutSalvo(): CoberturaParceiro {
  try {
    const v = localStorage.getItem(LAYOUT_STORAGE_KEY)
    const ok = COBERTURA_PARCEIROS.some((p) => p.id === v)
    if (ok) return v as CoberturaParceiro
  } catch (_) {
    /* localStorage indisponível — usa o padrão */
  }
  return PARCEIRO_PADRAO
}

function salvarLayout(v: CoberturaParceiro): void {
  try {
    localStorage.setItem(LAYOUT_STORAGE_KEY, v)
  } catch (_) {
    /* localStorage indisponível — escolha não persiste */
  }
}

/** Extrai a mensagem específica do PocketBase (por campo) em vez do genérico. */
function extrairMensagemErro(err: unknown): string {
  const e = err as {
    response?: { data?: Record<string, { message?: string; code?: string }> }
    message?: string
  }
  const data = e?.response?.data
  if (data && typeof data === 'object') {
    const partes = Object.entries(data)
      .filter(([, v]) => v && typeof v === 'object')
      .map(([campo, v]) => `${campo}: ${v.message || v.code || 'valor inválido'}`)
    if (partes.length > 0) return partes.join(' · ')
  }
  return String(e?.message || err)
}

export function GerarCoberturaModal({
  open,
  onOpenChange,
  proposal,
  onGerada,
}: GerarCoberturaModalProps) {
  const { toast } = useToast()
  const [parceiro, setParceiro] = useState<CoberturaParceiro>(PARCEIRO_PADRAO)
  const [percentual, setPercentual] = useState('15')
  const [dataEmissao, setDataEmissao] = useState(new Date().toISOString().slice(0, 10))
  const [gerando, setGerando] = useState(false)
  const [geradas, setGeradas] = useState<CoberturaRecord[]>([])
  const [numeroProposta, setNumeroProposta] = useState('')
  const [contadorInfo, setContadorInfo] = useState<{ contador: number; settingsId: string }>({
    contador: 0,
    settingsId: '',
  })
  // PERFIS (v0.0.725): status do perfil do layout escolhido — o gerador só usa
  // o perfil correspondente; sem perfil, aviso claro em vez de dados errados.
  const [perfilStatus, setPerfilStatus] = useState<
    | { estado: 'carregando' }
    | { estado: 'ok'; rotulo: string }
    | { estado: 'legado'; aviso: string }
    | { estado: 'vazio'; aviso: string }
  >({ estado: 'carregando' })

  useEffect(() => {
    if (!open) return
    setDataEmissao(new Date().toISOString().slice(0, 10))
    setParceiro(lerLayoutSalvo())
    let ativo = true
    listCoberturasByProposal(proposal.id).then((recs) => {
      if (ativo) setGeradas(recs)
    })
    // Número da cobertura pré-preenchido automaticamente (contador +27, formato NNN/AA)
    fetchProximoNumeroCobertura().then((info) => {
      if (!ativo) return
      setNumeroProposta(info.numero)
      setContadorInfo({ contador: info.contador, settingsId: info.settingsId })
    })
    return () => {
      ativo = false
    }
  }, [open, proposal.id])

  // Perfil do LAYOUT escolhido — recarregado ao abrir e ao trocar o layout.
  useEffect(() => {
    if (!open) return
    let ativo = true
    setPerfilStatus({ estado: 'carregando' })
    carregarDadosParceiroDoLayout(parceiro).then((res) => {
      if (!ativo) return
      if (res.origem === 'perfil') setPerfilStatus({ estado: 'ok', rotulo: res.rotuloPerfil })
      else if (res.origem === 'legado')
        setPerfilStatus({
          estado: 'legado',
          aviso: `Sem perfil cadastrado para ${getCoberturaParceiro(parceiro).nome} — usando os dados antigos de Configurações → Empresa. Cadastre o perfil em Configurações → Perfis de Empresa Parceira.`,
        })
      else
        setPerfilStatus({
          estado: 'vazio',
          aviso: `Nenhum perfil de empresa parceira com dados para ${getCoberturaParceiro(parceiro).nome}. Cadastre em Configurações → Perfis de Empresa Parceira antes de gerar, ou o documento sairá sem os dados da parceira.`,
        })
    })
    return () => {
      ativo = false
    }
  }, [open, parceiro])

  const parsePercentual = (): number => {
    const v = Number(percentual.replace(',', '.'))
    return Number.isFinite(v) ? v : NaN
  }

  const handleGerar = async () => {
    const percentualNum = parsePercentual()
    if (!Number.isFinite(percentualNum)) {
      toast({
        title: 'Percentual inválido',
        description: 'Digite o percentual a acrescentar (ex.: 15).',
        variant: 'destructive',
      })
      return
    }
    if (!dataEmissao) {
      toast({ title: 'Data de emissão obrigatória', variant: 'destructive' })
      return
    }
    const numeroLimpo = numeroProposta.trim()
    if (!numeroLimpo) {
      toast({
        title: 'Número da proposta obrigatório',
        description: 'Informe o número da proposta no formato NNN/AA (ex.: 377/26).',
        variant: 'destructive',
      })
      return
    }
    if (perfilStatus.estado === 'vazio') {
      toast({
        title: 'Perfil da empresa parceira não configurado',
        description: perfilStatus.aviso,
        variant: 'destructive',
      })
      return
    }
    setGerando(true)
    try {
      const parceiroDef = getCoberturaParceiro(parceiro)

      // Itens reais da proposta: quote_items via orcamento_origem (nunca proposal.items)
      const orcamentoId =
        (proposal.expand?.orcamento_origem?.id as string | undefined) ||
        (typeof proposal.orcamento_origem === 'string' ? proposal.orcamento_origem : '') ||
        ''
      const itens = await fetchItensCobertura(orcamentoId, percentualNum)

      // Sem cenários/condições injetadas: o modelo Word do parceiro é preservado
      // e o gerador fill-in-place só troca cliente, nº, data e valores dos itens.
      const dados: CoberturaDadosEntrada = buildCoberturaDadosFromProposal(
        proposal,
        percentualNum,
        dataEmissao,
        { itens },
      )
      // Dados da EMPRESA PARCEIRA NO CLIQUE: perfil do layout escolhido; sem
      // perfil, fallback legado (company_settings) — mesma fonte da v0.0.724.
      const { dados: dadosParceiro } = await carregarDadosParceiroDoLayout(parceiro)
      // Nº do título "Proposta Comercial Nº": o NÚMERO INFORMADO no modal
      // (numeroLimpo), nunca o número interno da proposta (v0.0.725).
      const resultado =
        parceiro === 'ready'
          ? await gerarCoberturaReadyDocx(numeroLimpo, dados, dadosParceiro)
          : await gerarCoberturaProtegeDocx(numeroLimpo, dados, dadosParceiro)

      // Campos number do PocketBase rejeitam ""/NaN — nunca enviar; sanitiza antes.
      const percentualOk = Number.isFinite(percentualNum) ? percentualNum : 0
      const totalOk =
        Number.isFinite(dados.totalGeral) && dados.totalGeral > 0
          ? Math.round(dados.totalGeral * 100) / 100
          : 0
      const form = new FormData()
      form.append('proposta', proposal.id)
      form.append('parceiro', parceiro)
      form.append('parceiro_nome', parceiroDef.nome)
      form.append('percentual', String(percentualOk))
      form.append('data_emissao', dataEmissao)
      form.append('proposta_referencia_numero', proposal.numero || '')
      form.append('numero_cobertura', numeroLimpo)
      form.append('total_geral', String(totalOk))
      // Arquivo obrigatório: gerado ANTES do create e anexado no MESMO multipart.
      form.append('arquivo', resultado.blob, resultado.nomeArquivo)
      if (pb.authStore.record?.id) form.append('gerado_por', pb.authStore.record.id)
      if (pb.authStore.record?.name) form.append('gerado_por_nome', pb.authStore.record.name)
      let rec: CoberturaRecord
      try {
        rec = (await pb
          .collection('proposal_coberturas')
          .create(form)) as unknown as CoberturaRecord
      } catch (pbErr) {
        throw new Error(extrairMensagemErro(pbErr))
      }

      // Contador avança (+27) depois de gerar — nunca regride; falha não derruba a geração.
      // Usa o valor JÁ VALIDADO em estado (setContadorInfo acima), não o closure obsoleto.
      void comitarContadorCobertura(contadorInfo.settingsId, numeroLimpo, contadorInfo.contador)
      const numeroUsadoNum = extrairNumeroProposta(numeroLimpo) || contadorInfo.contador
      const proximo = Math.max(contadorInfo.contador, numeroUsadoNum + COBERTURA_STEP_NUMERO)
      setContadorInfo((prev) => ({
        contador: Math.max(prev.contador, proximo),
        settingsId: prev.settingsId,
      }))
      setNumeroProposta(formatarNumeroCobertura(proximo))

      // Download imediato do .docx gerado
      const url = URL.createObjectURL(resultado.blob)
      const a = document.createElement('a')
      a.href = url
      a.download = resultado.nomeArquivo
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)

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

  const avisoPerfil = useMemo(() => {
    if (perfilStatus.estado === 'legado' || perfilStatus.estado === 'vazio')
      return perfilStatus.aviso
    return ''
  }, [perfilStatus])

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
            <Label htmlFor="cobertura-ref">Proposta de referência</Label>
            <Input id="cobertura-ref" value={proposal.numero || proposal.id} readOnly />
          </div>

          <div className="space-y-2">
            <Label htmlFor="cobertura-numero">Número da proposta (cobertura)</Label>
            <Input
              id="cobertura-numero"
              value={numeroProposta}
              onChange={(e) => setNumeroProposta(e.target.value)}
              placeholder="Ex.: 377/26"
              title="Preenchido automaticamente pelo contador (+27 por geração); editável antes de gerar"
            />
            <p className="text-xs text-muted-foreground">
              Nº que sai no título do documento. Sugestão automática (contador +27); editável.
            </p>
          </div>

          <div className="space-y-2">
            <Label>Layout do documento</Label>
            <Select
              value={parceiro}
              onValueChange={(v) => {
                setParceiro(v as CoberturaParceiro)
                salvarLayout(v as CoberturaParceiro)
              }}
            >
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
            {perfilStatus.estado === 'ok' && (
              <p className="text-xs text-muted-foreground">
                Perfil carregado: <span className="font-medium">{perfilStatus.rotulo}</span> ·
                logomarca, assinatura e dados do rodapé vêm deste perfil.
              </p>
            )}
            {avisoPerfil && (
              <div className="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{avisoPerfil}</span>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Layouts Protege e Ready Alarmes gerados nativamente pelo sistema · a escolha fica
              salva para as próximas coberturas.
            </p>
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
                  placeholder="Ex.: 15"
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
                      {rec.numero_cobertura ? `${rec.numero_cobertura} · ` : ''}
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
          <Button onClick={handleGerar} disabled={gerando || perfilStatus.estado === 'vazio'}>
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
