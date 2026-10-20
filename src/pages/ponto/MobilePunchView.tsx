import React, { useState, useEffect, useRef, useMemo } from 'react'
import {
  Camera,
  MapPin,
  Clock,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  RefreshCw,
  Info,
  Calendar,
  Lock,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useAuth } from '@/contexts/AuthContext'
import { toast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import {
  TimeClockEntryModel,
  TimeClockType,
  TimeAdjustmentModel,
  ServiceOrderModel,
  OSPausaRegistro,
} from '@/types/erp'
import {
  captureCurrentCoordinates,
  GeoLocationResult,
  registerTimeClockEntry,
  suggestNextTimeClockType,
} from '@/services/timeClockService'
import { formatDateTime, formatTime, TIMEZONE_SP, getSaoPauloDateYMD } from '@/lib/formatters'
import { useRealtime } from '@/hooks/use-realtime'

export function MobilePunchView() {
  const { user } = useAuth()
  const [currentTime, setCurrentTime] = useState<Date>(new Date())
  const [dayEntries, setDayEntries] = useState<TimeClockEntryModel[]>([])
  const [isLoadingEntries, setIsLoadingEntries] = useState<boolean>(true)
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)

  // Câmera & Foto
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [cameraActive, setCameraActive] = useState<boolean>(false)
  const [isInitializingCamera, setIsInitializingCamera] = useState<boolean>(false)
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null)
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [cameraPermissionDenied, setCameraPermissionDenied] = useState<boolean>(false)
  const [usingNativeFallback, setUsingNativeFallback] = useState<boolean>(false)
  const [selectedType, setSelectedType] = useState<TimeClockType | null>(null)

  // GPS
  const [isGettingLocation, setIsGettingLocation] = useState<boolean>(false)
  const [currentLocation, setCurrentLocation] = useState<GeoLocationResult | null>(null)

  // Última confirmação
  const [lastConfirmation, setLastConfirmation] = useState<{
    entry: TimeClockEntryModel
    timeStr: string
  } | null>(null)

  // Relógio em tempo real
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  // Carrega registros do dia atual (filtrando pelo dia civil no fuso de São Paulo)
  const fetchDayEntries = async () => {
    if (!user) return
    setIsLoadingEntries(true)
    try {
      const todayYMD = getSaoPauloDateYMD(new Date())
      // Busca os últimos registros do funcionário (ordem decrescente para pegar os mais recentes)
      const res = await pb.collection('time_clock_entries').getList<TimeClockEntryModel>(1, 30, {
        filter: `funcionario = "${user.id}"`,
        sort: '-timestamp_servidor',
      })
      // Filtra estritamente os registros cujo dia em São Paulo corresponde a hoje
      const itemsToday = res.items.filter((item) => {
        const itemYMD = getSaoPauloDateYMD(new Date(item.timestamp_servidor))
        return itemYMD === todayYMD
      })
      // Ordena cronologicamente crescente para a timeline do dia
      itemsToday.sort(
        (a, b) =>
          new Date(a.timestamp_servidor).getTime() - new Date(b.timestamp_servidor).getTime(),
      )
      setDayEntries(itemsToday)
    } catch (err) {
      console.error('Erro ao carregar batidas do dia:', err)
    } finally {
      setIsLoadingEntries(false)
    }
  }

  useEffect(() => {
    fetchDayEntries()
  }, [user])

  // Assinatura realtime na coleção time_clock_entries para atualizar instantaneamente
  useRealtime<TimeClockEntryModel>('time_clock_entries', (data) => {
    if (data.record && user && data.record.funcionario === user.id) {
      fetchDayEntries()
    }
  })

  // Para qualquer stream ativo
  const stopCamera = () => {
    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach((track) => {
          track.stop()
        })
      } catch (err) {
        console.warn('Erro ao parar tracks de câmera:', err)
      }
      streamRef.current = null
    }
    if (videoRef.current) {
      try {
        videoRef.current.srcObject = null
      } catch {
        // ignore
      }
    }
    setCameraActive(false)
    setIsInitializingCamera(false)
  }

  // Abre o seletor nativo da câmera como fallback
  const triggerNativeCamera = () => {
    stopCamera()
    setUsingNativeFallback(true)
    if (fileInputRef.current) {
      fileInputRef.current.click()
    }
  }

  // Processa o arquivo selecionado ou tirado via input file capture
  const handleNativeFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    // Converte / redimensiona usando canvas para garantir formato e tamanho leve
    const img = new Image()
    const reader = new FileReader()

    reader.onload = (readEvent) => {
      const src = readEvent.target?.result as string
      if (!src) return

      img.onload = () => {
        const canvas = document.createElement('canvas')
        const MAX_WIDTH = 1280
        const MAX_HEIGHT = 1280
        let width = img.width
        let height = img.height

        if (width > height) {
          if (width > MAX_WIDTH) {
            height = Math.round((height * MAX_WIDTH) / width)
            width = MAX_WIDTH
          }
        } else {
          if (height > MAX_HEIGHT) {
            width = Math.round((width * MAX_HEIGHT) / height)
            height = MAX_HEIGHT
          }
        }

        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height)
          canvas.toBlob(
            (blob) => {
              if (blob) {
                setCapturedBlob(blob)
                const url = URL.createObjectURL(blob)
                setCapturedPhotoUrl(url)
                setCameraError(null)
                setCameraActive(false)
                setIsInitializingCamera(false)
              }
            },
            'image/jpeg',
            0.85,
          )
        }
      }
      img.src = src
    }

    reader.readAsDataURL(file)
    // Reseta o input para permitir selecionar novamente
    e.target.value = ''
  }

  // Efeito para conectar stream ao elemento <video> assim que ele for montado no DOM
  useEffect(() => {
    if (cameraActive && streamRef.current && videoRef.current) {
      const video = videoRef.current
      if (video.srcObject !== streamRef.current) {
        video.srcObject = streamRef.current
        video.play().catch((playErr) => {
          console.warn('Falha no play do vídeo após montagem:', playErr)
        })
      }
    }
  }, [cameraActive, selectedType])

  // Cleanup ao desmontar o componente
  useEffect(() => {
    return () => {
      stopCamera()
    }
  }, [])

  // Inicia Câmera Frontal (Selfie)
  const startCamera = async () => {
    setCameraError(null)
    setCameraPermissionDenied(false)
    setCapturedPhotoUrl(null)
    setCapturedBlob(null)
    setIsInitializingCamera(true)

    // Checagem de suporte
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      const msg =
        'Câmera em tempo real não suportada neste navegador ou ambiente. Usando câmera nativa do celular.'
      setCameraError(msg)
      setIsInitializingCamera(false)
      // Dispara fallback nativo imediatamente
      triggerNativeCamera()
      return
    }

    try {
      // 1ª tentativa: câmera frontal do usuário com constraints flexíveis
      let stream: MediaStream | null = null
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        })
      } catch (errUserFacing) {
        console.warn('Tentativa 1 (facingMode: user) falhou:', errUserFacing)
        // 2ª tentativa: qualquer câmera sem restrição de resolução
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user' },
            audio: false,
          })
        } catch (errUserFacingOnly) {
          console.warn('Tentativa 2 (facingMode sem resolução) falhou:', errUserFacingOnly)
          // 3ª tentativa: vídeo genérico true
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          })
        }
      }

      if (!stream) {
        throw new Error('Não foi possível obter o fluxo da câmera')
      }

      streamRef.current = stream

      // Se o elemento de vídeo já estiver no DOM, vincula e reproduz
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        try {
          await videoRef.current.play()
        } catch (playErr) {
          console.warn('Aviso ao iniciar reprodução do vídeo:', playErr)
        }
      }

      setCameraActive(true)
      setIsInitializingCamera(false)
    } catch (err: unknown) {
      console.warn('Erro ao abrir câmera via getUserMedia:', err)
      setIsInitializingCamera(false)
      setCameraActive(false)

      const errName = (err as { name?: string })?.name || ''
      const isDenied =
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'SecurityError'

      if (isDenied) {
        setCameraPermissionDenied(true)
        setCameraError(
          'Permissão de câmera negada no navegador. Habilite o acesso à câmera nas configurações do seu navegador para continuar, ou utilize a câmera nativa do celular.',
        )
      } else {
        const msg =
          err instanceof Error ? err.message : 'Câmera indisponível ou em uso por outro aplicativo.'
        setCameraError(
          `${msg}. Você pode tentar novamente ou acionar a câmera nativa do celular abaixo.`,
        )
      }

      // Dispara automaticamente a câmera nativa do celular para não bloquear o colaborador
      toast({
        title: isDenied ? 'Permissão de Câmera Necessária' : 'Câmera em Tempo Real Indisponível',
        description:
          'Abrindo câmera do celular como alternativa para captura da selfie obrigatória.',
      })
      setTimeout(() => {
        triggerNativeCamera()
      }, 350)
    }
  }

  // Tira foto do frame do vídeo
  const capturePhoto = () => {
    if (!videoRef.current || !canvasRef.current) {
      toast({
        title: 'Aviso',
        description: 'Aguarde o carregamento do preview da câmera.',
      })
      return
    }
    const video = videoRef.current
    const canvas = canvasRef.current

    // Garante dimensões válidas
    const width = video.videoWidth || 640
    const height = video.videoHeight || 480
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // Desenha o frame atual
    ctx.drawImage(video, 0, 0, width, height)

    canvas.toBlob(
      (blob) => {
        if (blob) {
          setCapturedBlob(blob)
          const url = URL.createObjectURL(blob)
          setCapturedPhotoUrl(url)
          stopCamera()
        } else {
          toast({
            title: 'Erro ao gerar foto',
            description: 'Tente novamente ou utilize a câmera nativa.',
            variant: 'destructive',
          })
        }
      },
      'image/jpeg',
      0.85,
    )
  }

  // Retomar Câmera se foto não ficou boa
  const retakePhoto = () => {
    setCapturedPhotoUrl(null)
    setCapturedBlob(null)
    setUsingNativeFallback(false)
    startCamera()
  }

  // Aciona marcação de ponto
  const handleInitiatePunch = async (tipo: TimeClockType) => {
    setSelectedType(tipo)
    setCameraError(null)
    setCameraPermissionDenied(false)
    setCapturedPhotoUrl(null)
    setCapturedBlob(null)
    setUsingNativeFallback(false)

    // Dispara busca de GPS imediatamente em segundo plano
    setIsGettingLocation(true)
    captureCurrentCoordinates().then((loc) => {
      setCurrentLocation(loc)
      setIsGettingLocation(false)
    })

    // Abre a câmera imediatamente para a selfie
    await startCamera()
  }

  // Cancela marcação em andamento
  const handleCancelPunch = () => {
    stopCamera()
    setSelectedType(null)
    setCapturedPhotoUrl(null)
    setCapturedBlob(null)
    setCurrentLocation(null)
    setCameraError(null)
    setCameraPermissionDenied(false)
    setUsingNativeFallback(false)
  }

  // Confirma e Envia Marcação
  const handleConfirmPunch = async () => {
    if (!user) {
      toast({ title: 'Atenção', description: 'Usuário não autenticado', variant: 'destructive' })
      return
    }
    if (!selectedType) return

    if (!capturedBlob && !cameraError) {
      toast({
        title: 'Foto obrigatória',
        description:
          'Por favor, tire a selfie de identificação para registrar o ponto conforme a Portaria 671.',
        variant: 'destructive',
      })
      return
    }

    setIsSubmitting(true)
    try {
      // Se localização ainda não terminou ou está nula, faz captura rápida
      let geo = currentLocation
      if (!geo) {
        geo = await captureCurrentCoordinates()
        setCurrentLocation(geo)
      }

      const newEntry = await registerTimeClockEntry({
        userId: user.id,
        tipo: selectedType,
        photoFile: capturedBlob || undefined,
        geo: geo,
        origem: 'app',
      })

      // Automação Ponto -> OS: sincronizar pausa/retomada se houver OS em execução do técnico
      if (selectedType === 'intervalo_saida' || selectedType === 'intervalo_retorno') {
        try {
          const agoraPonto = new Date(newEntry.timestamp_servidor)
          const dataFormatada = agoraPonto.toLocaleDateString('pt-BR')
          const horaFormatada = agoraPonto.toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          })
          const timePontoStr = `${dataFormatada} ${horaFormatada}`

          // Buscar OS em execução do técnico (status = 'Em Andamento', mais recente primeiro)
          // Técnico pode ser referenciado pelo id de user diretamente ou via empregado
          const activeOsList = await pb
            .collection('service_orders')
            .getList<ServiceOrderModel>(1, 5, {
              filter: `status = "Em Andamento" && responsavel = "${user.id}"`,
              sort: '-created',
            })

          const targetOs = activeOsList.items[0]
          if (targetOs) {
            const currentPausas: OSPausaRegistro[] = Array.isArray(targetOs.pausas_json)
              ? [...targetOs.pausas_json]
              : []

            if (selectedType === 'intervalo_saida') {
              // Se já não tiver uma pausa aberta, adiciona a pausa de refeição/intervalo
              const temPausaAberta = currentPausas.some((p) => !p.fim)
              if (!temPausaAberta) {
                const novaPausa: OSPausaRegistro = {
                  id: String(Date.now()),
                  motivo: 'Refeição',
                  inicio: timePontoStr,
                  descricao_interrupcao: 'Pausa automática via registro de ponto (Saída Intervalo)',
                }
                const updatedPausas = [...currentPausas, novaPausa]
                await pb.collection('service_orders').update(targetOs.id, {
                  pausas_json: updatedPausas,
                })
                // Registrar apontamento no histórico da OS
                await pb
                  .collection('service_order_notes')
                  .create({
                    os: targetOs.id,
                    texto: `[Automação Ponto] Pausa de intervalo iniciada às ${horaFormatada} pelo técnico.`,
                    criado_por: user.id,
                  })
                  .catch(() => null)
              }
            } else if (selectedType === 'intervalo_retorno') {
              // Finaliza a pausa aberta mais recente
              const openPausaIdx = currentPausas.reduceRight((foundIdx, p, idx) => {
                return foundIdx === -1 && !p.fim ? idx : foundIdx
              }, -1)

              if (openPausaIdx !== -1) {
                currentPausas[openPausaIdx] = {
                  ...currentPausas[openPausaIdx],
                  fim: timePontoStr,
                }
                await pb.collection('service_orders').update(targetOs.id, {
                  pausas_json: currentPausas,
                })
                // Registrar apontamento no histórico da OS
                await pb
                  .collection('service_order_notes')
                  .create({
                    os: targetOs.id,
                    texto: `[Automação Ponto] Retorno de intervalo registrado às ${horaFormatada}. OS retomada.`,
                    criado_por: user.id,
                  })
                  .catch(() => null)
              }
            }
          }
        } catch (osSyncErr) {
          // Se o técnico não tiver OS em execução ou der erro de busca, ignorar silenciosamente
          console.warn('Sincronização de pausa da OS ignorada:', osSyncErr)
        }
      }

      // Sucesso
      const nowStr = formatDateTime(newEntry.timestamp_servidor)
      setLastConfirmation({
        entry: newEntry,
        timeStr: nowStr,
      })

      toast({
        title: 'Ponto Registrado com Sucesso!',
        description: `Marcação de ${getPunchTypeLabel(selectedType)} realizada às ${nowStr}.`,
      })

      // Limpa formulário
      handleCancelPunch()
      await fetchDayEntries()
    } catch (err: unknown) {
      console.error('Falha ao registrar ponto:', err)
      const errDetail = err instanceof Error ? err.message : 'Verifique sua conexão'
      toast({
        title: 'Erro ao registrar ponto',
        description: `Não foi possível concluir a gravação: ${errDetail}`,
        variant: 'destructive',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const suggestion = suggestNextTimeClockType(dayEntries)

  // Determina o último registro do dia e o estado das travas sequenciais
  const sortedDayEntries = useMemo(() => {
    return [...dayEntries].sort(
      (a, b) => new Date(a.timestamp_servidor).getTime() - new Date(b.timestamp_servidor).getTime(),
    )
  }, [dayEntries])

  const lastEntryToday =
    sortedDayEntries.length > 0 ? sortedDayEntries[sortedDayEntries.length - 1] : null

  // Determina o estado geral da sessão do colaborador hoje
  // 'nao_iniciado' | 'em_jornada' | 'em_pausa' | 'encerrado'
  const sessionState = useMemo<'nao_iniciado' | 'em_jornada' | 'em_pausa' | 'encerrado'>(() => {
    if (!lastEntryToday) return 'nao_iniciado'
    switch (lastEntryToday.tipo) {
      case 'entrada':
      case 'intervalo_retorno':
        return 'em_jornada'
      case 'intervalo_saida':
        return 'em_pausa'
      case 'saida':
        return 'encerrado'
      default:
        return 'nao_iniciado'
    }
  }, [lastEntryToday])

  // Regras de liberação dos botões conforme acordado:
  // 1. Não iniciado: apenas "Entrada" (iniciar jornada); pausa e saída bloqueados
  // 2. Em jornada (após Entrada ou Retorno Intervalo):
  //    - "Saída Intervalo" (Pausa) HABILITADO
  //    - "Saída Final" (Encerrar jornada) HABILITADO
  //    - Entrada e Retorno bloqueados
  // 3. Em pausa (após Saída Intervalo):
  //    - "Retorno Intervalo" HABILITADO
  //    - "Saída Final" HABILITADO (caso precise encerrar o turno mesmo em pausa/emergência)
  //    - Entrada e Saída Intervalo bloqueados
  // 4. Encerrado (após Saída Final):
  //    - Nova "Entrada" HABILITADA (para novo turno ou turno extraordinário)
  //    - Pausa e Saída bloqueados até que nova jornada seja iniciada
  const allowedPunchTypes = useMemo<{ [key in TimeClockType]: boolean }>(() => {
    if (!lastEntryToday) {
      return {
        entrada: true,
        intervalo_saida: false,
        intervalo_retorno: false,
        saida: false,
      }
    }

    switch (lastEntryToday.tipo) {
      case 'entrada':
        return {
          entrada: false,
          intervalo_saida: true,
          intervalo_retorno: false,
          saida: true,
        }
      case 'intervalo_saida':
        return {
          entrada: false,
          intervalo_saida: false,
          intervalo_retorno: true,
          saida: true,
        }
      case 'intervalo_retorno':
        return {
          entrada: false,
          intervalo_saida: true, // Permite novas pausas ao longo do expediente
          intervalo_retorno: false,
          saida: true,
        }
      case 'saida':
        // Jornada encerrada — permite nova entrada de turno extraordinário/adicional
        return {
          entrada: true,
          intervalo_saida: false,
          intervalo_retorno: false,
          saida: false,
        }
      default:
        return {
          entrada: true,
          intervalo_saida: false,
          intervalo_retorno: false,
          saida: false,
        }
    }
  }, [lastEntryToday])

  const getPunchTypeLabel = (t: TimeClockType) => {
    switch (t) {
      case 'entrada':
        return 'Entrada'
      case 'intervalo_saida':
        return 'Saída Intervalo'
      case 'intervalo_retorno':
        return 'Retorno Intervalo'
      case 'saida':
        return 'Saída Final'
    }
  }

  const getPunchBlockedReason = (t: TimeClockType) => {
    if (!lastEntryToday) {
      return 'Disponível após registrar a Entrada'
    }
    switch (lastEntryToday.tipo) {
      case 'entrada':
        if (t === 'entrada') return 'Entrada já registrada. Jornada ativa'
        if (t === 'intervalo_retorno') return 'Necessário registrar início de intervalo antes'
        return ''
      case 'intervalo_saida':
        if (t === 'entrada') return 'Em intervalo de repouso'
        if (t === 'intervalo_saida') return 'Pausa já em andamento. Registre o retorno'
        return ''
      case 'intervalo_retorno':
        if (t === 'entrada') return 'Jornada em andamento'
        if (t === 'intervalo_retorno') return 'Retorno já registrado'
        return ''
      case 'saida':
        if (t !== 'entrada') return 'Jornada encerrada. Inicie nova jornada se necessário'
        return ''
      default:
        return 'Ação bloqueada pela sequência da jornada'
    }
  }

  return (
    <div className="max-w-md mx-auto space-y-4 pb-8">
      {/* CARD DO RELÓGIO DIGITAL OFICIAL & INFORMAÇÃO NORMATIVA */}
      <Card className="bg-gradient-to-br from-[#0F172A] to-slate-900 text-white border-slate-800 shadow-xl overflow-hidden relative">
        <div className="absolute top-0 right-0 p-4 opacity-10">
          <Clock className="w-32 h-32 text-teal-400" />
        </div>
        <CardContent className="p-6 relative z-10 text-center">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-500/20 text-teal-300 border border-teal-500/30 text-xs font-semibold uppercase tracking-wider mb-2">
            <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
            Portaria MTE 671/2021
          </div>

          <div className="text-4xl sm:text-5xl font-mono font-black tracking-tight text-white drop-shadow-md my-1">
            {currentTime.toLocaleTimeString('pt-BR', { timeZone: TIMEZONE_SP })}
          </div>

          <div className="text-sm font-medium text-slate-300 capitalize">
            {currentTime.toLocaleDateString('pt-BR', {
              timeZone: TIMEZONE_SP,
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </div>

          {/* STATUS ATUAL DA SESSÃO */}
          <div className="mt-4 pt-3 border-t border-slate-800/80 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
                Estado da Jornada:
              </span>
              {sessionState === 'nao_iniciado' && (
                <Badge className="bg-slate-700/80 text-slate-200 border border-slate-600 text-xs font-bold">
                  Não Iniciado
                </Badge>
              )}
              {sessionState === 'em_jornada' && (
                <Badge className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold flex items-center gap-1.5 animate-pulse">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  Em Jornada (Ativo)
                </Badge>
              )}
              {sessionState === 'em_pausa' && (
                <Badge className="bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs font-bold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                  Em Pausa / Intervalo
                </Badge>
              )}
              {sessionState === 'encerrado' && (
                <Badge className="bg-rose-500/20 text-rose-300 border border-rose-500/40 text-xs font-bold">
                  Jornada Encerrada
                </Badge>
              )}
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="truncate">
                Colaborador: <strong className="text-slate-200">{user?.name || user?.email}</strong>
              </span>
              <span className="font-mono text-[11px] text-teal-400">Horário de Brasília (SP)</span>
            </div>
          </div>

          {/* AVISO LEGAL LGPD: GEOLOCALIZAÇÃO NO PONTO */}
          <div className="mt-3 px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-700/60 flex items-center gap-2 text-[11px] text-slate-300">
            <span className="text-sm">🔒</span>
            <span>
              Sua localização será registrada nesta batida para comprovação do local de execução
              (conforme a <strong>Política de Privacidade</strong>).
            </span>
          </div>
        </CardContent>
      </Card>

      {/* CONFIRMAÇÃO VISUAL IMEDIATA DA ÚLTIMA BATIDA */}
      {lastConfirmation && (
        <Card className="border-teal-500/40 bg-teal-950/20 shadow-md animate-in fade-in-50">
          <CardContent className="p-4 flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-teal-500 shrink-0 mt-0.5" />
            <div className="flex-1 text-xs">
              <div className="font-bold text-teal-900 dark:text-teal-200 text-sm flex items-center justify-between">
                <span>Ponto Confirmado: {getPunchTypeLabel(lastConfirmation.entry.tipo)}</span>
                <span className="font-mono text-xs">{lastConfirmation.timeStr.split(' ')[1]}</span>
              </div>
              <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                Gravado com hash seguro:{' '}
                <span className="font-mono text-[10px] text-teal-600 dark:text-teal-400">
                  {lastConfirmation.entry.hash_registro.slice(0, 16)}...
                </span>
              </p>
              {lastConfirmation.entry.sem_geolocalizacao ? (
                <Badge
                  variant="outline"
                  className="mt-1 text-[10px] border-amber-500 text-amber-600 dark:text-amber-400"
                >
                  Sem geolocalização capturada
                </Badge>
              ) : (
                <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-1">
                  <MapPin className="w-3 h-3 text-teal-600" />
                  <span>GPS registrado com sucesso</span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* MODAL / SEÇÃO DE CAPTURA DE FOTO E CONFIRMAÇÃO QUANDO TIPO SELECIONADO */}
      {selectedType ? (
        <Card className="border-2 border-teal-500 shadow-2xl animate-in zoom-in-95">
          <CardHeader className="p-4 pb-2 bg-slate-50 dark:bg-slate-900 border-b">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Camera className="w-5 h-5 text-teal-600" />
                Registrando: {getPunchTypeLabel(selectedType)}
              </CardTitle>
              <Badge className="bg-teal-600 text-white font-mono text-xs">
                {currentTime.toLocaleTimeString('pt-BR', { timeZone: TIMEZONE_SP })}
              </Badge>
            </div>
            <CardDescription className="text-xs">
              Tire sua selfie para comprovação de presença conforme norma trabalhista.
            </CardDescription>
          </CardHeader>

          <CardContent className="p-4 space-y-4">
            {/* INPUT DE CÂMERA NATIVA (FALLBACK ROBUSTO PWA MOBILE) */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="user"
              className="hidden"
              onChange={handleNativeFileChange}
            />

            {/* ÁREA DA CÂMERA / PREVIEW */}
            <div className="relative w-full aspect-4/3 bg-black rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 flex items-center justify-center">
              {capturedPhotoUrl ? (
                <div className="relative w-full h-full">
                  <img
                    src={capturedPhotoUrl}
                    alt="Selfie de ponto"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute bottom-2 left-2 right-2 bg-black/60 backdrop-blur-xs text-white text-[11px] px-2.5 py-1 rounded-md flex items-center justify-between">
                    <span className="flex items-center gap-1 text-emerald-400 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Selfie anexada
                    </span>
                    <span className="font-mono text-[10px] text-slate-300">Portaria 671</span>
                  </div>
                </div>
              ) : (
                /* SEMPRE mantém o elemento <video> montado no DOM para garantir ref ativo */
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                    style={{ transform: 'scaleX(-1)' }}
                  />

                  {cameraActive ? null : isInitializingCamera ? (
                    <div className="text-center text-slate-400 text-xs p-4">
                      <RefreshCw className="w-7 h-7 mx-auto animate-spin mb-2 text-teal-500" />
                      <p className="font-semibold text-slate-200">Iniciando câmera...</p>
                      <p className="text-[11px] text-slate-400 mt-1">
                        Solicitando acesso para captura da selfie.
                      </p>
                    </div>
                  ) : cameraError ? (
                    <div className="p-4 text-center text-slate-200 text-xs space-y-2.5 max-w-xs">
                      <AlertTriangle className="w-8 h-8 mx-auto text-amber-400" />
                      <p className="font-bold text-sm text-amber-300">
                        {cameraPermissionDenied ? 'Permissão de Câmera Negada' : 'Aviso da Câmera'}
                      </p>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        {cameraPermissionDenied
                          ? 'Para permitir, toque no ícone de cadeado/configurações na barra do navegador e libere a Câmera. Você também pode acionar a câmera nativa do celular pelo botão abaixo.'
                          : cameraError}
                      </p>
                      <div className="flex flex-col gap-2 pt-1">
                        <Button
                          size="sm"
                          type="button"
                          onClick={triggerNativeCamera}
                          className="text-xs bg-teal-600 hover:bg-teal-700 text-white font-bold gap-1.5 shadow-md"
                        >
                          <Camera className="w-4 h-4" />
                          Abrir Câmera do Celular
                        </Button>
                        <Button
                          size="sm"
                          type="button"
                          variant="outline"
                          onClick={startCamera}
                          className="text-xs border-slate-700 text-slate-300 hover:text-white"
                        >
                          Tentar Preview Novamente
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 text-center text-slate-300 text-xs space-y-2">
                      <Camera className="w-8 h-8 mx-auto text-slate-500" />
                      <p>Pronto para tirar a selfie de ponto</p>
                      <Button
                        size="sm"
                        type="button"
                        onClick={startCamera}
                        className="text-xs bg-teal-600 hover:bg-teal-700 text-white"
                      >
                        Iniciar Câmera
                      </Button>
                    </div>
                  )}
                </>
              )}

              <canvas ref={canvasRef} className="hidden" />
            </div>

            {/* STATUS GPS */}
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs">
              <div className="flex items-center gap-2 truncate">
                <MapPin
                  className={`w-4 h-4 shrink-0 ${isGettingLocation ? 'text-amber-500 animate-pulse' : currentLocation?.withoutGeo ? 'text-amber-500' : 'text-teal-600'}`}
                />
                <span className="truncate">
                  {isGettingLocation
                    ? 'Obtendo geolocalização do GPS...'
                    : currentLocation?.withoutGeo
                      ? 'Sem sinal de GPS (será registrado sem geolocalização)'
                      : currentLocation?.addressText || 'Localização obtida'}
                </span>
              </div>
            </div>

            {/* BOTÕES DE AÇÃO DA FOTO */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                {capturedPhotoUrl ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={retakePhoto}
                    className="flex-1 text-xs gap-1.5 py-5"
                    disabled={isSubmitting}
                  >
                    <RotateCcw className="w-4 h-4" />
                    Tirar Outra Foto
                  </Button>
                ) : cameraActive ? (
                  <Button
                    type="button"
                    onClick={capturePhoto}
                    className="flex-1 text-sm bg-teal-600 hover:bg-teal-700 text-white gap-2 font-bold py-6 shadow-md"
                    disabled={isSubmitting}
                  >
                    <Camera className="w-5 h-5" />
                    Capturar Selfie
                  </Button>
                ) : (
                  <Button
                    type="button"
                    onClick={triggerNativeCamera}
                    className="flex-1 text-sm bg-teal-600 hover:bg-teal-700 text-white gap-2 font-bold py-6 shadow-md"
                    disabled={isSubmitting}
                  >
                    <Camera className="w-5 h-5" />
                    Tirar Selfie com Câmera Nativa
                  </Button>
                )}
              </div>

              {/* Botão alternativo discreto para câmera nativa se getUserMedia estiver ativo mas falhar */}
              {cameraActive && !capturedPhotoUrl && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={triggerNativeCamera}
                    className="text-[11px] text-teal-600 dark:text-teal-400 hover:underline inline-flex items-center gap-1 font-medium"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Problemas com o vídeo? Abrir câmera nativa do aparelho
                  </button>
                </div>
              )}
            </div>

            {/* BOTÕES FINAIS: CONFIRMAR / CANCELAR */}
            <div className="pt-2 border-t flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={handleCancelPunch}
                className="w-1/3 text-xs"
                disabled={isSubmitting}
              >
                Cancelar
              </Button>

              <Button
                type="button"
                onClick={handleConfirmPunch}
                className="w-2/3 text-sm font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 gap-2 shadow-lg disabled:opacity-50"
                disabled={isSubmitting || !capturedBlob}
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Registrando...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-5 h-5" />
                    Confirmar Marcação
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        /* BOTÕES GRANDES DE MARCAÇÃO PELO CELULAR */
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              Próxima Marcação Sugerida
            </span>
            <span className="text-[11px] font-medium text-teal-600 dark:text-teal-400">
              {suggestion.sequenceSummary}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* BOTÃO 1: ENTRADA */}
            <button
              type="button"
              disabled={!allowedPunchTypes.entrada}
              onClick={() => allowedPunchTypes.entrada && handleInitiatePunch('entrada')}
              title={!allowedPunchTypes.entrada ? getPunchBlockedReason('entrada') : undefined}
              className={`p-5 rounded-2xl text-left border-2 transition-all shadow-sm flex flex-col justify-between min-h-[115px] ${
                !allowedPunchTypes.entrada
                  ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500'
                  : suggestion.nextType === 'entrada'
                    ? 'active:scale-[0.98] border-emerald-500 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100 ring-2 ring-emerald-500/30 cursor-pointer'
                    : 'active:scale-[0.98] border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-slate-300 cursor-pointer'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span
                  className={`text-xs uppercase font-extrabold tracking-wider ${allowedPunchTypes.entrada ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}
                >
                  Início da Jornada
                </span>
                {allowedPunchTypes.entrada && suggestion.nextType === 'entrada' ? (
                  <Badge className="bg-emerald-600 text-white text-[10px] px-1.5 py-0">
                    Próximo Passo
                  </Badge>
                ) : !allowedPunchTypes.entrada ? (
                  <Badge
                    variant="outline"
                    className="text-[10px] px-1.5 py-0 border-slate-300 text-slate-400"
                  >
                    Bloqueado
                  </Badge>
                ) : null}
              </div>
              <div className="text-xl font-black mt-2 flex items-center gap-2">
                <Clock
                  className={`w-5 h-5 ${allowedPunchTypes.entrada ? 'text-emerald-600' : 'text-slate-400'}`}
                />
                Entrada
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                {!allowedPunchTypes.entrada
                  ? getPunchBlockedReason('entrada')
                  : 'Registra início do expediente'}
              </span>
            </button>

            {/* BOTÃO 2: INTERVALO SAÍDA */}
            <button
              type="button"
              disabled={!allowedPunchTypes.intervalo_saida}
              onClick={() =>
                allowedPunchTypes.intervalo_saida && handleInitiatePunch('intervalo_saida')
              }
              title={
                !allowedPunchTypes.intervalo_saida
                  ? getPunchBlockedReason('intervalo_saida')
                  : undefined
              }
              className={`p-5 rounded-2xl text-left border-2 transition-all shadow-sm flex flex-col justify-between min-h-[115px] ${
                !allowedPunchTypes.intervalo_saida
                  ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500'
                  : suggestion.nextType === 'intervalo_saida'
                    ? 'active:scale-[0.98] border-amber-500 bg-amber-500/10 text-amber-950 dark:text-amber-100 ring-2 ring-amber-500/30 cursor-pointer'
                    : 'active:scale-[0.98] border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-slate-300 cursor-pointer'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span
                  className={`text-xs uppercase font-extrabold tracking-wider ${allowedPunchTypes.intervalo_saida ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'}`}
                >
                  Pausa / Almoço
                </span>
                {allowedPunchTypes.intervalo_saida && suggestion.nextType === 'intervalo_saida' ? (
                  <Badge className="bg-amber-500 text-slate-950 text-[10px] px-1.5 py-0 font-bold">
                    Próximo Passo
                  </Badge>
                ) : !allowedPunchTypes.intervalo_saida ? (
                  <Badge
                    variant="outline"
                    className="text-[10px] px-1.5 py-0 border-slate-300 text-slate-400"
                  >
                    Bloqueado
                  </Badge>
                ) : null}
              </div>
              <div className="text-xl font-black mt-2 flex items-center gap-2">
                <Clock
                  className={`w-5 h-5 ${allowedPunchTypes.intervalo_saida ? 'text-amber-600' : 'text-slate-400'}`}
                />
                Saída Intervalo
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                {!allowedPunchTypes.intervalo_saida
                  ? getPunchBlockedReason('intervalo_saida')
                  : 'Início de repouso / refeição'}
              </span>
            </button>

            {/* BOTÃO 3: INTERVALO RETORNO */}
            <button
              type="button"
              disabled={!allowedPunchTypes.intervalo_retorno}
              onClick={() =>
                allowedPunchTypes.intervalo_retorno && handleInitiatePunch('intervalo_retorno')
              }
              title={
                !allowedPunchTypes.intervalo_retorno
                  ? getPunchBlockedReason('intervalo_retorno')
                  : undefined
              }
              className={`p-5 rounded-2xl text-left border-2 transition-all shadow-sm flex flex-col justify-between min-h-[115px] ${
                !allowedPunchTypes.intervalo_retorno
                  ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500'
                  : suggestion.nextType === 'intervalo_retorno'
                    ? 'active:scale-[0.98] border-sky-500 bg-sky-500/10 text-sky-950 dark:text-sky-100 ring-2 ring-sky-500/30 cursor-pointer'
                    : 'active:scale-[0.98] border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-slate-300 cursor-pointer'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span
                  className={`text-xs uppercase font-extrabold tracking-wider ${allowedPunchTypes.intervalo_retorno ? 'text-sky-600 dark:text-sky-400' : 'text-slate-400'}`}
                >
                  Retorno à Atividade
                </span>
                {allowedPunchTypes.intervalo_retorno &&
                suggestion.nextType === 'intervalo_retorno' ? (
                  <Badge className="bg-sky-600 text-white text-[10px] px-1.5 py-0">
                    Próximo Passo
                  </Badge>
                ) : !allowedPunchTypes.intervalo_retorno ? (
                  <Badge
                    variant="outline"
                    className="text-[10px] px-1.5 py-0 border-slate-300 text-slate-400"
                  >
                    Bloqueado
                  </Badge>
                ) : null}
              </div>
              <div className="text-xl font-black mt-2 flex items-center gap-2">
                <Clock
                  className={`w-5 h-5 ${allowedPunchTypes.intervalo_retorno ? 'text-sky-600' : 'text-slate-400'}`}
                />
                Retorno Intervalo
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                {!allowedPunchTypes.intervalo_retorno
                  ? getPunchBlockedReason('intervalo_retorno')
                  : 'Fim do almoço e volta ao turno'}
              </span>
            </button>

            {/* BOTÃO 4: SAÍDA FINAL */}
            <button
              type="button"
              disabled={!allowedPunchTypes.saida}
              onClick={() => allowedPunchTypes.saida && handleInitiatePunch('saida')}
              title={!allowedPunchTypes.saida ? getPunchBlockedReason('saida') : undefined}
              className={`p-5 rounded-2xl text-left border-2 transition-all shadow-sm flex flex-col justify-between min-h-[115px] ${
                !allowedPunchTypes.saida
                  ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500'
                  : suggestion.nextType === 'saida'
                    ? 'active:scale-[0.98] border-rose-500 bg-rose-500/10 text-rose-950 dark:text-rose-100 ring-2 ring-rose-500/30 cursor-pointer'
                    : 'active:scale-[0.98] border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-slate-300 cursor-pointer'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span
                  className={`text-xs uppercase font-extrabold tracking-wider ${allowedPunchTypes.saida ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400'}`}
                >
                  Término do Turno
                </span>
                {allowedPunchTypes.saida && suggestion.nextType === 'saida' ? (
                  <Badge className="bg-rose-600 text-white text-[10px] px-1.5 py-0">
                    Próximo Passo
                  </Badge>
                ) : !allowedPunchTypes.saida ? (
                  <Badge
                    variant="outline"
                    className="text-[10px] px-1.5 py-0 border-slate-300 text-slate-400"
                  >
                    Bloqueado
                  </Badge>
                ) : null}
              </div>
              <div className="text-xl font-black mt-2 flex items-center gap-2">
                <Clock
                  className={`w-5 h-5 ${allowedPunchTypes.saida ? 'text-rose-600' : 'text-slate-400'}`}
                />
                Saída Final
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                {!allowedPunchTypes.saida
                  ? getPunchBlockedReason('saida')
                  : 'Encerra jornada de trabalho'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* HISTÓRICO DE BATIDAS DE HOJE */}
      <Card className="border-slate-200 dark:border-slate-800 shadow-sm">
        <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Calendar className="w-4 h-4 text-teal-600" />
              Marcações de Hoje
            </CardTitle>
            <CardDescription className="text-xs">
              Registros imutáveis gravados com hora oficial e hash
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={fetchDayEntries}
            className="h-8 w-8 p-0 text-slate-500"
            title="Atualizar registros de hoje"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingEntries ? 'animate-spin' : ''}`} />
          </Button>
        </CardHeader>

        <CardContent className="p-4 pt-2">
          {isLoadingEntries ? (
            <div className="py-6 text-center text-xs text-slate-400">
              <RefreshCw className="w-5 h-5 mx-auto animate-spin mb-1 text-teal-600" />
              Carregando marcações...
            </div>
          ) : dayEntries.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-dashed">
              Nenhuma marcação realizada hoje ainda.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {dayEntries.map((item, idx) => {
                const timeOnly = formatTime(item.timestamp_servidor)
                return (
                  <div key={item.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-bold text-slate-400 text-[11px]">
                        #{idx + 1}
                      </span>
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          {getPunchTypeLabel(item.tipo)}
                          {item.foto && (
                            <span title="Foto selfie gravada" className="inline-flex">
                              <Camera className="w-3.5 h-3.5 text-teal-600" />
                            </span>
                          )}
                          {item.sem_geolocalizacao ? (
                            <span className="text-[10px] text-amber-500 font-normal">
                              (Sem GPS)
                            </span>
                          ) : (
                            <span title="GPS registrado" className="inline-flex">
                              <MapPin className="w-3.5 h-3.5 text-slate-400" />
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-500 font-mono">
                          Hash: {item.hash_registro ? item.hash_registro.slice(0, 12) : ''}...
                        </span>
                      </div>
                    </div>

                    <div className="text-right">
                      <span className="font-mono font-bold text-sm text-slate-800 dark:text-slate-200">
                        {timeOnly}
                      </span>
                      <div className="text-[10px] text-slate-400">Brasília (SP)</div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* AVISO DE IMUTABILIDADE */}
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 text-[11px] text-slate-500">
            <Lock className="w-3.5 h-3.5 text-teal-600 shrink-0" />
            <span>
              Registros são apêndices imutáveis. Em caso de esquecimento ou divergência, solicite um{' '}
              <strong>Ajuste de Ponto</strong>.
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
