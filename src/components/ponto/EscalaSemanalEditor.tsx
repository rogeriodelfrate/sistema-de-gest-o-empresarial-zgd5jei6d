import React from 'react'
import {
  CalendarDays,
  Clock,
  Sparkles,
  Check,
  CheckCircle2,
  XCircle,
  AlertCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { EscalaSemanal, DiaEscalaSemanal } from '@/types/erp'
import {
  DIAS_SEMANA_CHAVES,
  DIAS_SEMANA_NOMES,
  PRESETS_ESCALA_SEMANAL,
  calculateDiaTrabalhadoMinutos,
  calculateEscalaTotalHoras,
  formatMinutesToHHMM,
  buildDefaultEscalaFromLegacy,
} from '@/services/timeClockService'

export interface EscalaSemanalEditorProps {
  value: EscalaSemanal
  onChange: (novaEscala: EscalaSemanal) => void
  readOnly?: boolean
  showCardWrapper?: boolean
}

export function EscalaSemanalEditor({
  value,
  onChange,
  readOnly = false,
  showCardWrapper = true,
}: EscalaSemanalEditorProps) {
  // Garante escala válida
  const escala: EscalaSemanal = value && value.segunda ? value : buildDefaultEscalaFromLegacy()

  const summary = calculateEscalaTotalHoras(escala)

  const handleApplyPreset = (presetEscala: EscalaSemanal) => {
    if (readOnly) return
    // Deep clone para evitar mutações compartilhadas
    const clone: EscalaSemanal = JSON.parse(JSON.stringify(presetEscala))
    onChange(clone)
  }

  const handleDiaChange = (diaChave: keyof EscalaSemanal, patch: Partial<DiaEscalaSemanal>) => {
    if (readOnly) return
    const atual = escala[diaChave] || {
      trabalha: false,
      entrada: '08:00',
      saida: '17:48',
      intervaloMinutos: 60,
    }
    const atualizado: DiaEscalaSemanal = {
      ...atual,
      ...patch,
    }
    onChange({
      ...escala,
      [diaChave]: atualizado,
    })
  }

  // Verifica se a escala atual bate exatamente com algum dos presets conhecidos
  const matchedPresetId = React.useMemo(() => {
    for (const p of PRESETS_ESCALA_SEMANAL) {
      let match = true
      for (const k of DIAS_SEMANA_CHAVES) {
        const vD = escala[k]
        const pD = p.escala[k]
        if (!vD || !pD) {
          match = false
          break
        }
        if (vD.trabalha !== pD.trabalha) {
          match = false
          break
        }
        if (vD.trabalha) {
          if (
            vD.entrada !== pD.entrada ||
            vD.saida !== pD.saida ||
            (vD.intervaloMinutos || 0) !== (pD.intervaloMinutos || 0)
          ) {
            match = false
            break
          }
        }
      }
      if (match) return p.id
    }
    return 'custom'
  }, [escala])

  const content = (
    <div className="space-y-4">
      {/* CABEÇALHO COM RESUMO DA CARGA HORÁRIA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-teal-50/70 dark:bg-teal-950/30 rounded-lg border border-teal-200 dark:border-teal-800">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-teal-600 text-white rounded-md shadow-xs">
            <CalendarDays className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                Escala Semanal de Trabalho
              </span>
              <Badge className="bg-teal-600 text-white text-[10px] font-mono">
                {summary.horasSemanaisFormatada}h semanais
              </Badge>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
              Horários previstos por dia para apuração exata do espelho MTE 671 e banco de horas.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-right">
          <div className="px-3 py-1 bg-white dark:bg-slate-900 rounded border border-teal-200 dark:border-teal-800 text-xs">
            <span className="text-[10px] text-slate-500 uppercase block">Dias Ativos</span>
            <span className="font-bold text-teal-800 dark:text-teal-300 font-mono">
              {summary.diasTrabalhados} dias / semana
            </span>
          </div>
          <div className="px-3 py-1 bg-white dark:bg-slate-900 rounded border border-teal-200 dark:border-teal-800 text-xs">
            <span className="text-[10px] text-slate-500 uppercase block">Total Semanal</span>
            <span
              className={`font-black font-mono ${
                summary.minutosSemanais === 2640 // 44h
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : summary.minutosSemanais === 2400 // 40h
                    ? 'text-teal-600 dark:text-teal-400'
                    : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {summary.horasSemanaisFormatada}
            </span>
          </div>
        </div>
      </div>

      {/* PRESETS DE PREENCHIMENTO RÁPIDO */}
      {!readOnly && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-teal-600" />
              Modelos Rápidos (CLT)
            </span>
            <span className="text-[10px] text-slate-500">
              Clique para preencher os 7 dias automaticamente
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {PRESETS_ESCALA_SEMANAL.map((preset) => {
              const isSelected = matchedPresetId === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyPreset(preset.escala)}
                  className={`text-left p-2.5 rounded-lg border text-xs transition-all relative flex flex-col justify-between ${
                    isSelected
                      ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-950 dark:text-teal-100 ring-2 ring-teal-500/20 shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-teal-300 dark:hover:border-teal-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-1">
                      <span className="font-bold text-[11px] leading-tight block text-slate-900 dark:text-slate-100">
                        {preset.nome}
                      </span>
                      {isSelected && (
                        <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500 leading-tight">{preset.descricao}</p>
                  </div>
                  <div className="mt-2 pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[10px]">
                    <span className="font-mono text-teal-700 dark:text-teal-400 font-semibold">
                      {preset.cargaSemanal}
                    </span>
                    <span className="text-slate-400">Aplicar</span>
                  </div>
                </button>
              )
            })}
          </div>

          {matchedPresetId === 'custom' && (
            <div className="p-2 bg-slate-100 dark:bg-slate-800/60 rounded text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Badge variant="outline" className="text-[10px] border-slate-400">
                Customizada
              </Badge>
              <span>Escala com horários personalizados por dia da semana.</span>
            </div>
          )}
        </div>
      )}

      {/* GRADE DOS 7 DIAS DA SEMANA */}
      <div className="space-y-2">
        <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center justify-between">
          <span>Detalhamento por Dia da Semana (Dom a Sáb)</span>
          <span className="text-[10px] font-normal text-slate-500">
            {readOnly ? 'Visualização somente leitura' : 'Ajuste fino disponível por dia'}
          </span>
        </div>

        <div className="space-y-1.5">
          {DIAS_SEMANA_CHAVES.map((diaChave, idx) => {
            const dia = escala[diaChave] || {
              trabalha: false,
              entrada: '08:00',
              saida: '17:48',
              intervaloMinutos: 60,
            }
            const infoNome = DIAS_SEMANA_NOMES[diaChave]
            const minutosDia = calculateDiaTrabalhadoMinutos(dia)
            const isFimDeSemana = diaChave === 'domingo' || diaChave === 'sabado'

            return (
              <div
                key={diaChave}
                className={`p-2.5 rounded-lg border transition-all text-xs flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                  dia.trabalha
                    ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-2xs'
                    : isFimDeSemana
                      ? 'bg-slate-50/80 dark:bg-slate-950/40 border-slate-200/80 dark:border-slate-800/80 text-slate-500'
                      : 'bg-rose-50/30 dark:bg-rose-950/20 border-rose-200/50 dark:border-rose-900/40 text-slate-600'
                }`}
              >
                {/* IDENTIFICAÇÃO DO DIA E TOGGLE TRABALHA */}
                <div className="flex items-center gap-3 w-full md:w-52 shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="w-5 text-center font-mono font-bold text-[10px] text-slate-400">
                      {idx}
                    </span>
                    <div className="flex flex-col">
                      <span className="font-bold text-xs text-slate-900 dark:text-slate-100">
                        {infoNome.nomeCompleto}
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono">
                        {infoNome.nomeCurto}
                      </span>
                    </div>
                  </div>

                  <div className="ml-auto flex items-center gap-1.5">
                    <Switch
                      checked={dia.trabalha}
                      disabled={readOnly}
                      onCheckedChange={(checked) =>
                        handleDiaChange(diaChave, { trabalha: checked })
                      }
                      id={`switch-${diaChave}`}
                    />
                    <Label
                      htmlFor={`switch-${diaChave}`}
                      className={`text-[10px] font-semibold cursor-pointer ${
                        dia.trabalha ? 'text-teal-700 dark:text-teal-300' : 'text-slate-400'
                      }`}
                    >
                      {dia.trabalha ? 'Expediente' : 'Folga / DSR'}
                    </Label>
                  </div>
                </div>

                {/* CAMPOS DE HORÁRIO: ENTRADA, SAÍDA E INTERVALO */}
                {dia.trabalha ? (
                  <div className="flex flex-wrap items-center gap-3 w-full md:justify-end">
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] text-slate-500 font-medium">Entrada:</span>
                      <Input
                        type="time"
                        value={dia.entrada || '08:00'}
                        disabled={readOnly}
                        onChange={(e) => handleDiaChange(diaChave, { entrada: e.target.value })}
                        className="h-8 w-24 text-xs font-mono font-semibold text-center"
                      />
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="text-[10px] text-slate-500 font-medium">Saída:</span>
                      <Input
                        type="time"
                        value={dia.saida || '18:00'}
                        disabled={readOnly}
                        onChange={(e) => handleDiaChange(diaChave, { saida: e.target.value })}
                        className="h-8 w-24 text-xs font-mono font-semibold text-center"
                      />
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="text-[10px] text-slate-500 font-medium">Intervalo:</span>
                      <div className="flex items-center gap-1">
                        <Input
                          type="number"
                          min="0"
                          max="240"
                          step="15"
                          value={dia.intervaloMinutos != null ? dia.intervaloMinutos : 60}
                          disabled={readOnly}
                          onChange={(e) =>
                            handleDiaChange(diaChave, {
                              intervaloMinutos: Math.max(0, parseInt(e.target.value) || 0),
                            })
                          }
                          className="h-8 w-16 text-xs font-mono text-center"
                        />
                        <span className="text-[10px] text-slate-400">min</span>
                      </div>
                    </div>

                    <div className="min-w-20 text-right pl-2 border-l border-slate-200 dark:border-slate-800">
                      <span className="text-[10px] text-slate-500 block">Líquido</span>
                      <span className="font-mono font-bold text-xs text-teal-700 dark:text-teal-300">
                        {formatMinutesToHHMM(minutosDia)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="w-full md:text-right text-[11px] text-slate-400 italic flex items-center md:justify-end gap-1.5 py-1">
                    <span className="inline-block w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-700"></span>
                    <span>
                      Dia sem jornada prevista (folga compensada / repouso semanal remunerado)
                    </span>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )

  if (!showCardWrapper) {
    return content
  }

  return (
    <div className="p-4 bg-slate-50/50 dark:bg-slate-900/40 rounded-xl border border-slate-200 dark:border-slate-800">
      {content}
    </div>
  )
}
