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
} from 'lucide-react'
import { VehicleModel, VehicleFuelType } from '@/types/erp'
import { sortByNome } from '@/lib/sortUtils'
import {
  createVehicleRefueling,
  getLatestVehicleKm,
  ActiveVehicleSession,
} from '@/services/vehicleFleetService'
import { Car } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import LiveCameraCaptureModal from '@/components/service-orders/LiveCameraCaptureModal'
import { useToast } from '@/hooks/use-toast'
import { MOBILE_TOUCH_TARGET, MOBILE_INPUT_CLASS } from '@/components/mobile/MobileErgonomics'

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
  const [fotoRecibo, setFotoRecibo] = useState<string | null>(null) // dataUrl
  const [saving, setSaving] = useState(false)

  // Camera modal & file input
  const [cameraModalOpen, setCameraModalOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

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

  // Foto ao vivo via câmera
  const handleCaptureLivePhoto = (photoDataUrl: string) => {
    setFotoRecibo(photoDataUrl)
    toast({ title: 'Foto do recibo anexada!' })
  }

  // Upload de foto do recibo
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (ev) => {
      const result = ev.target?.result as string
      if (result) {
        setFotoRecibo(result)
        toast({ title: 'Foto do recibo carregada!' })
      }
    }
    reader.readAsDataURL(file)
    e.target.value = ''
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

    setSaving(true)
    try {
      await createVehicleRefueling({
        veiculoId,
        usuarioId: userId,
        km: kmNumber,
        tipoCombustivel,
        valorTotal: Number(valorTotal),
        litros: Number(litros),
        postoCombustivel: postoCombustivel.trim() || undefined,
        observacoes: observacoes.trim() || undefined,
        fotoReciboDataUrl: fotoRecibo,
      })

      toast({
        title: 'Abastecimento registrado com sucesso!',
        description: `R$ ${Number(valorTotal).toFixed(2)} (${litros}L) registrado para o veículo.`,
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
          if (!val && cameraModalOpen) return // câmera aberta: não fechar o diálogo pai
          if (!val && !saving) onClose()
        }}
      >
        <DialogContent
          className="w-full sm:max-w-lg p-0 overflow-hidden rounded-t-2xl sm:rounded-2xl max-h-[95vh] sm:max-h-[92vh] flex flex-col"
          onEscapeKeyDown={(e) => {
            if (cameraModalOpen) e.preventDefault()
          }}
          onInteractOutside={(e) => {
            // A câmera ao vivo renderiza via portal em document.body (fora deste
            // DialogContent no DOM). Sem este bloqueio, qualquer toque na câmera é
            // lido como interação externa e fecha este diálogo, descartando o
            // formulário antes do submit. Mesma proteção para Escape.
            if (cameraModalOpen) e.preventDefault()
          }}
          onFocusOutside={(e) => {
            if (cameraModalOpen) e.preventDefault()
          }}
        >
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
                    : 'border-slate-300'
                }`}
              />
              {km !== '' && Number(km) < lastKm && (
                <p className="text-[11px] text-rose-600 font-medium flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  Km informado não pode ser menor que o km registrado ({lastKm} km).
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
                    Tire uma foto nítida do recibo emitido pela bomba/posto.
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
                  <img
                    src={fotoRecibo}
                    alt="Recibo do abastecimento"
                    className="max-h-full max-w-full object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => setFotoRecibo(null)}
                    className="absolute top-2 right-2 p-2 bg-rose-600/90 hover:bg-rose-700 text-white rounded-full transition-all"
                    title="Remover e tirar outra foto"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setCameraModalOpen(true)}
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

      {/* Modal de Câmera ao Vivo para foto do recibo */}
      <LiveCameraCaptureModal
        open={cameraModalOpen}
        onClose={() => setCameraModalOpen(false)}
        onCapture={handleCaptureLivePhoto}
        title="Fotografar Cupom / Recibo do Posto"
      />
    </>
  )
}
