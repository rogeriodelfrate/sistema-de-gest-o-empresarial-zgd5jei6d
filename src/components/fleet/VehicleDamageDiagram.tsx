import React, { useRef, useState } from 'react'
import { VehicleAvariaPonto, VehicleType } from '@/types/erp'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MapPin, Trash2, Edit2, Check, AlertCircle, Info } from 'lucide-react'
import {
  HatchSvg,
  SedanSvg,
  SuvSvg,
  PickupCabineSimplesSvg,
  PickupCabineDuplaSvg,
  FurgaoSvg,
  MiniFurgaoSvg,
  VanSvg,
  VucSvg,
  CaminhaoSvg,
  MotoSvg,
} from './vehicle-diagram-svgs'

export interface VehicleDamageDiagramProps {
  pontos: VehicleAvariaPonto[]
  onChangePontos?: (pontos: VehicleAvariaPonto[]) => void
  readOnly?: boolean
  compact?: boolean
  selectedPontoId?: string | null
  onSelectPonto?: (id: string | null) => void
  vehicleType?: VehicleType | string
  vehicleModel?: string
}

/**
 * Função utilitária para estimar o nome amigável da zona do veículo com base na coordenada percentual (x, y)
 * e adaptada ao TIPO do veículo (Moto, Pickup, Caminhão, Furgão, Hatch/Sedan).
 */
export function getZoneNameFromCoords(
  x: number,
  y: number,
  vehicleType?: VehicleType | string,
): string {
  const normType = (vehicleType || '').toLowerCase()

  // 1. MOTO / MOTOCICLETA
  if (normType.includes('moto')) {
    if (y < 22) return 'Roda / Para-lama Dianteiro'
    if (y < 30) return 'Farol / Carenagem Frontal'
    if (y < 42) {
      if (x < 35) return 'Manete / Retrovisor Esquerdo'
      if (x > 65) return 'Manete / Retrovisor Direito'
      return 'Guidão / Painel de Instrumentos'
    }
    if (y < 58) {
      if (x < 35) return 'Lateral Esquerda do Tanque'
      if (x > 65) return 'Lateral Direita do Tanque'
      return 'Tanque de Combustível'
    }
    if (y < 78) {
      if (x < 30) return 'Pedaleira / Lateral Esquerda'
      if (x > 70) return 'Escapamento / Lateral Direita'
      return 'Assento / Banco (Piloto/Garupa)'
    }
    // Traseira
    if (x < 30) return 'Pisca / Suporte Esquerdo'
    if (x > 70) return 'Pisca / Suporte Direito'
    return 'Baú / Bagageiro / Lanterna Traseira'
  }

  // 2. PICKUP CABINE SIMPLES OU DUPLA
  if (normType.includes('pickup') || normType.includes('pick-up') || normType.includes('cabine')) {
    const isCabineSimples = normType.includes('simples')
    if (y < 12) {
      if (x < 35) return 'Para-choque Dianteiro Esquerdo'
      if (x > 65) return 'Para-choque Dianteiro Direito'
      return 'Para-choque Dianteiro / Grade'
    }
    if (y < 25) {
      if (x < 30) return 'Farol / Para-lama Dianteiro Esquerdo'
      if (x > 70) return 'Farol / Para-lama Dianteiro Direito'
      return 'Capô Dianteiro'
    }
    if (y < 36) {
      if (x < 25) return 'Retrovisor Esquerdo'
      if (x > 75) return 'Retrovisor Direito'
      return 'Para-brisa Dianteiro'
    }
    // Cabine
    const limiteCabine = isCabineSimples ? 52 : 66
    if (y < limiteCabine) {
      if (x < 30) return 'Porta / Lateral Cabine Esquerda'
      if (x > 70) return 'Porta / Lateral Cabine Direita'
      return 'Teto da Cabine'
    }
    // Caçamba
    if (y < 86) {
      if (x < 28) return 'Lateral Caçamba Esquerda'
      if (x > 72) return 'Lateral Caçamba Direita'
      return 'Caçamba / Assoalho'
    }
    // Tampa da Caçamba / Traseira
    if (x < 30) return 'Lanterna Traseira Esquerda'
    if (x > 70) return 'Lanterna Traseira Direita'
    return 'Tampa Traseira da Caçamba / Para-choque'
  }

  // 3. CAMINHÃO / VUC
  if (normType.includes('caminhão') || normType.includes('caminhao') || normType.includes('vuc')) {
    if (y < 12) {
      if (x < 32) return 'Para-choque Dianteiro Esquerdo'
      if (x > 68) return 'Para-choque Dianteiro Direito'
      return 'Grade Frontal / Para-choque'
    }
    if (y < 26) {
      return 'Para-brisa Panorâmico'
    }
    if (y < 38) {
      if (x < 25) return 'Porta / Retrovisor Cabine Esquerdo'
      if (x > 75) return 'Porta / Retrovisor Cabine Direito'
      return 'Teto da Cabine / Defletor'
    }
    // Baú / Carroceria de carga
    if (y < 85) {
      if (x < 25) return 'Lateral Baú Esquerdo'
      if (x > 75) return 'Lateral Baú Direito'
      return 'Teto / Assoalho do Baú'
    }
    // Portas traseiras do baú
    if (x < 28) return 'Lanterna / Canto Traseiro Esquerdo'
    if (x > 72) return 'Lanterna / Canto Traseiro Direito'
    return 'Portas Traseiras do Baú / Para-choque Homologado'
  }

  // 4. FURGÃO / MINI FURGÃO (Kangoo, Fiorino, Master)
  if (normType.includes('furgão') || normType.includes('furgao') || normType.includes('van')) {
    if (y < 12) {
      if (x < 35) return 'Para-choque Dianteiro Esquerdo'
      if (x > 65) return 'Para-choque Dianteiro Direito'
      return 'Para-choque Dianteiro'
    }
    if (y < 25) {
      if (x < 30) return 'Farol / Para-lama Dianteiro Esquerdo'
      if (x > 70) return 'Farol / Para-lama Dianteiro Direito'
      return 'Capô Dianteiro'
    }
    if (y < 36) {
      if (x < 25) return 'Retrovisor Esquerdo'
      if (x > 75) return 'Retrovisor Direito'
      return 'Para-brisa Dianteiro'
    }
    if (y < 48) {
      if (x < 30) return 'Porta Cabine Esquerda'
      if (x > 70) return 'Porta Cabine Direita'
      return 'Teto da Cabine'
    }
    // Compartimento de Carga Fechado
    if (y < 85) {
      if (x < 28) return 'Lateral Baú Integrado Esquerda'
      if (x > 72) return 'Porta Lateral de Correr / Direita'
      return 'Teto do Compartimento de Carga'
    }
    // Portas Traseiras
    if (x < 30) return 'Lanterna / Canto Traseiro Esquerdo'
    if (x > 70) return 'Lanterna / Canto Traseiro Direito'
    return 'Portas Traseiras Duplas / Para-choque'
  }

  // 5. PADRÃO HATCH / SEDAN / SUV
  // Frente
  if (y < 12) {
    if (x < 35) return 'Para-choque Dianteiro Esquerdo'
    if (x > 65) return 'Para-choque Dianteiro Direito'
    return 'Para-choque Dianteiro / Grade'
  }
  if (y >= 12 && y < 24) {
    if (x < 30) return 'Farol / Para-lama Dianteiro Esquerdo'
    if (x > 70) return 'Farol / Para-lama Dianteiro Direito'
    return 'Capô Dianteiro'
  }
  // Para-brisa
  if (y >= 24 && y < 35) {
    if (x < 25) return 'Retrovisor / Coluna A Esquerda'
    if (x > 75) return 'Retrovisor / Coluna A Direita'
    return 'Para-brisa Dianteiro'
  }
  // Cabine / Portas dianteiras
  if (y >= 35 && y < 52) {
    if (x < 32) return 'Porta Dianteira Esquerda'
    if (x > 68) return 'Porta Dianteira Direita'
    return 'Teto (Frente)'
  }
  // Cabine / Portas traseiras ou Meio
  if (y >= 52 && y < 68) {
    if (x < 32) return 'Porta Traseira Esquerda'
    if (x > 68) return 'Porta Traseira Direita'
    return 'Teto (Traseira)'
  }
  // Vidro Traseiro ou Terceiro volume
  if (y >= 68 && y < 85) {
    if (x < 30) return 'Lateral Traseira Esquerda'
    if (x > 70) return 'Lateral Traseira Direita'
    if (normType.includes('sedan')) return 'Vidro Traseiro / Tampa do Porta-Malas'
    if (normType.includes('suv')) return 'Vidro Traseiro / Teto Traseiro'
    return 'Vidro Traseiro / Porta-Malas'
  }
  // Traseira extrema
  if (y >= 85) {
    if (x < 32) return 'Lanterna Traseira Esquerda'
    if (x > 68) return 'Lanterna Traseira Direita'
    return 'Tampa Traseira / Para-choque Traseiro'
  }
  return 'Carroceria Externa'
}

/**
 * Renderiza o SVG correto de acordo com o tipo do veículo informado.
 */
function renderVehicleSvg(vehicleType?: VehicleType | string) {
  const norm = (vehicleType || '').trim().toLowerCase()

  if (norm.includes('moto')) return <MotoSvg />
  if (norm.includes('simples')) return <PickupCabineSimplesSvg />
  if (norm.includes('dupla') || (norm.includes('pickup') && !norm.includes('simples'))) {
    return <PickupCabineDuplaSvg />
  }
  if (
    norm === 'mini furgão' ||
    norm === 'mini furgao' ||
    norm.includes('kangoo') ||
    norm.includes('fiorino')
  ) {
    return <MiniFurgaoSvg />
  }
  if (
    norm === 'furgão' ||
    norm === 'furgao' ||
    norm.includes('master') ||
    norm.includes('ducato')
  ) {
    return <FurgaoSvg />
  }
  if (norm.includes('van')) return <VanSvg />
  if (norm.includes('vuc')) return <VucSvg />
  if (norm.includes('caminhão') || norm.includes('caminhao')) return <CaminhaoSvg />
  if (norm.includes('suv')) return <SuvSvg />
  if (norm.includes('sedan') || norm.includes('logan') || norm.includes('prisma'))
    return <SedanSvg />

  // Padrão: Hatch (Sandero, Gol, Onix) ou se tipo for 'Hatch' / 'Carro'
  return <HatchSvg />
}

export default function VehicleDamageDiagram({
  pontos,
  onChangePontos,
  readOnly = false,
  compact = false,
  selectedPontoId = null,
  onSelectPonto,
  vehicleType = 'Hatch',
  vehicleModel,
}: VehicleDamageDiagramProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [activeId, setActiveId] = useState<string | null>(selectedPontoId)
  const [editingDescId, setEditingDescId] = useState<string | null>(null)
  const [tempDesc, setTempDesc] = useState<string>('')

  // Sincroniza se a prop mudar
  const currentActiveId = selectedPontoId !== undefined ? selectedPontoId : activeId

  const handleDiagramClick = (
    e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>,
  ) => {
    if (readOnly || !onChangePontos) return

    if (!containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()

    let clientX = 0
    let clientY = 0

    if ('touches' in e) {
      if (e.touches.length === 0) return
      clientX = e.touches[0].clientX
      clientY = e.touches[0].clientY
    } else {
      clientX = e.clientX
      clientY = e.clientY
    }

    // Calcula % relativo à área do SVG
    const rawX = ((clientX - rect.left) / rect.width) * 100
    const rawY = ((clientY - rect.top) / rect.height) * 100

    // Clamp 3% a 97% para não vazar a borda
    const x = Math.max(3, Math.min(97, Math.round(rawX * 10) / 10))
    const y = Math.max(3, Math.min(97, Math.round(rawY * 10) / 10))

    // Se clicou muito perto de um ponto existente (< 6%), seleciona ele em vez de criar um novo
    const existing = pontos.find((p) => {
      const dist = Math.sqrt(Math.pow(p.x - x, 2) + Math.pow(p.y - y, 2))
      return dist < 6
    })

    if (existing) {
      handleSelectPonto(existing.id)
      return
    }

    const newId = `pt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`
    const calculatedZone = getZoneNameFromCoords(x, y, vehicleType)
    const newPonto: VehicleAvariaPonto = {
      id: newId,
      x,
      y,
      zona: calculatedZone,
      descricao: '',
      created_at: new Date().toISOString(),
    }

    const updated = [...pontos, newPonto]
    onChangePontos(updated)
    handleSelectPonto(newId)
    setEditingDescId(newId)
    setTempDesc('')
  }

  const handleSelectPonto = (id: string | null) => {
    setActiveId(id)
    if (onSelectPonto) onSelectPonto(id)
  }

  const handleRemovePonto = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    if (readOnly || !onChangePontos) return
    const updated = pontos.filter((p) => p.id !== id)
    onChangePontos(updated)
    if (currentActiveId === id) {
      handleSelectPonto(updated.length > 0 ? updated[0].id : null)
    }
  }

  const handleSaveDescricao = (id: string) => {
    if (!onChangePontos) return
    const updated = pontos.map((p) => {
      if (p.id === id) {
        return { ...p, descricao: tempDesc.trim() }
      }
      return p
    })
    onChangePontos(updated)
    setEditingDescId(null)
    setTempDesc('')
  }

  const startEditing = (p: VehicleAvariaPonto, e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    setEditingDescId(p.id)
    setTempDesc(p.descricao || '')
  }

  return (
    <div className={`space-y-3 ${compact ? 'text-xs' : ''}`}>
      {/* Cabeçalho do Tipo de Veículo */}
      {(vehicleType || vehicleModel) && (
        <div className="flex items-center justify-between px-1 text-xs text-slate-600">
          <span className="font-medium flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500" />
            Diagrama: <strong className="text-slate-800">{vehicleType || 'Padrão'}</strong>
            {vehicleModel && <span className="text-slate-500 font-normal">({vehicleModel})</span>}
          </span>
          {!readOnly && (
            <span className="text-[11px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
              Silhueta adaptada
            </span>
          )}
        </div>
      )}

      {/* Container Principal: Diagrama do Veículo */}
      <div className="flex flex-col sm:flex-row gap-3 items-center sm:items-start justify-center">
        {/* Diagrama SVG interativo */}
        <div className="relative flex flex-col items-center">
          <div
            ref={containerRef}
            onClick={handleDiagramClick}
            className={`relative select-none touch-manipulation rounded-2xl bg-gradient-to-b from-slate-900 to-slate-950 p-3 shadow-md border-2 border-slate-700/80 transition-all ${
              readOnly
                ? 'cursor-default'
                : 'cursor-crosshair hover:border-amber-400 active:scale-[0.99]'
            }`}
            style={{
              width: compact ? '200px' : '240px',
              height: compact ? '340px' : '410px',
            }}
            title={
              readOnly
                ? `Diagrama de avarias (${vehicleType || 'Veículo'})`
                : `Toque ou clique em qualquer ponto do ${vehicleType || 'veículo'} para apontar uma avaria`
            }
          >
            {/* SVG top-down do veículo específico desenhado sob medida */}
            {renderVehicleSvg(vehicleType)}

            {/* MARCADORES / PINS DAS AVARIAS (% SOBRE O CONTAINER) */}
            {pontos.map((ponto, index) => {
              const isSelected = ponto.id === currentActiveId
              return (
                <div
                  key={ponto.id}
                  onClick={(e) => {
                    e.stopPropagation()
                    handleSelectPonto(ponto.id)
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer transition-transform ${
                    isSelected ? 'scale-125 z-20' : 'hover:scale-110 z-10'
                  }`}
                  style={{
                    left: `${ponto.x}%`,
                    top: `${ponto.y}%`,
                  }}
                  title={`#${index + 1}: ${ponto.zona || 'Avaria'} - ${ponto.descricao || 'Sem descrição'}`}
                >
                  <div className="relative flex items-center justify-center">
                    {/* Anel pulsante se selecionado */}
                    {isSelected && (
                      <span className="absolute -inset-1 rounded-full bg-rose-400 opacity-75 animate-ping" />
                    )}

                    {/* Pin vermelho com número */}
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs font-mono shadow-md border-2 ${
                        isSelected
                          ? 'bg-amber-400 text-amber-950 border-white ring-2 ring-amber-500'
                          : 'bg-rose-600 text-white border-white'
                      }`}
                    >
                      {index + 1}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Dica de toque abaixo do diagrama */}
          {!readOnly && (
            <p className="text-[11px] text-slate-500 mt-1.5 flex items-center gap-1 text-center">
              <Info className="h-3 w-3 text-amber-600 shrink-0" />
              Toque no diagrama para marcar avaria. {pontos.length} ponto(s) marcado(s).
            </p>
          )}
        </div>

        {/* Painel Lateral: Lista e Edição de Avarias por Ponto */}
        <div className="flex-1 w-full max-w-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-rose-600" />
              Pontos Marcados ({pontos.length})
            </span>
            {!readOnly && pontos.length > 0 && (
              <span className="text-[10px] text-slate-500">Selecione o ponto para descrever</span>
            )}
          </div>

          {pontos.length === 0 ? (
            <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center space-y-1">
              <AlertCircle className="h-6 w-6 text-slate-400 mx-auto" />
              <p className="text-xs font-medium text-slate-700">Nenhum ponto marcado no diagrama</p>
              <p className="text-[11px] text-slate-500">
                {readOnly
                  ? 'Nenhum ponto registrado no diagrama para este trajeto.'
                  : 'Toque em qualquer região do desenho do veículo acima (ex: capô, porta, caçamba, para-choque) para apontar onde está a avaria.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {pontos.map((p, idx) => {
                const isSelected = p.id === currentActiveId
                const isEditing = p.id === editingDescId

                return (
                  <div
                    key={p.id}
                    onClick={() => handleSelectPonto(p.id)}
                    className={`p-2.5 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'border-amber-400 bg-amber-50/70 shadow-xs ring-1 ring-amber-300'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center font-bold text-[11px] font-mono shrink-0 ${
                            isSelected ? 'bg-amber-500 text-white' : 'bg-rose-600 text-white'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div>
                          <strong className="text-xs text-slate-900 block leading-tight">
                            {p.zona || getZoneNameFromCoords(p.x, p.y, vehicleType)}
                          </strong>
                          <span className="text-[10px] text-slate-500 font-mono">
                            Posição: X:{Math.round(p.x)}% Y:{Math.round(p.y)}%
                          </span>
                        </div>
                      </div>

                      {/* Ações (Editar descrição ou Excluir ponto) */}
                      {!readOnly && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => startEditing(p, e)}
                            className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                            title="Editar descrição"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleRemovePonto(p.id, e)}
                            className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                            title="Remover ponto"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Descrição do ponto */}
                    {isEditing ? (
                      <div
                        className="mt-2 pt-2 border-t border-amber-200/80 space-y-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Label className="text-[10px] font-bold text-amber-950">
                          Descreva o que houve neste ponto *
                        </Label>
                        <div className="flex items-center gap-1.5">
                          <Input
                            autoFocus
                            value={tempDesc}
                            onChange={(e) => setTempDesc(e.target.value)}
                            placeholder="Ex: Riscado profundo, amassado, lanterna trincada..."
                            className="h-8 text-xs bg-white"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                handleSaveDescricao(p.id)
                              }
                            }}
                          />
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleSaveDescricao(p.id)}
                            className="h-8 px-2 bg-amber-600 hover:bg-amber-700 text-white"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-1.5 pt-1.5 border-t border-slate-100">
                        {p.descricao ? (
                          <p className="text-xs text-slate-700 italic">"{p.descricao}"</p>
                        ) : (
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] text-amber-700 italic">
                              Sem descrição informada
                            </span>
                            {!readOnly && (
                              <button
                                type="button"
                                onClick={(e) => startEditing(p, e)}
                                className="text-[10px] font-semibold text-blue-700 hover:underline"
                              >
                                + Adicionar detalhe
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
