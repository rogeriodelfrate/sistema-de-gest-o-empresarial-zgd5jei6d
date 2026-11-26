import React from 'react'

interface GaugeCircularMetaProps {
  /** Percentual de atingimento da meta (0 a 100+, valores acima de 100 travam o ponteiro no fim do arco) */
  percentual: number
  /** Diâmetro visual do medidor em px (padrão 140) */
  size?: number
  className?: string
}

/**
 * Cor do atingimento — regra exata definida pelo usuário:
 * vermelho até 50%, laranja 51%-70%, amarelo 71%-90%, verde 91%-100%, azul acima de 100%.
 */
export function corPorAtingimento(percentual: number): string {
  if (percentual > 100) return 'text-blue-500'
  if (percentual >= 91) return 'text-emerald-500'
  if (percentual >= 71) return 'text-yellow-400'
  if (percentual >= 51) return 'text-orange-500'
  return 'text-red-500'
}

/** Hex correspondente à corPorAtingimento (para SVG stroke) */
export function hexPorAtingimento(percentual: number): string {
  if (percentual > 100) return '#3b82f6'
  if (percentual >= 91) return '#10b981'
  if (percentual >= 71) return '#facc15'
  if (percentual >= 51) return '#f97316'
  return '#ef4444'
}

/**
 * Medidor circular de meta com ponteiro dinâmico (agulha) sobre arco de 270°.
 * Substitui a antiga barra horizontal de percentual de meta.
 *
 * Orientação pedida pelo usuário: o arco INICIA no topo à DIREITA (-45°) e varre
 * passando por baixo até o topo à ESQUERDA (225°). Assim, nas faixas altas
 * (91–100%) o ponteiro aponta para cima/esquerda-cima, nunca para baixo.
 */
export function GaugeCircularMeta({ percentual, size = 140, className }: GaugeCircularMetaProps) {
  const viewbox = 120
  const cx = 60
  const cy = 66
  const r = 44

  const grauParaPonto = (grau: number) => {
    const rad = (grau * Math.PI) / 180
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
  }

  // Arco de 270°: começa a -45° (topo direito) e termina a 225° (topo esquerdo), varrendo por baixo
  const inicio = grauParaPonto(-45)
  const fim = grauParaPonto(225)
  const arcoPath = `M ${inicio.x} ${inicio.y} A ${r} ${r} 0 1 1 ${fim.x} ${fim.y}`

  const frac = Math.min(Math.max(percentual, 0), 100) / 100
  // Ângulo alvo da agulha: -45° (0%) até 225° (100%), no mesmo sentido do arco
  const anguloAlvo = -45 + frac * 270
  // Agulha é desenhada apontando para cima (270°); rotaciona até o ângulo alvo
  const anguloAgulha = anguloAlvo - 270
  const cor = hexPorAtingimento(percentual)
  const segura = percentual >= 0 && Number.isFinite(percentual)

  return (
    <svg
      viewBox={`0 0 ${viewbox} ${viewbox}`}
      width={size}
      height={size}
      role="img"
      aria-label={`Atingimento da meta: ${segura ? percentual : 0}%`}
      className={className}
    >
      {/* Trilha completa do arco */}
      <path d={arcoPath} fill="none" stroke="#e2e8f0" strokeWidth={10} strokeLinecap="round" />
      {/* Arco de progresso na cor da faixa de atingimento */}
      <path
        d={arcoPath}
        fill="none"
        stroke={cor}
        strokeWidth={10}
        strokeLinecap="round"
        pathLength={100}
        strokeDasharray={`${frac * 100} 100`}
        style={{ transition: 'stroke 500ms ease, stroke-dasharray 700ms ease' }}
      />
      {/* Marcas de escala (0%, 50%, 100%) — 0% topo direito, 50% embaixo, 100% topo esquerdo */}
      {[-45, 90, 225].map((grau) => {
        const p1 = grauParaPonto(grau)
        const rad = (grau * Math.PI) / 180
        const p2 = { x: cx + (r - 8) * Math.cos(rad), y: cy + (r - 8) * Math.sin(rad) }
        return (
          <line
            key={grau}
            x1={p1.x}
            y1={p1.y}
            x2={p2.x}
            y2={p2.y}
            stroke="#94a3b8"
            strokeWidth={1.5}
          />
        )
      })}
      {/* Ponteiro dinâmico (agulha) */}
      <g
        style={{
          transform: `rotate(${anguloAgulha}deg)`,
          transformOrigin: `${cx}px ${cy}px`,
          transition: 'transform 700ms ease',
        }}
        className="motion-reduce:transition-none"
      >
        <line
          x1={cx}
          y1={cy}
          x2={cx}
          y2={cy - (r - 6)}
          stroke={cor}
          strokeWidth={3.5}
          strokeLinecap="round"
        />
        <circle cx={cx} cy={cy - (r - 6)} r={2.5} fill={cor} />
      </g>
      <circle cx={cx} cy={cy} r={5} fill="#1e293b" />
      {/* Percentual no vão superior do arco (a agulha nunca aponta para o topo-centro) */}
      <text x={cx} y={cy - 22} textAnchor="middle" fontSize={16} fontWeight={700} fill={cor}>
        {segura ? `${percentual}%` : '—'}
      </text>
      <text x={cx} y={cy - 12} textAnchor="middle" fontSize={7} fill="#64748b">
        Meta
      </text>
    </svg>
  )
}
