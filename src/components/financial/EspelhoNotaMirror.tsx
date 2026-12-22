/**
 * Espelho completo da nota fiscal (v0.0.1154) — peça VISUAL apenas.
 *
 * Blocos reutilizáveis do espelho: cada seção espelha um grupo de campos do
 * payload real (mesmos nomes/títulos que a nota traz). NÃO calcula nada:
 * recebe os valores já montados pelo EspelhoNotaModal, que lê as MESMAS
 * coleções que o backend usa na transmissão (invoices, invoice_items,
 * company_settings, customers).
 */
import { Badge } from '@/components/ui/badge'
import { formatCurrency } from '@/lib/formatters'

export function EspelhoSecao({
  titulo,
  children,
  className = '',
  defaultOpen = false,
}: {
  titulo: string
  children: React.ReactNode
  className?: string
  defaultOpen?: boolean
}) {
  return (
    <details
      open={defaultOpen}
      className={'rounded-lg border border-slate-200 bg-white overflow-hidden ' + (className || '')}
    >
      <summary className="cursor-pointer select-none list-none px-3 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2 active:bg-slate-200">
        <span className="text-[11px] font-bold uppercase text-slate-600 tracking-wide">
          {titulo}
        </span>
        <span className="text-[10px] text-slate-400 font-medium">abrir/fechar ▾</span>
      </summary>
      <div className="p-3 space-y-1.5">{children}</div>
    </details>
  )
}

export function EspelhoCampo({
  rotulo,
  valor,
  destaque = false,
  full = false,
}: {
  rotulo: string
  valor: string | number | null | undefined
  destaque?: boolean
  full?: boolean
}) {
  const v =
    valor === undefined || valor === null || String(valor).trim() === '' ? '—' : String(valor)
  return (
    <div className={full ? 'col-span-full' : ''}>
      <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">{rotulo}</p>
      <p
        className={
          'text-xs leading-snug break-words ' +
          (destaque ? 'font-bold text-slate-900' : 'text-slate-800 font-medium')
        }
      >
        {v}
      </p>
    </div>
  )
}

export function EspelhoGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2">{children}</div>
}

export function EspelhoLinha({
  rotulo,
  valor,
  forte = false,
  cor = 'text-slate-900',
}: {
  rotulo: string
  valor: string
  forte?: boolean
  cor?: string
}) {
  return (
    <div className="flex justify-between items-center gap-2">
      <span className="text-[11px] font-semibold text-slate-600">{rotulo}</span>
      <span className={'font-mono text-xs ' + (forte ? 'font-bold ' : '') + cor}>{valor}</span>
    </div>
  )
}

/** Linha de item de PRODUTO (NF-e): código, descrição, NCM, CFOP, CST/CSOSN, qtd, vlr unit, total, desconto */
export function EspelhoItemNfe({
  indice,
  codigo,
  descricao,
  ncm,
  cfop,
  csosn,
  quantidade,
  valorUnitario,
  desconto,
  total,
}: {
  indice: number
  codigo?: string
  descricao: string
  ncm?: string
  cfop?: string
  csosn?: string
  quantidade: number
  valorUnitario: number
  desconto?: number
  total: number
}) {
  return (
    <div className="border-b border-slate-100 last:border-b-0 py-2 space-y-1">
      <p className="text-xs font-semibold text-slate-900 leading-snug">
        <span className="text-slate-400 font-mono mr-1">
          {String(indice + 1).padStart(2, '0')}.
        </span>
        {descricao}
      </p>
      <div className="flex flex-wrap gap-1">
        {codigo && (
          <Badge variant="outline" className="text-[9px] px-1 py-0 font-mono">
            Cód. {codigo}
          </Badge>
        )}
        {ncm && (
          <Badge variant="outline" className="text-[9px] px-1 py-0 font-mono">
            NCM {ncm}
          </Badge>
        )}
        {cfop && (
          <Badge variant="outline" className="text-[9px] px-1 py-0 font-mono">
            CFOP {cfop}
          </Badge>
        )}
        {csosn && (
          <Badge variant="outline" className="text-[9px] px-1 py-0 font-mono">
            {csosn}
          </Badge>
        )}
      </div>
      <div className="grid grid-cols-4 gap-1 text-[11px] font-mono text-slate-700">
        <div>
          <span className="block text-[9px] text-slate-400 font-sans">Qtd</span>
          {quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
        </div>
        <div>
          <span className="block text-[9px] text-slate-400 font-sans">Vlr unit.</span>
          {formatCurrency(valorUnitario)}
        </div>
        {desconto !== undefined && desconto > 0 ? (
          <div>
            <span className="block text-[9px] text-slate-400 font-sans">Desc.</span>
            <span className="text-red-600">− {formatCurrency(desconto)}</span>
          </div>
        ) : null}
        <div className="text-right">
          <span className="block text-[9px] text-slate-400 font-sans">Total</span>
          <span className="font-bold text-slate-900">{formatCurrency(total)}</span>
        </div>
      </div>
    </div>
  )
}

/** Linha de item de SERVIÇO (NFS-e): descrição, código tributário municipal / LC 116 */
export function EspelhoItemNfse({
  indice,
  descricao,
  codigoMunicipal,
  lc116,
  quantidade,
  valorUnitario,
  total,
}: {
  indice: number
  descricao: string
  codigoMunicipal?: string
  lc116?: string
  quantidade: number
  valorUnitario: number
  total: number
}) {
  return (
    <div className="border-b border-slate-100 last:border-b-0 py-2 space-y-1">
      <p className="text-xs font-semibold text-slate-900 leading-snug">
        <span className="text-slate-400 font-mono mr-1">
          {String(indice + 1).padStart(2, '0')}.
        </span>
        {descricao}
      </p>
      <div className="flex flex-wrap gap-1">
        {codigoMunicipal && (
          <Badge variant="outline" className="text-[9px] px-1 py-0 font-mono">
            Cód. trib. mun. {codigoMunicipal}
          </Badge>
        )}
        {lc116 && (
          <Badge variant="outline" className="text-[9px] px-1 py-0 font-mono">
            LC 116 {lc116}
          </Badge>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1 text-[11px] font-mono text-slate-700">
        <div>
          <span className="block text-[9px] text-slate-400 font-sans">Qtd</span>
          {quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}
        </div>
        <div>
          <span className="block text-[9px] text-slate-400 font-sans">Vlr unit.</span>
          {formatCurrency(valorUnitario)}
        </div>
        <div className="text-right">
          <span className="block text-[9px] text-slate-400 font-sans">Total</span>
          <span className="font-bold text-slate-900">{formatCurrency(total)}</span>
        </div>
      </div>
    </div>
  )
}
