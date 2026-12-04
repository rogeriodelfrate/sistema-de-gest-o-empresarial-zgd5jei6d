import React, { useState, useEffect, useRef } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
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
import {
  Fuel,
  Camera,
  Image as ImageIcon,
  Gauge,
  DollarSign,
  AlertTriangle,
  X,
  Loader2,
  Receipt,
  ScanLine,
  RefreshCw,
  Droplet,
  QrCode,
  CheckCircle2,
} from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { VehicleModel, VehicleFuelType } from '@/types/erp'
import { sortByNome } from '@/lib/sortUtils'
import {
  createVehicleRefueling,
  getLatestVehicleKm,
  ActiveVehicleSession,
} from '@/services/vehicleFleetService'
import { lerKmDoPainel, LeituraKmPainel } from '@/services/leituraKmPainelService'
import {
  REFUELING_PAYMENT_OPTIONS,
  type RefuelingPaymentType,
} from '@/services/despesaOperacionalAbastecimento'
import { comprimirImagemParaDataUrl, fileToDataUrl } from '@/lib/imagem'
import { lerDadosNfceDeImagem, formatarCnpj, type LeituraQrResultado } from '@/lib/qrcode'
import { Car } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/hooks/use-toast'
import { MOBILE_TOUCH_TARGET, MOBILE_INPUT_CLASS } from '@/components/mobile/MobileErgonomics'
import VehicleFluidLevelsDialog, {
  type NivelFluido,
  nivelTemPendencia,
  nivelCritico,
} from '@/components/fleet/VehicleFluidLevelsDialog'
import VehicleFluidCriticalModal from '@/components/fleet/VehicleFluidCriticalModal'

/** Data/hora local AGORA em formato de input datetime-local (AAAA-MM-DDTHH:MM). */
function agoraLocalInput(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/* Câmera NATIVA do dispositivo (input file capture="environment"): o Android
 * abre a câmera pela intenção do sistema — sem getUserMedia. O overlay
 * anterior (LiveCameraCaptureModal) crashava o webview do PWA Android
 * ("o sistema fecha quando tiro a foto do recibo"). */

interface VehicleRefuelingDialogProps {
  open: boolean
  onClose: () => void
  onSuccess: () => void
  vehicles: VehicleModel[]
  userId: string
  selectedVehicleId?: string
  activeSession?: ActiveVehicleSession | null
}

export default function VehicleRefuelingDialog({
  open,
  onClose,
  onSuccess,
  vehicles,
  userId,
  selectedVehicleId,
  activeSession,
}: VehicleRefuelingDialogProps) {
  const { toast } = useToast()

  const [veiculoId, setVeiculoId] = useState<string>('')
  const [km, setKm] = useState<number | ''>('')
  const [lastKm, setLastKm] = useState<number>(0)
  const [loadingLastKm, setLoadingLastKm] = useState(false)
  const [tipoCombustivel, setTipoCombustivel] = useState<VehicleFuelType>('Gasolina')
  const [valorTotal, setValorTotal] = useState<number | ''>('')
  const [litros, setLitros] = useState<number | ''>('')
  const [postoCombustivel, setPostoCombustivel] = useState('')
  const [observacoes, setObservacoes] = useState('')
  const [fotoRecibo, setFotoRecibo] = useState<string | null>(null)
  const [tipoPagamento, setTipoPagamento] = useState<RefuelingPaymentType>('cartao')
  const [reembolsavel, setReembolsavel] = useState(true)
  // Data/hora do abastecimento (campo data_hora do registro) — editável e
  // preenchida automaticamente pelo QR da NFC-e quando o cupom a traz.
  const [dataAbastecimento, setDataAbastecimento] = useState('')
  // v0.0.920 Rodada 2 — leitura do QR Code da NFC-e do cupom, 100% local
  // (src/lib/qrcode.ts, mesmo motor da Rodada 1 das despesas; zero IA).
  const [lendoQr, setLendoQr] = useState(false)
  const [leituraQr, setLeituraQr] = useState<LeituraQrResultado | null>(null)
  const [saving, setSaving] = useState(false)

  // v0.0.865 — Verificação de níveis (óleo / líquido do radiador)
  const [fluidLevelsOpen, setFluidLevelsOpen] = useState(false)
  const [criticalModalOpen, setCriticalModalOpen] = useState(false)
  const [nivelOleo, setNivelOleo] = useState<NivelFluido>('ok')
  const [nivelRadiador, setNivelRadiador] = useState<NivelFluido>('ok')
  const [fluidosResolvido, setFluidosResolvido] = useState(false)

  // v0.0.868 — Peça 2: Valores dos fluidos comprados no abastecimento
  const [valorFluidoRadiador, setValorFluidoRadiador] = useState<number | ''>('')
  const [valorOleoMotor, setValorOleoMotor] = useState<number | ''>('')

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const cameraReciboInputRef = useRef<HTMLInputElement | null>(null)
  const cameraPainelInputRef = useRef<HTMLInputElement | null>(null)

  // ——— Leitura do km pela foto do painel (mesmo motor de leitura por foto) ———
  const [fotoPainel, setFotoPainel] = useState<string | null>(null) // dataUrl
  const [lendoKm, setLendoKm] = useState(false)
  const [leituraKm, setLeituraKm] = useState<LeituraKmPainel | null>(null)
  const [erroLeituraKm, setErroLeituraKm] = useState<string | null>(null)
  const filePainelInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (open) {
      // Se o usuário tem um trajeto ativo, usa automaticamente esse veículo
      let initialVehicle = ''
      if (activeSession) {
        initialVehicle = activeSession.vehicle.id
      } else if (selectedVehicleId) {
        initialVehicle = selectedVehicleId
      } else if (vehicles.length > 0) {
        initialVehicle = vehicles[0].id
      }

      setVeiculoId(initialVehicle)
      setValorTotal('')
      setLitros('')
      setPostoCombustivel('')
      setObservacoes('')
      setFotoRecibo(null)
      setLeituraQr(null)
      setLendoQr(false)
      setDataAbastecimento(agoraLocalInput())
      setTipoPagamento('cartao')
      setReembolsavel(true)
      setFotoPainel(null)
      setLeituraKm(null)
      setErroLeituraKm(null)
      setLendoKm(false)
      setNivelOleo('ok')
      setNivelRadiador('ok')
      setFluidosResolvido(false)
      setFluidLevelsOpen(false)
      setCriticalModalOpen(false)
      setValorFluidoRadiador('')
      setValorOleoMotor('')

      if (initialVehicle) {
        fetchLastKm(initialVehicle)
        const vObj =
          vehicles.find((v) => v.id === initialVehicle) ||
          (activeSession?.vehicle.id === initialVehicle ? activeSession.vehicle : undefined)
        if (vObj?.combustivel_padrao) {
          const mapComb: Record<string, VehicleFuelType> = {
            Gasolina: 'Gasolina',
            Etanol: 'Etanol',
            Diesel: 'Diesel',
            GNV: 'GNV',
            Flex: 'Gasolina',
          }
          setTipoCombustivel(mapComb[vObj.combustivel_padrao] || 'Gasolina')
        }
      }
    }
  }, [open, selectedVehicleId, vehicles, activeSession])

  const fetchLastKm = async (vId: string) => {
    setLoadingLastKm(true)
    try {
      const currentHighest = await getLatestVehicleKm(vId)
      setLastKm(currentHighest)
      setKm(currentHighest)
    } catch {
      const found = vehicles.find((v) => v.id === vId)
      const fallbackKm = found?.km_atual || 0
      setLastKm(fallbackKm)
      setKm(fallbackKm)
    } finally {
      setLoadingLastKm(false)
    }
  }

  const handleVehicleChange = (vId: string) => {
    setVeiculoId(vId)
    fetchLastKm(vId)
    const vObj = vehicles.find((v) => v.id === vId)
    if (vObj?.combustivel_padrao) {
      const mapComb: Record<string, VehicleFuelType> = {
        Gasolina: 'Gasolina',
        Etanol: 'Etanol',
        Diesel: 'Diesel',
        GNV: 'GNV',
        Flex: 'Gasolina',
      }
      setTipoCombustivel(mapComb[vObj.combustivel_padrao] || 'Gasolina')
    }
  }

  // v0.0.920 Rodada 2 — leitura do QR Code da NFC-e do cupom do posto,
  // 100% local no navegador (mesmo motor da Rodada 1 das despesas:
  // src/lib/qrcode.ts + html5-qrcode). ZERO chamada de IA: o validador
  // /frota/abastecimento/validar-recibo deixa de ser chamado (remoção do
  // código morto é a Rodada 3). A foto chega comprimida (padrão do projeto,
  // 1600px JPEG 0.75) e fica gravada só como anexo informativo.
  const lerQrDoRecibo = async (dataUrl: string) => {
    setLendoQr(true)
    setLeituraQr(null)
    try {
      setFotoRecibo(dataUrl) // preview imediato; foto segue como anexo
      const res = await lerDadosNfceDeImagem(dataUrl)
      setLeituraQr(res)
      if (res.tipo === 'nfce') {
        const { valorTotal, dataEmissao, cnpj, chave } = res.dados
        if (valorTotal !== null) setValorTotal(valorTotal)
        if (dataEmissao) setDataAbastecimento(`${dataEmissao}T12:00`)
        // CNPJ do posto: preenche o campo "Posto" SOMENTE se estiver vazio —
        // nunca sobrescreve o que o usuário digitou.
        if (cnpj && !postoCombustivel.trim()) setPostoCombustivel(formatarCnpj(cnpj))
        // Log de prova: o que foi extraído do QR no fluxo de abastecimento.
        console.log('[QR] Abastecimento — NFC-e lida do cupom:', {
          chave,
          cnpj: cnpj ? formatarCnpj(cnpj) : '',
          dataEmissao,
          valorTotal,
        })
        toast({ title: 'QR Code da NFC-e lido — confira os dados antes de confirmar' })
      } else if (res.tipo === 'outro') {
        console.log('[QR] Abastecimento — QR encontrado, mas não é NFC-e:', res.texto.slice(0, 120))
      } else {
        console.log('[QR] Abastecimento — nenhum QR de NFC-e encontrado na foto')
      }
      // 'outro'/'nenhum': aviso em quadro amber dentro do form (abaixo) —
      // campos permanecem para preenchimento manual, sem gravação automática.
    } catch {
      // Erro na decodificação local: nunca bloqueia o trabalho em campo —
      // foto permanece anexada e o usuário digita manualmente.
      setLeituraQr({ tipo: 'nenhum' })
    } finally {
      setLendoQr(false)
    }
  }

  // Upload de foto do recibo (galeria OU câmera nativa — mesmo tratamento).
  // A câmera nativa devolve a foto em resolução máxima; para não guardar data
  // URL gigante em memória no celular (risco de travar o webview), comprime
  // AQUI, antes de qualquer preview ou leitura do QR.
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    void (async () => {
      try {
        await lerQrDoRecibo(await comprimirImagemParaDataUrl(file))
      } catch {
        try {
          await lerQrDoRecibo(await fileToDataUrl(file))
        } catch {
          toast({ title: 'Erro ao carregar foto', variant: 'destructive' })
        }
      }
    })()
  }

  // Upload de foto do painel (leitura do km) — da galeria
  const handleFileSelectPainel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    fileToDataUrl(file)
      .then(async (dataUrl) => {
        try {
          const comprimida = await comprimirImagemParaDataUrl(dataUrl)
          setFotoPainel(comprimida)
        } catch {
          setFotoPainel(dataUrl)
        }
        setLeituraKm(null)
        setErroLeituraKm(null)
        toast({ title: 'Foto do painel anexada! Toque em "Ler km pela foto".' })
      })
      .catch(() => toast({ title: 'Erro ao carregar foto', variant: 'destructive' }))
    e.target.value = ''
  }

  // Leitura do km pelo motor existente (rota irmã /frota/km/ler-painel).
  // Preenche o campo Km (editável) e passa pelas MESMAS validações da tela
  // (não menor que o último km registrado — validação dupla tela+serviço).
  // Qualquer falha é mostrada AQUI dentro do modal — nunca bloqueia o
  // abastecimento: a digitação manual do km permanece sempre possível.
  const handleLerKmPainel = async () => {
    if (!fotoPainel) {
      setErroLeituraKm('Anexe ou tire a foto do painel do veículo antes de ler o km.')
      return
    }
    setLendoKm(true)
    setErroLeituraKm(null)
    setLeituraKm(null)
    try {
      // Compressão ANTES do envio (correção do 413 "Request body is too
      // large" do skip-ai): foto em resolução cheia estourava o limite.
      // Mesma compressão do fluxo do cupom (compartilhada em lib/imagem).
      const fotoComprimida = await comprimirImagemParaDataUrl(fotoPainel)
      const res = await lerKmDoPainel(fotoComprimida)
      if (typeof res.km === 'number') {
        setKm(res.km)
        setLeituraKm(res)
        // Validação IMEDIATA com a mesma regra do submit (km < último registrado)
        if (res.km < lastKm) {
          setErroLeituraKm(
            `A leitura retornou ${res.km.toLocaleString('pt-BR')} km, que é MENOR que o último km ` +
              `registrado do veículo (${lastKm.toLocaleString('pt-BR')} km). O valor preenchido ` +
              `será recusado no salvamento — confira a foto do painel (odômetro total) ou digite o km manualmente.`,
          )
        }
      } else {
        const campos = (res.campos_nao_lidos || []).join(', ')
        setErroLeituraKm(
          'Não foi possível ler o km no painel desta foto' +
            (res.observacoes ? ` (${res.observacoes})` : campos ? `: ${campos}` : '.') +
            ' — digite o km manualmente e siga com o abastecimento.',
        )
      }
    } catch (err) {
      setErroLeituraKm(
        err instanceof Error ? err.message : 'Falha ao ler o km pela foto do painel.',
      )
    } finally {
      setLendoKm(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!veiculoId) {
      toast({
        title: 'Selecione o veículo',
        description: 'Indique o veículo que foi abastecido.',
        variant: 'destructive',
      })
      return
    }

    if (km === '' || isNaN(Number(km)) || Number(km) < 0) {
      toast({
        title: 'Km inválido',
        description: 'Informe o odômetro no momento do abastecimento.',
        variant: 'destructive',
      })
      return
    }

    const kmNumber = Number(km)
    if (kmNumber < lastKm) {
      toast({
        title: 'Km menor que o anterior',
        description: `O Km informado (${kmNumber} km) não pode ser inferior ao último registrado (${lastKm} km).`,
        variant: 'destructive',
      })
      return
    }

    if (valorTotal === '' || isNaN(Number(valorTotal)) || Number(valorTotal) <= 0) {
      toast({
        title: 'Valor total obrigatório',
        description: 'Informe o valor total pago no abastecimento.',
        variant: 'destructive',
      })
      return
    }

    if (litros === '' || isNaN(Number(litros)) || Number(litros) <= 0) {
      toast({
        title: 'Litros obrigatórios',
        description: 'Informe a quantidade de litros abastecida.',
        variant: 'destructive',
      })
      return
    }

    if (!fotoRecibo) {
      toast({
        title: 'Foto do recibo obrigatória',
        description: 'Tire uma foto do cupom fiscal / recibo do posto para comprovação.',
        variant: 'destructive',
      })
      return
    }

    // v0.0.865 — Verificação de níveis: após quantidade/valor + foto do
    // comprovante, abre o modal de níveis antes de salvar. Se algum fluido
    // estiver CRÍTICO, o pop vermelho exige o clique em "Concluído" antes de
    // liberar o salvamento (fluidosResolvido).
    setFluidLevelsOpen(true)
  }

  const executarSalvamento = async (kmNumber: number) => {
    setSaving(true)
    try {
      const resultado = await createVehicleRefueling({
        veiculoId,
        usuarioId: userId,
        dataHora: dataAbastecimento || undefined,
        km: kmNumber,
        tipoCombustivel,
        valorTotal: Number(valorTotal),
        litros: Number(litros),
        postoCombustivel: postoCombustivel.trim() || undefined,
        observacoes: observacoes.trim() || undefined,
        fotoReciboDataUrl: fotoRecibo,
        tipoPagamento,
        reembolsavel,
        nivelOleo,
        nivelRadiador,
        fluidosResolvido,
        valorFluidoRadiador:
          valorFluidoRadiador !== '' && !isNaN(Number(valorFluidoRadiador))
            ? Number(valorFluidoRadiador)
            : undefined,
        valorOleoMotor:
          valorOleoMotor !== '' && !isNaN(Number(valorOleoMotor))
            ? Number(valorOleoMotor)
            : undefined,
      })

      toast({
        title: 'Abastecimento registrado com sucesso!',
        description:
          tipoPagamento === 'direto' && resultado?.despesaId
            ? `R$ ${Number(valorTotal).toFixed(2)} (${litros}L) registrado. Despesa operacional criada para aprovação do gestor.`
            : `R$ ${Number(valorTotal).toFixed(2)} (${litros}L) registrado para o veículo.`,
      })
      onSuccess()
      onClose()
    } catch (err: any) {
      toast({
        title: 'Erro ao registrar abastecimento',
        description: err?.message || 'Falha ao salvar no banco.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  // Usuário confirmou a verificação de níveis no modal
  const handleFluidLevelsConfirm = () => {
    setFluidLevelsOpen(false)
    if (nivelCritico(nivelOleo) || nivelCritico(nivelRadiador)) {
      if (!fluidosResolvido) {
        // Exige o pop vermelho com "Concluído" antes de salvar
        setCriticalModalOpen(true)
        return
      }
    }
    void executarSalvamento(Number(km))
  }

  // "Concluído" no pop vermelho: marca resolvido e libera o salvamento
  const handleFluidCriticalConcluido = () => {
    setFluidosResolvido(true)
    setCriticalModalOpen(false)
    void executarSalvamento(Number(km))
  }

  // "Verificar depois" / fechar do modal de níveis: volta ao formulário
  const handleFluidLevelsCancel = () => {
    setFluidLevelsOpen(false)
  }

  const sortedVehicles = React.useMemo(
    () =>
      sortByNome(vehicles, (v) => {
        const modelo = (v as any)?.marca_modelo || (v as any)?.modelo || ''
        const placa = v?.placa || ''
        return `${modelo} ${placa}`.trim() || placa || 'Veículo'
      }),
    [vehicles],
  )

  const precoPorLitro =
    valorTotal && litros && Number(litros) > 0 ? Number(valorTotal) / Number(litros) : null

  const selectedVehicleObj =
    vehicles.find((v) => v.id === veiculoId) ||
    (activeSession?.vehicle.id === veiculoId ? activeSession.vehicle : undefined)

  const isVehicleLockedToSession = Boolean(activeSession)

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(val) => {
          if (!val && !saving) onClose()
        }}
      >
        <DialogContent className="w-full sm:max-w-lg p-0 overflow-hidden rounded-t-2xl sm:rounded-2xl max-h-[95vh] sm:max-h-[92vh] flex flex-col">
          {/* Header */}
          <div className="bg-gradient-to-r from-amber-600 via-amber-700 to-amber-900 text-white p-4 shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-white/10 backdrop-blur-xs text-white">
                  <Fuel className="h-5 w-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-white">
                    Registrar Abastecimento
                  </DialogTitle>
                  <p className="text-xs text-amber-100 mt-0.5">
                    Km, tipo de combustível, valor, litros e foto do recibo
                  </p>
                </div>
              </div>
              <span className="p-1 px-2 rounded-md bg-amber-800 text-[10px] font-bold uppercase tracking-wider text-amber-100">
                Frota RD
              </span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Veículo: Se o usuário tiver um trajeto ativo, usa automaticamente sem re-perguntar */}
            {isVehicleLockedToSession && selectedVehicleObj ? (
              <div className="p-3 bg-amber-500/10 border border-amber-300 rounded-xl space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1">
                    <Car className="h-3.5 w-3.5" /> Veículo do Trajeto em Andamento
                  </span>
                  <Badge className="bg-amber-600 text-white border-0 text-[10px]">
                    Sessão Ativa
                  </Badge>
                </div>
                <div className="flex items-center justify-between pt-0.5">
                  <div>
                    <span className="font-mono font-black text-sm text-amber-950 block">
                      {selectedVehicleObj.placa}
                    </span>
                    <span className="text-xs text-slate-700">
                      {selectedVehicleObj.marca_modelo}
                    </span>
                  </div>
                  <div className="text-right font-mono">
                    <span className="text-[10px] text-slate-500 block">Km Atual</span>
                    <span className="text-xs font-bold text-slate-900">
                      {selectedVehicleObj.km_atual || 0} km
                    </span>
                  </div>
                </div>
                <p className="text-[10px] text-amber-900/80 italic pt-0.5">
                  Vinculado automaticamente ao seu trajeto em andamento.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">
                    Veículo Abastecido *
                  </Label>
                  {selectedVehicleObj && (
                    <span className="text-[11px] text-slate-500 font-mono">
                      Atual: <strong>{selectedVehicleObj.km_atual || 0} km</strong>
                    </span>
                  )}
                </div>
                <Select value={veiculoId} onValueChange={handleVehicleChange}>
                  <SelectTrigger className="h-10 text-xs">
                    <SelectValue placeholder="Selecione o veículo..." />
                  </SelectTrigger>
                  <SelectContent>
                    {sortedVehicles.map((v) => (
                      <SelectItem key={v.id} value={v.id} className="text-xs">
                        <span className="font-mono font-bold text-blue-900">{v.placa}</span> —{' '}
                        {v.marca_modelo || v.modelo} ({v.km_atual || 0} km)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* ——— Foto do painel do veículo: leitura automática do km ———
               MESMO processo de leitura de nota: foto → dado lido → conferência.
               Falha de leitura nunca bloqueia (digitação manual permanece). */}
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Gauge className="h-4 w-4 text-slate-600" /> Foto do Painel do Veículo
                    (Opcional)
                  </Label>
                  <p className="text-[11px] text-slate-600 leading-tight">
                    Fotografe o painel com o odômetro visível para ler o km automaticamente.
                  </p>
                </div>
                {fotoPainel && (
                  <span className="text-[10px] font-bold text-slate-700 bg-slate-200 px-2.5 py-1 rounded-md">
                    Painel Anexado
                  </span>
                )}
              </div>

              {fotoPainel ? (
                <div className="relative rounded-xl overflow-hidden border border-slate-300 aspect-video bg-black/90 flex items-center justify-center">
                  <img
                    src={fotoPainel}
                    alt="Foto do painel do veículo para leitura do km"
                    className="max-h-full max-w-full object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setFotoPainel(null)
                      setLeituraKm(null)
                      setErroLeituraKm(null)
                    }}
                    className="absolute top-2 right-2 p-2.5 min-h-[44px] min-w-[44px] bg-rose-600/90 hover:bg-rose-700 text-white rounded-full transition-all"
                    title="Remover e tirar outra foto do painel"
                    aria-label="Remover foto do painel"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => cameraPainelInputRef.current?.click()}
                    className="min-h-[48px] h-12 flex-1 bg-white border-slate-300 text-slate-800 hover:bg-slate-100 font-bold active:scale-95 transition-transform"
                  >
                    <Camera className="h-4 w-4 mr-1.5 text-slate-600" /> Tirar Foto do Painel
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => filePainelInputRef.current?.click()}
                    className="min-h-[48px] h-12 flex-1 bg-white border-slate-300 text-slate-800 hover:bg-slate-100 font-bold active:scale-95 transition-transform"
                  >
                    <ImageIcon className="h-4 w-4 mr-1.5 text-slate-600" /> Da Galeria
                  </Button>
                  <input
                    ref={filePainelInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileSelectPainel}
                    className="hidden"
                  />
                  {/* Câmera nativa do dispositivo para a foto do painel */}
                  <input
                    ref={cameraPainelInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleFileSelectPainel}
                    className="hidden"
                  />
                </div>
              )}

              {fotoPainel && (
                <Button
                  type="button"
                  onClick={handleLerKmPainel}
                  disabled={lendoKm}
                  className="min-h-[48px] h-12 w-full bg-slate-800 hover:bg-slate-900 text-white font-bold active:scale-95 transition-transform"
                >
                  {lendoKm ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> Lendo km pelo painel...
                    </>
                  ) : (
                    <>
                      <ScanLine className="h-4 w-4 mr-1.5" /> Ler km pela foto
                    </>
                  )}
                </Button>
              )}

              {/* Erro da leitura DENTRO do modal — nunca bloqueia o abastecimento */}
              {erroLeituraKm && (
                <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 space-y-1.5">
                  <p className="text-[11px] text-rose-700 font-semibold flex items-start gap-1.5">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                    {erroLeituraKm}
                  </p>
                  <p className="text-[11px] text-rose-600 flex items-center gap-1">
                    <RefreshCw className="h-3 w-3 shrink-0" />
                    Digite o km manualmente e siga com o abastecimento normalmente.
                  </p>
                </div>
              )}
            </div>

            {/* Data e hora do abastecimento (data_hora) — preenchida pelo QR
                da NFC-e quando o cupom a traz; editável a qualquer momento. */}
            <div className="space-y-1.5">
              <Label
                htmlFor="data-abastecimento"
                className="text-xs font-semibold text-slate-700 flex items-center gap-1"
              >
                <QrCode className="h-3.5 w-3.5 text-amber-700" /> Data e hora do abastecimento
              </Label>
              <Input
                id="data-abastecimento"
                type="datetime-local"
                value={dataAbastecimento}
                onChange={(e) => setDataAbastecimento(e.target.value)}
                className="h-11 text-base lg:text-xs font-semibold"
              />
            </div>

            {/* Km no momento do abastecimento */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                  <Gauge className="h-3.5 w-3.5 text-amber-700" /> Km no Odômetro *
                </Label>
                <span className="text-[11px] text-slate-500">
                  {loadingLastKm ? (
                    <span className="animate-pulse">Consultando...</span>
                  ) : (
                    <span>Mínimo: {lastKm.toLocaleString('pt-BR')} km</span>
                  )}
                </span>
              </div>
              <Input
                type="number"
                min={lastKm}
                step={1}
                required
                value={km}
                onChange={(e) => setKm(e.target.value === '' ? '' : parseInt(e.target.value, 10))}
                placeholder={`Ex: ${lastKm || 10000}`}
                className={`h-11 text-base font-mono font-bold ${
                  km !== '' && Number(km) < lastKm
                    ? 'border-rose-500 focus-visible:ring-rose-500 bg-rose-50/50'
                    : leituraKm
                      ? 'border-emerald-500 bg-emerald-50/40'
                      : 'border-slate-300'
                }`}
              />
              {km !== '' && Number(km) < lastKm && (
                <p className="text-[11px] text-rose-600 font-medium flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  Km informado não pode ser menor que o km registrado ({lastKm} km).
                </p>
              )}
              {leituraKm && km === leituraKm.km && (
                <p className="text-[11px] text-emerald-700 font-medium flex items-center gap-1">
                  <ScanLine className="h-3 w-3 shrink-0" />
                  Km lido pela foto do painel ({leituraKm.km?.toLocaleString('pt-BR')} km
                  {leituraKm.confianca ? `, confiança ${leituraKm.confianca}` : ''}) — conferido,
                  editável antes de salvar.
                </p>
              )}
            </div>

            {/* Combustível */}
            <div className="space-y-1.5">
              <Label className="text-base lg:text-xs font-bold lg:font-semibold text-slate-800 lg:text-slate-700">
                Tipo de Combustível *
              </Label>
              <Select
                value={tipoCombustivel}
                onValueChange={(val: VehicleFuelType) => setTipoCombustivel(val)}
              >
                <SelectTrigger className="min-h-[48px] h-12 text-base lg:text-xs font-semibold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Gasolina" className="text-base lg:text-xs py-2.5">
                    Gasolina (Comum / Aditivada)
                  </SelectItem>
                  <SelectItem value="Etanol" className="text-base lg:text-xs py-2.5">
                    Etanol (Álcool)
                  </SelectItem>
                  <SelectItem value="Diesel" className="text-base lg:text-xs py-2.5">
                    Diesel (S10 / S500)
                  </SelectItem>
                  <SelectItem value="GNV" className="text-base lg:text-xs py-2.5">
                    GNV (Gás Natural)
                  </SelectItem>
                  <SelectItem value="Outro" className="text-base lg:text-xs py-2.5">
                    Outro (Arla, Elétrico, etc.)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* ——— Tipo de pagamento (v0.0.860) ——— */}
            <div className="space-y-1.5">
              <Label
                htmlFor="tipo-pagamento-abastecimento"
                className="text-xs font-semibold text-slate-700"
              >
                Tipo de pagamento *
              </Label>
              <Select
                value={tipoPagamento}
                onValueChange={(val: RefuelingPaymentType) => setTipoPagamento(val)}
              >
                <SelectTrigger
                  id="tipo-pagamento-abastecimento"
                  className="min-h-[48px] h-12 text-base lg:text-xs font-semibold"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REFUELING_PAYMENT_OPTIONS.map((opt) => (
                    <SelectItem
                      key={opt.value}
                      value={opt.value}
                      className="text-base lg:text-xs py-2.5"
                    >
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {tipoPagamento === 'direto' && (
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 space-y-2">
                  <p className="text-[11px] text-emerald-900 leading-snug flex items-start gap-1.5">
                    <DollarSign className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-600" />
                    <span>
                      O valor será lançado automaticamente como <strong>despesa operacional</strong>
                      , pendente de aprovação do gestor.
                    </span>
                  </p>
                  <div className="flex items-center gap-2 pl-5">
                    <Checkbox
                      id="reembolsavel-abastecimento"
                      checked={reembolsavel}
                      onCheckedChange={(val) => setReembolsavel(val === true)}
                    />
                    <Label
                      htmlFor="reembolsavel-abastecimento"
                      className="text-[11px] font-medium text-emerald-900 cursor-pointer"
                    >
                      Valor reembolsável ao motorista
                    </Label>
                  </div>
                </div>
              )}
            </div>

            {/* Valor (R$) e Litros em 2 colunas mobile */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                  <DollarSign className="h-3.5 w-3.5 text-emerald-600" /> Valor Total (R$) *
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={valorTotal}
                  onChange={(e) =>
                    setValorTotal(e.target.value === '' ? '' : parseFloat(e.target.value))
                  }
                  placeholder="0,00"
                  className="h-11 text-base font-mono font-bold text-slate-900"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">Litros *</Label>
                  {precoPorLitro && (
                    <span className="text-[10px] font-mono text-slate-500">
                      R$ {precoPorLitro.toFixed(2)}/L
                    </span>
                  )}
                </div>
                <Input
                  type="number"
                  step="0.01"
                  min="0.1"
                  required
                  value={litros}
                  onChange={(e) =>
                    setLitros(e.target.value === '' ? '' : parseFloat(e.target.value))
                  }
                  placeholder="Ex: 45.2"
                  className="h-11 text-base font-mono text-slate-900"
                />
              </div>
            </div>

            {/* Fluidos adquiridos no posto (Peça 2 — Despesa Operacional) */}
            <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/40 space-y-2.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
                  <Droplet className="h-4 w-4 text-blue-700" /> Fluidos Adicionais no Posto
                  (Opcional)
                </Label>
                <span className="text-[10px] text-blue-700 font-medium bg-blue-100/80 px-2 py-0.5 rounded">
                  Gera despesa operacional
                </span>
              </div>
              <p className="text-[11px] text-blue-800 leading-tight">
                Se completou ou comprou aditivo do radiador ou óleo no posto, informe os valores
                abaixo para lançamento como despesa operacional para aprovação do gestor:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label
                    htmlFor="valor-fluido-radiador"
                    className="text-[11px] font-semibold text-slate-700"
                  >
                    Valor do Fluido do Radiador (R$)
                  </Label>
                  <Input
                    id="valor-fluido-radiador"
                    type="number"
                    step="0.01"
                    min="0"
                    value={valorFluidoRadiador}
                    onChange={(e) =>
                      setValorFluidoRadiador(
                        e.target.value === '' ? '' : parseFloat(e.target.value),
                      )
                    }
                    placeholder="0,00"
                    className="h-10 text-xs font-mono font-bold bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <Label
                    htmlFor="valor-oleo-motor"
                    className="text-[11px] font-semibold text-slate-700"
                  >
                    Valor do Óleo do Motor (R$)
                  </Label>
                  <Input
                    id="valor-oleo-motor"
                    type="number"
                    step="0.01"
                    min="0"
                    value={valorOleoMotor}
                    onChange={(e) =>
                      setValorOleoMotor(e.target.value === '' ? '' : parseFloat(e.target.value))
                    }
                    placeholder="0,00"
                    className="h-10 text-xs font-mono font-bold bg-white"
                  />
                </div>
              </div>
            </div>

            {/* Leitura do QR da NFC-e — resultado em quadro (padrão Rodada 1) */}
            {leituraQr &&
              !lendoQr &&
              (leituraQr.tipo === 'nfce' ? (
                <div className="p-3 rounded-xl border border-emerald-300 bg-emerald-50 space-y-1">
                  <p className="text-[11px] text-emerald-900 font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    Dados lidos do QR Code da NFC-e — confira e corrija antes de salvar
                  </p>
                  <p className="text-[11px] text-emerald-900">
                    Valor lido:{' '}
                    <strong>
                      {leituraQr.dados.valorTotal !== null
                        ? `R$ ${leituraQr.dados.valorTotal.toFixed(2).replace('.', ',')}`
                        : '—'}
                    </strong>
                    {leituraQr.dados.dataEmissao ? (
                      <>
                        {' '}
                        · Data lida:{' '}
                        <strong>
                          {leituraQr.dados.dataEmissao.split('-').reverse().join('/')}
                        </strong>
                      </>
                    ) : null}
                    {leituraQr.dados.cnpj ? (
                      <> · CNPJ: {formatarCnpj(leituraQr.dados.cnpj)}</>
                    ) : null}
                  </p>
                  <p className="text-[10.5px] text-emerald-800 break-all">
                    Chave: {leituraQr.dados.chave}
                  </p>
                </div>
              ) : (
                <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 space-y-1">
                  <p className="text-[11px] text-amber-800 font-bold flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    {leituraQr.tipo === 'outro'
                      ? 'O QR Code lido não é de NFC-e'
                      : 'QR Code de NFC-e não encontrado — preencha manualmente'}
                  </p>
                  <p className="text-[10.5px] text-amber-900">
                    A leitura automática é só para cupons NFC-e com QR Code visível. Preencha valor,
                    data e litros manualmente — a foto continua anexada como comprovante.
                  </p>
                </div>
              ))}

            {/* Posto e Observações */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Posto de Combustível / Bandeira (Opcional)
              </Label>
              <Input
                value={postoCombustivel}
                onChange={(e) => setPostoCombustivel(e.target.value)}
                placeholder="Ex: Posto Shell Av. dos Bandeirantes"
                className="h-10 text-xs"
              />
            </div>

            {/* Foto do Recibo (OBRIGATÓRIO) */}
            <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-base lg:text-xs font-bold text-amber-950 flex items-center gap-1.5">
                    <Receipt className="h-5 w-5 lg:h-4 lg:w-4 text-amber-700" /> Foto do Recibo /
                    Cupom Fiscal *
                  </Label>
                  <p className="text-sm lg:text-[11px] text-amber-800 leading-tight">
                    Tire uma foto nítida do recibo emitido pela bomba/posto. Se a leitura não
                    funcionar, a foto fica anexada e você digita os dados manualmente.
                  </p>
                </div>
                {fotoRecibo && (
                  <span className="text-xs lg:text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-md">
                    Foto Anexada
                  </span>
                )}
              </div>

              {fotoRecibo ? (
                <div className="relative rounded-xl overflow-hidden border border-amber-300 aspect-16/9 bg-black/90 flex items-center justify-center">
                  {lendoQr && (
                    <span className="absolute top-2 left-2 z-10 flex items-center gap-1.5 text-[11px] font-bold text-amber-900 bg-amber-100 px-2.5 py-1 rounded-md">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Lendo o QR Code da NFC-e…
                    </span>
                  )}
                  {/* CNPJ e chave da NFC-e (quando o QR os traz): informação de
                      referência na tela — sem campo novo no banco. */}
                  {leituraQr?.tipo === 'nfce' && leituraQr.dados.cnpj && (
                    <span className="absolute top-2 right-12 z-10 max-w-[60%] truncate text-[10px] font-semibold text-emerald-900 bg-emerald-100 px-2 py-1 rounded-md">
                      CNPJ {formatarCnpj(leituraQr.dados.cnpj)}
                    </span>
                  )}
                  {/* Preview imediato da foto anexada (corrige "a foto do
                      painel/recibo não fica visível em lugar nenhum") */}
                  <img
                    src={fotoRecibo}
                    alt="Recibo do abastecimento anexado"
                    width={1280}
                    height={720}
                    className="max-h-full max-w-full object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => setFotoRecibo(null)}
                    aria-label="Remover a foto do recibo e tirar outra"
                    className="absolute top-2 right-2 p-2 bg-rose-600/90 hover:bg-rose-700 text-white rounded-full transition-all"
                    title="Remover e tirar outra foto"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => cameraReciboInputRef.current?.click()}
                    className="min-h-[48px] h-12 text-base lg:text-xs flex-1 bg-amber-600 hover:bg-amber-700 text-white font-bold active:scale-95 transition-transform"
                  >
                    <Camera className="h-5 w-5 lg:h-4 lg:w-4 mr-1.5" /> Tirar Foto do Recibo
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[48px] h-12 text-base lg:text-xs flex-1 bg-white border-amber-300 text-amber-900 hover:bg-amber-50 font-bold active:scale-95 transition-transform"
                  >
                    <ImageIcon className="h-5 w-5 lg:h-4 lg:w-4 mr-1.5 text-amber-700" /> Da Galeria
                  </Button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                  {/* Câmera nativa do dispositivo para a foto do recibo */}
                  <input
                    ref={cameraReciboInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                </div>
              )}
            </div>

            {/* Observações opcionais */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Observações (Opcional)</Label>
              <Textarea
                rows={2}
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Ex: Tanque completo, calibragem de pneus e aditivo"
                className="text-xs"
              />
            </div>

            {/* Motivo claro do desabilitado — corrige "botão de concluir não
                estava habilitado sem indicar por quê" */}
            {!fotoRecibo && (
              <p className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 text-center">
                Para salvar, anexe a foto do recibo/cupom do posto (botão acima).
              </p>
            )}
            <DialogFooter className="gap-3 pt-3 flex-col sm:flex-row pb-1 sm:pb-0">
              <Button
                type="submit"
                disabled={saving || !fotoRecibo || (km !== '' && Number(km) < lastKm)}
                className="bg-amber-600 hover:bg-amber-700 text-white text-base min-h-[52px] h-13 font-bold w-full sm:w-auto order-1 sm:order-2 shadow-lg active:scale-95 transition-transform"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-5 w-5 mr-2 animate-spin" /> Registrando...
                  </>
                ) : (
                  'Salvar Abastecimento'
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={onClose}
                className="text-base min-h-[48px] h-12 w-full sm:w-auto order-2 sm:order-1 border-slate-300 font-semibold"
              >
                Cancelar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* v0.0.865 — Modal de níveis de óleo e líquido do radiador, e pop
          vermelho crítico. O salvamento só acontece após os dois fluxos. */}
      <VehicleFluidLevelsDialog
        open={fluidLevelsOpen}
        nivelOleo={nivelOleo}
        nivelRadiador={nivelRadiador}
        onNivelOleoChange={setNivelOleo}
        onNivelRadiadorChange={setNivelRadiador}
        onConfirm={handleFluidLevelsConfirm}
        onCancel={handleFluidLevelsCancel}
      />
      <VehicleFluidCriticalModal
        open={criticalModalOpen}
        onConcluido={handleFluidCriticalConcluido}
      />
    </>
  )
}
