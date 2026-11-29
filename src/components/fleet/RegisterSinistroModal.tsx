import React, { useState, useEffect, useRef } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { comprimirImagemParaArquivo, comprimirImagemParaDataUrl } from '@/lib/imagem'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import {
  ShieldAlert,
  Camera,
  Upload,
  Trash2,
  MapPin,
  Car,
  Calendar,
  Gauge,
  User,
  Users,
  FileText,
  AlertTriangle,
  RotateCw,
  Eye,
  X,
  FileCheck2,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import {
  VehicleModel,
  SinistroNaturezaTipo,
  VehicleUsageLogModel,
  VehicleSinistroProcedureModel,
} from '@/types/erp'
import { registerSinistroDirect } from '@/services/sinistroProcedureService'
import { getLatestVehicleKm } from '@/services/vehicleFleetService'
import { getFreshPosition } from '@/services/timeClockService'

interface SinistroAnexoItem {
  id: string
  file: File
  previewUrl: string
  isImage: boolean
  isPdf: boolean
  titulo: string
  categoria:
    | 'boletim_ocorrencia'
    | 'orcamento'
    | 'vistoria'
    | 'laudo_pericia'
    | 'comprovante_pagamento'
    | 'outro'
}

interface RegisterSinistroModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  vehicles: VehicleModel[]
  currentUser: {
    id: string
    name?: string
    role?: string
  }
  defaultVehicleId?: string
  preselectedVehicleId?: string
  defaultKm?: number
  onSuccess?: (result?: {
    usageLog: VehicleUsageLogModel
    procedure: VehicleSinistroProcedureModel
  }) => void
}

export const RegisterSinistroModal: React.FC<RegisterSinistroModalProps> = ({
  open,
  onOpenChange,
  vehicles,
  currentUser,
  defaultVehicleId,
  preselectedVehicleId,
  defaultKm,
  onSuccess,
}) => {
  const { toast } = useToast()

  // Formulário: Etapa 1 (Dados gerais do sinistro)
  const [etapa, setEtapa] = useState<1 | 2>(1)
  const [submitting, setSubmitting] = useState(false)

  // Campos do sinistro
  const [veiculoId, setVeiculoId] = useState<string>('')
  const [dataHora, setDataHora] = useState<string>('')
  const [tipoSinistro, setTipoSinistro] = useState<SinistroNaturezaTipo>('colisao')
  const [descricao, setDescricao] = useState<string>('')
  const [km, setKm] = useState<number | ''>('')
  const [minKm, setMinKm] = useState<number>(0)
  const [localTexto, setLocalTexto] = useState<string>('')
  const [latitude, setLatitude] = useState<number | undefined>()
  const [longitude, setLongitude] = useState<number | undefined>()
  const [localizacaoPrecisao, setLocalizacaoPrecisao] = useState<number | undefined>()
  const [gettingGps, setGettingGps] = useState(false)
  const [gpsStatusText, setGpsStatusText] = useState<string>('')

  // Terceiros
  const [envolveTerceiros, setEnvolveTerceiros] = useState<boolean>(false)
  const [terceiroNome, setTerceiroNome] = useState<string>('')
  const [terceiroVeiculo, setTerceiroVeiculo] = useState<string>('')
  const [terceiroPlaca, setTerceiroPlaca] = useState<string>('')
  const [terceiroContato, setTerceiroContato] = useState<string>('')

  // Boletim de Ocorrência
  const [boRegistrado, setBoRegistrado] = useState<boolean>(false)
  const [boNumero, setBoNumero] = useState<string>('')

  // Anexos (múltiplos, JPG/PNG/WEBP ou PDF, até 20MB)
  const [anexos, setAnexos] = useState<SinistroAnexoItem[]>([])
  const [activePreviewUrl, setActivePreviewUrl] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null)

  // Inicializa dados ao abrir
  useEffect(() => {
    if (open) {
      setEtapa(1)
      const now = new Date()
      // Formato local YYYY-MM-DDTHH:mm
      const localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
      setDataHora(localIso)

      const targetV =
        defaultVehicleId || preselectedVehicleId || (vehicles.length > 0 ? vehicles[0].id : '')
      setVeiculoId(targetV)
      setTipoSinistro('colisao')
      setDescricao('')
      setEnvolveTerceiros(false)
      setTerceiroNome('')
      setTerceiroVeiculo('')
      setTerceiroPlaca('')
      setTerceiroContato('')
      setBoRegistrado(false)
      setBoNumero('')
      setAnexos([])
      setLocalTexto('')
      setLatitude(undefined)
      setLongitude(undefined)
      setLocalizacaoPrecisao(undefined)
      setGpsStatusText('')

      if (targetV) {
        carregarKmVeiculo(targetV)
      } else if (defaultKm !== undefined) {
        setKm(defaultKm)
        setMinKm(defaultKm)
      }

      // Tenta obter coordenadas frescas de GPS sem travar a tela
      obterGpsFresco()
    }
  }, [open, defaultVehicleId, preselectedVehicleId, defaultKm, vehicles])

  const carregarKmVeiculo = async (vId: string) => {
    try {
      const v = vehicles.find((x) => x.id === vId)
      const current = await getLatestVehicleKm(vId)
      const baseKm = Math.max(current, v?.km_atual || 0)
      setMinKm(baseKm)
      setKm(baseKm)
    } catch {
      const fallback = defaultKm || 0
      setMinKm(fallback)
      setKm(fallback)
    }
  }

  const handleVeiculoChange = (newVId: string) => {
    setVeiculoId(newVId)
    carregarKmVeiculo(newVId)
  }

  const obterGpsFresco = async () => {
    setGettingGps(true)
    setGpsStatusText('Buscando sinal GPS fresco...')
    try {
      const pos = await getFreshPosition({ maxAccuracy: 50, timeoutMs: 10000 })
      if (!pos.withoutGeo && pos.latitude && pos.longitude) {
        setLatitude(pos.latitude)
        setLongitude(pos.longitude)
        setLocalizacaoPrecisao(pos.accuracy)
        const accM = Math.round(pos.accuracy)
        const texto = `Coordenadas: ${pos.latitude.toFixed(5)}, ${pos.longitude.toFixed(5)} (±${accM}m)`
        if (!localTexto) {
          setLocalTexto(texto)
        }
        setGpsStatusText(`GPS obtido com precisão de ±${accM}m`)
      } else {
        setGpsStatusText(pos.error || 'GPS indisponível')
      }
    } catch (err: any) {
      setGpsStatusText('Não foi possível capturar o GPS')
    } finally {
      setGettingGps(false)
    }
  }

  // Manipulação de arquivos
  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return

    const novos: SinistroAnexoItem[] = []
    const MAX_SIZE = 20 * 1024 * 1024 // 20 MB

    for (let i = 0; i < files.length; i++) {
      const f = files[i]
      if (f.size > MAX_SIZE) {
        toast({
          title: 'Arquivo muito grande',
          description: `O arquivo "${f.name}" excede o limite de 20MB.`,
          variant: 'destructive',
        })
        continue
      }

      const isImg = /\.(jpg|jpeg|png|webp)$/i.test(f.name) || f.type.startsWith('image/')
      const isPdf = f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf'

      if (!isImg && !isPdf) {
        toast({
          title: 'Formato não suportado',
          description: `O arquivo "${f.name}" não é imagem (JPG/PNG/WEBP) nem PDF.`,
          variant: 'destructive',
        })
        continue
      }

      const previewUrl = URL.createObjectURL(f)
      novos.push({
        id: `anx_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        file: f,
        previewUrl,
        isImage: isImg,
        isPdf,
        titulo: f.name.replace(/\.[^/.]+$/, ''),
        categoria: isPdf && boRegistrado ? 'boletim_ocorrencia' : isImg ? 'vistoria' : 'outro',
      })
    }

    if (novos.length > 0) {
      setAnexos((prev) => [...prev, ...novos])
      toast({
        title: `${novos.length} anexo(s) adicionado(s)`,
        description: 'Arquivos prontos para o envio do sinistro.',
      })
    }
  }

  // Captura via câmera NATIVA do aparelho (input capture="environment") — substitui o
  // modal getUserMedia (LiveCameraCaptureModal), que derrubava o webview do PWA Android.
  // Compressão via lib/imagem ANTES de virar preview/anexo (regra do projeto).
  const handleNativeCameraCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''

    const timestampStr = new Date().toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    })
    const filename = `sinistro_foto_${Date.now()}.jpg`

    try {
      const fotoComprimida = await comprimirImagemParaArquivo(file)
      const previewUrl = await comprimirImagemParaDataUrl(file)
      const novo: SinistroAnexoItem = {
        id: `cam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        file: fotoComprimida,
        previewUrl,
        isImage: true,
        isPdf: false,
        titulo: `Foto Câmera ${timestampStr}`,
        categoria: 'vistoria',
      }
      setAnexos((prev) => [...prev, novo])
      toast({
        title: 'Foto capturada com sucesso',
        description: 'Foto adicionada aos anexos do sinistro.',
      })
    } catch {
      toast({
        title: 'Erro ao processar a foto',
        description: 'Não foi possível comprimir a foto capturada. Tente novamente.',
        variant: 'destructive',
      })
    }
  }

  const handleRemoveAnexo = (id: string) => {
    setAnexos((prev) => {
      const item = prev.find((x) => x.id === id)
      if (item && item.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(item.previewUrl)
      }
      return prev.filter((x) => x.id !== id)
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!veiculoId) {
      toast({
        title: 'Selecione o veículo',
        description: 'É necessário vincular o sinistro a um veículo da frota.',
        variant: 'destructive',
      })
      return
    }

    if (!descricao.trim()) {
      toast({
        title: 'Descrição obrigatória',
        description: 'Informe um relato sucinto do ocorrido.',
        variant: 'destructive',
      })
      return
    }

    const kmNum = Number(km)
    if (isNaN(kmNum) || kmNum < minKm) {
      toast({
        title: 'Quilometragem inválida',
        description: `O Km informado (${kmNum}) não pode ser menor que o último do veículo (${minKm} km).`,
        variant: 'destructive',
      })
      return
    }

    setSubmitting(true)
    try {
      const anexosPayload = anexos.map((a) => ({
        file: a.file,
        titulo: a.titulo,
        categoria: a.categoria,
      }))

      const result = await registerSinistroDirect({
        veiculoId,
        usuarioId: currentUser.id,
        usuarioNome: currentUser.name || 'Condutor',
        dataHora: new Date(dataHora).toISOString(),
        tipoSinistro,
        descricao: descricao.trim(),
        km: kmNum,
        localTexto: localTexto.trim() || undefined,
        latitude,
        longitude,
        localizacaoPrecisao,
        envolveTerceiros,
        terceiroNome: terceiroNome.trim() || undefined,
        terceiroVeiculo: terceiroVeiculo.trim() || undefined,
        terceiroPlaca: terceiroPlaca.trim().toUpperCase() || undefined,
        terceiroContato: terceiroContato.trim() || undefined,
        boRegistrado,
        boNumero: boNumero.trim() || undefined,
        anexos: anexosPayload,
      })

      toast({
        title: 'Sinistro registrado com sucesso!',
        description: `Ficha de procedimentos aberta. ${anexos.length} anexo(s) salvo(s).`,
      })

      if (onSuccess) {
        onSuccess(result)
      }
      onOpenChange(false)
    } catch (err: any) {
      console.error('Erro ao registrar sinistro:', err)
      toast({
        title: 'Erro ao registrar sinistro',
        description: err?.message || 'Falha na comunicação com o servidor.',
        variant: 'destructive',
      })
    } finally {
      setSubmitting(false)
    }
  }

  const veiculoSelecionado = vehicles.find((v) => v.id === veiculoId)

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="w-full sm:max-w-2xl max-h-[96vh] sm:max-h-[90vh] flex flex-col p-0 overflow-hidden bg-slate-50 rounded-t-2xl sm:rounded-2xl">
          {/* Header */}
          <DialogHeader className="p-4 bg-white border-b border-slate-200">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-rose-100 text-rose-800">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                    Registrar Ocorrência de Sinistro
                    <Badge
                      variant="outline"
                      className="text-[10px] font-bold bg-rose-50 text-rose-800 border-rose-300"
                    >
                      Frota
                    </Badge>
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500">
                    Preencha os dados da ocorrência e anexe fotos/BO com a câmera ou galeria.
                  </DialogDescription>
                </div>
              </div>

              {/* Indicador de etapas no mobile */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setEtapa(1)}
                  className={`h-7 px-2.5 rounded-md text-xs font-bold transition-colors ${
                    etapa === 1
                      ? 'bg-rose-700 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  1. Dados
                </button>
                <button
                  type="button"
                  onClick={() => setEtapa(2)}
                  className={`h-7 px-2.5 rounded-md text-xs font-bold transition-colors flex items-center gap-1 ${
                    etapa === 2
                      ? 'bg-rose-700 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  2. Anexos
                  {anexos.length > 0 && (
                    <span className="h-4 w-4 rounded-full bg-white text-rose-700 text-[10px] flex items-center justify-center font-bold">
                      {anexos.length}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </DialogHeader>

          {/* Form */}
          <form
            onSubmit={handleSubmit}
            className="flex-1 overflow-y-auto flex flex-col justify-between"
          >
            <div className="p-4 space-y-4">
              {/* ETAPA 1: DADOS GERAIS, LOCAL, TERCEIROS, BO */}
              {etapa === 1 && (
                <div className="space-y-3.5">
                  {/* Veículo & Data/Hora */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <Car className="h-3.5 w-3.5 text-slate-500" />
                        Veículo Envolvido *
                      </Label>
                      <select
                        value={veiculoId}
                        onChange={(e) => handleVeiculoChange(e.target.value)}
                        required
                        className="w-full h-11 sm:h-9 text-base sm:text-xs px-3 rounded-lg border border-slate-300 bg-white font-medium focus:outline-none focus:ring-2 focus:ring-rose-500"
                      >
                        <option value="">Selecione o veículo...</option>
                        {vehicles.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.placa} — {v.marca_modelo || (v as any).modelo || 'Veículo'} (Km:{' '}
                            {v.km_atual || 0})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-slate-500" />
                        Data e Hora do Ocorrido *
                      </Label>
                      <Input
                        type="datetime-local"
                        value={dataHora}
                        onChange={(e) => setDataHora(e.target.value)}
                        required
                        className="h-11 sm:h-9 text-base sm:text-xs bg-white font-mono"
                      />
                    </div>
                  </div>

                  {/* Tipo de Sinistro & Km */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Tipo de Sinistro *
                      </Label>
                      <select
                        value={tipoSinistro}
                        onChange={(e) => setTipoSinistro(e.target.value as SinistroNaturezaTipo)}
                        required
                        className="w-full h-11 sm:h-9 text-base sm:text-xs px-3 rounded-lg border border-slate-300 bg-white font-semibold text-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                      >
                        <option value="colisao">Colisão / Batida</option>
                        <option value="roubo_furto">Roubo ou Furto</option>
                        <option value="avaria_terceiros">Avaria Envolvendo Terceiros</option>
                        <option value="sinistro_carga">Sinistro / Dano de Carga</option>
                        <option value="outro">Outro Tipo de Ocorrência</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <Gauge className="h-3.5 w-3.5 text-slate-500" />
                        Km no Momento do Sinistro *
                      </Label>
                      <Input
                        type="number"
                        min={minKm}
                        value={km}
                        onChange={(e) =>
                          setKm(e.target.value === '' ? '' : parseInt(e.target.value, 10))
                        }
                        required
                        placeholder={`Mínimo ${minKm} km`}
                        className="h-11 sm:h-9 text-base sm:text-xs bg-white font-mono font-bold"
                      />
                      {minKm > 0 && (
                        <p className="text-[10px] text-slate-500">
                          Último Km registrado do veículo:{' '}
                          <strong>{minKm.toLocaleString('pt-BR')} km</strong>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Descrição do ocorrido */}
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Descrição Detalhada do Ocorrido *
                    </Label>
                    <textarea
                      rows={3}
                      value={descricao}
                      onChange={(e) => setDescricao(e.target.value)}
                      required
                      placeholder="Descreva como aconteceu o sinistro, circunstâncias, visibilidade, condições da via, etc."
                      className="w-full text-base sm:text-xs p-2.5 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500 leading-relaxed"
                    />
                  </div>

                  {/* Localização & Leitura Fresca GPS */}
                  <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <MapPin className="h-4 w-4 text-rose-600" />
                        Local do Ocorrido
                      </Label>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={obterGpsFresco}
                        disabled={gettingGps}
                        className="h-7 text-[11px] border-slate-300 text-slate-700 hover:bg-slate-100 flex items-center gap-1"
                      >
                        <RotateCw
                          className={`h-3 w-3 ${gettingGps ? 'animate-spin text-rose-600' : ''}`}
                        />
                        {gettingGps ? 'Lendo GPS...' : 'Reobter GPS'}
                      </Button>
                    </div>

                    <Input
                      type="text"
                      value={localTexto}
                      onChange={(e) => setLocalTexto(e.target.value)}
                      placeholder="Ex: Av. Paulista, 1000 — Bela Vista, São Paulo/SP"
                      className="h-11 sm:h-9 text-base sm:text-xs bg-white"
                    />

                    {gpsStatusText && (
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-mono">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        <span>{gpsStatusText}</span>
                      </div>
                    )}
                  </div>

                  {/* Bloco Terceiros */}
                  <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <Label
                          htmlFor="envolve-terceiros-toggle"
                          className="text-xs font-bold text-slate-800 flex items-center gap-1.5 cursor-pointer"
                        >
                          <Users className="h-4 w-4 text-slate-600" />
                          Envolve Veículos ou Danos a Terceiros?
                        </Label>
                        <p className="text-[11px] text-slate-500">
                          Ative para cadastrar os dados do terceiro e agilizar indenizações
                        </p>
                      </div>
                      <Switch
                        id="envolve-terceiros-toggle"
                        checked={envolveTerceiros}
                        onCheckedChange={setEnvolveTerceiros}
                      />
                    </div>

                    {envolveTerceiros && (
                      <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <Label className="text-xs font-medium text-slate-700">
                            Nome do Condutor / Proprietário
                          </Label>
                          <Input
                            type="text"
                            value={terceiroNome}
                            onChange={(e) => setTerceiroNome(e.target.value)}
                            placeholder="Ex: Carlos Eduardo de Souza"
                            className="h-11 sm:h-8 text-base sm:text-xs bg-white"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs font-medium text-slate-700">
                            Telefone / Contato
                          </Label>
                          <Input
                            type="text"
                            value={terceiroContato}
                            onChange={(e) => setTerceiroContato(e.target.value)}
                            placeholder="Ex: (11) 98765-4321"
                            className="h-11 sm:h-8 text-base sm:text-xs bg-white"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs font-medium text-slate-700">
                            Veículo do Terceiro (Marca / Modelo)
                          </Label>
                          <Input
                            type="text"
                            value={terceiroVeiculo}
                            onChange={(e) => setTerceiroVeiculo(e.target.value)}
                            placeholder="Ex: Chevrolet Onix Branco"
                            className="h-11 sm:h-8 text-base sm:text-xs bg-white"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs font-medium text-slate-700">
                            Placa do Terceiro
                          </Label>
                          <Input
                            type="text"
                            value={terceiroPlaca}
                            onChange={(e) => setTerceiroPlaca(e.target.value.toUpperCase())}
                            placeholder="Ex: BRA2E19"
                            className="h-11 sm:h-8 text-base sm:text-xs bg-white font-mono uppercase"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Bloco Boletim de Ocorrência */}
                  <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <Label
                          htmlFor="bo-toggle"
                          className="text-xs font-bold text-slate-800 flex items-center gap-1.5 cursor-pointer"
                        >
                          <FileText className="h-4 w-4 text-slate-600" />
                          Boletim de Ocorrência (BO) Registrado?
                        </Label>
                        <p className="text-[11px] text-slate-500">
                          Indique se já foi lavrado na delegacia ou delegacia eletrônica
                        </p>
                      </div>
                      <Switch
                        id="bo-toggle"
                        checked={boRegistrado}
                        onCheckedChange={setBoRegistrado}
                      />
                    </div>

                    {boRegistrado && (
                      <div className="pt-2 border-t border-slate-100">
                        <Label className="text-xs font-medium text-slate-700">
                          Número do Boletim de Ocorrência (BO) *
                        </Label>
                        <Input
                          type="text"
                          value={boNumero}
                          onChange={(e) => setBoNumero(e.target.value)}
                          placeholder="Ex: BO 12345/2026 - 14º DP"
                          required={boRegistrado}
                          className="h-11 sm:h-8 text-base sm:text-xs bg-white font-mono mt-1"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ETAPA 2: ANEXOS (CÂMERA AO VIVO E/OU GALERIA / PDF) */}
              {etapa === 2 && (
                <div className="space-y-4">
                  {/* Banners de ação para upload cumulativo */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Botão Câmera Nativa */}
                    <button
                      type="button"
                      onClick={() => nativeCameraInputRef.current?.click()}
                      className="p-4 rounded-xl border-2 border-dashed border-rose-300 bg-rose-50/60 hover:bg-rose-50 active:scale-[0.99] transition-all flex items-center gap-3 text-left min-h-[56px]"
                    >
                      <div className="h-11 w-11 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
                        <Camera className="h-6 w-6" />
                      </div>
                      <div>
                        <span className="text-sm font-bold text-rose-950 block">
                          Tirar Foto ao Vivo
                        </span>
                        <span className="text-xs text-rose-700">
                          Câmera integrada do aparelho (e/ou)
                        </span>
                      </div>
                    </button>

                    {/* Botão Galeria / Arquivos */}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="p-4 rounded-xl border-2 border-dashed border-indigo-300 bg-indigo-50/60 hover:bg-indigo-50 active:scale-[0.99] transition-all flex items-center gap-3 text-left min-h-[56px]"
                    >
                      <div className="h-11 w-11 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                        <Upload className="h-6 w-6" />
                      </div>
                      <div>
                        <span className="text-sm font-bold text-indigo-950 block">
                          Galeria / Documentos
                        </span>
                        <span className="text-xs text-indigo-700">
                          Fotos ou BO em PDF (até 20MB, múltiplos)
                        </span>
                      </div>
                    </button>

                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={(e) => {
                        handleFilesSelected(e.target.files)
                        if (e.target) e.target.value = ''
                      }}
                      className="hidden"
                    />
                    {/* Câmera NATIVA do dispositivo — sem getUserMedia */}
                    <input
                      ref={nativeCameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleNativeCameraCapture}
                      className="hidden"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 italic px-1">
                    Modo e/ou: você pode tirar fotos pela câmera e também anexar arquivos da galeria
                    no mesmo sinistro, acumulando sem exclusividade.
                  </p>

                  {/* Resumo da lista de anexos */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                        Anexos Adicionados ({anexos.length})
                      </span>
                      {anexos.length > 0 && (
                        <span className="text-[11px] text-slate-500">
                          {anexos.filter((a) => a.isImage).length} foto(s) •{' '}
                          {anexos.filter((a) => a.isPdf).length} PDF(s)
                        </span>
                      )}
                    </div>

                    {anexos.length === 0 ? (
                      <div className="p-8 rounded-xl border border-slate-200 bg-white text-center space-y-2">
                        <Camera className="h-8 w-8 text-slate-300 mx-auto" />
                        <p className="text-xs font-semibold text-slate-700">
                          Nenhum anexo adicionado ainda.
                        </p>
                        <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
                          Adicione fotos das avarias do veículo, fotos de documentos e o Boletim de
                          Ocorrência (PDF) para comprovação.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {anexos.map((anexo) => (
                          <div
                            key={anexo.id}
                            className="p-2.5 rounded-lg border border-slate-200 bg-white shadow-xs flex items-center gap-2.5"
                          >
                            {/* Miniatura ou ícone PDF */}
                            {anexo.isImage ? (
                              <div
                                onClick={() => setActivePreviewUrl(anexo.previewUrl)}
                                className="h-14 w-14 rounded-md overflow-hidden bg-slate-100 border border-slate-200 shrink-0 cursor-pointer relative group"
                              >
                                <img
                                  src={anexo.previewUrl}
                                  alt={anexo.titulo}
                                  className="h-full w-full object-cover"
                                />
                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                  <Eye className="h-4 w-4 text-white" />
                                </div>
                              </div>
                            ) : (
                              <div
                                onClick={() => setActivePreviewUrl(anexo.previewUrl)}
                                className="h-14 w-14 rounded-md bg-rose-50 border border-rose-200 text-rose-700 flex flex-col items-center justify-center shrink-0 cursor-pointer"
                              >
                                <FileText className="h-6 w-6" />
                                <span className="text-[9px] font-bold">PDF</span>
                              </div>
                            )}

                            {/* Informações e etiqueta */}
                            <div className="flex-1 min-w-0 space-y-1">
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {anexo.titulo}
                              </p>
                              <div className="flex items-center gap-1.5">
                                <select
                                  value={anexo.categoria}
                                  onChange={(e) => {
                                    const novaCat = e.target.value as any
                                    setAnexos((prev) =>
                                      prev.map((x) =>
                                        x.id === anexo.id ? { ...x, categoria: novaCat } : x,
                                      ),
                                    )
                                  }}
                                  className="h-6 text-[10px] px-1.5 rounded border border-slate-200 bg-slate-50 font-medium text-slate-700"
                                >
                                  <option value="vistoria">Foto de Avaria</option>
                                  <option value="boletim_ocorrencia">Boletim de Ocorrência</option>
                                  <option value="orcamento">Orçamento de Oficina</option>
                                  <option value="laudo_pericia">Laudo / Perícia</option>
                                  <option value="comprovante_pagamento">Comprovante</option>
                                  <option value="outro">Outro Documento</option>
                                </select>
                                <span className="text-[10px] text-slate-400 font-mono">
                                  {(anexo.file.size / 1024).toFixed(0)} KB
                                </span>
                              </div>
                            </div>

                            {/* Botão Excluir */}
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => handleRemoveAnexo(anexo.id)}
                              className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600 shrink-0"
                              title="Remover anexo"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Footer com alvos de toque >= 48px no mobile */}
            <DialogFooter className="p-4 bg-white border-t border-slate-200 flex flex-col sm:flex-row gap-2">
              {etapa === 1 ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onOpenChange(false)}
                    className="h-12 sm:h-9 text-base sm:text-xs font-medium"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setEtapa(2)}
                    className="h-12 sm:h-9 text-base sm:text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white"
                  >
                    Avançar para Anexos ({anexos.length})
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setEtapa(1)}
                    className="h-12 sm:h-9 text-base sm:text-xs font-medium"
                  >
                    Voltar aos Dados
                  </Button>
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="h-12 sm:h-9 text-base sm:text-xs font-bold bg-rose-700 hover:bg-rose-800 text-white flex items-center justify-center gap-2"
                  >
                    {submitting ? (
                      <>
                        <RotateCw className="h-4 w-4 animate-spin" />
                        Gravando Sinistro...
                      </>
                    ) : (
                      <>
                        <FileCheck2 className="h-4 w-4" />
                        Concluir e Registrar Sinistro
                      </>
                    )}
                  </Button>
                </>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal de Visualização em Tela Cheia do Anexo */}
      <Dialog
        open={Boolean(activePreviewUrl)}
        onOpenChange={(op) => !op && setActivePreviewUrl(null)}
      >
        <DialogContent className="max-w-3xl p-0 overflow-hidden bg-slate-950 text-white">
          <DialogHeader className="p-3 bg-slate-900 border-b border-slate-800 flex flex-row items-center justify-between">
            <DialogTitle className="text-xs font-bold text-white">
              Visualização do Anexo
            </DialogTitle>
          </DialogHeader>
          <div className="p-4 flex items-center justify-center max-h-[80vh]">
            {activePreviewUrl && (
              <img
                src={activePreviewUrl}
                alt="Visualização"
                className="max-h-[75vh] w-auto object-contain rounded"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
