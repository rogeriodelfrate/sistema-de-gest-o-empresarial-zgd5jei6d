import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  Volume2,
  VolumeX,
  Play,
  Pause,
  Square,
  RotateCcw,
  Sparkles,
  Layers,
  Calendar,
  AlertCircle,
  Gauge,
  Sliders,
  CheckCircle2,
  Radio,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  DELIVERY_CONCLUSIONS,
  DeliveryConclusionItem,
  LAST_DELIVERY_UPDATE,
  CURRENT_BUILD_VERSION,
} from '@/data/deliveryConclusions'

type PlaybackMode = 'idle' | 'playing_all' | 'playing_single' | 'paused'

export default function ConclusoesAudioPage() {
  const [playbackMode, setPlaybackMode] = useState<PlaybackMode>('idle')
  const [activeItemId, setActiveItemId] = useState<string | null>(null)
  const [speechRate, setSpeechRate] = useState<number>(1.0)
  const [hasSpeechSupport, setHasSpeechSupport] = useState<boolean>(true)
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([])
  const [selectedVoiceUri, setSelectedVoiceUri] = useState<string>('')
  const [searchFilter, setSearchFilter] = useState<string>('')

  // Refs para controle do ciclo de reprodução sequencial
  const queueIndexRef = useRef<number>(0)
  const queueItemsRef = useRef<DeliveryConclusionItem[]>([])
  const isPlayingRef = useRef<boolean>(false)
  const isPausedRef = useRef<boolean>(false)
  const keepAliveIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const activeItemIdRef = useRef<string | null>(null)
  const speechRateRef = useRef<number>(1.0)

  // Sincronizar ref de velocidade
  useEffect(() => {
    speechRateRef.current = speechRate
  }, [speechRate])

  // Iniciar e limpar o keepAlive do Chrome (evita que o SpeechSynthesis pare após 15s)
  const startKeepAlive = useCallback(() => {
    if (keepAliveIntervalRef.current) {
      clearInterval(keepAliveIntervalRef.current)
    }
    keepAliveIntervalRef.current = setInterval(() => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
          window.speechSynthesis.pause()
          window.speechSynthesis.resume()
        }
      }
    }, 10000)
  }, [])

  const stopKeepAlive = useCallback(() => {
    if (keepAliveIntervalRef.current) {
      clearInterval(keepAliveIntervalRef.current)
      keepAliveIntervalRef.current = null
    }
  }, [])

  // Parar fala
  const stopSpeech = useCallback(() => {
    stopKeepAlive()
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    isPlayingRef.current = false
    isPausedRef.current = false
    queueIndexRef.current = 0
    queueItemsRef.current = []
    activeItemIdRef.current = null
    setActiveItemId(null)
    setPlaybackMode('idle')
  }, [stopKeepAlive])

  // Carregar vozes disponíveis
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setHasSpeechSupport(false)
      return
    }

    setHasSpeechSupport(true)

    const updateVoices = () => {
      const voices = window.speechSynthesis.getVoices()
      if (voices.length > 0) {
        setAvailableVoices(voices)
        // Preferir voz em português (pt-BR ou pt-PT)
        const ptBr = voices.find(
          (v) => v.lang.toLowerCase() === 'pt-br' || v.lang.toLowerCase().startsWith('pt'),
        )
        if (ptBr && !selectedVoiceUri) {
          setSelectedVoiceUri(ptBr.voiceURI)
        }
      }
    }

    updateVoices()
    window.speechSynthesis.onvoiceschanged = updateVoices

    return () => {
      stopSpeech()
    }
  }, [selectedVoiceUri, stopSpeech])

  // Obter voz selecionada
  const getSelectedVoice = useCallback((): SpeechSynthesisVoice | null => {
    if (!availableVoices.length) return null
    if (selectedVoiceUri) {
      const found = availableVoices.find((v) => v.voiceURI === selectedVoiceUri)
      if (found) return found
    }
    const pt = availableVoices.find(
      (v) => v.lang.toLowerCase() === 'pt-br' || v.lang.toLowerCase().startsWith('pt'),
    )
    return pt || availableVoices[0] || null
  }, [availableVoices, selectedVoiceUri])

  // Formatar o texto a ser lido em voz alta
  const formatSpokenText = (item: DeliveryConclusionItem): string => {
    // Ex: "Versão v0.0.88. Desmembramento. Corrigida a regra..."
    return `Versão ${item.version}. ${item.title}. ${item.conclusion}`
  }

  // Tocar um item específico
  const playUtterance = useCallback(
    (item: DeliveryConclusionItem, onEndCallback: () => void) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return

      window.speechSynthesis.cancel()

      const text = formatSpokenText(item)
      const utterance = new SpeechSynthesisUtterance(text)

      utterance.lang = 'pt-BR'
      utterance.rate = speechRateRef.current
      utterance.pitch = 1.0

      const voice = getSelectedVoice()
      if (voice) {
        utterance.voice = voice
      }

      utterance.onstart = () => {
        activeItemIdRef.current = item.id
        setActiveItemId(item.id)
      }

      utterance.onend = () => {
        onEndCallback()
      }

      utterance.onerror = (e) => {
        // Se cancelado intencionalmente, ignorar erro
        if (e.error === 'interrupted' || e.error === 'canceled') {
          return
        }
        console.warn('[SpeechSynthesis] Erro ao reproduzir:', e)
        onEndCallback()
      }

      startKeepAlive()
      window.speechSynthesis.speak(utterance)
    },
    [getSelectedVoice, startKeepAlive],
  )

  // Avançar fila sequencial de "Ouvir todas"
  const playNextInQueue = useCallback(() => {
    if (!isPlayingRef.current) return

    const queue = queueItemsRef.current
    const currentIndex = queueIndexRef.current

    if (currentIndex >= queue.length) {
      // Fim da fila
      stopSpeech()
      return
    }

    const currentItem = queue[currentIndex]
    queueIndexRef.current = currentIndex + 1

    playUtterance(currentItem, () => {
      if (isPlayingRef.current && !isPausedRef.current) {
        // Pequena pausa natural de 400ms entre as versões
        setTimeout(() => {
          if (isPlayingRef.current && !isPausedRef.current) {
            playNextInQueue()
          }
        }, 400)
      }
    })
  }, [playUtterance, stopSpeech])

  // Iniciar "Ouvir todas as conclusões"
  const handlePlayAll = () => {
    if (!hasSpeechSupport) return

    stopSpeech()

    isPlayingRef.current = true
    isPausedRef.current = false
    queueItemsRef.current = [...DELIVERY_CONCLUSIONS]
    queueIndexRef.current = 0
    setPlaybackMode('playing_all')

    playNextInQueue()
  }

  // Ouvir apenas uma conclusão individual
  const handlePlaySingle = (item: DeliveryConclusionItem) => {
    if (!hasSpeechSupport) return

    // Se já estiver tocando esta mesma conclusão, alternar para pausar/parar
    if (activeItemId === item.id && playbackMode === 'playing_single') {
      stopSpeech()
      return
    }

    stopSpeech()

    isPlayingRef.current = true
    isPausedRef.current = false
    queueItemsRef.current = [item]
    queueIndexRef.current = 0
    setPlaybackMode('playing_single')

    playUtterance(item, () => {
      stopSpeech()
    })
  }

  // Pausar ou Retomar
  const handleTogglePause = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return

    if (playbackMode === 'paused') {
      // Retomar
      window.speechSynthesis.resume()
      isPausedRef.current = false
      startKeepAlive()
      if (queueItemsRef.current.length > 1) {
        setPlaybackMode('playing_all')
      } else {
        setPlaybackMode('playing_single')
      }
    } else if (playbackMode === 'playing_all' || playbackMode === 'playing_single') {
      // Pausar
      window.speechSynthesis.pause()
      isPausedRef.current = true
      stopKeepAlive()
      setPlaybackMode('paused')
    }
  }

  // Itens filtrados para busca opcional
  const filteredItems = DELIVERY_CONCLUSIONS.filter((item) => {
    if (!searchFilter.trim()) return true
    const term = searchFilter.toLowerCase()
    return (
      item.title.toLowerCase().includes(term) ||
      item.version.toLowerCase().includes(term) ||
      item.conclusion.toLowerCase().includes(term) ||
      (item.category && item.category.toLowerCase().includes(term))
    )
  })

  const isBusy = playbackMode !== 'idle'
  const isPlayingActive = playbackMode === 'playing_all' || playbackMode === 'playing_single'

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-16">
      {/* CABEÇALHO */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-teal-500/10 text-teal-600 border border-teal-500/20">
              <Volume2 className="h-6 w-6" />
            </span>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                Conclusões &amp; Áudio
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Resumos finais das entregas e melhorias executadas, com leitura em voz alta no app.
              </p>
            </div>
          </div>
        </div>

        {/* METADADOS DO BUILD */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge
            variant="outline"
            className="border-slate-300 bg-white text-slate-700 px-2.5 py-1 flex items-center gap-1.5 shadow-2xs font-mono"
          >
            <Layers className="h-3.5 w-3.5 text-teal-600" />
            <span>Versão: {CURRENT_BUILD_VERSION}</span>
          </Badge>
          <Badge
            variant="outline"
            className="border-slate-300 bg-white text-slate-700 px-2.5 py-1 flex items-center gap-1.5 shadow-2xs"
          >
            <Calendar className="h-3.5 w-3.5 text-amber-500" />
            <span>Atualizado em: {LAST_DELIVERY_UPDATE}</span>
          </Badge>
        </div>
      </div>

      {/* AVISO SE SPEECHSYNTHESIS NÃO ESTIVER DISPONÍVEL */}
      {!hasSpeechSupport && (
        <Alert variant="destructive" className="border-rose-300 bg-rose-50 text-rose-900">
          <AlertCircle className="h-4 w-4 text-rose-600" />
          <AlertTitle className="font-semibold text-rose-900">
            Recurso de voz indisponível
          </AlertTitle>
          <AlertDescription className="text-xs text-rose-700">
            Seu navegador não suporta leitura em voz alta (Web Speech API). Recomendamos utilizar o
            Google Chrome, Microsoft Edge, Safari ou Firefox atualizados.
          </AlertDescription>
        </Alert>
      )}

      {/* PAINEL DE CONTROLE DE ÁUDIO PRINCIPAL */}
      <Card className="border-teal-100 bg-gradient-to-br from-white via-teal-50/20 to-amber-50/20 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-base sm:text-lg flex items-center gap-2 text-slate-900">
                <Sparkles className="h-5 w-5 text-teal-600" />
                Player de Voz do Sistema
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Ouça todas as conclusões em sequência ou selecione uma versão específica nos cartões
                abaixo.
              </CardDescription>
            </div>

            {/* STATUS ATUAL DA VOZ */}
            {isBusy && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-teal-100/80 border border-teal-300/60 text-teal-900 text-xs animate-pulse">
                <Radio className="h-3.5 w-3.5 text-teal-600 animate-spin" />
                <span className="font-medium">
                  {playbackMode === 'paused'
                    ? 'Pausado'
                    : playbackMode === 'playing_all'
                      ? 'Ouvindo todas em sequência...'
                      : 'Ouvindo versão selecionada...'}
                </span>
              </div>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4 pt-1">
          {/* BOTÕES DE CONTROLE PRINCIPAIS */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* BOTÃO PRINCIPAL: OUVIR TODAS */}
            <Button
              type="button"
              size="lg"
              disabled={!hasSpeechSupport}
              onClick={handlePlayAll}
              className={`h-11 px-5 font-semibold text-sm shadow-sm transition-all ${
                playbackMode === 'playing_all'
                  ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 ring-2 ring-amber-300'
                  : 'bg-teal-600 hover:bg-teal-700 text-white'
              }`}
            >
              <Volume2 className="h-4.5 w-4.5 mr-2" />
              <span>Ouvir todas as conclusões</span>
            </Button>

            {/* PAUSAR / RETOMAR */}
            {isBusy && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={handleTogglePause}
                className="h-11 px-4 text-xs sm:text-sm font-medium border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
              >
                {playbackMode === 'paused' ? (
                  <>
                    <Play className="h-4 w-4 mr-1.5 text-teal-600 fill-teal-600" />
                    <span>Retomar</span>
                  </>
                ) : (
                  <>
                    <Pause className="h-4 w-4 mr-1.5 text-amber-600 fill-amber-600" />
                    <span>Pausar</span>
                  </>
                )}
              </Button>
            )}

            {/* PARAR */}
            {isBusy && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={stopSpeech}
                className="h-11 px-4 text-xs sm:text-sm font-medium border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
              >
                <Square className="h-3.5 w-3.5 mr-1.5 fill-rose-600" />
                <span>Parar áudio</span>
              </Button>
            )}

            {/* SELETOR DE VELOCIDADE */}
            <div className="flex items-center gap-1.5 ml-auto bg-white p-1 rounded-lg border border-slate-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-500 px-2 flex items-center gap-1">
                <Gauge className="h-3.5 w-3.5 text-slate-400" />
                Velocidade:
              </span>
              {[0.75, 1.0, 1.25, 1.5].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setSpeechRate(rate)}
                  className={`px-2 py-1 text-xs font-mono font-medium rounded-md transition-colors ${
                    speechRate === rate
                      ? 'bg-teal-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                  title={`Velocidade ${rate}x`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>

          {/* VOZES DETECTADAS (opcional/informativo) */}
          {availableVoices.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/60 text-xs text-slate-500">
              <span className="flex items-center gap-1">
                <Sliders className="h-3.5 w-3.5 text-slate-400" />
                Voz pt-BR:
              </span>
              <select
                value={selectedVoiceUri}
                onChange={(e) => setSelectedVoiceUri(e.target.value)}
                className="text-xs bg-white border border-slate-200 rounded-md px-2 py-1 text-slate-700 max-w-xs truncate"
              >
                {availableVoices
                  .filter(
                    (v) =>
                      v.lang.toLowerCase().startsWith('pt') ||
                      v.name.toLowerCase().includes('portuguese') ||
                      v.name.toLowerCase().includes('brasil'),
                  )
                  .map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
              </select>
              <span className="text-[11px] text-slate-400">
                {DELIVERY_CONCLUSIONS.length} entregas documentadas
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* BARRA DE FILTRO RÁPIDO */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="text-xs text-slate-600 font-medium">
          Exibindo {filteredItems.length} de {DELIVERY_CONCLUSIONS.length} conclusões de entregas
        </div>
        <div className="relative w-full sm:w-72">
          <input
            type="text"
            placeholder="Filtrar por versão, assunto ou termo..."
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            className="w-full text-xs h-9 px-3 rounded-lg border border-slate-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-teal-500 shadow-2xs"
          />
          {searchFilter && (
            <button
              type="button"
              onClick={() => setSearchFilter('')}
              className="absolute right-2.5 top-2 text-xs text-slate-400 hover:text-slate-600"
            >
              &times;
            </button>
          )}
        </div>
      </div>

      {/* LISTA DE CARTÕES — APENAS CONCLUSÕES FINAIS */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredItems.map((item) => {
          const isActive = activeItemId === item.id
          const isItemPlaying = isActive && isPlayingActive
          const isItemPaused = isActive && playbackMode === 'paused'

          return (
            <Card
              key={item.id}
              className={`transition-all duration-200 border relative overflow-hidden ${
                isActive
                  ? 'border-teal-500 bg-teal-50/40 shadow-md ring-2 ring-teal-400/40'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-xs'
              }`}
            >
              {/* Barra de destaque lateral para o cartão ativo */}
              {isActive && (
                <div
                  className={`absolute left-0 top-0 bottom-0 w-1.5 ${
                    isItemPaused ? 'bg-amber-500' : 'bg-teal-500 animate-pulse'
                  }`}
                />
              )}

              <CardHeader className="pb-2.5 pt-4 pl-5 pr-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge
                        variant="secondary"
                        className={`font-mono text-xs px-2 py-0.5 font-bold ${
                          isActive
                            ? 'bg-teal-600 text-white'
                            : 'bg-slate-900 text-teal-300 border border-teal-500/30'
                        }`}
                      >
                        {item.version}
                      </Badge>
                      {item.category && (
                        <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                          {item.category}
                        </span>
                      )}
                    </div>
                    <CardTitle className="text-base font-bold text-slate-900">
                      {item.title}
                    </CardTitle>
                  </div>

                  {/* BOTÃO DE PLAY INDIVIDUAL POR CARTÃO */}
                  <Button
                    type="button"
                    size="sm"
                    variant={isActive ? 'default' : 'outline'}
                    disabled={!hasSpeechSupport}
                    onClick={() => handlePlaySingle(item)}
                    className={`h-9 w-9 p-0 rounded-full shrink-0 transition-transform active:scale-95 ${
                      isItemPlaying
                        ? 'bg-teal-600 text-white hover:bg-teal-700 ring-2 ring-teal-300 animate-pulse'
                        : isItemPaused
                          ? 'bg-amber-500 text-slate-950 hover:bg-amber-600'
                          : 'border-slate-200 hover:bg-teal-50 hover:text-teal-700 hover:border-teal-300 text-slate-600'
                    }`}
                    title={
                      isItemPlaying
                        ? 'Parar leitura desta conclusão'
                        : `Ouvir conclusão da ${item.version}`
                    }
                  >
                    {isItemPlaying ? (
                      <Volume2 className="h-4 w-4" />
                    ) : isItemPaused ? (
                      <Pause className="h-4 w-4 fill-current" />
                    ) : (
                      <Play className="h-4 w-4 ml-0.5 fill-current" />
                    )}
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="pl-5 pr-4 pb-4">
                {/* TEXTO DA CONCLUSÃO: 1 a 3 frases em linguagem de produto */}
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed font-normal">
                  {item.conclusion}
                </p>

                {/* RODAPÉ DO CARD */}
                <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-100 text-[11px] text-slate-400">
                  <span className="flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    <span>Conclusão final entregue</span>
                  </span>
                  {isActive && (
                    <span className="font-semibold text-teal-600 flex items-center gap-1">
                      <Volume2 className="h-3 w-3 animate-pulse" />
                      {isItemPaused ? 'Pausado' : 'Reproduzindo agora'}
                    </span>
                  )}
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {filteredItems.length === 0 && (
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-500 text-sm">
          Nenhuma conclusão encontrada com o termo "{searchFilter}".
          <div className="mt-2">
            <Button variant="ghost" size="sm" onClick={() => setSearchFilter('')}>
              <RotateCcw className="h-3.5 w-3.5 mr-1" />
              Limpar filtro
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
