// Holerite visual (Fase 3 do DP) — layout de folha brasileira padrão,
// pronto para impressão/PDF via window.print().
// Dados vindos de folhaFechamentoService.montarHolerite (folha_calculo +
// folha_fechamento). FGTS destacado como informação (não desconta).

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { HoleriteData, HoleriteLinha } from '@/services/folhaFechamentoService'
import { formatBrl } from '@/services/folhaFechamentoService'

const brl = formatBrl

const LinhaHolerite = ({ linha, sinal }: { linha: HoleriteLinha; sinal?: '+' | '-' }) => (
  <div className="flex items-baseline justify-between gap-3 py-1 border-b border-dashed border-slate-200 last:border-0">
    <div className="min-w-0">
      <span className="text-sm text-slate-800">{linha.rotulo}</span>
      {linha.referencia && (
        <span className="ml-2 text-[11px] text-slate-500">{linha.referencia}</span>
      )}
    </div>
    <span className="shrink-0 tabular-nums text-sm font-medium text-slate-900">
      {sinal === '-' ? '− ' : sinal === '+' ? '+ ' : ''}
      {brl(linha.valor)}
    </span>
  </div>
)

export interface HoleriteVisualProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  holerite: HoleriteData | null
  empresa?: { nome: string; cnpj: string }
}

export function HoleriteVisual({ open, onOpenChange, holerite, empresa }: HoleriteVisualProps) {
  if (!holerite) return null

  const emp = empresa ?? { nome: 'RD Engenharia', cnpj: '' }

  const imprimir = () => window.print()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto print:max-h-none print:overflow-visible print:border-0 print:shadow-none">
        <DialogHeader className="print:hidden">
          <DialogTitle className="flex items-center gap-2">
            Holerite — {holerite.nome} · {holerite.competencia}
            {holerite.fechado && (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                FECHADA
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className="rounded-xl border border-slate-300 bg-white p-5 print:rounded-none print:border-0 print:p-0">
          {/* ---- Cabeçalho ---- */}
          <div className="flex flex-col gap-1 border-b-2 border-slate-800 pb-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-lg font-black tracking-tight text-slate-900">{emp.nome}</p>
                {emp.cnpj && <p className="text-xs text-slate-600">CNPJ: {emp.cnpj}</p>}
              </div>
              <div className="text-right">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                  Contracheque
                </p>
                <p className="text-sm font-bold text-slate-900">{holerite.competencia}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 pt-2 text-xs sm:grid-cols-4">
              <div>
                <span className="block text-slate-500">Colaborador</span>
                <span className="font-semibold text-slate-900">{holerite.nome}</span>
              </div>
              <div>
                <span className="block text-slate-500">Tipo de contratação</span>
                <span className="font-semibold text-slate-900">{holerite.tipoContratacao}</span>
              </div>
              <div>
                <span className="block text-slate-500">Salário base</span>
                <span className="font-semibold tabular-nums text-slate-900">
                  {brl(holerite.salarioBase)}
                </span>
              </div>
              <div>
                <span className="block text-slate-500">Situação</span>
                <span
                  className={`font-semibold ${holerite.fechado ? 'text-emerald-700' : 'text-amber-600'}`}
                >
                  {holerite.fechado ? 'Fechada' : 'Aberta (prévia)'}
                </span>
              </div>
            </div>
          </div>

          {/* ---- Proventos e Descontos ---- */}
          <div className="grid grid-cols-1 gap-4 py-3 sm:grid-cols-2">
            <div>
              <p className="mb-1 text-xs font-black uppercase tracking-wider text-slate-700">
                Proventos
              </p>
              {holerite.proventos.map((l, i) => (
                <LinhaHolerite key={`p-${i}`} linha={l} sinal="+" />
              ))}
              <div className="mt-1 flex justify-between border-t border-slate-300 pt-1 text-sm font-bold text-slate-900">
                <span>Total bruto</span>
                <span className="tabular-nums">{brl(holerite.totalProventos)}</span>
              </div>
            </div>
            <div>
              <p className="mb-1 text-xs font-black uppercase tracking-wider text-slate-700">
                Descontos
              </p>
              {holerite.descontos.length === 0 ? (
                <p className="py-1 text-xs text-slate-500">Nenhum desconto na competência.</p>
              ) : (
                holerite.descontos.map((l, i) => (
                  <LinhaHolerite key={`d-${i}`} linha={l} sinal="-" />
                ))
              )}
              <div className="mt-1 flex justify-between border-t border-slate-300 pt-1 text-sm font-bold text-slate-900">
                <span>Total descontos</span>
                <span className="tabular-nums">{brl(holerite.totalDescontos)}</span>
              </div>
            </div>
          </div>

          {/* ---- FGTS (informação) ---- */}
          {holerite.fgtsInfo && (
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700 print:bg-white">
              <span className="font-semibold">FGTS do mês (informativo): </span>
              <span className="tabular-nums font-bold">{brl(holerite.fgtsInfo.valor)}</span>
              {holerite.fgtsInfo.referencia && (
                <span className="ml-1 text-xs text-slate-500">
                  ({holerite.fgtsInfo.referencia})
                </span>
              )}
              <span className="ml-1 text-xs">— depositado, não descontado do salário.</span>
            </div>
          )}

          {/* ---- Líquido ---- */}
          <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-900 px-4 py-3 text-white print:bg-slate-900">
            <span className="text-sm font-black uppercase tracking-widest">Valor líquido</span>
            <span className="text-xl font-black tabular-nums">{brl(holerite.valorLiquido)}</span>
          </div>

          <p className="mt-2 text-[10px] text-slate-500">
            {holerite.fechado
              ? `Competência fechada em ${holerite.dataFechamento ? new Date(holerite.dataFechamento).toLocaleDateString('pt-BR') : '—'} por ${holerite.fechadoPor || 'DP'}.`
              : 'Prévia — competência ainda ABERTA; valores podem mudar até o fechamento.'}
          </p>
        </div>

        <div className="flex justify-end gap-2 print:hidden">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
          <Button size="sm" onClick={imprimir}>
            Imprimir / PDF
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default HoleriteVisual
