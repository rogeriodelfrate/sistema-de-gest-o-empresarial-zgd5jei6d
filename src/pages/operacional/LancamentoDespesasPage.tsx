import React, { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Loader2,
  Receipt,
  RefreshCw,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import {
  QuadroVinculoIndisponivel,
  useQuadroVinculo,
} from '@/components/operacional/QuadroVinculoIndisponivel'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { formatCurrency } from '@/lib/formatters'
import { comprimirImagemParaArquivo, comprimirImagemParaDataUrl } from '@/lib/imagem'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { PainelAprovacaoDespesas } from '@/components/operacional/PainelAprovacaoDespesas'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import {
  DESPESA_CATEGORIAS,
  DESPESA_VINCULOS,
  MENSAGEM_VINCULO_INDISPONIVEL,
  anexarFotoDespesa,
  comprovanteFotoUrl,
  criarDespesaViaGuard,
  lerComprovantePorFoto,
  listarMinhasDespesas,
  useDespesaOsOptions,
  useDespesaPropostaOptions,
  type DespesaCategoria,
  type DespesaOsOption,
  type DespesaCreatePayload,
  type DespesaPropostaOption,
  type DespesaVinculo,
  type ExpenseEntry,
  type LeituraComprovante,
} from '@/services/despesasCampoService'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

// ————————————————————————————————————————————————————————————————
// Lançamento de Despesas — módulo Operacional (uso mobile em campo).
// Fluxo: foto opcional do cupom → leitura pelo agente nativo
// "Leitor de Comprovantes" pré-preenche valor/data/estabelecimento →
// usuário confere/corrige → "Confirmar leitura" grava a despesa.
// Sem foto, o lançamento é manual. A gravação NUNCA é automática.
// ————————————————————————————————————————————————————————————————

const VINCULO_LABELS: Record<DespesaVinculo, string> = {
  os: 'OS',
  proposta: 'Proposta',
  operacional: 'Operacional',
  administrativo: 'Administrativo',
  comercial: 'Comercial',
  outro: 'Outro (especificar)',
}

function dataHoje(): string {
  return new Date().toISOString().slice(0, 10)
}

function formatarDataBr(iso: string): string {
  return iso ? iso.split('-').reverse().join('/') : '—'
}

function vinculoDescricao(entry: ExpenseEntry): string {
  if (entry.vinculo_tipo === 'os') return entry.vinculo_os ? `OS ${entry.vinculo_os}` : 'OS'
  if (entry.vinculo_tipo === 'proposta')
    return entry.vinculo_proposta ? `Proposta ${entry.vinculo_proposta}` : 'Proposta'
  if (entry.vinculo_tipo === 'outro') return entry.vinculo_outro_texto || 'Outro'
  return VINCULO_LABELS[entry.vinculo_tipo]
  // 'comercial' cai no retorno abaixo, como administrativo/operacional
}

/** Formulário de lançamento (passo principal). */
const DespesaForm: React.FC<{
  onGravada: () => void
}> = ({ onGravada }) => {
  const { toast } = useToast()
  const osOptions = useDespesaOsOptions()
  const propostaOptions = useDespesaPropostaOptions()
  const { quadro, mostrarQuadro, fecharQuadro } = useQuadroVinculo(() => {
    // OK encerra o procedimento SEM finalizar: a despesa já está salva como
    // pendente de vínculo (dados e foto preservados) — limpa o formulário.
    limpar()
    onGravada()
  })

  const [categoria, setCategoria] = useState<DespesaCategoria | ''>('')
  const [descricao, setDescricao] = useState('')
  const [valor, setValor] = useState('')
  const [data, setData] = useState<string>(dataHoje())
  const [vinculo, setVinculo] = useState<DespesaVinculo | ''>('')
  const [osId, setOsId] = useState<string>('')
  const [propostaId, setPropostaId] = useState<string>('')
  const [outroTexto, setOutroTexto] = useState('')

  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoUrl, setPhotoUrl] = useState<string>('')
  const [reading, setReading] = useState(false)
  const [lendoAuto, setLendoAuto] = useState(false)
  const [saving, setSaving] = useState(false)
  const [leitura, setLeitura] = useState<LeituraComprovante | null>(null)
  const [lancamentoAberto, setLancamentoAberto] = useState<ExpenseEntry | null>(null)
  // Erro da leitura exibido DENTRO do formulário (regra do projeto:
  // erros de endpoint aparecem no contexto, não só em toast).
  const [erroLeitura, setErroLeitura] = useState<string>('')
  // Comprovante ampliado (preview na hora da captura)
  const [comprovanteAberto, setComprovanteAberto] = useState<{
    url: string
    titulo: string
  } | null>(null)

  const leituraVazia = Boolean(
    leitura &&
    leitura.valor === null &&
    !leitura.data_despesa &&
    !leitura.estabelecimento &&
    !leitura.forma_pagamento,
  )

  const podeConfirmar = Boolean(categoria && valor && data && vinculo)
  const podeConfirmarVinculo =
    vinculo === 'os'
      ? Boolean(osId)
      : vinculo === 'proposta'
        ? Boolean(propostaId)
        : vinculo === 'outro'
          ? Boolean(outroTexto.trim())
          : true

  // Captura/seleção da foto: preview imediato + leitura automática pelo
  // agente nativo (mesma rota irmã do km do painel — data URL direto, sem
  // criar registro antes). Falha de leitura NUNCA bloqueia o lançamento:
  // o usuário segue manualmente com a foto anexada no salvamento.
  const lerFotoAutomatico = async (file: File) => {
    setLendoAuto(true)
    setErroLeitura('')
    try {
      // Compressão ANTES do envio (correção do 413 "Request body is too
      // large"): a foto em resolução cheia do celular estourava o limite
      // da API de IA. Canvas: maior borda ≤1600px, JPEG ~0.75.
      const dataUrl = await comprimirImagemParaDataUrl(file)
      const dados = await lerComprovantePorFoto(dataUrl)
      setLeitura(dados)
      if (dados.valor !== null) setValor(String(dados.valor).replace('.', ','))
      if (dados.data_despesa) setData(dados.data_despesa)
      if (dados.estabelecimento && !descricao) setDescricao(dados.estabelecimento)
      toast({ title: 'Comprovante lido — confira os dados antes de confirmar' })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setErroLeitura(msg)
      // Sem toast aqui: o quadro vermelho dentro do form já mostra o detalhe
    } finally {
      setLendoAuto(false)
    }
  }

  const handleSelectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setPhotoFile(file)
    setPhotoUrl(URL.createObjectURL(file))
    setLeitura(null)
    setErroLeitura('')
    void lerFotoAutomatico(file)
    e.target.value = ''
  }

  const lerFoto = async () => {
    if (!photoFile) return
    setReading(true)
    setErroLeitura('')
    try {
      // Leitura direta pela foto (data URL comprimido), sem exigir campos
      // preenchidos nem criar registro antes — mesmo padrão da rota irmã do km.
      const dataUrl = await comprimirImagemParaDataUrl(photoFile)
      const dados = await lerComprovantePorFoto(dataUrl)
      setLeitura(dados)
      if (dados.valor !== null) setValor(String(dados.valor).replace('.', ','))
      if (dados.data_despesa) setData(dados.data_despesa)
      if (dados.estabelecimento && !descricao) setDescricao(dados.estabelecimento)
      toast({ title: 'Comprovante lido — confira os dados antes de confirmar' })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setErroLeitura(msg)
      // Sem toast duplicado: o quadro vermelho dentro do form já detalha
    } finally {
      setReading(false)
    }
  }

  const montarPayload = (): DespesaCreatePayload | null => {
    if (!categoria || !valor || !data || !vinculo) return null
    if (vinculo === 'os' && !osId) return null
    if (vinculo === 'proposta' && !propostaId) return null
    if (vinculo === 'outro' && !outroTexto.trim()) return null
    const valorNum = Number(valor.replace(/\./g, '').replace(',', '.'))
    if (!isFinite(valorNum) || valorNum <= 0) return null
    return {
      categoria,
      descricao: descricao.trim(),
      valor: valorNum,
      data_despesa: data,
      vinculo_tipo: vinculo,
      vinculo_os: vinculo === 'os' ? osId : null,
      vinculo_proposta: vinculo === 'proposta' ? propostaId : null,
      vinculo_outro_texto: vinculo === 'outro' ? outroTexto.trim() : '',
    }
  }

  const confirmar = async () => {
    const payload = montarPayload()
    if (!payload) {
      toast({
        title: 'Preencha categoria, valor, data e vínculo',
        variant: 'destructive',
      })
      return
    }
    setSaving(true)
    try {
      // Gravação SEMPRE via guard do backend: é ele quem aplica a regra
      // estrutural do vínculo a projeto (controle financeiro) e decide
      // 'lancada' x 'pendente_vinculo'.
      const resultado = await criarDespesaViaGuard(
        lancamentoAberto ? { ...payload, despesa_id: lancamentoAberto.id } : payload,
      )
      // A foto do comprovante grava SEMPRE que existe — manual ou leitura,
      // com ou sem despesa provisória (correção estrutural: lançamento
      // manual antes perdia a foto; registro sem comprovante não é
      // conferível pelo gestor).
      if (photoFile) {
        try {
          // Anexo TAMBÉM comprimido: a releitura futura pela URL do arquivo
          // (rota lê o anexo da despesa) volta a caber no limite da IA.
          await anexarFotoDespesa(resultado.id, await comprimirImagemParaArquivo(photoFile))
        } catch (fotoErr) {
          // Foto falhou: a despesa fica gravada (dados não se perdem) e o
          // usuário vê o que aconteceu — nada silencioso.
          setErroLeitura(
            'A despesa foi gravada, mas a foto do comprovante não foi anexada: ' +
              (fotoErr instanceof Error ? fotoErr.message : String(fotoErr)),
          )
        }
      }
      if (resultado.pendente_vinculo) {
        // Quadro com a mensagem EXATA; OK encerra sem finalizar — a despesa
        // (e a foto, se houver) fica salva como pendente de vínculo.
        mostrarQuadro(resultado)
        return
      }
      toast({ title: 'Despesa gravada com sucesso' })
      limpar()
      onGravada()
    } catch (err) {
      toast({
        title: 'Erro ao gravar a despesa',
        description: err instanceof Error ? err.message : String(err),
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const removerFoto = () => {
    setPhotoFile(null)
    setPhotoUrl('')
    setLeitura(null)
    setErroLeitura('')
  }

  const limpar = () => {
    setCategoria('')
    setDescricao('')
    setValor('')
    setData(dataHoje())
    setVinculo('')
    setOsId('')
    setPropostaId('')
    setOutroTexto('')
    setPhotoFile(null)
    setPhotoUrl('')
    setLeitura(null)
    setLancamentoAberto(null)
    setErroLeitura('')
  }

  return (
    <div className="space-y-4">
      {/* FOTO OPCIONAL */}
      <input
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        id="despesa-foto-input"
        data-testid="input-despesa-foto"
        onChange={handleSelectFile}
      />
      {!photoUrl ? (
        <Button
          type="button"
          variant="outline"
          className="w-full min-h-[44px] text-sm font-semibold border-dashed"
          onClick={() => document.getElementById('despesa-foto-input')?.click()}
        >
          {lendoAuto ? (
            <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
          ) : (
            <Camera className="h-4 w-4 mr-1.5 text-teal-700" />
          )}
          {lendoAuto ? 'Lendo comprovante…' : 'Anexar foto do cupom/nota (opcional)'}
        </Button>
      ) : (
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="shrink-0 rounded border border-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700"
            aria-label="Ampliar foto do comprovante"
            onClick={() =>
              setComprovanteAberto({ url: photoUrl, titulo: categoria || 'comprovante' })
            }
          >
            <img
              src={photoUrl}
              alt="Cupom anexado"
              width={64}
              height={64}
              className="h-16 w-16 rounded object-cover"
            />
          </button>
          <div className="flex-1 text-[11px] text-slate-500">
            {photoFile?.name || 'Cupom anexado'}
            <div className="text-[10px] text-slate-400">
              {lendoAuto
                ? 'Lendo os dados do cupom…'
                : 'Toque na imagem para ampliar · botão abaixo para reler'}
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-[44px] text-[11px] font-semibold"
            disabled={reading || lendoAuto}
            onClick={lerFoto}
          >
            {reading || lendoAuto ? (
              <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5 mr-1 text-teal-700" />
            )}
            {reading || lendoAuto ? 'Lendo…' : leitura ? 'Reler' : 'Ler cupom'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="min-h-[44px] px-2"
            aria-label="Remover foto"
            onClick={removerFoto}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* LEITURA AUTOMÁTICA EM ANDAMENTO */}
      {lendoAuto && (
        <div className="flex items-center gap-2 rounded-lg border border-teal-300 bg-teal-50 px-3 py-2.5 text-[11px] font-semibold text-teal-900">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Lendo os dados do cupom pela foto…
        </div>
      )}

      {/* RESULTADO DA LEITURA */}
      {leitura && (
        <div className="space-y-2">
          {leituraVazia ? (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5" />
                Não foi possível ler os dados desta foto
              </div>
              <p className="text-[10.5px] text-amber-900">
                Tente refazer a foto com melhor iluminação/enquadramento ou toque em "Reler". Você
                também pode concluir o lançamento manualmente — o cupom fica anexado de qualquer
                forma.
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2.5 space-y-1 text-[11px] text-emerald-900">
              <div className="flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Dados lidos do cupom — confira e corrija abaixo
              </div>
              <p>
                Valor lido:{' '}
                <strong>{leitura.valor !== null ? formatCurrency(leitura.valor) : '—'}</strong>
                {leitura.data_despesa ? (
                  <>
                    {' '}
                    · Data lida: <strong>{formatarDataBr(leitura.data_despesa)}</strong>
                  </>
                ) : null}
                {leitura.estabelecimento ? <> · Local: {leitura.estabelecimento}</> : null}
              </p>
              {leitura.observacoes && <p className="text-[10.5px]">Obs.: {leitura.observacoes}</p>}
            </div>
          )}
        </div>
      )}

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
            Você ainda pode concluir o lançamento manualmente — preencha os campos e toque em
            "Confirmar leitura".
          </p>
        </div>
      )}

      {/* CATEGORIA */}
      <div className="space-y-1.5">
        <Label htmlFor="despesa-categoria" className="text-sm font-semibold">
          Categoria *
        </Label>
        <Select value={categoria} onValueChange={(v) => setCategoria(v as DespesaCategoria)}>
          <SelectTrigger id="despesa-categoria" className="min-h-[44px] text-sm">
            <SelectValue placeholder="Selecione a categoria" />
          </SelectTrigger>
          <SelectContent>
            {DESPESA_CATEGORIAS.map((c) => (
              <SelectItem key={c} value={c} className="min-h-[44px]">
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* DESCRIÇÃO — sempre visível (para todas as categorias) */}
      <div className="space-y-1.5">
        <Label htmlFor="despesa-descricao" className="text-sm font-semibold">
          Descrição
        </Label>
        <Textarea
          id="despesa-descricao"
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          placeholder="Ex.: cabo 2,5mm, estacionamento do Aeroporto de Congonhas…"
          className="min-h-[44px] text-sm"
        />
      </div>

      {/* VALOR + DATA */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="despesa-valor" className="text-sm font-semibold">
            Valor (R$) *
          </Label>
          <Input
            id="despesa-valor"
            type="text"
            inputMode="decimal"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            placeholder="0,00"
            className="min-h-[44px] text-sm"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="despesa-data" className="text-sm font-semibold">
            Data da despesa *
          </Label>
          <Input
            id="despesa-data"
            type="date"
            value={data}
            onChange={(e) => setData(e.target.value)}
            className="min-h-[44px] text-sm"
          />
        </div>
      </div>

      {/* VÍNCULO */}
      <div className="space-y-1.5">
        <Label className="text-sm font-semibold">Vínculo *</Label>
        <div className="grid grid-cols-2 gap-2">
          {DESPESA_VINCULOS.map((v) => (
            <button
              key={v}
              type="button"
              className={
                'min-h-[44px] rounded-md border text-sm font-semibold px-2 transition-colors ' +
                (vinculo === v
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-white text-slate-700 border-slate-300 active:bg-slate-100')
              }
              onClick={() => {
                setVinculo(v)
                if (v !== 'os') setOsId('')
                if (v !== 'proposta') setPropostaId('')
                if (v !== 'outro') setOutroTexto('')
              }}
            >
              {VINCULO_LABELS[v]}
            </button>
          ))}
        </div>
      </div>

      {vinculo === 'os' && (
        <div className="space-y-1.5">
          <Label htmlFor="despesa-os" className="text-sm font-semibold">
            Ordem de Serviço *
          </Label>
          <Select value={osId} onValueChange={setOsId}>
            <SelectTrigger id="despesa-os" className="min-h-[44px] text-sm">
              <SelectValue placeholder={osOptions.loading ? 'Carregando OS…' : 'Selecione a OS'} />
            </SelectTrigger>
            <SelectContent>
              {osOptions.options.map((o: DespesaOsOption) => (
                <SelectItem key={o.id} value={o.id} className="min-h-[44px]">
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {vinculo === 'proposta' && (
        <div className="space-y-1.5">
          <Label htmlFor="despesa-proposta" className="text-sm font-semibold">
            Proposta *
          </Label>
          <Select value={propostaId} onValueChange={setPropostaId}>
            <SelectTrigger id="despesa-proposta" className="min-h-[44px] text-sm">
              <SelectValue
                placeholder={
                  propostaOptions.loading ? 'Carregando propostas…' : 'Selecione a proposta'
                }
              />
            </SelectTrigger>
            <SelectContent>
              {propostaOptions.options.map((p: DespesaPropostaOption) => (
                <SelectItem key={p.id} value={p.id} className="min-h-[44px]">
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {vinculo === 'outro' && (
        <div className="space-y-1.5">
          <Label htmlFor="despesa-outro" className="text-sm font-semibold">
            Especificar *
          </Label>
          <Input
            id="despesa-outro"
            type="text"
            value={outroTexto}
            onChange={(e) => setOutroTexto(e.target.value)}
            placeholder="Ex.: curso externo, evento…"
            className="min-h-[44px] text-sm"
          />
        </div>
      )}

      {/* CONFIRMAR */}
      <Button
        type="button"
        className="w-full min-h-[48px] text-sm font-bold bg-teal-700 hover:bg-teal-800"
        disabled={!podeConfirmar || !podeConfirmarVinculo || saving}
        onClick={confirmar}
      >
        {saving ? (
          <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
        ) : (
          <CheckCircle2 className="h-4 w-4 mr-1.5" />
        )}
        {saving ? 'Gravando…' : 'Confirmar leitura'}
      </Button>

      {/* QUADRO DE VÍNCULO INDISPONÍVEL — mensagem EXATA do usuário (v0.0.795);
          o botão OK encerra o procedimento sem finalizar (despesa já salva
          como pendente de vínculo, dados e foto preservados). */}
      <QuadroVinculoIndisponivel
        open={quadro !== null}
        onOk={() => {
          fecharQuadro()
        }}
      />
      <VisualizarComprovanteModal
        aberto={comprovanteAberto}
        onFechar={() => setComprovanteAberto(null)}
      />
    </div>
  )
}

/** Modal de visualização do comprovante (foto ampliada, fecha com Esc/botão). */
const VisualizarComprovanteModal: React.FC<{
  aberto: { url: string; titulo: string } | null
  onFechar: () => void
}> = ({ aberto, onFechar }) => {
  return (
    <Dialog open={aberto !== null} onOpenChange={(open) => !open && onFechar()}>
      <DialogContent className="max-w-lg p-3">
        <DialogHeader className="sr-only">
          <DialogTitle>
            Comprovante da despesa — {aberto ? aberto.titulo : 'comprovante'}
          </DialogTitle>
          <DialogDescription>Visualização ampliada do comprovante anexado.</DialogDescription>
        </DialogHeader>
        {aberto && (
          <img
            src={aberto.url}
            alt={`Comprovante da despesa de ${aberto.titulo}`}
            className="max-h-[70dvh] w-auto max-w-full rounded mx-auto"
          />
        )}
        <DialogFooter>
          <Button type="button" variant="outline" className="text-xs" onClick={onFechar}>
            Fechar
          </Button>
          {aberto && (
            <Button
              type="button"
              className="text-xs font-semibold bg-teal-700 hover:bg-teal-800"
              asChild
            >
              <a href={aberto.url} target="_blank" rel="noreferrer">
                Abrir em nova aba
              </a>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Página do módulo Operacional: lançamento + histórico em campo. */
export const LancamentoDespesasPage: React.FC = () => {
  const auth = useAuth()
  const [historico, setHistorico] = useState<ExpenseEntry[]>([])
  const [carregando, setCarregando] = useState(true)
  const [comprovanteAberto, setComprovanteAberto] = useState<{
    url: string
    titulo: string
  } | null>(null)

  const carregar = async () => {
    setCarregando(true)
    try {
      const uid = auth.user?.id ?? ''
      if (!uid) {
        setHistorico([])
        return
      }
      setHistorico(await listarMinhasDespesas(uid))
    } catch {
      setHistorico([])
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    void carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const total = useMemo(() => historico.reduce((s, e) => s + e.valor, 0), [historico])

  return (
    <div className="min-h-dvh bg-slate-50 pb-24">
      <header className="bg-teal-700 text-white px-4 pt-4 pb-5 rounded-b-2xl">
        <div className="flex items-center gap-2">
          <Link
            to="/operacional"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10"
            aria-label="Voltar"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-lg font-bold leading-tight">Lançamento de Despesas</h1>
            <p className="text-[11px] text-white/80">Despesas em campo — módulo Operacional</p>
          </div>
        </div>
      </header>

      <main className="px-4 -mt-2 space-y-5">
        <section className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm">
          <DespesaForm onGravada={carregar} />
        </section>

        {/* Peça 2 — só gestor/admin (isGestor || isAdmin): lista status lancada,
            aprova com reembolso sim/não no ato, rejeita; erros de endpoint em
            MODAL. Decisão some dos pendentes e aparece no histórico do dono. */}
        <PainelAprovacaoDespesas onDecisao={carregar} />

        <section className="space-y-2.5">
          <h2 className="text-sm font-bold text-slate-800 px-1">
            Minhas despesas ({historico.length}) · {formatCurrency(total)}
          </h2>
          {carregando ? (
            <div className="flex items-center justify-center py-6 text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : historico.length === 0 ? (
            <p className="text-[12px] text-slate-400 px-1">
              Nenhuma despesa lançada ainda — elas aparecem aqui para conferência imediata.
            </p>
          ) : (
            <ul className="space-y-2">
              {historico.map((e) => (
                <li
                  key={e.id}
                  className="rounded-xl bg-white border border-slate-200 px-3 py-2.5 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Receipt className="h-3.5 w-3.5 text-teal-700 shrink-0" />
                        <span className="text-[13px] font-bold text-slate-900 truncate">
                          {e.categoria}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500 font-semibold uppercase">
                          {vinculoDescricao(e)}
                        </span>
                        {e.status === 'pendente_vinculo' && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold uppercase">
                            Pendente de vínculo
                          </span>
                        )}
                      </div>
                      {e.descricao && (
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">{e.descricao}</p>
                      )}
                      <p className="text-[10.5px] text-slate-400 mt-0.5">
                        {formatarDataBr(e.data_despesa)}
                        {e.comprovante_foto ? ' · 📷 cupom anexado' : ''}
                      </p>
                    </div>
                    <span className="text-[13px] font-bold text-slate-900 font-mono shrink-0">
                      {formatCurrency(e.valor)}
                    </span>
                  </div>
                  {e.comprovante_foto && (
                    <button
                      type="button"
                      className="mt-2 block rounded border border-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700"
                      aria-label={`Abrir comprovante da despesa de ${e.categoria}`}
                      onClick={() =>
                        setComprovanteAberto({
                          url: comprovanteFotoUrl(e),
                          titulo: e.categoria,
                        })
                      }
                    >
                      <img
                        src={comprovanteFotoUrl(e)}
                        alt={`Cupom da despesa de ${e.categoria}`}
                        width={56}
                        height={56}
                        className="h-14 w-14 rounded object-cover"
                      />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      <VisualizarComprovanteModal
        aberto={comprovanteAberto}
        onFechar={() => setComprovanteAberto(null)}
      />
    </div>
  )
}

export default LancamentoDespesasPage
