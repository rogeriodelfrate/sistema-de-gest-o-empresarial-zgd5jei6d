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
  RefreshCw,
  CloudDownload,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  DELIVERY_CONCLUSIONS,
  DeliveryConclusionItem,
  LAST_DELIVERY_UPDATE,
} from '@/data/deliveryConclusions'
import {
  BUILD_INFO,
  APP_VERSION,
  forceAppUpdate,
  activateNewServiceWorker,
  fetchRemoteVersion,
} from '@/lib/pwa-register'

type PlaybackMode = 'idle' | 'playing_all' | 'playing_single' | 'paused'

export default function ConclusoesAudioPage() {
  const [playbackMode, setPlaybackMode] = useState<PlaybackMode>('idle')
  const [activeItemId, setActiveItemId] = useState<string | null>(null)
  const [speechRate, setSpeechRate] = useState<number>(1.0)
  const [hasSpeechSupport, setHasSpeechSupport] = useState<boolean>(true)
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([])
  const [selectedVoiceUri, setSelectedVoiceUri] = useState<string>('')
  const [searchFilter, setSearchFilter] = useState<string>('')

  // Estado dos dados dinâmicos do servidor com fallback para o bundle embutido
  const [itemsList, setItemsList] = useState<DeliveryConclusionItem[]>(DELIVERY_CONCLUSIONS)
  const [displayVersion, setDisplayVersion] = useState<string>(
    `v${APP_VERSION || BUILD_INFO.version}`,
  )
  const [displayLastUpdate, setDisplayLastUpdate] = useState<string>(LAST_DELIVERY_UPDATE)
  const [remoteVersionFound, setRemoteVersionFound] = useState<string | null>(null)
  const [isFetchingRemote, setIsFetchingRemote] = useState<boolean>(false)
  const [isForcingUpdate, setIsForcingUpdate] = useState<boolean>(false)
  const [dataSource, setDataSource] = useState<'server' | 'fallback'>('fallback')
  const [audioErrorNotice, setAudioErrorNotice] = useState<string | null>(null)

  // Interface interna para um chunk na fila de reprodução
  interface QueuedChunk {
    itemId: string
    text: string
    isLastOfItem: boolean
  }

  // Refs para controle do ciclo de reprodução sequencial com chunking
  const queueChunksRef = useRef<QueuedChunk[]>([])
  const chunkIndexRef = useRef<number>(0)
  const currentChunkIndexRef = useRef<number>(0)
  const isPlayingRef = useRef<boolean>(false)
  const isPausedRef = useRef<boolean>(false)
  const watchdogIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const watchdogStallCountRef = useRef<number>(0)
  const activeItemIdRef = useRef<string | null>(null)
  const speechRateRef = useRef<number>(1.0)
  const playSessionIdRef = useRef<number>(0)
  const retryCountForCurrentChunkRef = useRef<number>(0)

  // Sincronizar ref de velocidade
  useEffect(() => {
    speechRateRef.current = speechRate
  }, [speechRate])

  // Parar watchdog
  const stopWatchdog = useCallback(() => {
    if (watchdogIntervalRef.current) {
      clearInterval(watchdogIntervalRef.current)
      watchdogIntervalRef.current = null
    }
    watchdogStallCountRef.current = 0
  }, [])

  // Parar fala completamente
  const stopSpeech = useCallback(() => {
    playSessionIdRef.current += 1
    stopWatchdog()
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    isPlayingRef.current = false
    isPausedRef.current = false
    queueChunksRef.current = []
    chunkIndexRef.current = 0
    currentChunkIndexRef.current = 0
    retryCountForCurrentChunkRef.current = 0
    activeItemIdRef.current = null
    setActiveItemId(null)
    setPlaybackMode('idle')
  }, [stopWatchdog])

  // Carregar dados de conclusões do servidor a cada abertura da tela (busca com cache-busting rigoroso)
  // e verificar paralelamente a versão real remota do aplicativo
  const fetchRemoteConclusions = useCallback(async () => {
    setIsFetchingRemote(true)
    try {
      // Notificar service worker para saltar espera e purgar cache antigo nesta rota
      activateNewServiceWorker().catch(() => {})

      // Consulta de versão remota oficial em paralelo
      fetchRemoteVersion()
        .then((remote) => {
          if (remote?.version) {
            const clean = remote.version.startsWith('v') ? remote.version : `v${remote.version}`
            setRemoteVersionFound(clean)
          }
        })
        .catch(() => {})

      // 1. Tenta buscar endpoint /delivery-conclusions.json com cache-busting estrito ?t=Date.now()
      const url = `/delivery-conclusions.json?t=${Date.now()}`
      const resp = await fetch(url, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      })

      if (resp.ok) {
        const data = await resp.json()
        if (data && Array.isArray(data.items) && data.items.length > 0) {
          setItemsList(data.items)
          if (data.version) setDisplayVersion(data.version)
          if (data.lastUpdate) setDisplayLastUpdate(data.lastUpdate)
          setDataSource('server')
          return
        }
      }
      setItemsList(DELIVERY_CONCLUSIONS)
      setDisplayVersion(`v${APP_VERSION || BUILD_INFO.version}`)
      setDisplayLastUpdate(LAST_DELIVERY_UPDATE)
      setDataSource('fallback')
    } catch {
      setItemsList(DELIVERY_CONCLUSIONS)
      setDisplayVersion(`v${APP_VERSION || BUILD_INFO.version}`)
      setDisplayLastUpdate(LAST_DELIVERY_UPDATE)
      setDataSource('fallback')
    } finally {
      setIsFetchingRemote(false)
    }
  }, [])

  useEffect(() => {
    fetchRemoteConclusions()
  }, [fetchRemoteConclusions])

  // Função para forçar atualização do app diretamente desta tela
  const handleForceRefreshApp = async () => {
    if (isForcingUpdate) return
    setIsForcingUpdate(true)
    try {
      await forceAppUpdate()
    } catch (e) {
      console.warn('[Conclusões] Erro no forceAppUpdate:', e)
      window.location.reload()
    } finally {
      setTimeout(() => {
        setIsForcingUpdate(false)
      }, 4000)
    }
  }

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
        // Preferir voz em português nativa do aparelho (pt-BR ou pt)
        const ptBr = voices.find((v) => {
          const l = v.lang.toLowerCase()
          return l === 'pt-br' || l === 'pt_br' || l.startsWith('pt')
        })
        if (ptBr && !selectedVoiceUri) {
          setSelectedVoiceUri(ptBr.voiceURI)
        }
      }
    }

    updateVoices()
    window.speechSynthesis.onvoiceschanged = updateVoices

    // Safari iOS e Chrome Android às vezes demoram para carregar vozes;
    // disparamos tentativas adicionais nos primeiros segundos
    const timer1 = setTimeout(updateVoices, 300)
    const timer2 = setTimeout(updateVoices, 1000)

    return () => {
      clearTimeout(timer1)
      clearTimeout(timer2)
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
    // Prioridade estrita para voz pt-BR no celular
    const ptBr = availableVoices.find((v) => {
      const l = v.lang.toLowerCase()
      return l === 'pt-br' || l === 'pt_br'
    })
    if (ptBr) return ptBr

    const ptGeneric = availableVoices.find((v) => v.lang.toLowerCase().startsWith('pt'))
    return ptGeneric || availableVoices[0] || null
  }, [availableVoices, selectedVoiceUri])

  /**
   * Divide uma string em pedaços curtos (alvo de ~90-100 caracteres no máximo),
   * respeitando limites de frases ([.!?…]), pontuações secundárias (, ; : —) e
   * palavras, nunca cortando no meio de uma palavra.
   * Chunks curtos garantem que cada utterance fique bem abaixo da janela do bug
   * do Chrome (~10-15s), evitando que o navegador congele ou silencie a fala.
   */
  const splitTextIntoChunks = useCallback((text: string, maxChunkLength = 95): string[] => {
    const cleanText = text.replace(/\s+/g, ' ').trim()
    if (!cleanText) return []
    if (cleanText.length <= maxChunkLength) return [cleanText]

    // 1. Dividir em sentenças completas preservando pontuação final
    const rawSentences = cleanText.match(/[^.!?…]+[.!?…]*(?:\s+|$)/g) || [cleanText]
    const chunks: string[] = []
    let currentBuffer = ''

    const pushBuffer = () => {
      if (currentBuffer.trim().length > 0) {
        chunks.push(currentBuffer.trim())
        currentBuffer = ''
      }
    }

    const appendOrPush = (piece: string) => {
      const trimmed = piece.trim()
      if (!trimmed) return
      if (currentBuffer.length === 0) {
        currentBuffer = trimmed
      } else if (`${currentBuffer} ${trimmed}`.length <= maxChunkLength) {
        currentBuffer = `${currentBuffer} ${trimmed}`
      } else {
        pushBuffer()
        currentBuffer = trimmed
      }
    }

    for (const rawSentence of rawSentences) {
      const sentence = rawSentence.trim()
      if (!sentence) continue

      if (sentence.length <= maxChunkLength) {
        appendOrPush(sentence)
      } else {
        // Sentença longa: dividir por pontuações intermediárias (, ; : —)
        const subParts = sentence.match(/[^,;:—]+[,;:—]*(?:\s+|$)/g) || [sentence]
        for (const rawPart of subParts) {
          const part = rawPart.trim()
          if (!part) continue

          if (part.length <= maxChunkLength) {
            appendOrPush(part)
          } else {
            // Trecho ainda longo: dividir por palavras
            const words = part.split(' ')
            for (const rawWord of words) {
              const word = rawWord.trim()
              if (!word) continue
              appendOrPush(word)
            }
          }
        }
      }
    }

    pushBuffer()
    return chunks.filter((c) => c.length > 0)
  }, [])

  /**
   * Converte itens de conclusão em fila linear de chunks anotados com o id do item.
   */
  const buildChunksQueue = useCallback(
    (items: DeliveryConclusionItem[]): QueuedChunk[] => {
      const result: QueuedChunk[] = []

      for (const item of items) {
        const fullItemText = `Versão ${item.version}. ${item.title}. ${item.conclusion}`
        const textChunks = splitTextIntoChunks(fullItemText, 95)

        textChunks.forEach((chunkText, idx) => {
          result.push({
            itemId: item.id,
            text: chunkText,
            isLastOfItem: idx === textChunks.length - 1,
          })
        })
      }

      return result
    },
    [splitTextIntoChunks],
  )

  // Vigia (watchdog) não intrusivo para monitorar a reprodução do SpeechSynthesis
  // NUNCA chama pause()/resume() em ciclo quando tudo está correndo normalmente!
  const startWatchdog = useCallback(() => {
    if (watchdogIntervalRef.current) {
      clearInterval(watchdogIntervalRef.current)
    }
    watchdogStallCountRef.current = 0

    watchdogIntervalRef.current = setInterval(() => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return

      // Se a sessão parou ou foi pausada pelo usuário, não faz nada
      if (!isPlayingRef.current || isPausedRef.current) {
        watchdogStallCountRef.current = 0
        return
      }

      const synth = window.speechSynthesis

      // 1. Se estiver pausado pelo navegador/sistema SEM que o usuário tenha clicado em Pausar:
      // despausar pontualmente (uma única chamada resume())
      if (synth.paused && !isPausedRef.current) {
        console.warn(
          '[Watchdog] Síntese pausada pelo sistema sem solicitação do usuário. Retomando...',
        )
        synth.resume()
        watchdogStallCountRef.current = 0
        return
      }

      // 2. Se a fila espera fala ativa ("playing"), mas nem speaking nem pending estão ativos:
      // Pode ser que o Chrome tenha dropado a utterance ou travado a fila silenciosamente
      if (!synth.speaking && !synth.pending) {
        watchdogStallCountRef.current += 1
        console.warn(
          `[Watchdog] Silêncio inesperado detectado (${watchdogStallCountRef.current}/2 verificações).`,
        )

        // Se persistir por duas verificações seguidas (~6-8s de silêncio travado)
        if (watchdogStallCountRef.current >= 2) {
          console.warn(
            '[Watchdog] Fila de fala aparentemente congelada. Cancelando e reiniciando chunk atual com segurança...',
          )
          watchdogStallCountRef.current = 0

          try {
            synth.cancel()
          } catch {
            // ignorar
          }

          // Reiniciar a leitura do chunk atual após pequena pausa
          setTimeout(() => {
            if (isPlayingRef.current && !isPausedRef.current) {
              playCurrentChunk()
            }
          }, 150)
        }
      } else {
        // Fala está ativa ou utterance pendente na fila do navegador normalmente
        watchdogStallCountRef.current = 0
      }
    }, 3500)
  }, []) // playCurrentChunk é chamado dinamicamente

  // Reproduz o chunk apontado por chunkIndexRef.current
  const playCurrentChunk = useCallback(() => {
    if (!isPlayingRef.current || isPausedRef.current) return
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return

    const queue = queueChunksRef.current
    const index = chunkIndexRef.current

    if (index >= queue.length) {
      // Fim da reprodução completa
      stopSpeech()
      return
    }

    const chunk = queue[index]
    currentChunkIndexRef.current = index

    // Atualizar UI com o item ativo
    if (activeItemIdRef.current !== chunk.itemId) {
      activeItemIdRef.current = chunk.itemId
      setActiveItemId(chunk.itemId)
    }

    const sessionId = playSessionIdRef.current
    const utterance = new SpeechSynthesisUtterance(chunk.text)

    utterance.lang = 'pt-BR'
    utterance.rate = Math.max(0.7, Math.min(1.5, speechRateRef.current))
    utterance.pitch = 1.0

    const voice = getSelectedVoice()
    if (voice) {
      utterance.voice = voice
      // Em alguns celulares iOS/Android, utterance.lang deve espelhar exatamente a voz
      if (voice.lang) {
        utterance.lang = voice.lang
      }
    }

    let chunkEnded = false

    const handleChunkFinish = () => {
      if (chunkEnded) return
      chunkEnded = true

      // Resetar contador de retry ao finalizar com sucesso
      retryCountForCurrentChunkRef.current = 0

      // Se a sessão de play mudou (cancel/stop), ignorar
      if (sessionId !== playSessionIdRef.current) return
      if (!isPlayingRef.current) return

      // Avançar para o próximo chunk
      chunkIndexRef.current = index + 1

      if (isPausedRef.current) {
        return
      }

      // Se foi o último chunk desta conclusão, fazer uma pausa curta de 350ms antes da próxima
      const delay = chunk.isLastOfItem ? 350 : 60
      setTimeout(() => {
        if (
          sessionId === playSessionIdRef.current &&
          isPlayingRef.current &&
          !isPausedRef.current
        ) {
          playCurrentChunk()
        }
      }, delay)
    }

    utterance.onend = () => {
      handleChunkFinish()
    }

    utterance.onerror = (e) => {
      // Ignorar cancelamentos e interrupções intencionais
      if (e.error === 'interrupted' || e.error === 'canceled') {
        return
      }

      console.warn(
        `[SpeechSynthesis] Erro no chunk ${index + 1}/${queue.length} (${e.error}):`,
        chunk.text,
      )

      // Se o erro for synthesis-failed, audio-busy ou outro erro recuperável,
      // tentar reexecutar o chunk atual UMA vez antes de avançar
      if (retryCountForCurrentChunkRef.current === 0) {
        retryCountForCurrentChunkRef.current = 1
        console.warn('[SpeechSynthesis] Tentando reexecutar chunk atual uma vez...')
        setTimeout(() => {
          if (
            sessionId === playSessionIdRef.current &&
            isPlayingRef.current &&
            !isPausedRef.current
          ) {
            playCurrentChunk()
          }
        }, 200)
        return
      }

      // Se já tentou o retry uma vez, avançar normalmente
      retryCountForCurrentChunkRef.current = 0
      handleChunkFinish()
    }

    // Iniciar vigia se ainda não estiver ativo
    startWatchdog()

    // No celular, certificar-se de despausar antes de falar
    try {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume()
      }
      window.speechSynthesis.speak(utterance)
      setAudioErrorNotice(null)
    } catch (err: any) {
      console.warn('[SpeechSynthesis] Falha ao disparar speak():', err)
      setAudioErrorNotice(
        'O navegador móvel restringiu a reprodução de áudio. O texto completo permanece visível abaixo.',
      )
      handleChunkFinish()
    }
  }, [getSelectedVoice, startWatchdog, stopSpeech])

  // Iniciar "Ouvir todas as conclusões" com chunking
  // Disparado diretamente no evento de clique/toque (user gesture) para destravar o sintetizador no mobile
  const handlePlayAll = () => {
    if (!hasSpeechSupport) return
    setAudioErrorNotice(null)

    stopSpeech()

    // Warm-up de segurança para desbloquear Web Audio / Speech no iOS e Android
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel()
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume()
        }
      } catch {
        // ignore
      }
    }

    const chunks = buildChunksQueue(itemsList)
    if (!chunks.length) return

    playSessionIdRef.current += 1
    isPlayingRef.current = true
    isPausedRef.current = false
    retryCountForCurrentChunkRef.current = 0
    queueChunksRef.current = chunks
    chunkIndexRef.current = 0
    currentChunkIndexRef.current = 0
    watchdogStallCountRef.current = 0
    setPlaybackMode('playing_all')

    playCurrentChunk()
  }

  // Ouvir apenas uma conclusão individual com chunking
  const handlePlaySingle = (item: DeliveryConclusionItem) => {
    if (!hasSpeechSupport) return
    setAudioErrorNotice(null)

    // Se já estiver tocando esta mesma conclusão no modo single, parar
    if (activeItemId === item.id && playbackMode === 'playing_single') {
      stopSpeech()
      return
    }

    stopSpeech()

    // Warm-up de segurança para desbloquear Web Audio / Speech no iOS e Android
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel()
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume()
        }
      } catch {
        // ignore
      }
    }

    const chunks = buildChunksQueue([item])
    if (!chunks.length) return

    playSessionIdRef.current += 1
    isPlayingRef.current = true
    isPausedRef.current = false
    retryCountForCurrentChunkRef.current = 0
    queueChunksRef.current = chunks
    chunkIndexRef.current = 0
    currentChunkIndexRef.current = 0
    watchdogStallCountRef.current = 0
    setPlaybackMode('playing_single')

    playCurrentChunk()
  }

  // Pausar ou Retomar robusto (cobre pausa nativa ou entre-chunks)
  const handleTogglePause = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return

    if (playbackMode === 'paused') {
      // Retomar reprodução
      isPausedRef.current = false
      startWatchdog()

      const isMultiItem = queueChunksRef.current.some(
        (c) => c.itemId !== queueChunksRef.current[0]?.itemId,
      )
      setPlaybackMode(isMultiItem ? 'playing_all' : 'playing_single')

      if (window.speechSynthesis.paused) {
        // Pausa nativa dentro do chunk atual
        window.speechSynthesis.resume()
      } else if (!window.speechSynthesis.speaking) {
        // Pausou entre chunks ou o navegador dropou a fala: reproduzir a partir do chunk atual
        playCurrentChunk()
      }
    } else if (playbackMode === 'playing_all' || playbackMode === 'playing_single') {
      // Pausar
      isPausedRef.current = true
      stopWatchdog()
      setPlaybackMode('paused')
      window.speechSynthesis.pause()
    }
  }

  // Troca de velocidade com reinício elegante da conclusão atual
  const handleSpeedChange = (newRate: number) => {
    setSpeechRate(newRate)
    speechRateRef.current = newRate

    // Se estiver reproduzindo ativamente ou pausado, reiniciar a conclusão atual com a nova velocidade
    if (isPlayingRef.current && queueChunksRef.current.length > 0) {
      const currentActiveId = activeItemIdRef.current
      const currentMode = playbackMode

      // Encontrar o primeiro chunk da conclusão atual na fila
      const currentItemChunkIndex = queueChunksRef.current.findIndex(
        (c) => c.itemId === currentActiveId,
      )

      if (currentItemChunkIndex >= 0) {
        // Cancelar a utterance em andamento sem zerar a fila
        playSessionIdRef.current += 1
        retryCountForCurrentChunkRef.current = 0
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel()
        }
        chunkIndexRef.current = currentItemChunkIndex
        currentChunkIndexRef.current = currentItemChunkIndex

        if (currentMode === 'paused') {
          // Permanece pausado; ao retomar, lerá com a nova taxa do início do item
        } else {
          // Retomar imediatamente com a nova taxa
          playCurrentChunk()
        }
      }
    }
  }

  // Itens filtrados para busca opcional
  const filteredItems = itemsList.filter((item) => {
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

        {/* METADADOS DO BUILD E AÇÕES DE ATUALIZAÇÃO */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge
            variant="outline"
            className="border-slate-300 bg-white text-slate-700 px-2.5 py-1 flex items-center gap-1.5 shadow-2xs font-mono"
            title="Versão do bundle e da compilação em execução"
          >
            <Layers className="h-3.5 w-3.5 text-teal-600" />
            <span>Build atual: v{APP_VERSION || BUILD_INFO.version}</span>
          </Badge>
          {remoteVersionFound && remoteVersionFound !== `v${APP_VERSION}` && (
            <Badge
              variant="outline"
              className="border-amber-400 bg-amber-50 text-amber-900 px-2.5 py-1 flex items-center gap-1 shadow-2xs animate-pulse"
              title="Nova versão detectada no servidor"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-600" />
              <span>Nova build: {remoteVersionFound}</span>
            </Badge>
          )}
          <Badge
            variant="outline"
            className="border-slate-300 bg-white text-slate-700 px-2.5 py-1 flex items-center gap-1.5 shadow-2xs"
          >
            <Calendar className="h-3.5 w-3.5 text-amber-500" />
            <span>Atualizado em: {displayLastUpdate}</span>
          </Badge>

          {/* Indicador de fonte do conteúdo */}
          <Badge
            variant="outline"
            className={`px-2 py-1 flex items-center gap-1 shadow-2xs ${
              dataSource === 'server'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-slate-50 text-slate-600'
            }`}
            title={
              dataSource === 'server'
                ? 'Sincronizado diretamente do servidor'
                : 'Exibindo fallback embutido'
            }
          >
            <CloudDownload className="h-3 w-3" />
            <span>{dataSource === 'server' ? 'Servidor (Online)' : 'Fallback local'}</span>
          </Badge>

          {/* Botão de força bruta de atualização do app/PWA */}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isForcingUpdate}
            onClick={handleForceRefreshApp}
            className="h-7 text-xs border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-900 font-medium flex items-center gap-1.5 shadow-2xs"
            title="Recarrega forçadamente o app limpando todos os caches locais"
          >
            <RefreshCw className={`h-3 w-3 ${isForcingUpdate ? 'animate-spin' : ''}`} />
            <span>{isForcingUpdate ? 'Atualizando app...' : 'Forçar Atualização'}</span>
          </Button>
        </div>
      </div>

      {/* AVISO SE SPEECHSYNTHESIS NÃO ESTIVER DISPONÍVEL (COM FALLBACK VISÍVEL GARANTIDO) */}
      {!hasSpeechSupport && (
        <Alert variant="destructive" className="border-amber-300 bg-amber-50 text-amber-950">
          <AlertCircle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <AlertTitle className="font-bold text-amber-900 text-sm">
              Síntese de voz não suportada neste navegador
            </AlertTitle>
            <AlertDescription className="text-xs text-amber-800 mt-1 leading-relaxed">
              O recurso de fala automática não está disponível neste dispositivo/navegador, mas
              todos os textos completos das conclusões estão{' '}
              <strong>visíveis na íntegra abaixo</strong> para leitura direta no celular sem tela
              vazia.
            </AlertDescription>
          </div>
        </Alert>
      )}

      {/* AVISO DE ERRO DE ÁUDIO CASO O SISTEMA OPERACIONAL BLOQUEIE */}
      {audioErrorNotice && (
        <Alert className="border-amber-300 bg-amber-50 text-amber-900">
          <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
          <AlertDescription className="text-xs text-amber-800">{audioErrorNotice}</AlertDescription>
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
            {/* BOTÃO PRINCIPAL ERGONÔMICO (≥50px: h-[52px], PADRÃO MOBILE DO APP): OUVIR TODAS */}
            <Button
              type="button"
              size="lg"
              disabled={!hasSpeechSupport}
              onClick={handlePlayAll}
              className={`min-h-[52px] h-[52px] px-6 font-bold text-sm sm:text-base rounded-xl shadow-md transition-all active:scale-[0.98] ${
                playbackMode === 'playing_all'
                  ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 ring-4 ring-amber-300/60'
                  : 'bg-teal-600 hover:bg-teal-700 text-white'
              }`}
            >
              <Volume2 className="h-5 w-5 mr-2.5 shrink-0 animate-pulse" />
              <span>
                {playbackMode === 'playing_all'
                  ? 'Reiniciar leitura de todas'
                  : 'Ouvir todas as conclusões'}
              </span>
            </Button>

            {/* PAUSAR / RETOMAR (≥50px: h-[52px]) */}
            {isBusy && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={handleTogglePause}
                className="min-h-[52px] h-[52px] px-5 text-sm font-semibold border-slate-300 bg-white text-slate-800 hover:bg-slate-100 rounded-xl shadow-xs active:scale-[0.98]"
              >
                {playbackMode === 'paused' ? (
                  <>
                    <Play className="h-4.5 w-4.5 mr-2 text-teal-600 fill-teal-600" />
                    <span>Retomar</span>
                  </>
                ) : (
                  <>
                    <Pause className="h-4.5 w-4.5 mr-2 text-amber-600 fill-amber-600" />
                    <span>Pausar</span>
                  </>
                )}
              </Button>
            )}

            {/* PARAR (≥50px: h-[52px]) */}
            {isBusy && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={stopSpeech}
                className="min-h-[52px] h-[52px] px-5 text-sm font-semibold border-rose-300 text-rose-700 hover:bg-rose-50 hover:text-rose-800 rounded-xl shadow-xs active:scale-[0.98]"
              >
                <Square className="h-4 w-4 mr-2 fill-rose-600" />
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
                  onClick={() => handleSpeedChange(rate)}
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

                  {/* BOTÃO DE PLAY INDIVIDUAL POR CARTÃO — ERGONÔMICO MOBILE (≥50px: h-[50px] w-[50px]) */}
                  <Button
                    type="button"
                    size="icon"
                    variant={isActive ? 'default' : 'outline'}
                    disabled={!hasSpeechSupport}
                    onClick={() => handlePlaySingle(item)}
                    className={`min-h-[50px] min-w-[50px] h-[50px] w-[50px] p-0 rounded-full shrink-0 transition-transform active:scale-90 shadow-xs ${
                      isItemPlaying
                        ? 'bg-teal-600 text-white hover:bg-teal-700 ring-4 ring-teal-300 animate-pulse'
                        : isItemPaused
                          ? 'bg-amber-500 text-slate-950 hover:bg-amber-600 ring-2 ring-amber-300'
                          : 'border-slate-300 bg-slate-50 hover:bg-teal-50 hover:text-teal-700 hover:border-teal-400 text-slate-700'
                    }`}
                    title={
                      isItemPlaying
                        ? 'Parar leitura desta conclusão'
                        : `Ouvir conclusão da ${item.version}`
                    }
                  >
                    {isItemPlaying ? (
                      <Volume2 className="h-5 w-5" />
                    ) : isItemPaused ? (
                      <Pause className="h-5 w-5 fill-current" />
                    ) : (
                      <Play className="h-5 w-5 ml-0.5 fill-current" />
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
