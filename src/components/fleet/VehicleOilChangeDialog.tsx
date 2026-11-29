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
import { Checkbox } from '@/components/ui/checkbox'
import {
  Droplet,
  Camera,
  ImageIcon,
  X,
  Loader2,
  DollarSign,
  Gauge,
  AlertTriangle,
  RotateCw,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { VehicleModel } from '@/types/erp'
import { createVehicleOilChange, getLatestVehicleKm } from '@/services/vehicleFleetService'
import type { RefuelingPaymentType } from '@/services/despesaOperacionalAbastecimento'
import { REFUELING_PAYMENT_OPTIONS } from '@/services/despesaOperacionalAbastecimento'
import { comprimirImagemParaDataUrl, fileToDataUrl } from '@/lib/imagem'
import { sortByNome } from '@/lib/sortUtils'

interface VehicleOilChangeDialogProps {
  open: boolean
  onClose: () => void
  onSuccess: () => void
  vehicles: VehicleModel[]
  userId: string
  selectedVehicleId?: string
}

const MARCAS_OLEO_COMUNS = [
  'Lubrax (Petrobras)',
  'Mobil',
  'Castrol',
  'Shell Helix',
  'Motul',
  'Total / Elf',
  'Ipiranga F1 Master',
  'Havoline (Texaco)',
  'Valvoline',
  'Petronas Syntium',
  'Outra',
]

const TIPOS_OLEO_COMUNS = [
  '5W-30 Sintético',
  '5W-40 Sintético',
  '0W-20 Sintético',
  '10W-40 Semissintético',
  '15W-40 Mineral',
  '20W-50 Mineral',
  'Outro',
]

const INTERVALOS_KM_SUGESTO = [5000, 7500, 10000, 15000]

export default function VehicleOilChangeDialog({
  open,
  onClose,
  onSuccess,
  vehicles,
  userId,
  selectedVehicleId,
}: VehicleOilChangeDialogProps) {
  const { toast } = useToast()

  const [veiculoId, setVeiculoId] = useState<string>('')
  const [kmTroca, setKmTroca] = useState<number | ''>('')
  const [lastKm, setLastKm] = useState<number>(0)
  const [loadingLastKm, setLoadingLastKm] = useState(false)

  const [marcaOleo, setMarcaOleo] = useState<string>('')
  const [marcaOleoCustom, setMarcaOleoCustom] = useState<string>('')

  const [tipoOleo, setTipoOleo] = useState<string>('')
  const [tipoOleoCustom, setTipoOleoCustom] = useState<string>('')

  const [intervaloKm, setIntervaloKm] = useState<number | ''>(10000)

  const [valorTotal, setValorTotal] = useState<number | ''>('')
  const [tipoPagamento, setTipoPagamento] = useState<RefuelingPaymentType>('direto')
  const [reembolsavel, setReembolsavel] = useState<boolean>(true)
  const [observacoes, setObservacoes] = useState<string>('')

  const [comprovanteFoto, setComprovanteFoto] = useState<string | null>(null)
  const [saving, setSaving] = useState<boolean>(false)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const cameraInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (open) {
      const initialVehicle = selectedVehicleId || (vehicles.length > 0 ? vehicles[0].id : '')
      setVeiculoId(initialVehicle)
      setMarcaOleo('Lubrax (Petrobras)')
      setMarcaOleoCustom('')
      setTipoOleo('5W-30 Sintético')
      setTipoOleoCustom('')
      setIntervaloKm(10000)
      setValorTotal('')
      setTipoPagamento('direto')
      setReembolsavel(true)
      setObservacoes('')
      setComprovanteFoto(null)

      if (initialVehicle) {
        fetchLastKm(initialVehicle)
      }
    }
  }, [open, selectedVehicleId, vehicles])

  const fetchLastKm = async (vId: string) => {
    setLoadingLastKm(true)
    try {
      const currentHighest = await getLatestVehicleKm(vId)
      setLastKm(currentHighest)
      setKmTroca(currentHighest)
    } catch {
      const found = vehicles.find((v) => v.id === vId)
      const fallbackKm = found?.km_atual || 0
      setLastKm(fallbackKm)
      setKmTroca(fallbackKm)
    } finally {
      setLoadingLastKm(false)
    }
  }

  const handleVehicleChange = (vId: string) => {
    setVeiculoId(vId)
    fetchLastKm(vId)
  }

  const handleFotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    void (async () => {
      try {
        const comprimida = await comprimirImagemParaDataUrl(file)
        setComprovanteFoto(comprimida)
        toast({ title: 'Comprovante anexado e comprimido com sucesso!' })
      } catch {
        try {
          const rawUrl = await fileToDataUrl(file)
          setComprovanteFoto(rawUrl)
        } catch {
          toast({ title: 'Erro ao processar foto do comprovante', variant: 'destructive' })
        }
      }
    })()
  }

  const marcaFinal = marcaOleo === 'Outra' ? marcaOleoCustom.trim() : marcaOleo.trim()
  const tipoFinal = tipoOleo === 'Outro' ? tipoOleoCustom.trim() : tipoOleo.trim()
  const kmTrocaNum = typeof kmTroca === 'number' ? kmTroca : 0
  const intervaloNum = typeof intervaloKm === 'number' ? intervaloKm : 0
  const proximaTrocaPrevista = kmTrocaNum + intervaloNum

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!veiculoId) {
      toast({
        title: 'Selecione o veículo',
        description: 'Informe qual veículo recebeu a troca de óleo.',
        variant: 'destructive',
      })
      return
    }

    if (kmTroca === '' || isNaN(kmTrocaNum) || kmTrocaNum <= 0) {
      toast({
        title: 'Quilometragem obrigatória',
        description: 'Informe o km do veículo no momento da troca.',
        variant: 'destructive',
      })
      return
    }

    if (lastKm > 0 && kmTrocaNum < lastKm) {
      toast({
        title: 'Km menor que o registrado',
        description: `O km informado (${kmTrocaNum.toLocaleString('pt-BR')}) não pode ser menor que o odômetro registrado (${lastKm.toLocaleString('pt-BR')}).`,
        variant: 'destructive',
      })
      return
    }

    if (!marcaFinal) {
      toast({
        title: 'Marca do óleo obrigatória',
        description: 'Informe a marca do óleo utilizado.',
        variant: 'destructive',
      })
      return
    }

    if (!tipoFinal) {
      toast({
        title: 'Tipo de óleo obrigatório',
        description: 'Informe a especificação/viscosidade do óleo (ex: 5W-30 Sintético).',
        variant: 'destructive',
      })
      return
    }

    if (intervaloKm === '' || isNaN(intervaloNum) || intervaloNum <= 0) {
      toast({
        title: 'Intervalo inválido',
        description: 'Informe quantos km vale o óleo (ex: 10.000 km).',
        variant: 'destructive',
      })
      return
    }

    setSaving(true)
    try {
      const res = await createVehicleOilChange({
        veiculoId,
        usuarioId: userId,
        kmTroca: kmTrocaNum,
        intervaloKm: intervaloNum,
        marcaOleo: marcaFinal,
        tipoOleo: tipoFinal,
        valorTotal:
          valorTotal !== '' && !isNaN(Number(valorTotal)) ? Number(valorTotal) : undefined,
        tipoPagamento,
        reembolsavel,
        comprovanteDataUrl: comprovanteFoto,
        observacoes: observacoes.trim() || undefined,
      })

      const msgDespesa =
        res.despesaId && tipoPagamento === 'direto'
          ? ' Despesa operacional criada para aprovação do gestor.'
          : ''

      toast({
        title: 'Troca de óleo registrada com sucesso!',
        description: `Próxima troca prevista para ${proximaTrocaPrevista.toLocaleString('pt-BR')} km.${msgDespesa}`,
      })

      onSuccess()
      onClose()
    } catch (err: any) {
      toast({
        title: 'Erro ao registrar troca de óleo',
        description: err?.message || 'Falha ao salvar no banco de dados.',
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

  return (
    <Dialog
      open={open}
      onOpenChange={(val) => {
        if (!val && !saving) onClose()
      }}
    >
      <DialogContent className="w-full sm:max-w-lg p-0 overflow-hidden rounded-t-2xl sm:rounded-2xl max-h-[95vh] sm:max-h-[92vh] flex flex-col">
        {/* Header ergonômico com ícone de gota */}
        <div className="bg-gradient-to-r from-amber-700 via-yellow-700 to-amber-900 text-white p-4 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-white/10 backdrop-blur-xs text-white">
                <Droplet className="h-5 w-5 text-amber-200 fill-amber-300" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-white">
                  Registrar Troca de Óleo
                </DialogTitle>
                <p className="text-xs text-amber-100 mt-0.5">
                  Marca, especificação, odômetro e intervalo para a próxima troca
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="p-1 rounded-full text-white/80 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Fechar janela"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Formulário com scroll vertical ergonômico */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-slate-800"
        >
          {/* Veículo */}
          <div className="space-y-1.5">
            <Label htmlFor="veiculo-troca-oleo" className="text-xs font-semibold text-slate-700">
              Veículo *
            </Label>
            <Select value={veiculoId} onValueChange={handleVehicleChange}>
              <SelectTrigger
                id="veiculo-troca-oleo"
                className="min-h-[48px] h-12 text-base lg:text-xs font-semibold"
              >
                <SelectValue placeholder="Selecione o veículo" />
              </SelectTrigger>
              <SelectContent>
                {sortedVehicles.map((v) => {
                  const modelo = (v as any)?.marca_modelo || (v as any)?.modelo || 'Veículo'
                  const placa = v?.placa || ''
                  return (
                    <SelectItem key={v.id} value={v.id} className="text-base lg:text-xs py-2.5">
                      {placa ? `${placa} — ${modelo}` : modelo}
                    </SelectItem>
                  )
                })}
              </SelectContent>
            </Select>
          </div>

          {/* Odômetro atual da troca */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label
                htmlFor="km-troca-oleo"
                className="text-xs font-semibold text-slate-700 flex items-center gap-1"
              >
                <Gauge className="h-3.5 w-3.5 text-amber-700" /> Km no Odômetro Atual *
              </Label>
              <span className="text-[11px] text-slate-500">
                {loadingLastKm ? (
                  <span className="animate-pulse">Consultando...</span>
                ) : (
                  <span>Último registrado: {lastKm.toLocaleString('pt-BR')} km</span>
                )}
              </span>
            </div>
            <Input
              id="km-troca-oleo"
              type="number"
              min={lastKm}
              step={1}
              required
              value={kmTroca}
              onChange={(e) =>
                setKmTroca(e.target.value === '' ? '' : parseInt(e.target.value, 10))
              }
              placeholder={`Ex: ${lastKm || 50000}`}
              className={`h-11 text-base font-mono font-bold ${
                kmTroca !== '' && Number(kmTroca) < lastKm
                  ? 'border-rose-500 focus-visible:ring-rose-500 bg-rose-50/50'
                  : 'border-slate-300'
              }`}
            />
            {kmTroca !== '' && Number(kmTroca) < lastKm && (
              <p className="text-[11px] text-rose-600 font-medium flex items-center gap-1">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                Km informado não pode ser menor que o odômetro anterior ({lastKm} km).
              </p>
            )}
          </div>

          {/* Marca do Óleo */}
          <div className="space-y-1.5">
            <Label htmlFor="marca-oleo-select" className="text-xs font-semibold text-slate-700">
              Marca do Óleo *
            </Label>
            <Select value={marcaOleo} onValueChange={(val) => setMarcaOleo(val)}>
              <SelectTrigger
                id="marca-oleo-select"
                className="min-h-[48px] h-12 text-base lg:text-xs font-semibold"
              >
                <SelectValue placeholder="Selecione a marca" />
              </SelectTrigger>
              <SelectContent>
                {MARCAS_OLEO_COMUNS.map((m) => (
                  <SelectItem key={m} value={m} className="text-base lg:text-xs py-2">
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {marcaOleo === 'Outra' && (
              <Input
                type="text"
                value={marcaOleoCustom}
                onChange={(e) => setMarcaOleoCustom(e.target.value)}
                placeholder="Digite o nome da marca do óleo..."
                className="h-10 text-xs mt-1"
                required
              />
            )}
          </div>

          {/* Tipo / Viscosidade do Óleo */}
          <div className="space-y-1.5">
            <Label htmlFor="tipo-oleo-select" className="text-xs font-semibold text-slate-700">
              Tipo / Viscosidade do Óleo *
            </Label>
            <Select value={tipoOleo} onValueChange={(val) => setTipoOleo(val)}>
              <SelectTrigger
                id="tipo-oleo-select"
                className="min-h-[48px] h-12 text-base lg:text-xs font-semibold"
              >
                <SelectValue placeholder="Selecione o tipo/viscosidade" />
              </SelectTrigger>
              <SelectContent>
                {TIPOS_OLEO_COMUNS.map((t) => (
                  <SelectItem key={t} value={t} className="text-base lg:text-xs py-2">
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {tipoOleo === 'Outro' && (
              <Input
                type="text"
                value={tipoOleoCustom}
                onChange={(e) => setTipoOleoCustom(e.target.value)}
                placeholder="Ex: 10W-30 Mineral, 0W-30 Sintético..."
                className="h-10 text-xs mt-1"
                required
              />
            )}
          </div>

          {/* Intervalo em km ("para quantos km vale o óleo") */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label
                htmlFor="intervalo-km"
                className="text-xs font-semibold text-slate-700 flex items-center gap-1"
              >
                <RotateCw className="h-3.5 w-3.5 text-amber-700" /> Intervalo do Óleo (km) *
              </Label>
              <span className="text-[11px] text-slate-500">
                Próxima troca:{' '}
                <strong className="text-amber-800 font-mono">
                  {proximaTrocaPrevista > 0
                    ? `${proximaTrocaPrevista.toLocaleString('pt-BR')} km`
                    : '-'}
                </strong>
              </span>
            </div>
            <Input
              id="intervalo-km"
              type="number"
              min={1000}
              step={500}
              required
              value={intervaloKm}
              onChange={(e) =>
                setIntervaloKm(e.target.value === '' ? '' : parseInt(e.target.value, 10))
              }
              placeholder="Ex: 10000"
              className="h-11 text-base font-mono font-bold border-slate-300"
            />
            {/* Botões de atalho de intervalo */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {INTERVALOS_KM_SUGESTO.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => setIntervaloKm(sug)}
                  className={`text-[11px] px-2.5 py-1 rounded-md font-mono transition-colors border ${
                    intervaloKm === sug
                      ? 'bg-amber-100 text-amber-900 border-amber-400 font-bold'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {sug.toLocaleString('pt-BR')} km
                </button>
              ))}
            </div>
          </div>

          {/* Tipo de Pagamento */}
          <div className="space-y-1.5">
            <Label htmlFor="tipo-pagamento-oleo" className="text-xs font-semibold text-slate-700">
              Tipo de Pagamento
            </Label>
            <Select
              value={tipoPagamento}
              onValueChange={(val: RefuelingPaymentType) => setTipoPagamento(val)}
            >
              <SelectTrigger
                id="tipo-pagamento-oleo"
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
                    O valor será lançado automaticamente como <strong>despesa operacional</strong>,
                    pendente de aprovação do gestor.
                  </span>
                </p>
                <div className="flex items-center gap-2 pl-5">
                  <Checkbox
                    id="reembolsavel-oleo"
                    checked={reembolsavel}
                    onCheckedChange={(val) => setReembolsavel(val === true)}
                  />
                  <Label
                    htmlFor="reembolsavel-oleo"
                    className="text-[11px] font-medium text-emerald-900 cursor-pointer"
                  >
                    Valor reembolsável ao motorista
                  </Label>
                </div>
              </div>
            )}
          </div>

          {/* Valor da Troca (R$) */}
          <div className="space-y-1.5">
            <Label
              htmlFor="valor-troca-oleo"
              className="text-xs font-semibold text-slate-700 flex items-center gap-1"
            >
              <DollarSign className="h-3.5 w-3.5 text-emerald-600" /> Valor da Troca de Óleo (R$)
            </Label>
            <Input
              id="valor-troca-oleo"
              type="number"
              step="0.01"
              min="0"
              value={valorTotal}
              onChange={(e) =>
                setValorTotal(e.target.value === '' ? '' : parseFloat(e.target.value))
              }
              placeholder="0,00"
              className="h-11 text-base font-mono font-bold text-slate-900"
            />
          </div>

          {/* Comprovante por foto (Câmera Nativa Android + Galeria + Compressão) */}
          <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-base lg:text-xs font-bold text-amber-950 flex items-center gap-1.5">
                  <Camera className="h-4 w-4 text-amber-700" /> Comprovante / Recibo da Troca
                </Label>
                <p className="text-sm lg:text-[11px] text-amber-800 leading-tight">
                  Tire foto da ordem de serviço ou nota da oficina para conferência do gestor.
                </p>
              </div>
              {comprovanteFoto && (
                <span className="text-xs lg:text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-md">
                  Foto Anexada
                </span>
              )}
            </div>

            {comprovanteFoto ? (
              <div className="relative rounded-xl overflow-hidden border border-amber-300 aspect-16/9 bg-black/90 flex items-center justify-center">
                <img
                  src={comprovanteFoto}
                  alt="Comprovante da troca de óleo"
                  width={1280}
                  height={720}
                  className="max-h-full max-w-full object-contain"
                />
                <button
                  type="button"
                  onClick={() => setComprovanteFoto(null)}
                  aria-label="Remover foto e tirar outra"
                  className="absolute top-2 right-2 p-2 bg-rose-600/90 hover:bg-rose-700 text-white rounded-full transition-all"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => cameraInputRef.current?.click()}
                  className="min-h-[48px] h-12 text-base lg:text-xs flex-1 bg-amber-600 hover:bg-amber-700 text-white font-bold active:scale-95 transition-transform"
                >
                  <Camera className="h-5 w-5 lg:h-4 lg:w-4 mr-1.5" /> Câmera Nativa
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[48px] h-12 text-base lg:text-xs flex-1 bg-white border-amber-300 text-amber-900 hover:bg-amber-50 font-bold active:scale-95 transition-transform"
                >
                  <ImageIcon className="h-5 w-5 lg:h-4 lg:w-4 mr-1.5 text-amber-700" /> Galeria
                </Button>

                {/* Input de galeria padrão */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFotoSelect}
                  className="hidden"
                />
                {/* Input de câmera nativa (NUNCA getUserMedia — evita crash no PWA Android) */}
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFotoSelect}
                  className="hidden"
                />
              </div>
            )}
          </div>

          {/* Observações */}
          <div className="space-y-1.5">
            <Label htmlFor="obs-troca-oleo" className="text-xs font-semibold text-slate-700">
              Observações (Opcional)
            </Label>
            <Textarea
              id="obs-troca-oleo"
              rows={2}
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Ex: Trocado também filtro de óleo e anel do bujão na Oficina Central."
              className="text-xs"
            />
          </div>

          <DialogFooter className="pt-2 sm:pt-4 border-t border-slate-100 flex flex-col-reverse sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={saving}
              className="w-full sm:w-auto h-11"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={saving || (kmTroca !== '' && Number(kmTroca) < lastKm)}
              className="w-full sm:w-auto h-11 bg-amber-600 hover:bg-amber-700 text-white font-bold active:scale-95 transition-transform"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Salvando Troca...
                </>
              ) : (
                <>
                  <Droplet className="h-4 w-4 mr-1.5 fill-current" /> Registrar Troca de Óleo
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
