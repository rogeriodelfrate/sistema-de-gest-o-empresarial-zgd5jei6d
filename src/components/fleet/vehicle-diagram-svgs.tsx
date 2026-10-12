import React from 'react'

interface VehicleSvgProps {
  className?: string
}

/**
 * Hatchback (estilo Sandero):
 * Capô curto, para-brisa inclinado, teto curto terminando em portão traseiro vertical/arredondado.
 */
export function HatchSvg({
  className = 'w-full h-full pointer-events-none drop-shadow-lg',
}: VehicleSvgProps) {
  return (
    <svg viewBox="0 0 200 360" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="hatchBody" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="30%" stopColor="#64748B" />
          <stop offset="50%" stopColor="#94A3B8" />
          <stop offset="70%" stopColor="#64748B" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
        <linearGradient id="hatchGlass" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#0284C7" stopOpacity="0.5" />
        </linearGradient>
        <linearGradient id="hatchRoof" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#475569" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
      </defs>

      {/* Rodas */}
      <rect
        x="18"
        y="52"
        width="14"
        height="38"
        rx="4"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="168"
        y="52"
        width="14"
        height="38"
        rx="4"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="18"
        y="250"
        width="14"
        height="38"
        rx="4"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="168"
        y="250"
        width="14"
        height="38"
        rx="4"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />

      {/* Retrovisores */}
      <path
        d="M 28 96 Q 16 102 18 114 Q 26 112 32 104 Z"
        fill="#1E293B"
        stroke="#64748B"
        strokeWidth="1.5"
      />
      <ellipse cx="23" cy="107" rx="3" ry="3.5" fill="#38BDF8" opacity="0.6" />
      <path
        d="M 172 96 Q 184 102 182 114 Q 174 112 168 104 Z"
        fill="#1E293B"
        stroke="#64748B"
        strokeWidth="1.5"
      />
      <ellipse cx="177" cy="107" rx="3" ry="3.5" fill="#38BDF8" opacity="0.6" />

      {/* Silhueta Carroceria Hatch (Compacto, traseira reta curta) */}
      <path
        d="M 52 24
           C 68 18, 132 18, 148 24
           C 166 30, 172 44, 172 65
           L 172 95
           C 174 125, 174 200, 172 260
           C 170 295, 160 324, 142 328
           C 125 332, 75 332, 58 328
           C 40 324, 30 295, 28 260
           C 26 200, 26 125, 28 95
           L 28 65
           C 28 44, 34 30, 52 24 Z"
        fill="url(#hatchBody)"
        stroke="#1E293B"
        strokeWidth="2.5"
      />

      {/* Para-choque Dianteiro & Grade */}
      <path
        d="M 44 26 C 62 20, 138 20, 156 26 C 165 30, 167 36, 167 42 L 33 42 C 33 36, 35 30, 44 26 Z"
        fill="#1E293B"
        stroke="#475569"
        strokeWidth="1.2"
      />
      <rect
        x="75"
        y="25"
        width="50"
        height="7"
        rx="3"
        fill="#0F172A"
        stroke="#64748B"
        strokeWidth="0.8"
      />
      {/* Emblema frontal */}
      <polygon points="100,24 105,30 100,36 95,30" fill="#E2E8F0" />

      {/* Faróis Dianteiros */}
      <path d="M 36 34 Q 48 28 56 38 L 42 45 Z" fill="#FEF08A" stroke="#EAB308" strokeWidth="1.2" />
      <path
        d="M 164 34 Q 152 28 144 38 L 158 45 Z"
        fill="#FEF08A"
        stroke="#EAB308"
        strokeWidth="1.2"
      />

      {/* Capô curto e inclinado (estilo Sandero) */}
      <path
        d="M 44 45 L 156 45 L 150 92 L 50 92 Z"
        fill="#475569"
        stroke="#334155"
        strokeWidth="1.2"
      />
      <line x1="78" y1="48" x2="80" y2="88" stroke="#64748B" strokeWidth="1" />
      <line x1="122" y1="48" x2="120" y2="88" stroke="#64748B" strokeWidth="1" />

      {/* Para-brisa dianteiro com palhetas */}
      <path
        d="M 50 94 L 150 94 L 144 140 L 56 140 Z"
        fill="url(#hatchGlass)"
        stroke="#0369A1"
        strokeWidth="1.5"
      />
      <line
        x1="72"
        y1="135"
        x2="98"
        y2="110"
        stroke="#0F172A"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <line
        x1="112"
        y1="135"
        x2="138"
        y2="110"
        stroke="#0F172A"
        strokeWidth="1.5"
        strokeLinecap="round"
      />

      {/* Teto do Hatch (Curto, terminando no aerofólio traseiro) */}
      <path
        d="M 56 142 L 144 142 L 140 248 L 60 248 Z"
        fill="url(#hatchRoof)"
        stroke="#1E293B"
        strokeWidth="1.2"
      />

      {/* Portas Dianteiras e Traseiras */}
      {/* Esquerda */}
      <path d="M 30 96 L 54 96 L 56 168 L 30 168" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="31" y="152" width="2" height="7" rx="1" fill="#0F172A" />
      <path d="M 30 170 L 57 170 L 58 244 L 30 244" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="31" y="180" width="2" height="7" rx="1" fill="#0F172A" />

      {/* Direita */}
      <path d="M 170 96 L 146 96 L 144 168 L 170 168" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="167" y="152" width="2" height="7" rx="1" fill="#0F172A" />
      <path d="M 170 170 L 143 170 L 142 244 L 170 244" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="167" y="180" width="2" height="7" rx="1" fill="#0F172A" />

      {/* Vidro Traseiro Hatch (Inclinado logo após o teto) */}
      <path
        d="M 59 250 L 141 250 L 146 292 L 54 292 Z"
        fill="url(#hatchGlass)"
        stroke="#0369A1"
        strokeWidth="1.5"
      />
      {/* Limpador traseiro */}
      <line
        x1="100"
        y1="288"
        x2="124"
        y2="265"
        stroke="#0F172A"
        strokeWidth="1.5"
        strokeLinecap="round"
      />

      {/* Tampa do Porta-malas / Para-choque Traseiro Vertical Curto */}
      <path
        d="M 50 294 L 150 294 L 144 322 L 56 322 Z"
        fill="#334155"
        stroke="#1E293B"
        strokeWidth="1.2"
      />
      <path
        d="M 38 318 C 55 328, 145 328, 162 318 C 160 328, 140 330, 100 330 C 60 330, 40 328, 38 318 Z"
        fill="#1E293B"
        stroke="#475569"
        strokeWidth="1.2"
      />

      {/* Lanternas Traseiras Verticais */}
      <path
        d="M 32 290 L 44 290 L 42 318 L 30 316 Z"
        fill="#EF4444"
        stroke="#991B1B"
        strokeWidth="1.2"
      />
      <path
        d="M 168 290 L 156 290 L 158 318 L 170 316 Z"
        fill="#EF4444"
        stroke="#991B1B"
        strokeWidth="1.2"
      />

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
        y="322"
        textAnchor="middle"
        fill="#94A3B8"
        fontSize="7"
        fontWeight="bold"
        letterSpacing="1"
      >
        TRASEIRA
      </text>
    </svg>
  )
}

/**
 * Sedan (ex: Logan, Prisma, Corolla):
 * Capô longo, cabine central com 4 portas, porta-malas destacado prolongado na traseira.
 */
export function SedanSvg({
  className = 'w-full h-full pointer-events-none drop-shadow-lg',
}: VehicleSvgProps) {
  return (
    <svg viewBox="0 0 200 360" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="sedanBody" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="30%" stopColor="#64748B" />
          <stop offset="50%" stopColor="#94A3B8" />
          <stop offset="70%" stopColor="#64748B" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
        <linearGradient id="sedanGlass" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#0284C7" stopOpacity="0.5" />
        </linearGradient>
      </defs>

      {/* Rodas */}
      <rect
        x="16"
        y="55"
        width="15"
        height="40"
        rx="4"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="169"
        y="55"
        width="15"
        height="40"
        rx="4"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="16"
        y="260"
        width="15"
        height="40"
        rx="4"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="169"
        y="260"
        width="15"
        height="40"
        rx="4"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />

      {/* Retrovisores */}
      <path
        d="M 26 108 Q 14 114 16 125 Q 24 123 30 115 Z"
        fill="#1E293B"
        stroke="#64748B"
        strokeWidth="1.5"
      />
      <path
        d="M 174 108 Q 186 114 184 125 Q 176 123 170 115 Z"
        fill="#1E293B"
        stroke="#64748B"
        strokeWidth="1.5"
      />

      {/* Carroceria Sedan: Três volumes nítidos (Capô + Cabine + Terceiro volume porta-malas) */}
      <path
        d="M 52 18
           C 68 14, 132 14, 148 18
           C 168 24, 172 40, 172 65
           L 172 105
           C 174 135, 174 215, 172 265
           L 172 315
           C 170 342, 145 348, 100 348
           C 55 348, 30 342, 28 315
           L 28 265
           C 26 215, 26 135, 28 105
           L 28 65
           C 28 40, 32 24, 52 18 Z"
        fill="url(#sedanBody)"
        stroke="#1E293B"
        strokeWidth="2.5"
      />

      {/* Para-choque Dianteiro & Grade */}
      <path
        d="M 44 20 C 62 15, 138 15, 156 20 C 165 24, 168 32, 168 38 L 32 38 C 32 32, 35 24, 44 20 Z"
        fill="#1E293B"
        stroke="#475569"
        strokeWidth="1.2"
      />
      <rect
        x="70"
        y="20"
        width="60"
        height="8"
        rx="3"
        fill="#0F172A"
        stroke="#64748B"
        strokeWidth="0.8"
      />

      {/* Faróis Dianteiros elegantes */}
      <path d="M 36 30 Q 48 24 56 34 L 40 40 Z" fill="#FEF08A" stroke="#EAB308" strokeWidth="1.2" />
      <path
        d="M 164 30 Q 152 24 144 34 L 160 40 Z"
        fill="#FEF08A"
        stroke="#EAB308"
        strokeWidth="1.2"
      />

      {/* Capô Longo do Sedan */}
      <path
        d="M 42 40 L 158 40 L 150 98 L 50 98 Z"
        fill="#475569"
        stroke="#334155"
        strokeWidth="1.2"
      />
      <line x1="76" y1="44" x2="78" y2="94" stroke="#64748B" strokeWidth="1" />
      <line x1="124" y1="44" x2="122" y2="94" stroke="#64748B" strokeWidth="1" />

      {/* Para-brisa dianteiro */}
      <path
        d="M 50 100 L 150 100 L 142 145 L 58 145 Z"
        fill="url(#sedanGlass)"
        stroke="#0369A1"
        strokeWidth="1.5"
      />
      <line
        x1="70"
        y1="140"
        x2="98"
        y2="114"
        stroke="#0F172A"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <line
        x1="112"
        y1="140"
        x2="140"
        y2="114"
        stroke="#0F172A"
        strokeWidth="1.5"
        strokeLinecap="round"
      />

      {/* Teto Central (Cabine de Passageiros) */}
      <path
        d="M 58 146 L 142 146 L 140 226 L 60 226 Z"
        fill="#475569"
        stroke="#1E293B"
        strokeWidth="1.2"
      />

      {/* Portas Dianteiras e Traseiras do Sedan */}
      <path d="M 28 102 L 56 102 L 58 165 L 28 165" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="29" y="150" width="2" height="7" rx="1" fill="#0F172A" />
      <path d="M 28 167 L 59 167 L 59 230 L 28 230" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="29" y="177" width="2" height="7" rx="1" fill="#0F172A" />

      <path d="M 172 102 L 144 102 L 142 165 L 172 165" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="169" y="150" width="2" height="7" rx="1" fill="#0F172A" />
      <path d="M 172 167 L 141 167 L 141 230 L 172 230" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="169" y="177" width="2" height="7" rx="1" fill="#0F172A" />

      {/* Vidro Traseiro Inclinado */}
      <path
        d="M 59 228 L 141 228 L 146 266 L 54 266 Z"
        fill="url(#sedanGlass)"
        stroke="#0369A1"
        strokeWidth="1.5"
      />

      {/* Terceiro Volume: Tampa do Porta-Malas Longa e Destacada */}
      <path
        d="M 52 268 L 148 268 L 146 326 L 54 326 Z"
        fill="#334155"
        stroke="#1E293B"
        strokeWidth="1.4"
      />
      <line x1="75" y1="272" x2="75" y2="322" stroke="#475569" strokeWidth="1" />
      <line x1="125" y1="272" x2="125" y2="322" stroke="#475569" strokeWidth="1" />
      <rect x="90" y="320" width="20" height="3" rx="1" fill="#64748B" />

      {/* Para-choque Traseiro Arredondado */}
      <path
        d="M 38 326 C 58 344, 142 344, 162 326 C 166 332, 156 346, 100 346 C 44 346, 34 332, 38 326 Z"
        fill="#1E293B"
        stroke="#475569"
        strokeWidth="1.2"
      />

      {/* Lanternas Traseiras Horizontais / Envolventes */}
      <path
        d="M 30 316 L 50 316 L 46 328 L 28 326 Z"
        fill="#EF4444"
        stroke="#991B1B"
        strokeWidth="1.2"
      />
      <path
        d="M 170 316 L 150 316 L 154 328 L 172 326 Z"
        fill="#EF4444"
        stroke="#991B1B"
        strokeWidth="1.2"
      />

      <text
        x="100"
        y="30"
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
        y="340"
        textAnchor="middle"
        fill="#94A3B8"
        fontSize="7"
        fontWeight="bold"
        letterSpacing="1"
      >
        TRASEIRA
      </text>
    </svg>
  )
}

/**
 * SUV (ex: Duster, Tracker, Compass):
 * Corpo mais largo e encorpado, rack de teto robusto, caixas de roda alargadas, estepe ou traseira encorpada.
 */
export function SuvSvg({
  className = 'w-full h-full pointer-events-none drop-shadow-lg',
}: VehicleSvgProps) {
  return (
    <svg viewBox="0 0 200 360" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="suvBody" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#1E293B" />
          <stop offset="25%" stopColor="#475569" />
          <stop offset="50%" stopColor="#64748B" />
          <stop offset="75%" stopColor="#475569" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
        <linearGradient id="suvGlass" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#0369A1" stopOpacity="0.6" />
        </linearGradient>
      </defs>

      {/* Pneus Largos off-road */}
      <rect
        x="10"
        y="55"
        width="20"
        height="44"
        rx="5"
        fill="#020617"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="170"
        y="55"
        width="20"
        height="44"
        rx="5"
        fill="#020617"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="10"
        y="245"
        width="20"
        height="44"
        rx="5"
        fill="#020617"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="170"
        y="245"
        width="20"
        height="44"
        rx="5"
        fill="#020617"
        stroke="#475569"
        strokeWidth="2"
      />

      {/* Retrovisores Grandões */}
      <path
        d="M 22 104 Q 8 110 10 124 Q 20 122 28 114 Z"
        fill="#0F172A"
        stroke="#64748B"
        strokeWidth="1.5"
      />
      <path
        d="M 178 104 Q 192 110 190 124 Q 180 122 172 114 Z"
        fill="#0F172A"
        stroke="#64748B"
        strokeWidth="1.5"
      />

      {/* Silhueta SUV: Larga, imponente, com caixas de roda ressaltadas */}
      <path
        d="M 48 16
           C 66 12, 134 12, 152 16
           C 172 20, 180 38, 180 62
           L 180 100
           C 182 135, 182 225, 180 265
           L 180 305
           C 176 335, 150 342, 100 342
           C 50 342, 24 335, 20 305
           L 20 265
           C 18 225, 18 135, 20 100
           L 20 62
           C 20 38, 28 20, 48 16 Z"
        fill="url(#suvBody)"
        stroke="#0F172A"
        strokeWidth="2.5"
      />

      {/* Para-choque Dianteiro com Skid Plate / Protetor */}
      <path
        d="M 38 20 C 58 14, 142 14, 162 20 C 172 24, 174 34, 174 40 L 26 40 C 26 34, 28 24, 38 20 Z"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="1.5"
      />
      <rect
        x="68"
        y="22"
        width="64"
        height="10"
        rx="3"
        fill="#E2E8F0"
        stroke="#0F172A"
        strokeWidth="1"
      />
      <rect x="80" y="24" width="40" height="6" rx="1" fill="#0F172A" />

      {/* Faróis Dianteiros Encorpados */}
      <path d="M 32 30 Q 48 24 58 34 L 42 42 Z" fill="#FEF08A" stroke="#CA8A04" strokeWidth="1.2" />
      <path
        d="M 168 30 Q 152 24 142 34 L 158 42 Z"
        fill="#FEF08A"
        stroke="#CA8A04"
        strokeWidth="1.2"
      />

      {/* Capô Largo com vincos robustos */}
      <path
        d="M 40 42 L 160 42 L 152 94 L 48 94 Z"
        fill="#334155"
        stroke="#1E293B"
        strokeWidth="1.2"
      />
      <line x1="72" y1="46" x2="74" y2="90" stroke="#64748B" strokeWidth="1.5" />
      <line x1="128" y1="46" x2="126" y2="90" stroke="#64748B" strokeWidth="1.5" />

      {/* Para-brisa Amplo */}
      <path
        d="M 48 96 L 152 96 L 144 144 L 56 144 Z"
        fill="url(#suvGlass)"
        stroke="#0369A1"
        strokeWidth="1.5"
      />

      {/* Teto com Barras Longitudinais (Racks de Teto) */}
      <path
        d="M 54 146 L 146 146 L 144 265 L 56 265 Z"
        fill="#334155"
        stroke="#0F172A"
        strokeWidth="1.2"
      />
      {/* Racks de teto prateados */}
      <rect
        x="58"
        y="148"
        width="6"
        height="114"
        rx="2"
        fill="#94A3B8"
        stroke="#0F172A"
        strokeWidth="1"
      />
      <rect
        x="136"
        y="148"
        width="6"
        height="114"
        rx="2"
        fill="#94A3B8"
        stroke="#0F172A"
        strokeWidth="1"
      />

      {/* Portas Dianteiras e Traseiras com estribos/molduras */}
      <path d="M 22 98 L 52 98 L 54 172 L 22 172" stroke="#0F172A" strokeWidth="1.5" />
      <path d="M 22 174 L 55 174 L 56 255 L 22 255" stroke="#0F172A" strokeWidth="1.5" />
      <path d="M 178 98 L 148 98 L 146 172 L 178 172" stroke="#0F172A" strokeWidth="1.5" />
      <path d="M 178 174 L 145 174 L 144 255 L 178 255" stroke="#0F172A" strokeWidth="1.5" />

      {/* Vidro Traseiro Reto/Amplo do SUV */}
      <path
        d="M 58 268 L 142 268 L 148 304 L 52 304 Z"
        fill="url(#suvGlass)"
        stroke="#0369A1"
        strokeWidth="1.5"
      />

      {/* Tampa Traseira com detalhe de estepe ou moldura robusta */}
      <path
        d="M 44 306 L 156 306 L 150 336 L 50 336 Z"
        fill="#1E293B"
        stroke="#0F172A"
        strokeWidth="1.2"
      />
      <ellipse
        cx="100"
        cy="324"
        rx="22"
        ry="12"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="1.5"
      />
      <text x="100" y="327" textAnchor="middle" fill="#94A3B8" fontSize="6" fontWeight="bold">
        SUV
      </text>

      {/* Lanternas Traseiras Robustas */}
      <path
        d="M 26 298 L 44 298 L 42 322 L 24 320 Z"
        fill="#EF4444"
        stroke="#991B1B"
        strokeWidth="1.2"
      />
      <path
        d="M 174 298 L 156 298 L 158 322 L 176 320 Z"
        fill="#EF4444"
        stroke="#991B1B"
        strokeWidth="1.2"
      />

      <text
        x="100"
        y="30"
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
        y="338"
        textAnchor="middle"
        fill="#94A3B8"
        fontSize="7"
        fontWeight="bold"
        letterSpacing="1"
      >
        TRASEIRA
      </text>
    </svg>
  )
}

/**
 * Pickup Cabine Simples (ex: Strada CS, Saveiro CS):
 * Cabine de 2 portas curta logo atrás do capô + Caçamba LONGA aberta na traseira com frisos.
 */
export function PickupCabineSimplesSvg({
  className = 'w-full h-full pointer-events-none drop-shadow-lg',
}: VehicleSvgProps) {
  return (
    <svg viewBox="0 0 200 360" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="pickupBody" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="25%" stopColor="#64748B" />
          <stop offset="50%" stopColor="#94A3B8" />
          <stop offset="75%" stopColor="#64748B" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
        <linearGradient id="pickupGlass" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#0284C7" stopOpacity="0.5" />
        </linearGradient>
      </defs>

      {/* Rodas */}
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
      <rect
        x="14"
        y="260"
        width="16"
        height="42"
        rx="5"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="170"
        y="260"
        width="16"
        height="42"
        rx="5"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />

      {/* Retrovisores */}
      <path
        d="M 24 105 Q 12 110 14 122 Q 22 120 28 112 Z"
        fill="#1E293B"
        stroke="#64748B"
        strokeWidth="1.5"
      />
      <path
        d="M 176 105 Q 188 110 186 122 Q 178 120 172 112 Z"
        fill="#1E293B"
        stroke="#64748B"
        strokeWidth="1.5"
      />

      {/* Silhueta Pickup Cabine Simples */}
      <path
        d="M 50 18
           C 65 14, 135 14, 150 18
           C 168 22, 174 38, 174 58
           L 174 185
           L 172 335
           C 162 348, 142 352, 100 352
           C 58 352, 38 348, 28 335
           L 26 185
           L 26 58
           C 26 38, 32 22, 50 18 Z"
        fill="url(#pickupBody)"
        stroke="#1E293B"
        strokeWidth="2.5"
      />

      {/* Frente / Capô */}
      <path
        d="M 44 22 C 60 16, 140 16, 156 22 C 165 25, 168 32, 168 38 L 32 38 C 32 32, 35 25, 44 22 Z"
        fill="#1E293B"
        stroke="#475569"
        strokeWidth="1.2"
      />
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
      <path
        d="M 42 42 L 158 42 L 152 86 L 48 86 Z"
        fill="#475569"
        stroke="#334155"
        strokeWidth="1.2"
      />

      {/* Faróis */}
      <path d="M 36 32 Q 46 26 54 36 L 40 42 Z" fill="#FEF08A" stroke="#EAB308" strokeWidth="1.2" />
      <path
        d="M 164 32 Q 154 26 146 36 L 160 42 Z"
        fill="#FEF08A"
        stroke="#EAB308"
        strokeWidth="1.2"
      />

      {/* Para-brisa dianteiro */}
      <path
        d="M 48 88 L 152 88 L 145 130 L 55 130 Z"
        fill="url(#pickupGlass)"
        stroke="#0369A1"
        strokeWidth="1.5"
      />

      {/* TETO CABINE SIMPLES (Curto: termina em y ~185) */}
      <path
        d="M 54 132 L 146 132 L 144 180 L 56 180 Z"
        fill="#475569"
        stroke="#1E293B"
        strokeWidth="1.2"
      />
      {/* Porta única de cada lado (longa) */}
      <path d="M 28 92 L 52 92 L 54 178 L 28 178" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="29" y="155" width="2" height="8" rx="1" fill="#0F172A" />
      <path d="M 172 92 L 148 92 L 146 178 L 172 178" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="169" y="155" width="2" height="8" rx="1" fill="#0F172A" />

      {/* Vidro Traseiro da Cabine com Grade Protetora */}
      <path
        d="M 56 182 L 144 182 L 143 194 L 57 194 Z"
        fill="url(#pickupGlass)"
        stroke="#0369A1"
        strokeWidth="1.2"
      />
      {/* Santo antônio / Grade de proteção da caçamba */}
      <line x1="45" y1="192" x2="155" y2="192" stroke="#0F172A" strokeWidth="3" />

      {/* CAÇAMBA LONGA (y 196 até 330) */}
      <rect
        x="36"
        y="196"
        width="128"
        height="134"
        rx="2"
        fill="#1E293B"
        stroke="#0F172A"
        strokeWidth="1.5"
      />
      {/* Frisos internos da caçamba */}
      <line x1="56" y1="202" x2="56" y2="324" stroke="#334155" strokeWidth="2" />
      <line x1="78" y1="202" x2="78" y2="324" stroke="#334155" strokeWidth="2" />
      <line x1="100" y1="202" x2="100" y2="324" stroke="#334155" strokeWidth="2" />
      <line x1="122" y1="202" x2="122" y2="324" stroke="#334155" strokeWidth="2" />
      <line x1="144" y1="202" x2="144" y2="324" stroke="#334155" strokeWidth="2" />
      <text x="100" y="265" textAnchor="middle" fill="#64748B" fontSize="8" fontWeight="bold">
        CAÇAMBA
      </text>

      {/* Tampa Traseira e Para-choque com degrau */}
      <path
        d="M 36 332 L 164 332 L 160 348 L 40 348 Z"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="1.2"
      />
      <rect x="80" y="342" width="40" height="6" rx="1" fill="#475569" />

      {/* Lanternas traseiras verticais nas extremidades */}
      <path
        d="M 30 322 L 40 322 L 38 342 L 28 340 Z"
        fill="#EF4444"
        stroke="#991B1B"
        strokeWidth="1.2"
      />
      <path
        d="M 170 322 L 160 322 L 162 342 L 172 340 Z"
        fill="#EF4444"
        stroke="#991B1B"
        strokeWidth="1.2"
      />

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
        y="344"
        textAnchor="middle"
        fill="#94A3B8"
        fontSize="7"
        fontWeight="bold"
        letterSpacing="1"
      >
        TRASEIRA
      </text>
    </svg>
  )
}

/**
 * Pickup Cabine Dupla (ex: Hilux, Ranger, Toro, Strada CD):
 * 4 portas na cabine espaçosa + caçamba média/compacta na traseira.
 */
export function PickupCabineDuplaSvg({
  className = 'w-full h-full pointer-events-none drop-shadow-lg',
}: VehicleSvgProps) {
  return (
    <svg viewBox="0 0 200 360" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="cdBody" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="30%" stopColor="#64748B" />
          <stop offset="50%" stopColor="#94A3B8" />
          <stop offset="70%" stopColor="#64748B" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
        <linearGradient id="cdGlass" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#0284C7" stopOpacity="0.5" />
        </linearGradient>
      </defs>

      {/* Rodas Robustas */}
      <rect
        x="12"
        y="52"
        width="16"
        height="42"
        rx="5"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="172"
        y="52"
        width="16"
        height="42"
        rx="5"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="12"
        y="260"
        width="16"
        height="42"
        rx="5"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="172"
        y="260"
        width="16"
        height="42"
        rx="5"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />

      {/* Silhueta Pickup CD */}
      <path
        d="M 50 16
           C 65 12, 135 12, 150 16
           C 170 20, 176 38, 176 60
           L 176 240
           L 174 340
           C 165 350, 140 354, 100 354
           C 60 354, 35 350, 26 340
           L 24 240
           L 24 60
           C 24 38, 30 20, 50 16 Z"
        fill="url(#cdBody)"
        stroke="#1E293B"
        strokeWidth="2.5"
      />

      {/* Para-choque Dianteiro & Grade Imponente */}
      <path
        d="M 42 20 C 60 14, 140 14, 158 20 C 168 24, 170 32, 170 38 L 30 38 C 30 32, 32 24, 42 20 Z"
        fill="#1E293B"
        stroke="#475569"
        strokeWidth="1.2"
      />
      <rect
        x="70"
        y="20"
        width="60"
        height="9"
        rx="3"
        fill="#0F172A"
        stroke="#64748B"
        strokeWidth="0.8"
      />
      <path
        d="M 40 40 L 160 40 L 152 86 L 48 86 Z"
        fill="#475569"
        stroke="#334155"
        strokeWidth="1.2"
      />

      {/* Faróis */}
      <path d="M 34 30 Q 48 24 56 34 L 40 40 Z" fill="#FEF08A" stroke="#EAB308" strokeWidth="1.2" />
      <path
        d="M 166 30 Q 152 24 144 34 L 160 40 Z"
        fill="#FEF08A"
        stroke="#EAB308"
        strokeWidth="1.2"
      />

      {/* Para-brisa dianteiro */}
      <path
        d="M 48 88 L 152 88 L 145 132 L 55 132 Z"
        fill="url(#cdGlass)"
        stroke="#0369A1"
        strokeWidth="1.5"
      />

      {/* TETO CABINE DUPLA (Espaçoso: y 134 até 236 com 4 portas) */}
      <path
        d="M 55 134 L 145 134 L 142 236 L 58 236 Z"
        fill="#475569"
        stroke="#1E293B"
        strokeWidth="1.2"
      />
      {/* 4 Portas */}
      <path d="M 26 92 L 52 92 L 54 165 L 26 165" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="27" y="150" width="2" height="7" rx="1" fill="#0F172A" />
      <path d="M 26 167 L 55 167 L 56 235 L 26 235" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="27" y="180" width="2" height="7" rx="1" fill="#0F172A" />

      <path d="M 174 92 L 148 92 L 146 165 L 174 165" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="171" y="150" width="2" height="7" rx="1" fill="#0F172A" />
      <path d="M 174 167 L 145 167 L 144 235 L 174 235" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="171" y="180" width="2" height="7" rx="1" fill="#0F172A" />

      {/* Vidro Traseiro Cabine e Santo Antônio */}
      <path
        d="M 58 238 L 142 238 L 140 248 L 60 248 Z"
        fill="url(#cdGlass)"
        stroke="#0369A1"
        strokeWidth="1.2"
      />
      <rect
        x="45"
        y="246"
        width="110"
        height="5"
        rx="2"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="1"
      />

      {/* CAÇAMBA CABINE DUPLA (y 252 até 336) */}
      <rect
        x="36"
        y="252"
        width="128"
        height="82"
        rx="2"
        fill="#1E293B"
        stroke="#0F172A"
        strokeWidth="1.5"
      />
      <line x1="60" y1="256" x2="60" y2="330" stroke="#334155" strokeWidth="2" />
      <line x1="86" y1="256" x2="86" y2="330" stroke="#334155" strokeWidth="2" />
      <line x1="114" y1="256" x2="114" y2="330" stroke="#334155" strokeWidth="2" />
      <line x1="140" y1="256" x2="140" y2="330" stroke="#334155" strokeWidth="2" />
      <text x="100" y="295" textAnchor="middle" fill="#64748B" fontSize="8" fontWeight="bold">
        CAÇAMBA
      </text>

      {/* Tampa Traseira */}
      <path
        d="M 36 338 L 164 338 L 158 352 L 42 352 Z"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="1.2"
      />

      {/* Lanternas Traseiras */}
      <path
        d="M 28 326 L 38 326 L 36 346 L 26 344 Z"
        fill="#EF4444"
        stroke="#991B1B"
        strokeWidth="1.2"
      />
      <path
        d="M 172 326 L 162 326 L 164 346 L 174 344 Z"
        fill="#EF4444"
        stroke="#991B1B"
        strokeWidth="1.2"
      />

      <text
        x="100"
        y="30"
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
        y="348"
        textAnchor="middle"
        fill="#94A3B8"
        fontSize="7"
        fontWeight="bold"
        letterSpacing="1"
      >
        TRASEIRA
      </text>
    </svg>
  )
}

/**
 * Mini Furgão (estilo Kangoo, Fiorino, Partner):
 * Frente curta utilitária, cabine de 2 lugares, divisória e baú integrado alto até a traseira reta com 2 portas verticais.
 */
export function MiniFurgaoSvg({
  className = 'w-full h-full pointer-events-none drop-shadow-lg',
}: VehicleSvgProps) {
  return (
    <svg viewBox="0 0 200 360" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="kangooBody" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="25%" stopColor="#64748B" />
          <stop offset="50%" stopColor="#94A3B8" />
          <stop offset="75%" stopColor="#64748B" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
        <linearGradient id="kangooGlass" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#0284C7" stopOpacity="0.5" />
        </linearGradient>
      </defs>

      {/* Rodas */}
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
      <rect
        x="14"
        y="260"
        width="16"
        height="42"
        rx="5"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="170"
        y="260"
        width="16"
        height="42"
        rx="5"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />

      {/* Retrovisores grandes utilitários */}
      <path
        d="M 24 102 Q 10 108 12 122 Q 22 120 28 110 Z"
        fill="#1E293B"
        stroke="#64748B"
        strokeWidth="1.5"
      />
      <path
        d="M 176 102 Q 190 108 188 122 Q 178 120 172 110 Z"
        fill="#1E293B"
        stroke="#64748B"
        strokeWidth="1.5"
      />

      {/* Silhueta Mini Furgão (Volume único alto atrás da cabine, traseira quadrada reta) */}
      <path
        d="M 50 20
           C 65 14, 135 14, 150 20
           C 168 25, 172 40, 172 65
           L 172 135
           C 174 150, 174 290, 172 336
           C 170 346, 145 348, 100 348
           C 55 348, 30 346, 28 336
           C 26 290, 26 150, 28 135
           L 28 65
           C 28 40, 32 25, 50 20 Z"
        fill="url(#kangooBody)"
        stroke="#1E293B"
        strokeWidth="2.5"
      />

      {/* Para-choque plástico dianteiro resistente */}
      <path
        d="M 42 22 C 60 16, 140 16, 158 22 C 168 26, 168 34, 168 40 L 32 40 C 32 34, 32 26, 42 22 Z"
        fill="#1E293B"
        stroke="#475569"
        strokeWidth="1.2"
      />
      <rect
        x="75"
        y="22"
        width="50"
        height="8"
        rx="2"
        fill="#0F172A"
        stroke="#64748B"
        strokeWidth="0.8"
      />
      {/* Emblema Renault / Utilitário */}
      <polygon points="100,22 104,27 100,32 96,27" fill="#E2E8F0" />

      {/* Faróis Dianteiros */}
      <path d="M 34 32 Q 46 26 54 36 L 40 44 Z" fill="#FEF08A" stroke="#EAB308" strokeWidth="1.2" />
      <path
        d="M 166 32 Q 154 26 146 36 L 160 44 Z"
        fill="#FEF08A"
        stroke="#EAB308"
        strokeWidth="1.2"
      />

      {/* Capô curto Kangoo */}
      <path
        d="M 42 44 L 158 44 L 150 88 L 50 88 Z"
        fill="#475569"
        stroke="#334155"
        strokeWidth="1.2"
      />

      {/* Para-brisa amplo dianteiro */}
      <path
        d="M 50 90 L 150 90 L 144 136 L 56 136 Z"
        fill="url(#kangooGlass)"
        stroke="#0369A1"
        strokeWidth="1.5"
      />

      {/* Cabine (2 portas dianteiras) */}
      <path d="M 28 92 L 54 92 L 56 155 L 28 155" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="29" y="140" width="2" height="7" rx="1" fill="#0F172A" />
      <path d="M 172 92 L 146 92 L 144 155 L 172 155" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="169" y="140" width="2" height="7" rx="1" fill="#0F172A" />

      {/* Divisória da cabine / Janela lateral de carga (corpo fechado) */}
      <line x1="28" y1="156" x2="172" y2="156" stroke="#1E293B" strokeWidth="2" />

      {/* TETO DO COMPARTIMENTO DE CARGA (Amplo, fechado de lataria com nervuras de reforço) */}
      <rect
        x="52"
        y="158"
        width="96"
        height="172"
        rx="3"
        fill="#334155"
        stroke="#1E293B"
        strokeWidth="1.5"
      />
      <line x1="72" y1="165" x2="72" y2="322" stroke="#1E293B" strokeWidth="1.5" />
      <line
        x1="100"
        y1="165"
        x2="100"
        y2="322"
        stroke="#1E293B"
        strokeWidth="1.5"
        strokeDasharray="6 3"
      />
      <line x1="128" y1="165" x2="128" y2="322" stroke="#1E293B" strokeWidth="1.5" />
      <text
        x="100"
        y="240"
        textAnchor="middle"
        fill="#64748B"
        fontSize="9"
        fontWeight="bold"
        letterSpacing="1"
      >
        MINI FURGÃO
      </text>
      <text x="100" y="254" textAnchor="middle" fill="#475569" fontSize="7">
        BAÚ INTEGRADO
      </text>

      {/* Portas Traseiras Duplas Verticais (estilo Kangoo 60/40) */}
      <path
        d="M 32 334 L 98 334 L 98 346 L 36 346 Z"
        fill="#1E293B"
        stroke="#475569"
        strokeWidth="1.2"
      />
      <path
        d="M 102 334 L 168 334 L 164 346 L 102 346 Z"
        fill="#1E293B"
        stroke="#475569"
        strokeWidth="1.2"
      />
      {/* Maçaneta traseira na porta esquerda */}
      <rect x="92" y="338" width="4" height="4" rx="1" fill="#94A3B8" />

      {/* Lanternas Traseiras Verticais Altas (coluna C) */}
      <path
        d="M 28 300 L 34 300 L 32 342 L 26 340 Z"
        fill="#EF4444"
        stroke="#991B1B"
        strokeWidth="1.2"
      />
      <path
        d="M 172 300 L 166 300 L 168 342 L 174 340 Z"
        fill="#EF4444"
        stroke="#991B1B"
        strokeWidth="1.2"
      />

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
    </svg>
  )
}

/**
 * Furgão Grande (ex: Master, Ducato, Boxer, Sprinter):
 * Frente robusta e baú longo largo com porta lateral de correr e portas traseiras duplas.
 */
export function FurgaoSvg({
  className = 'w-full h-full pointer-events-none drop-shadow-lg',
}: VehicleSvgProps) {
  return (
    <svg viewBox="0 0 200 360" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="vanBody" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="30%" stopColor="#64748B" />
          <stop offset="50%" stopColor="#94A3B8" />
          <stop offset="70%" stopColor="#64748B" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
        <linearGradient id="vanGlass" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#0284C7" stopOpacity="0.5" />
        </linearGradient>
      </defs>

      {/* Rodas Robustas */}
      <rect
        x="12"
        y="60"
        width="16"
        height="44"
        rx="5"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="172"
        y="60"
        width="16"
        height="44"
        rx="5"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="12"
        y="270"
        width="16"
        height="44"
        rx="5"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="172"
        y="270"
        width="16"
        height="44"
        rx="5"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />

      {/* Retrovisores de braço duplo */}
      <path
        d="M 22 108 L 8 114 L 10 130 L 24 122 Z"
        fill="#0F172A"
        stroke="#64748B"
        strokeWidth="1.5"
      />
      <path
        d="M 178 108 L 192 114 L 190 130 L 176 122 Z"
        fill="#0F172A"
        stroke="#64748B"
        strokeWidth="1.5"
      />

      {/* Silhueta Furgão Grande (Longo e Reto até o fim) */}
      <path
        d="M 52 14
           C 68 10, 132 10, 148 14
           C 170 18, 178 35, 178 60
           L 178 340
           C 172 352, 145 354, 100 354
           C 55 354, 28 352, 22 340
           L 22 60
           C 22 35, 30 18, 52 14 Z"
        fill="url(#vanBody)"
        stroke="#1E293B"
        strokeWidth="2.5"
      />

      {/* Para-choque Frontal Robusto */}
      <path
        d="M 36 18 C 58 12, 142 12, 164 18 C 174 22, 176 32, 176 38 L 24 38 C 24 32, 26 22, 36 18 Z"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="1.2"
      />
      <rect
        x="65"
        y="18"
        width="70"
        height="10"
        rx="3"
        fill="#1E293B"
        stroke="#64748B"
        strokeWidth="0.8"
      />
      {/* Faróis Verticais */}
      <path d="M 30 26 Q 44 20 52 30 L 38 40 Z" fill="#FEF08A" stroke="#EAB308" strokeWidth="1.2" />
      <path
        d="M 170 26 Q 156 20 148 30 L 162 40 Z"
        fill="#FEF08A"
        stroke="#EAB308"
        strokeWidth="1.2"
      />

      {/* Capô curto e inclinado de van */}
      <path
        d="M 38 40 L 162 40 L 154 82 L 46 82 Z"
        fill="#475569"
        stroke="#334155"
        strokeWidth="1.2"
      />

      {/* Para-brisa Enorme */}
      <path
        d="M 46 84 L 154 84 L 148 132 L 52 132 Z"
        fill="url(#vanGlass)"
        stroke="#0369A1"
        strokeWidth="1.5"
      />

      {/* Cabine (Portas do Motorista e Acompanhante) */}
      <path d="M 24 88 L 50 88 L 52 152 L 24 152" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="25" y="136" width="2" height="8" rx="1" fill="#0F172A" />
      <path d="M 176 88 L 150 88 L 148 152 L 176 152" stroke="#1E293B" strokeWidth="1.5" />
      <rect x="173" y="136" width="2" height="8" rx="1" fill="#0F172A" />

      {/* Porta Lateral de Correr na Direita */}
      <rect
        x="172"
        y="160"
        width="4"
        height="90"
        rx="1"
        fill="#0F172A"
        stroke="#94A3B8"
        strokeWidth="0.8"
      />
      <text
        x="164"
        y="210"
        textAnchor="middle"
        fill="#64748B"
        fontSize="6"
        transform="rotate(90 164 210)"
      >
        PORTA DE CORRER
      </text>

      {/* TETO DO BAÚ DE CARGA LONGO COM NERVURAS REFORÇADAS */}
      <rect
        x="48"
        y="154"
        width="104"
        height="184"
        rx="2"
        fill="#334155"
        stroke="#1E293B"
        strokeWidth="1.5"
      />
      <line x1="68" y1="160" x2="68" y2="330" stroke="#1E293B" strokeWidth="1.5" />
      <line x1="88" y1="160" x2="88" y2="330" stroke="#1E293B" strokeWidth="1.5" />
      <line
        x1="100"
        y1="160"
        x2="100"
        y2="330"
        stroke="#1E293B"
        strokeWidth="2"
        strokeDasharray="8 4"
      />
      <line x1="112" y1="160" x2="112" y2="330" stroke="#1E293B" strokeWidth="1.5" />
      <line x1="132" y1="160" x2="132" y2="330" stroke="#1E293B" strokeWidth="1.5" />
      <text
        x="100"
        y="245"
        textAnchor="middle"
        fill="#64748B"
        fontSize="9"
        fontWeight="bold"
        letterSpacing="1"
      >
        FURGÃO / BAÚ
      </text>

      {/* Portas Traseiras Duplas que abrem 270 graus */}
      <line x1="100" y1="338" x2="100" y2="352" stroke="#475569" strokeWidth="2" />
      <rect x="88" y="342" width="5" height="4" rx="1" fill="#94A3B8" />

      {/* Lanternas Traseiras Altas verticais */}
      <path
        d="M 24 300 L 30 300 L 28 348 L 22 344 Z"
        fill="#EF4444"
        stroke="#991B1B"
        strokeWidth="1.2"
      />
      <path
        d="M 176 300 L 170 300 L 172 348 L 178 344 Z"
        fill="#EF4444"
        stroke="#991B1B"
        strokeWidth="1.2"
      />

      <text
        x="100"
        y="28"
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
        y="348"
        textAnchor="middle"
        fill="#94A3B8"
        fontSize="7"
        fontWeight="bold"
        letterSpacing="1"
      >
        TRASEIRA
      </text>
    </svg>
  )
}

/**
 * Van de Passageiros (janelas laterais envidraçadas ao longo do teto)
 */
export function VanSvg({
  className = 'w-full h-full pointer-events-none drop-shadow-lg',
}: VehicleSvgProps) {
  return (
    <svg viewBox="0 0 200 360" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="passVanGlass" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#0284C7" stopOpacity="0.5" />
        </linearGradient>
      </defs>

      {/* Base compartilhada de furgão */}
      <FurgaoSvg className="w-full h-full" />

      {/* Janelas Laterais Envidraçadas de Passageiros */}
      {/* Lado Esquerdo */}
      <rect
        x="25"
        y="160"
        width="12"
        height="38"
        rx="2"
        fill="url(#passVanGlass)"
        stroke="#0369A1"
        strokeWidth="1"
      />
      <rect
        x="25"
        y="204"
        width="12"
        height="38"
        rx="2"
        fill="url(#passVanGlass)"
        stroke="#0369A1"
        strokeWidth="1"
      />
      <rect
        x="25"
        y="248"
        width="12"
        height="38"
        rx="2"
        fill="url(#passVanGlass)"
        stroke="#0369A1"
        strokeWidth="1"
      />
      {/* Lado Direito */}
      <rect
        x="163"
        y="160"
        width="12"
        height="38"
        rx="2"
        fill="url(#passVanGlass)"
        stroke="#0369A1"
        strokeWidth="1"
      />
      <rect
        x="163"
        y="204"
        width="12"
        height="38"
        rx="2"
        fill="url(#passVanGlass)"
        stroke="#0369A1"
        strokeWidth="1"
      />
      <rect
        x="163"
        y="248"
        width="12"
        height="38"
        rx="2"
        fill="url(#passVanGlass)"
        stroke="#0369A1"
        strokeWidth="1"
      />
      {/* Vidro Traseiro Duplo */}
      <rect
        x="58"
        y="324"
        width="38"
        height="12"
        rx="2"
        fill="url(#passVanGlass)"
        stroke="#0369A1"
        strokeWidth="1"
      />
      <rect
        x="104"
        y="324"
        width="38"
        height="12"
        rx="2"
        fill="url(#passVanGlass)"
        stroke="#0369A1"
        strokeWidth="1"
      />
    </svg>
  )
}

/**
 * VUC (Veículo Urbano de Carga / Baú Leve, ex: HR, Bongo, Delivery Express):
 * Cabine dianteira avançada separada + Baú retangular sobre chassi.
 */
export function VucSvg({
  className = 'w-full h-full pointer-events-none drop-shadow-lg',
}: VehicleSvgProps) {
  return (
    <svg viewBox="0 0 200 360" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="vucCabine" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#1E293B" />
          <stop offset="50%" stopColor="#475569" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
      </defs>

      {/* Rodas Dianteiras e Traseiras (Traseira rodagem dupla) */}
      <rect
        x="12"
        y="62"
        width="16"
        height="44"
        rx="4"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="172"
        y="62"
        width="16"
        height="44"
        rx="4"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="2"
      />
      {/* Traseira Dupla Esquerda */}
      <rect
        x="8"
        y="265"
        width="12"
        height="46"
        rx="3"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="1.5"
      />
      <rect
        x="22"
        y="265"
        width="12"
        height="46"
        rx="3"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="1.5"
      />
      {/* Traseira Dupla Direita */}
      <rect
        x="166"
        y="265"
        width="12"
        height="46"
        rx="3"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="1.5"
      />
      <rect
        x="180"
        y="265"
        width="12"
        height="46"
        rx="3"
        fill="#0F172A"
        stroke="#475569"
        strokeWidth="1.5"
      />

      {/* Retrovisores salientes tipo caminhão leve */}
      <line x1="24" y1="80" x2="6" y2="76" stroke="#0F172A" strokeWidth="2" />
      <rect
        x="4"
        y="68"
        width="6"
        height="18"
        rx="2"
        fill="#0F172A"
        stroke="#94A3B8"
        strokeWidth="1"
      />
      <line x1="176" y1="80" x2="194" y2="76" stroke="#0F172A" strokeWidth="2" />
      <rect
        x="190"
        y="68"
        width="6"
        height="18"
        rx="2"
        fill="#0F172A"
        stroke="#94A3B8"
        strokeWidth="1"
      />

      {/* CABINE AVANÇADA DO VUC (Curta e reta na frente) */}
      <rect
        x="28"
        y="24"
        width="144"
        height="96"
        rx="10"
        fill="url(#vucCabine)"
        stroke="#0F172A"
        strokeWidth="2.5"
      />
      {/* Para-brisa panorâmico reto */}
      <rect
        x="36"
        y="32"
        width="128"
        height="44"
        rx="6"
        fill="#38BDF8"
        stroke="#0369A1"
        strokeWidth="1.5"
        opacity="0.8"
      />
      {/* Grade e Faróis dianteiros embutidos */}
      <rect
        x="68"
        y="16"
        width="64"
        height="10"
        rx="3"
        fill="#0F172A"
        stroke="#64748B"
        strokeWidth="1"
      />
      <rect
        x="32"
        y="18"
        width="22"
        height="10"
        rx="2"
        fill="#FEF08A"
        stroke="#CA8A04"
        strokeWidth="1"
      />
      <rect
        x="146"
        y="18"
        width="22"
        height="10"
        rx="2"
        fill="#FEF08A"
        stroke="#CA8A04"
        strokeWidth="1"
      />
      {/* Teto Cabine VUC */}
      <rect
        x="40"
        y="78"
        width="120"
        height="38"
        rx="3"
        fill="#334155"
        stroke="#1E293B"
        strokeWidth="1"
      />
      <text x="100" y="100" textAnchor="middle" fill="#94A3B8" fontSize="8" fontWeight="bold">
        CABINE VUC
      </text>

      {/* Vão entre a Cabine e o Baú (Chassi visível) */}
      <line x1="28" y1="124" x2="172" y2="124" stroke="#020617" strokeWidth="4" />
      <rect x="80" y="121" width="40" height="8" fill="#475569" stroke="#0F172A" strokeWidth="1" />

      {/* BAÚ PRISMA RETANGULAR LONGO (y 130 até 346) */}
      <rect
        x="20"
        y="130"
        width="160"
        height="216"
        rx="4"
        fill="#F8FAFC"
        stroke="#0F172A"
        strokeWidth="2.5"
      />
      {/* Frisos e reforços do Baú */}
      <line x1="20" y1="170" x2="180" y2="170" stroke="#CBD5E1" strokeWidth="1.5" />
      <line x1="20" y1="210" x2="180" y2="210" stroke="#CBD5E1" strokeWidth="1.5" />
      <line x1="20" y1="250" x2="180" y2="250" stroke="#CBD5E1" strokeWidth="1.5" />
      <line x1="20" y1="290" x2="180" y2="290" stroke="#CBD5E1" strokeWidth="1.5" />
      <rect
        x="30"
        y="140"
        width="140"
        height="196"
        fill="none"
        stroke="#94A3B8"
        strokeWidth="1"
        strokeDasharray="6 4"
      />
      <text
        x="100"
        y="235"
        textAnchor="middle"
        fill="#0F172A"
        fontSize="12"
        fontWeight="black"
        letterSpacing="1.5"
      >
        BAÚ DE CARGA
      </text>
      <text x="100" y="250" textAnchor="middle" fill="#64748B" fontSize="8">
        VUC URBANO
      </text>

      {/* Portas Traseiras de Encontro do Baú */}
      <line x1="100" y1="334" x2="100" y2="346" stroke="#0F172A" strokeWidth="2.5" />
      {/* Barra de travamento / Trincos */}
      <rect x="88" y="338" width="24" height="5" fill="#475569" stroke="#0F172A" strokeWidth="1" />
      <rect x="22" y="342" width="20" height="6" fill="#EF4444" stroke="#991B1B" strokeWidth="1" />
      <rect x="158" y="342" width="20" height="6" fill="#EF4444" stroke="#991B1B" strokeWidth="1" />

      {/* Para-choque Traseiro Aço / Protetor Ciclista */}
      <rect x="30" y="348" width="140" height="6" rx="2" fill="#0F172A" />

      <text x="100" y="28" textAnchor="middle" fill="#94A3B8" fontSize="7" fontWeight="bold">
        FRENTE
      </text>
      <text x="100" y="344" textAnchor="middle" fill="#94A3B8" fontSize="7" fontWeight="bold">
        TRASEIRA
      </text>
    </svg>
  )
}

/**
 * Caminhão (Toco, Truck, Cavalo Mecânico com Baú/Carroceria grande):
 * Cabine destacada, defletor de ar, tanque lateral, estepe e carroceria/baú pesado.
 */
export function CaminhaoSvg({
  className = 'w-full h-full pointer-events-none drop-shadow-lg',
}: VehicleSvgProps) {
  return (
    <svg viewBox="0 0 200 360" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="truckCab" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#0F172A" />
          <stop offset="50%" stopColor="#334155" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
      </defs>

      {/* Rodas Dianteiras Pesadas */}
      <rect
        x="10"
        y="58"
        width="18"
        height="46"
        rx="4"
        fill="#020617"
        stroke="#475569"
        strokeWidth="2"
      />
      <rect
        x="172"
        y="58"
        width="18"
        height="46"
        rx="4"
        fill="#020617"
        stroke="#475569"
        strokeWidth="2"
      />

      {/* Rodas Traseiras Duplas (Trucado: 2 eixos traseiros) */}
      {/* Eixo Traseiro 1 */}
      <rect
        x="6"
        y="242"
        width="12"
        height="44"
        rx="3"
        fill="#020617"
        stroke="#475569"
        strokeWidth="1.5"
      />
      <rect
        x="20"
        y="242"
        width="12"
        height="44"
        rx="3"
        fill="#020617"
        stroke="#475569"
        strokeWidth="1.5"
      />
      <rect
        x="168"
        y="242"
        width="12"
        height="44"
        rx="3"
        fill="#020617"
        stroke="#475569"
        strokeWidth="1.5"
      />
      <rect
        x="182"
        y="242"
        width="12"
        height="44"
        rx="3"
        fill="#020617"
        stroke="#475569"
        strokeWidth="1.5"
      />
      {/* Eixo Traseiro 2 */}
      <rect
        x="6"
        y="292"
        width="12"
        height="44"
        rx="3"
        fill="#020617"
        stroke="#475569"
        strokeWidth="1.5"
      />
      <rect
        x="20"
        y="292"
        width="12"
        height="44"
        rx="3"
        fill="#020617"
        stroke="#475569"
        strokeWidth="1.5"
      />
      <rect
        x="168"
        y="292"
        width="12"
        height="44"
        rx="3"
        fill="#020617"
        stroke="#475569"
        strokeWidth="1.5"
      />
      <rect
        x="182"
        y="292"
        width="12"
        height="44"
        rx="3"
        fill="#020617"
        stroke="#475569"
        strokeWidth="1.5"
      />

      {/* Retrovisores Grandões bipartidos com espelho de rampa */}
      <line x1="26" y1="74" x2="4" y2="70" stroke="#0F172A" strokeWidth="2.5" />
      <rect
        x="2"
        y="60"
        width="7"
        height="24"
        rx="2"
        fill="#0F172A"
        stroke="#94A3B8"
        strokeWidth="1.2"
      />
      <line x1="174" y1="74" x2="196" y2="70" stroke="#0F172A" strokeWidth="2.5" />
      <rect
        x="191"
        y="60"
        width="7"
        height="24"
        rx="2"
        fill="#0F172A"
        stroke="#94A3B8"
        strokeWidth="1.2"
      />

      {/* CABINE PESADA (Frontal reta, imponente) */}
      <rect
        x="26"
        y="18"
        width="148"
        height="98"
        rx="8"
        fill="url(#truckCab)"
        stroke="#020617"
        strokeWidth="2.5"
      />
      {/* Para-brisa de caminhão */}
      <rect
        x="34"
        y="28"
        width="132"
        height="42"
        rx="4"
        fill="#38BDF8"
        stroke="#0369A1"
        strokeWidth="1.5"
        opacity="0.85"
      />
      {/* Parasol / Quebra-vento superior */}
      <rect
        x="32"
        y="16"
        width="136"
        height="10"
        rx="2"
        fill="#1E293B"
        stroke="#475569"
        strokeWidth="1"
      />

      {/* Defletor de Teto Aerodinâmico */}
      <path
        d="M 40 72 L 160 72 L 152 110 L 48 110 Z"
        fill="#334155"
        stroke="#0F172A"
        strokeWidth="1.2"
      />
      <text x="100" y="95" textAnchor="middle" fill="#CBD5E1" fontSize="8" fontWeight="bold">
        CABINE
      </text>

      {/* Tanque de Combustível Inox e Baterias no Chassi */}
      <rect
        x="8"
        y="145"
        width="12"
        height="50"
        rx="4"
        fill="#94A3B8"
        stroke="#0F172A"
        strokeWidth="1.2"
      />
      <rect
        x="180"
        y="145"
        width="12"
        height="35"
        rx="3"
        fill="#475569"
        stroke="#0F172A"
        strokeWidth="1.2"
      />

      {/* CARROCERIA / BAÚ PESADO (y 120 até 348) */}
      <rect
        x="20"
        y="120"
        width="160"
        height="226"
        rx="4"
        fill="#E2E8F0"
        stroke="#0F172A"
        strokeWidth="2.5"
      />
      {/* Faixas refletivas laterais nas bordas */}
      <rect x="20" y="122" width="3" height="222" fill="#EF4444" />
      <rect x="177" y="122" width="3" height="222" fill="#EF4444" />

      {/* Vigas estruturais e teto corrugado */}
      <line x1="22" y1="165" x2="178" y2="165" stroke="#94A3B8" strokeWidth="2" />
      <line x1="22" y1="210" x2="178" y2="210" stroke="#94A3B8" strokeWidth="2" />
      <line x1="22" y1="255" x2="178" y2="255" stroke="#94A3B8" strokeWidth="2" />
      <line x1="22" y1="300" x2="178" y2="300" stroke="#94A3B8" strokeWidth="2" />
      <text
        x="100"
        y="230"
        textAnchor="middle"
        fill="#0F172A"
        fontSize="13"
        fontWeight="black"
        letterSpacing="2"
      >
        BAÚ DE CARGA
      </text>
      <text x="100" y="246" textAnchor="middle" fill="#64748B" fontSize="9" fontWeight="bold">
        CAMINHÃO PESADO
      </text>

      {/* Para-choque Traseiro Homologado com Faixas Zebradas */}
      <rect
        x="24"
        y="348"
        width="152"
        height="8"
        rx="2"
        fill="#0F172A"
        stroke="#EF4444"
        strokeWidth="1.5"
      />
      <line x1="30" y1="348" x2="40" y2="356" stroke="#FEF08A" strokeWidth="2" />
      <line x1="50" y1="348" x2="60" y2="356" stroke="#FEF08A" strokeWidth="2" />
      <line x1="70" y1="348" x2="80" y2="356" stroke="#FEF08A" strokeWidth="2" />
      <line x1="120" y1="348" x2="130" y2="356" stroke="#FEF08A" strokeWidth="2" />
      <line x1="140" y1="348" x2="150" y2="356" stroke="#FEF08A" strokeWidth="2" />
      <line x1="160" y1="348" x2="170" y2="356" stroke="#FEF08A" strokeWidth="2" />

      {/* Lanternas de caminhão */}
      <rect x="24" y="338" width="18" height="8" fill="#EF4444" stroke="#991B1B" strokeWidth="1" />
      <rect x="158" y="338" width="18" height="8" fill="#EF4444" stroke="#991B1B" strokeWidth="1" />

      <text x="100" y="26" textAnchor="middle" fill="#94A3B8" fontSize="7" fontWeight="bold">
        FRENTE
      </text>
      <text x="100" y="346" textAnchor="middle" fill="#94A3B8" fontSize="7" fontWeight="bold">
        TRASEIRA
      </text>
    </svg>
  )
}

/**
 * Moto / Motocicleta:
 * Guidão transversal, retrovisores, painel/farol, tanque em gota, banco duplo, escape e bagageiro/baú traseiro.
 */
export function MotoSvg({
  className = 'w-full h-full pointer-events-none drop-shadow-lg',
}: VehicleSvgProps) {
  return (
    <svg viewBox="0 0 200 360" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="motoTank" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#1E293B" />
          <stop offset="50%" stopColor="#475569" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
      </defs>

      {/* Pneu Dianteiro Estreito e Longo */}
      <rect
        x="92"
        y="16"
        width="16"
        height="56"
        rx="6"
        fill="#020617"
        stroke="#475569"
        strokeWidth="2"
      />
      {/* Para-lama Dianteiro */}
      <rect
        x="89"
        y="30"
        width="22"
        height="36"
        rx="4"
        fill="#334155"
        stroke="#0F172A"
        strokeWidth="1"
      />

      {/* Farol Dianteiro Redondo / Carenagem */}
      <circle cx="100" cy="74" r="12" fill="#FEF08A" stroke="#CA8A04" strokeWidth="1.5" />
      <circle cx="100" cy="74" r="7" fill="#FFFFFF" opacity="0.8" />

      {/* GUIDÃO TRANSVERSAL COM MANOPLAS E RETROVISORES */}
      <line
        x1="38"
        y1="88"
        x2="162"
        y2="88"
        stroke="#0F172A"
        strokeWidth="6"
        strokeLinecap="round"
      />
      {/* Manopla Esquerda */}
      <rect x="34" y="83" width="18" height="10" rx="2" fill="#020617" />
      <line x1="42" y1="82" x2="32" y2="74" stroke="#475569" strokeWidth="2.5" />
      <circle cx="30" cy="72" r="6" fill="#38BDF8" stroke="#0F172A" strokeWidth="1.5" />
      {/* Manopla Direita */}
      <rect x="148" y="83" width="18" height="10" rx="2" fill="#020617" />
      <line x1="158" y1="82" x2="168" y2="74" stroke="#475569" strokeWidth="2.5" />
      <circle cx="170" cy="72" r="6" fill="#38BDF8" stroke="#0F172A" strokeWidth="1.5" />

      {/* Painel de Instrumentos Digital / Analógico */}
      <rect
        x="88"
        y="82"
        width="24"
        height="12"
        rx="2"
        fill="#020617"
        stroke="#38BDF8"
        strokeWidth="1"
      />

      {/* TANQUE DE COMBUSTÍVEL EM FORMA DE GOTA (y 98 até 164) */}
      <path
        d="M 86 98
           C 70 108, 68 135, 74 154
           C 80 168, 92 172, 100 172
           C 108 172, 120 168, 126 154
           C 132 135, 130 108, 114 98
           Z"
        fill="url(#motoTank)"
        stroke="#0F172A"
        strokeWidth="2"
      />
      {/* Tampa do Tanque */}
      <circle cx="100" cy="122" r="5" fill="#E2E8F0" stroke="#0F172A" strokeWidth="1" />

      {/* Pedaleiras do Piloto */}
      <line
        x1="62"
        y1="185"
        x2="78"
        y2="185"
        stroke="#0F172A"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <line
        x1="122"
        y1="185"
        x2="138"
        y2="185"
        stroke="#0F172A"
        strokeWidth="4"
        strokeLinecap="round"
      />

      {/* ASSENTO / BANCO DUPLO (Piloto e Garupa) */}
      <path
        d="M 82 174
           C 74 185, 72 230, 78 260
           C 84 270, 94 274, 100 274
           C 106 274, 116 270, 122 260
           C 128 230, 126 185, 118 174
           Z"
        fill="#020617"
        stroke="#334155"
        strokeWidth="2"
      />
      {/* Costuras do Banco */}
      <line
        x1="82"
        y1="216"
        x2="118"
        y2="216"
        stroke="#475569"
        strokeWidth="1.5"
        strokeDasharray="3 2"
      />
      <text x="100" y="200" textAnchor="middle" fill="#64748B" fontSize="6">
        PILOTO
      </text>
      <text x="100" y="244" textAnchor="middle" fill="#64748B" fontSize="6">
        GARUPA
      </text>

      {/* Escapamento Lateral Direito */}
      <rect
        x="128"
        y="210"
        width="10"
        height="74"
        rx="4"
        fill="#94A3B8"
        stroke="#0F172A"
        strokeWidth="1.5"
      />
      <ellipse cx="133" cy="284" rx="4" ry="2" fill="#020617" />

      {/* Pneu Traseiro Mais Largo */}
      <rect
        x="88"
        y="278"
        width="24"
        height="60"
        rx="6"
        fill="#020617"
        stroke="#475569"
        strokeWidth="2"
      />

      {/* BAGAGEIRO / BAÚ TRAS/MOTOBOY */}
      <rect
        x="74"
        y="278"
        width="52"
        height="42"
        rx="5"
        fill="#1E293B"
        stroke="#0F172A"
        strokeWidth="2"
      />
      <rect
        x="82"
        y="284"
        width="36"
        height="30"
        fill="none"
        stroke="#64748B"
        strokeWidth="1"
        strokeDasharray="4 2"
      />
      <text x="100" y="302" textAnchor="middle" fill="#E2E8F0" fontSize="7" fontWeight="bold">
        BAÚ / CARGA
      </text>

      {/* Lanterna Traseira e Setas */}
      <circle cx="100" cy="336" r="6" fill="#EF4444" stroke="#991B1B" strokeWidth="1.5" />
      <circle cx="78" cy="336" r="3.5" fill="#F59E0B" stroke="#B45309" strokeWidth="1" />
      <circle cx="122" cy="336" r="3.5" fill="#F59E0B" stroke="#B45309" strokeWidth="1" />

      <text x="100" y="12" textAnchor="middle" fill="#94A3B8" fontSize="7" fontWeight="bold">
        FRENTE
      </text>
      <text x="100" y="352" textAnchor="middle" fill="#94A3B8" fontSize="7" fontWeight="bold">
        TRASEIRA
      </text>
    </svg>
  )
}
