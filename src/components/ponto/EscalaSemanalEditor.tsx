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
import { EscalaSemanal, DiaEscalaSemanal, TipoRegimeEscala } from '@/types/erp'
import {
  DIAS_SEMANA_CHAVES,
  DIAS_SEMANA_NOMES,
  PRESETS_ESCALA_SEMANAL,
  calculateDiaTrabalhadoMinutos,
  calculateEscalaTotalHoras,
  formatMinutesToHHMM,
  buildDefaultEscalaFromLegacy,
  DiaSemanaChave,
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

  const tipoRegime: TipoRegimeEscala = escala.tipo_regime || 'semanal_padrao'
  const isCicloRegime =
    tipoRegime === '12x36_dia' || tipoRegime === '12x36_noite' || tipoRegime === '4x3_plantao'
  const isLivre = tipoRegime === 'livre'

  const summary = calculateEscalaTotalHoras(escala)

  const handleApplyPreset = (presetEscala: EscalaSemanal) => {
    if (readOnly) return
    // Deep clone para evitar mutações compartilhadas
    const clone: EscalaSemanal = JSON.parse(JSON.stringify(presetEscala))
    // Preserva a data de referência existente se já definida, ou define a data de hoje
    const todayYMD = new Date().toISOString().slice(0, 10)
    clone.data_referencia_ciclo =
      escala.data_referencia_ciclo || clone.data_referencia_ciclo || todayYMD
    onChange(clone)
  }

  const handleDiaChange = (diaChave: keyof EscalaSemanal, patch: Partial<DiaEscalaSemanal>) => {
    if (readOnly) return
    const atual = (escala[diaChave] as DiaEscalaSemanal) || {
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

  const handleCicloFieldChange = (
    field: 'data_referencia_ciclo' | 'intervalo_minutos_plantao',
    val: any,
  ) => {
    if (readOnly) return
    onChange({
      ...escala,
      [field]: val,
    })
  }

  // Verifica se a escala atual bate com algum dos presets conhecidos
  const matchedPresetId = React.useMemo(() => {
    if (escala.tipo_regime && escala.tipo_regime !== 'semanal_padrao') {
      if (escala.tipo_regime === '12x36_dia') return '12x36_dia'
      if (escala.tipo_regime === '12x36_noite') return '12x36_noite'
      if (escala.tipo_regime === '4x3_plantao') return '4x3_plantao'
      if (escala.tipo_regime === 'livre') return 'livre_terceirizados'
    }

    for (const p of PRESETS_ESCALA_SEMANAL) {
      if (p.escala.tipo_regime && p.escala.tipo_regime !== 'semanal_padrao') continue
      let match = true
      for (const k of DIAS_SEMANA_CHAVES) {
        const vD = escala[k] as DiaEscalaSemanal | undefined
        const pD = p.escala[k] as DiaEscalaSemanal | undefined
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
                Regime e Escala de Trabalho
              </span>
              {isLivre ? (
                <Badge className="bg-indigo-600 text-white text-[10px]">Livre / Terceirizado</Badge>
              ) : isCicloRegime ? (
                <Badge className="bg-purple-600 text-white text-[10px] font-mono">
                  {tipoRegime === '12x36_dia'
                    ? 'Ciclo 12x36 Dia'
                    : tipoRegime === '12x36_noite'
                      ? 'Ciclo 12x36 Noite'
                      : 'Ciclo 4x3 Plantão 12h'}
                </Badge>
              ) : (
                <Badge className="bg-teal-600 text-white text-[10px] font-mono">
                  {summary.horasSemanaisFormatada}h semanais
                </Badge>
              )}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
              {isLivre
                ? 'Sem horários fixos previstos. Batidas computadas como trabalhadas normais, sem débitos.'
                : isCicloRegime
                  ? 'Escala regulada por ciclo com data de início e alternância de plantões e folgas.'
                  : 'Horários previstos por dia para apuração exata do espelho Portaria 671 e banco de horas.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-right">
          {isLivre ? (
            <div className="px-3 py-1 bg-white dark:bg-slate-900 rounded border border-teal-200 dark:border-teal-800 text-xs">
              <span className="text-[10px] text-slate-500 uppercase block">Regime</span>
              <span className="font-bold text-indigo-700 dark:text-indigo-300 font-mono">
                Sem Débitos
              </span>
            </div>
          ) : isCicloRegime ? (
            <div className="px-3 py-1 bg-white dark:bg-slate-900 rounded border border-purple-200 dark:border-purple-800 text-xs">
              <span className="text-[10px] text-slate-500 uppercase block">Regime CLT</span>
              <span className="font-bold text-purple-700 dark:text-purple-300 font-mono">
                Plantão 12h
              </span>
            </div>
          ) : (
            <>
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
            </>
          )}
        </div>
      </div>

      {/* CONFIGURAÇÃO COMPLEMENTAR PARA REGIME DE CICLO (12x36 E 4x3) */}
      {isCicloRegime && (
        <div className="p-3 bg-purple-50/70 dark:bg-purple-950/30 rounded-lg border border-purple-200 dark:border-purple-800/80 space-y-2">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-purple-600 dark:text-purple-400" />
            <span className="text-xs font-bold text-purple-950 dark:text-purple-200 uppercase tracking-wider">
              Parâmetros do Ciclo de Plantão (CLT)
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Data do 1º Plantão Trabalhado (Referência do Ciclo)
              </Label>
              <Input
                type="date"
                disabled={readOnly}
                value={escala.data_referencia_ciclo || new Date().toISOString().slice(0, 10)}
                onChange={(e) => handleCicloFieldChange('data_referencia_ciclo', e.target.value)}
                className="h-8 text-xs font-mono"
              />
              <p className="text-[10px] text-slate-500">
                {tipoRegime === '12x36_dia' || tipoRegime === '12x36_noite'
                  ? 'A partir desta data os dias alternam 1 plantão de 12h e 1 folga (36h).'
                  : 'A partir desta data conta o bloco 4 dias de plantão 12h + 3 dias de folga (rodízio Dia/Noite).'}
              </p>
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Intervalo Intrajornada do Plantão (minutos)
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min="30"
                  max="120"
                  step="15"
                  disabled={readOnly}
                  value={
                    escala.intervalo_minutos_plantao != null ? escala.intervalo_minutos_plantao : 60
                  }
                  onChange={(e) =>
                    handleCicloFieldChange(
                      'intervalo_minutos_plantao',
                      Math.max(0, parseInt(e.target.value) || 60),
                    )
                  }
                  className="h-8 w-24 text-xs font-mono"
                />
                <span className="text-[11px] text-slate-500">minutos (padrão 60m CLT)</span>
              </div>
              <p className="text-[10px] text-slate-500">
                {tipoRegime === '12x36_noite'
                  ? 'Jornada das 19:00 às 07:00 com adicional noturno e hora reduzida CLT (Art. 73).'
                  : 'Jornada das 07:00 às 19:00 com 1h de descanso/alimentação.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* REGIME LIVRE / TERCEIRIZADOS - AVISO INFORMATIVO */}
      {isLivre && (
        <div className="p-3 bg-indigo-50/70 dark:bg-indigo-950/30 rounded-lg border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-950 dark:text-indigo-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Regime Especial Sob Demanda (Livre / Terceirizados)</p>
            <p className="text-[11px] text-indigo-800 dark:text-indigo-300 mt-0.5">
              O prestador ou colaborador terceirizado não possui obrigatoriedade de cumprir horários
              pré-fixados. Qualquer registro de ponto realizado é contabilizado diretamente como
              hora trabalhada normal no espelho, sem apuração de débito/falta ou horas extras
              fictícias.
            </p>
          </div>
        </div>
      )}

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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {PRESETS_ESCALA_SEMANAL.map((preset) => {
              const isSelected = matchedPresetId === preset.id
              const isCiclo =
                preset.id === '12x36_dia' ||
                preset.id === '12x36_noite' ||
                preset.id === '4x3_plantao'
              const isLivrePreset = preset.id === 'livre_terceirizados'

              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyPreset(preset.escala)}
                  className={`text-left p-2.5 rounded-lg border text-xs transition-all relative flex flex-col justify-between ${
                    isSelected
                      ? isCiclo
                        ? 'border-purple-600 bg-purple-50 dark:bg-purple-950/40 text-purple-950 dark:text-purple-100 ring-2 ring-purple-500/20 shadow-xs'
                        : isLivrePreset
                          ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-950 dark:text-indigo-100 ring-2 ring-indigo-500/20 shadow-xs'
                          : 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-950 dark:text-teal-100 ring-2 ring-teal-500/20 shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-teal-300 dark:hover:border-teal-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-1">
                      <span className="font-bold text-[11px] leading-tight block text-slate-900 dark:text-slate-100">
                        {preset.nome}
                      </span>
                      {isSelected && (
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            isCiclo
                              ? 'text-purple-600'
                              : isLivrePreset
                                ? 'text-indigo-600'
                                : 'text-teal-600'
                          }`}
                        />
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500 leading-tight">{preset.descricao}</p>
                  </div>
                  <div className="mt-2 pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[10px]">
                    <span
                      className={`font-mono font-semibold ${
                        isCiclo
                          ? 'text-purple-700 dark:text-purple-400'
                          : isLivrePreset
                            ? 'text-indigo-700 dark:text-indigo-400'
                            : 'text-teal-700 dark:text-teal-400'
                      }`}
                    >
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
      {!isCicloRegime && !isLivre && (
        <div className="space-y-2">
          <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center justify-between">
            <span>Detalhamento por Dia da Semana (Dom a Sáb)</span>
            <span className="text-[10px] font-normal text-slate-500">
              {readOnly ? 'Visualização somente leitura' : 'Ajuste fino disponível por dia'}
            </span>
          </div>

          <div className="space-y-1.5">
            {DIAS_SEMANA_CHAVES.map((diaChave, idx) => {
              const dia = (escala[diaChave] as DiaEscalaSemanal) || {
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
      )}

      {/* CASO REGIME DE CICLO, EXIBE RESUMO DO CICLO SEM PRECISAR EDITAR DIA A DIA */}
      {isCicloRegime && (
        <div className="p-3 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-800 dark:text-slate-200">
              Dinâmica de Escala por Ciclo Rotativo
            </span>
            <Badge variant="outline" className="text-[10px]">
              Alternância Automática na Apuração
            </Badge>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            {tipoRegime === '12x36_dia' &&
              'Plantão Diurno: 1 dia trabalhado das 07:00 às 19:00 (12h com 1h de almoço) seguido de 36 horas de folga ininterrupta.'}
            {tipoRegime === '12x36_noite' &&
              'Plantão Noturno: 1 noite trabalhada das 19:00 às 07:00 do dia seguinte (12h com 1h de descanso), seguida de 36 horas de folga ininterrupta, com cálculo automático de Adicional Noturno e hora noturna CLT.'}
            {tipoRegime === '4x3_plantao' &&
              'Ciclo 4x3: 4 plantões de 12h seguidos de 3 dias inteiros de folga compensatória. A apuração faz o rodízio dia/noite por quinzena.'}
          </p>
        </div>
      )}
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
