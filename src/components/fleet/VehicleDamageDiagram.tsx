import React, { useRef, useState } from 'react'
import { VehicleAvariaPonto } from '@/types/erp'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { MapPin, Trash2, Plus, Edit2, Check, AlertCircle, Info } from 'lucide-react'

export interface VehicleDamageDiagramProps {
  pontos: VehicleAvariaPonto[]
  onChangePontos?: (pontos: VehicleAvariaPonto[]) => void
  readOnly?: boolean
  compact?: boolean
  selectedPontoId?: string | null
  onSelectPonto?: (id: string | null) => void
}

/**
 * Função utilitária para estimar o nome amigável da zona do veículo com base na coordenada percentual (x, y).
 * Top-down: Frente (y: 0%..22%), Meio/Cabine (y: 22%..65%), Traseira/Caçamba (y: 65%..100%).
 * Esquerda (x < 40%), Centro (x 40%..60%), Direita (x > 60%).
 */
export function getZoneNameFromCoords(x: number, y: number): string {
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
    return 'Teto da Cabine (Frente)'
  }
  // Cabine / Portas traseiras ou Meio
  if (y >= 52 && y < 68) {
    if (x < 32) return 'Porta Traseira / Lateral Esquerda'
    if (x > 68) return 'Porta Traseira / Lateral Direita'
    return 'Teto / Janela Traseira Cabine'
  }
  // Vidro Traseiro ou Início do Baú / Caçamba
  if (y >= 68 && y < 85) {
    if (x < 30) return 'Lateral Caçamba/Baú Esquerda'
    if (x > 70) return 'Lateral Caçamba/Baú Direita'
    return 'Caçamba / Baú / Vidro Traseiro'
  }
  // Traseira extrema
  if (y >= 85) {
    if (x < 32) return 'Lanterna / Canto Traseiro Esquerdo'
    if (x > 68) return 'Lanterna / Canto Traseiro Direito'
    return 'Tampa Traseira / Para-choque Traseiro'
  }
  return 'Carroceria Externa'
}

export default function VehicleDamageDiagram({
  pontos,
  onChangePontos,
  readOnly = false,
  compact = false,
  selectedPontoId = null,
  onSelectPonto,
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

    // Se clicou muito perto de um ponto existente (< 5%), seleciona ele em vez de criar um novo
    const existing = pontos.find((p) => {
      const dist = Math.sqrt(Math.pow(p.x - x, 2) + Math.pow(p.y - y, 2))
      return dist < 6
    })

    if (existing) {
      handleSelectPonto(existing.id)
      return
    }

    const newId = `pt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`
    const calculatedZone = getZoneNameFromCoords(x, y)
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
                ? 'Diagrama de avarias'
                : 'Toque ou clique em qualquer ponto do veículo para apontar uma avaria'
            }
          >
            {/* SVG top-down do veículo utilitário/leve desenhado sob medida */}
            <svg
              viewBox="0 0 200 360"
              className="w-full h-full pointer-events-none drop-shadow-lg"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                {/* Gradiente da carroceria */}
                <linearGradient id="bodyGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#334155" />
                  <stop offset="25%" stopColor="#64748B" />
                  <stop offset="50%" stopColor="#94A3B8" />
                  <stop offset="75%" stopColor="#64748B" />
                  <stop offset="100%" stopColor="#334155" />
                </linearGradient>

                {/* Gradiente dos vidros */}
                <linearGradient id="glassGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.85" />
                  <stop offset="100%" stopColor="#0284C7" stopOpacity="0.5" />
                </linearGradient>

                {/* Gradiente teto / caçamba */}
                <linearGradient id="roofGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#475569" />
                  <stop offset="100%" stopColor="#334155" />
                </linearGradient>

                {/* Sombra suave das rodas */}
                <filter id="shadowFilter" x="-10%" y="-10%" width="120%" height="120%">
                  <feDropShadow
                    dx="0"
                    dy="2"
                    stdDeviation="2"
                    floodColor="#000"
                    floodOpacity="0.5"
                  />
                </filter>
              </defs>
              {/* RODAS (Pneus pretos com detalhes dos aros) */}
              {/* Roda Dianteira Esquerda */}
              <rect
                x="14"
                y="55"
                width="16"
                height="42"
                rx="5"
                fill="#0F172A"
                stroke="#475569"
                strokeWidth="2"
              />
              <rect x="18" y="65" width="8" height="22" rx="2" fill="#64748B" />
              {/* Roda Dianteira Direita */}
              <rect
                x="170"
                y="55"
                width="16"
                height="42"
                rx="5"
                fill="#0F172A"
                stroke="#475569"
                strokeWidth="2"
              />
              <rect x="174" y="65" width="8" height="22" rx="2" fill="#64748B" />
              {/* Roda Traseira Esquerda */}
              <rect
                x="14"
                y="255"
                width="16"
                height="42"
                rx="5"
                fill="#0F172A"
                stroke="#475569"
                strokeWidth="2"
              />
              <rect x="18" y="265" width="8" height="22" rx="2" fill="#64748B" />
              {/* Roda Traseira Direita */}
              <rect
                x="170"
                y="255"
                width="16"
                height="42"
                rx="5"
                fill="#0F172A"
                stroke="#475569"
                strokeWidth="2"
              />
              <rect x="174" y="265" width="8" height="22" rx="2" fill="#64748B" />
              {/* RETROVISORES */}
              {/* Retrovisor Esquerdo */}
              <path
                d="M 24 105 Q 12 110 14 122 Q 22 120 28 112 Z"
                fill="#1E293B"
                stroke="#64748B"
                strokeWidth="1.5"
              />
              <ellipse cx="20" cy="115" rx="3.5" ry="4" fill="#38BDF8" opacity="0.6" />
              {/* Retrovisor Direito */}
              <path
                d="M 176 105 Q 188 110 186 122 Q 178 120 172 112 Z"
                fill="#1E293B"
                stroke="#64748B"
                strokeWidth="1.5"
              />
              <ellipse cx="180" cy="115" rx="3.5" ry="4" fill="#38BDF8" opacity="0.6" />
              {/* CORPO PRINCIPAL DO VEÍCULO (Silhueta aerodinâmica) */}
              <path
                d="M 50 18
                   C 65 14, 135 14, 150 18
                   C 168 22, 174 38, 174 58
                   L 174 95
                   C 174 110, 172 140, 172 170
                   L 172 245
                   C 174 275, 174 315, 168 335
                   C 162 348, 142 352, 100 352
                   C 58 352, 38 348, 32 335
                   C 26 315, 26 275, 28 245
                   L 28 170
                   C 28 140, 26 110, 26 95
                   L 26 58
                   C 26 38, 32 22, 50 18 Z"
                fill="url(#bodyGrad)"
                stroke="#1E293B"
                strokeWidth="2.5"
              />
              {/* PARA-CHOQUE DIANTEIRO */}
              <path
                d="M 44 22 C 60 16, 140 16, 156 22 C 165 25, 168 32, 168 38 L 32 38 C 32 32, 35 25, 44 22 Z"
                fill="#1E293B"
                stroke="#475569"
                strokeWidth="1.2"
              />
              {/* Grade / Entrada de ar dianteira */}
              <rect
                x="75"
                y="20"
                width="50"
                height="8"
                rx="3"
                fill="#0F172A"
                stroke="#64748B"
                strokeWidth="0.8"
              />
              <line
                x1="85"
                y1="24"
                x2="115"
                y2="24"
                stroke="#94A3B8"
                strokeWidth="1"
                strokeDasharray="3 2"
              />
              {/* FARÓIS DIANTEIROS */}
              {/* Esquerdo */}
              <path
                d="M 36 32 Q 46 26 54 36 L 40 42 Z"
                fill="#FEF08A"
                stroke="#EAB308"
                strokeWidth="1.2"
              />
              {/* Direito */}
              <path
                d="M 164 32 Q 154 26 146 36 L 160 42 Z"
                fill="#FEF08A"
                stroke="#EAB308"
                strokeWidth="1.2"
              />
              {/* CAPÔ DIANTEIRO */}
              <path
                d="M 42 42 L 158 42 L 152 82 L 48 82 Z"
                fill="#475569"
                stroke="#334155"
                strokeWidth="1.2"
              />
              {/* Nervuras centrais do capô */}
              <line x1="75" y1="45" x2="78" y2="78" stroke="#64748B" strokeWidth="1" />
              <line x1="125" y1="45" x2="122" y2="78" stroke="#64748B" strokeWidth="1" />
              {/* PARA-BRISA DIANTEIRO */}
              <path
                d="M 48 84 L 152 84 L 145 125 L 55 125 Z"
                fill="url(#glassGrad)"
                stroke="#0369A1"
                strokeWidth="1.5"
              />
              {/* Palhetas limpador */}
              <line
                x1="68"
                y1="120"
                x2="98"
                y2="98"
                stroke="#0F172A"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <line
                x1="110"
                y1="120"
                x2="140"
                y2="98"
                stroke="#0F172A"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              {/* TETO DA CABINE */}
              <path
                d="M 54 126 L 146 126 L 144 200 L 56 200 Z"
                fill="url(#roofGrad)"
                stroke="#1E293B"
                strokeWidth="1.2"
              />
              {/* Frisos longitudinais do teto / rack */}
              <line
                x1="66"
                y1="130"
                x2="66"
                y2="195"
                stroke="#1E293B"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <line
                x1="134"
                y1="130"
                x2="134"
                y2="195"
                stroke="#1E293B"
                strokeWidth="2"
                strokeLinecap="round"
              />
              {/* LINHAS DAS PORTAS (Dianteiras e Traseiras) */}
              {/* Porta dianteira esquerda */}
              <path
                d="M 28 88 L 52 88 L 54 148 L 28 148"
                fill="none"
                stroke="#1E293B"
                strokeWidth="1.5"
              />
              <rect x="29" y="132" width="2" height="8" rx="1" fill="#0F172A" /> {/* Maçaneta */}
              {/* Porta dianteira direita */}
              <path
                d="M 172 88 L 148 88 L 146 148 L 172 148"
                fill="none"
                stroke="#1E293B"
                strokeWidth="1.5"
              />
              <rect x="169" y="132" width="2" height="8" rx="1" fill="#0F172A" /> {/* Maçaneta */}
              {/* Porta traseira / Lateral traseira esquerda */}
              <path
                d="M 28 150 L 54 150 L 55 208 L 28 208"
                fill="none"
                stroke="#1E293B"
                strokeWidth="1.5"
              />
              <rect x="29" y="162" width="2" height="8" rx="1" fill="#0F172A" /> {/* Maçaneta */}
              {/* Porta traseira / Lateral traseira direita */}
              <path
                d="M 172 150 L 146 150 L 145 208 L 172 208"
                fill="none"
                stroke="#1E293B"
                strokeWidth="1.5"
              />
              <rect x="169" y="162" width="2" height="8" rx="1" fill="#0F172A" /> {/* Maçaneta */}
              {/* VIDRO TRASEIRO OU DIVISÓRIA DA CAÇAMBA */}
              <path
                d="M 56 202 L 144 202 L 142 225 L 58 225 Z"
                fill="url(#glassGrad)"
                stroke="#0369A1"
                strokeWidth="1.2"
                opacity="0.8"
              />
              {/* CAÇAMBA / COMPARTIMENTO DE CARGA / PORTA-MALAS */}
              <path
                d="M 54 228 L 146 228 L 146 320 L 54 320 Z"
                fill="#334155"
                stroke="#1E293B"
                strokeWidth="1.5"
              />
              {/* Frisos internos da caçamba / baú */}
              <line x1="72" y1="235" x2="72" y2="315" stroke="#1E293B" strokeWidth="1.5" />
              <line x1="90" y1="235" x2="90" y2="315" stroke="#1E293B" strokeWidth="1.5" />
              <line x1="110" y1="235" x2="110" y2="315" stroke="#1E293B" strokeWidth="1.5" />
              <line x1="128" y1="235" x2="128" y2="315" stroke="#1E293B" strokeWidth="1.5" />
              {/* TAMPA TRASEIRA E PARA-CHOQUE TRASEIRO */}
              <path
                d="M 38 330 C 58 342, 142 342, 162 330 C 166 335, 158 350, 100 350 C 42 350, 34 335, 38 330 Z"
                fill="#1E293B"
                stroke="#475569"
                strokeWidth="1.2"
              />
              {/* LANTERNAS TRASEIRAS */}
              {/* Esquerda */}
              <path
                d="M 32 322 L 46 322 L 44 336 L 30 334 Z"
                fill="#EF4444"
                stroke="#991B1B"
                strokeWidth="1.2"
              />
              {/* Direita */}
              <path
                d="M 168 322 L 154 322 L 156 336 L 170 334 Z"
                fill="#EF4444"
                stroke="#991B1B"
                strokeWidth="1.2"
              />
              {/* Identificadores sutis Frente / Traseira */}
              <text
                x="100"
                y="32"
                textAnchor="middle"
                fill="#94A3B8"
                fontSize="7"
                fontWeight="bold"
                letterSpacing="1"
              >
                FRENTE
              </text>
              <text
                x="100"
                y="342"
                textAnchor="middle"
                fill="#94A3B8"
                fontSize="7"
                fontWeight="bold"
                letterSpacing="1"
              >
                TRASEIRA
              </text>
              <text
                x="12"
                y="185"
                textAnchor="middle"
                fill="#64748B"
                fontSize="6"
                fontWeight="bold"
                transform="rotate(-90 12 185)"
              >
                ESQUERDA
              </text>
              <text
                x="188"
                y="185"
                textAnchor="middle"
                fill="#64748B"
                fontSize="6"
                fontWeight="bold"
                transform="rotate(90 188 185)"
              >
                DIREITA
              </text>
            </svg>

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
                  : 'Toque em qualquer região do desenho do veículo acima (ex: capô, porta, para-choque) para apontar onde está a avaria.'}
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
                            {p.zona || getZoneNameFromCoords(p.x, p.y)}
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
                            placeholder="Ex: Riscado profundo, amassado de ~10cm, lanterna trincada..."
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
