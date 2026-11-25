import React from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Package, Wrench, Trash2, Repeat, Check, Boxes } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { SafeProductImage } from '@/components/products/SafeProductImage'
import { MobileQuantityStepper } from '@/components/mobile/MobileErgonomics'
import { SystemModel } from '@/types/erp'

export interface ProposalFormItemData {
  id?: string
  produtoId: string
  nome: string
  quantidade: number
  unidade: string
  preco: number
  desconto: number
  subtotal: number
  tipo: 'produto' | 'servico'
  foto_url?: string
  sistema_id?: string
  sistema_nome?: string
}

interface SortableProposalItemRowProps {
  id: string
  item: ProposalFormItemData
  itemIndex: number
  envIndex: number
  systemsList: SystemModel[]
  onUpdateItem: (envIdx: number, itemIdx: number, fields: Partial<ProposalFormItemData>) => void
  onRemoveItem: (envIdx: number, itemIdx: number) => void
  onOpenReplaceModal: (envIdx: number, itemIdx: number) => void
}

export function SortableProposalItemRow({
  id,
  item,
  itemIndex,
  envIndex,
  systemsList,
  onUpdateItem,
  onRemoveItem,
  onOpenReplaceModal,
}: SortableProposalItemRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  })

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    zIndex: isDragging ? 50 : 'auto',
    opacity: isDragging ? 0.6 : 1,
  }

  const currentSysObj = item.sistema_id ? systemsList.find((s) => s.id === item.sistema_id) : null
  const currentSysName = item.sistema_nome || currentSysObj?.nome || ''
  const currentSysCor = currentSysObj?.cor || '#0284c7'

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`bg-white p-3 sm:p-2.5 rounded-xl sm:rounded-lg border ${
        isDragging
          ? 'border-teal-500 shadow-lg ring-2 ring-teal-400/40'
          : 'border-slate-200 shadow-2xs hover:border-slate-300'
      } transition-colors`}
    >
      {/* ========================================================
          LAYOUT DESKTOP (sm: ≥640px) - GRID EM LINHA ÚNICA COM DRAG HANDLE
          ======================================================== */}
      <div className="hidden sm:grid sm:grid-cols-12 sm:gap-2 sm:items-center text-xs">
        {/* Coluna 1 a 7 (58%): Grip + Foto + Posição + Descrição + Tipo Badge + Dropdown Sistema */}
        <div className="sm:col-span-7 flex items-center gap-1.5 min-w-0">
          {/* Drag Handle Desktop / Touch com target generoso */}
          <button
            type="button"
            {...attributes}
            {...listeners}
            className="p-1 text-slate-400 hover:text-teal-700 hover:bg-slate-100 rounded cursor-grab active:cursor-grabbing touch-none shrink-0"
            title="Clique e arraste para reordenar"
            aria-label="Arrastar para reordenar"
          >
            <GripVertical className="h-4 w-4" />
          </button>

          {/* Badge discreto com número da posição */}
          <span className="font-mono text-[10px] font-bold text-slate-400 w-5 text-center shrink-0">
            #{itemIndex + 1}
          </span>

          {item.foto_url ? (
            <SafeProductImage
              src={item.foto_url}
              alt={item.nome}
              className="h-8 w-8 rounded-md border border-slate-200 object-cover shrink-0"
              fallbackClassName="h-8 w-8 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0"
              iconSize="sm"
            />
          ) : (
            <div
              className={`h-8 w-8 rounded-md flex items-center justify-center shrink-0 border text-[10px] ${
                item.tipo === 'servico'
                  ? 'bg-purple-50 border-purple-200 text-purple-700'
                  : 'bg-teal-50 border-teal-200 text-teal-700'
              }`}
              title={item.tipo === 'servico' ? 'Serviço Prestado' : 'Produto Físico'}
            >
              {item.tipo === 'servico' ? (
                <Wrench className="h-3.5 w-3.5" />
              ) : (
                <Package className="h-3.5 w-3.5" />
              )}
            </div>
          )}

          <div className="flex-1 min-w-0 flex items-center gap-1.5">
            <Input
              value={item.nome}
              onChange={(e) =>
                onUpdateItem(envIndex, itemIndex, {
                  nome: e.target.value,
                })
              }
              placeholder="Descrição do item no ambiente..."
              className="h-8 text-xs bg-white font-medium flex-1 min-w-0"
            />
            <Badge
              variant="outline"
              className={`text-[9px] px-1.5 py-0.5 h-5 font-semibold shrink-0 uppercase border ${
                item.tipo === 'servico'
                  ? 'border-purple-300 text-purple-800 bg-purple-50'
                  : 'border-teal-300 text-teal-800 bg-teal-50'
              }`}
            >
              {item.tipo === 'servico' ? 'Serv' : 'Prod'}
            </Badge>

            {/* Botão de classificação por sistema (DropdownMenu) */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border shrink-0 transition-colors max-w-[125px] truncate ${
                    currentSysName
                      ? 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                      : 'bg-slate-50/70 border-dashed border-slate-300 text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                  }`}
                  title={`Classificação de sistema: ${currentSysName || 'Sem sistema (Geral)'}`}
                >
                  {currentSysName ? (
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: currentSysCor }}
                    />
                  ) : (
                    <Boxes className="h-3 w-3 text-slate-400 shrink-0" />
                  )}
                  <span className="truncate">{currentSysName || 'Sem sistema'}</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-52">
                <DropdownMenuLabel className="text-[11px] font-semibold text-slate-500 uppercase">
                  Classificar Sistema
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() =>
                    onUpdateItem(envIndex, itemIndex, {
                      sistema_id: '',
                      sistema_nome: '',
                    })
                  }
                  className="text-xs flex items-center justify-between"
                >
                  <span className="italic text-slate-600">Sem sistema (Geral)</span>
                  {!currentSysName && <Check className="h-3.5 w-3.5 text-teal-600" />}
                </DropdownMenuItem>
                {systemsList.map((s) => (
                  <DropdownMenuItem
                    key={s.id}
                    onClick={() =>
                      onUpdateItem(envIndex, itemIndex, {
                        sistema_id: s.id,
                        sistema_nome: s.nome,
                      })
                    }
                    className="text-xs flex items-center justify-between"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: s.cor || '#0284c7' }}
                      />
                      <span className="truncate">{s.nome}</span>
                    </div>
                    {(item.sistema_id === s.id || currentSysName === s.nome) && (
                      <Check className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                    )}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Coluna 8 a 12 (42%): Qtd + Unit + Subtotal + Ações (Trocar e Excluir) */}
        <div className="sm:col-span-5 flex items-center justify-end gap-1.5">
          <MobileQuantityStepper
            value={item.quantidade}
            min={0.01}
            step={1}
            unitLabel={item.unidade}
            onChange={(newQty) =>
              onUpdateItem(envIndex, itemIndex, {
                quantidade: newQty,
              })
            }
          />

          <div className="flex items-center gap-1 shrink-0 w-20">
            <div className="relative flex-1">
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={isNaN(item.preco) || item.preco === 0 ? '' : item.preco}
                onChange={(e) => {
                  const val = e.target.value === '' ? 0 : parseFloat(e.target.value)
                  onUpdateItem(envIndex, itemIndex, {
                    preco: isNaN(val) ? 0 : val,
                  })
                }}
                placeholder="0,00"
                title="Preço unitário editável"
                className="h-8 px-1.5 text-xs bg-white text-right font-mono font-semibold"
              />
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0 w-20">
            <div className="relative flex-1">
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={isNaN(item.subtotal) || item.subtotal === 0 ? '' : item.subtotal}
                onChange={(e) => {
                  const newSub = e.target.value === '' ? 0 : parseFloat(e.target.value)
                  const safeSub = isNaN(newSub) ? 0 : Math.max(0, newSub)
                  const qty = item.quantidade > 0 ? item.quantidade : 1
                  const recalculatedPreco = Math.round((safeSub / qty) * 100) / 100
                  onUpdateItem(envIndex, itemIndex, {
                    preco: recalculatedPreco,
                    subtotal: safeSub,
                  })
                }}
                placeholder="0,00"
                title="Subtotal editável do item (atualiza o preço unitário proporcional)"
                className="h-8 px-1.5 text-xs bg-white text-right font-mono font-bold text-slate-900 border-slate-300"
              />
            </div>
          </div>

          {/* BOTÃO TROCAR ITEM (substituição mantendo a posição) */}
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => onOpenReplaceModal(envIndex, itemIndex)}
            className="h-8 w-8 text-slate-600 hover:text-teal-800 hover:bg-teal-50 border-slate-200 rounded-lg shrink-0"
            title="Trocar item desta posição por outro produto do catálogo"
            aria-label={`Trocar item ${itemIndex + 1} (${item.nome || 'sem nome'}) por outro do catálogo`}
          >
            <Repeat className="h-3.5 w-3.5" />
          </Button>

          {/* Botão Excluir */}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onRemoveItem(envIndex, itemIndex)}
            className="h-8 w-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg shrink-0"
            title="Remover item do ambiente"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* ========================================================
          LAYOUT MOBILE (sm:hidden, ≤768px / celular)
          Ergonomia Agenda Boa: Grip touch + número de posição +
          informações bem distribuídas, sem corte de texto e com valores 100% visíveis.
          ======================================================== */}
      <div className="sm:hidden space-y-2.5">
        {/* Barra superior Mobile: Grip de Arrastar + Posição + Ações (Trocar + Excluir) */}
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
          <div className="flex items-center gap-1.5 min-w-0">
            {/* Grip touch generoso para arrastar no celular com o dedo */}
            <button
              type="button"
              {...attributes}
              {...listeners}
              className="flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 active:bg-teal-100 text-slate-700 active:text-teal-900 rounded-md text-xs font-bold touch-none cursor-grab active:cursor-grabbing border border-slate-200"
              title="Toque e segure para arrastar e reordenar"
              aria-label="Toque e segure para reordenar"
            >
              <GripVertical className="h-4 w-4 text-slate-500" />
              <span>#{itemIndex + 1}</span>
              <span className="text-[10px] text-slate-400 font-normal ml-0.5">Arrastar</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            {/* Botão de Trocar Item no Celular */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenReplaceModal(envIndex, itemIndex)}
              className="h-8 px-2 text-xs font-semibold text-teal-800 bg-teal-50/70 border-teal-200 hover:bg-teal-100 flex items-center gap-1 rounded-lg"
              title="Trocar item desta posição"
              aria-label={`Trocar item ${itemIndex + 1} (${item.nome || 'sem nome'}) por outro do catálogo`}
            >
              <Repeat className="h-3.5 w-3.5 text-teal-700" />
              <span>Trocar</span>
            </Button>

            {/* Botão de Excluir */}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onRemoveItem(envIndex, itemIndex)}
              className="h-8 w-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg shrink-0"
              title="Remover item do ambiente"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Linha 1 Mobile: Foto + Descrição completa */}
        <div className="flex items-start gap-2">
          {item.foto_url ? (
            <SafeProductImage
              src={item.foto_url}
              alt={item.nome}
              className="h-10 w-10 rounded-lg border border-slate-200 object-cover shrink-0 mt-0.5"
              fallbackClassName="h-10 w-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5"
              iconSize="md"
            />
          ) : (
            <div
              className={`h-10 w-10 rounded-lg flex items-center justify-center shrink-0 border mt-0.5 ${
                item.tipo === 'servico'
                  ? 'bg-purple-50 border-purple-200 text-purple-700'
                  : 'bg-teal-50 border-teal-200 text-teal-700'
              }`}
              title={item.tipo === 'servico' ? 'Serviço Prestado' : 'Produto Físico'}
            >
              {item.tipo === 'servico' ? (
                <Wrench className="h-4 w-4" />
              ) : (
                <Package className="h-4 w-4" />
              )}
            </div>
          )}

          {/* Nome COMPLETO do item com quebra de linha natural */}
          <div className="flex-1 min-w-0">
            <textarea
              rows={2}
              value={item.nome}
              onChange={(e) =>
                onUpdateItem(envIndex, itemIndex, {
                  nome: e.target.value,
                })
              }
              placeholder="Descrição completa do item..."
              className="w-full text-xs font-semibold text-slate-900 bg-slate-50/70 focus:bg-white border border-slate-200 focus:border-teal-500 rounded-lg p-2 resize-none focus:outline-hidden leading-snug"
            />
          </div>
        </div>

        {/* Linha 2 Mobile: Badge Tipo + Classificar Sistema */}
        <div className="flex items-center gap-2 pl-0.5">
          <Badge
            variant="outline"
            className={`text-[10px] px-2 py-0.5 h-6 font-semibold shrink-0 uppercase border ${
              item.tipo === 'servico'
                ? 'border-purple-300 text-purple-800 bg-purple-50'
                : 'border-teal-300 text-teal-800 bg-teal-50'
            }`}
          >
            {item.tipo === 'servico' ? 'Serviço' : 'Produto'}
          </Badge>

          {/* Botão de classificação por sistema */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border shrink-0 transition-colors max-w-[220px] truncate ${
                  currentSysName
                    ? 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                    : 'bg-slate-50/70 border-dashed border-slate-300 text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                }`}
                title={`Classificação de sistema: ${currentSysName || 'Sem sistema (Geral)'}`}
              >
                {currentSysName ? (
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: currentSysCor }}
                  />
                ) : (
                  <Boxes className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                )}
                <span className="truncate">{currentSysName || 'Sem sistema'}</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuLabel className="text-[11px] font-semibold text-slate-500 uppercase">
                Classificar Sistema
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() =>
                  onUpdateItem(envIndex, itemIndex, {
                    sistema_id: '',
                    sistema_nome: '',
                  })
                }
                className="text-xs flex items-center justify-between"
              >
                <span className="italic text-slate-600">Sem sistema (Geral)</span>
                {!currentSysName && <Check className="h-3.5 w-3.5 text-teal-600" />}
              </DropdownMenuItem>
              {systemsList.map((s) => (
                <DropdownMenuItem
                  key={s.id}
                  onClick={() =>
                    onUpdateItem(envIndex, itemIndex, {
                      sistema_id: s.id,
                      sistema_nome: s.nome,
                    })
                  }
                  className="text-xs flex items-center justify-between"
                >
                  <div className="flex items-center gap-2 truncate">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: s.cor || '#0284c7' }}
                    />
                    <span className="truncate">{s.nome}</span>
                  </div>
                  {(item.sistema_id === s.id || currentSysName === s.nome) && (
                    <Check className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Linha 3 Mobile: Stepper QTD + Unitário + Total sem cortes */}
        <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 bg-slate-50/60 p-1.5 rounded-lg border border-slate-100">
            <span className="text-[11px] uppercase font-bold text-slate-600">Quantidade:</span>
            <MobileQuantityStepper
              value={item.quantidade}
              min={0.01}
              step={1}
              unitLabel={item.unidade}
              onChange={(newQty) =>
                onUpdateItem(envIndex, itemIndex, {
                  quantidade: newQty,
                })
              }
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            {/* Preço Unitário */}
            <div className="bg-slate-50/60 p-2 rounded-lg border border-slate-100 space-y-1">
              <span className="text-[10px] uppercase font-bold text-slate-500 block">
                Unitário (R$)
              </span>
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={isNaN(item.preco) || item.preco === 0 ? '' : item.preco}
                onChange={(e) => {
                  const val = e.target.value === '' ? 0 : parseFloat(e.target.value)
                  onUpdateItem(envIndex, itemIndex, {
                    preco: isNaN(val) ? 0 : val,
                  })
                }}
                placeholder="0,00"
                title="Preço unitário editável"
                className="h-10 text-sm bg-white text-right font-mono font-semibold px-2 border-slate-300"
              />
            </div>

            {/* Subtotal da Linha */}
            <div className="bg-teal-50/40 p-2 rounded-lg border border-teal-100 space-y-1">
              <span className="text-[10px] uppercase font-bold text-teal-800 block">
                Total (R$)
              </span>
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={isNaN(item.subtotal) || item.subtotal === 0 ? '' : item.subtotal}
                onChange={(e) => {
                  const newSub = e.target.value === '' ? 0 : parseFloat(e.target.value)
                  const safeSub = isNaN(newSub) ? 0 : Math.max(0, newSub)
                  const qty = item.quantidade > 0 ? item.quantidade : 1
                  const recalculatedPreco = Math.round((safeSub / qty) * 100) / 100
                  onUpdateItem(envIndex, itemIndex, {
                    preco: recalculatedPreco,
                    subtotal: safeSub,
                  })
                }}
                placeholder="0,00"
                title="Subtotal editável do item (atualiza o preço unitário proporcional)"
                className="h-10 text-sm bg-white text-right font-mono font-bold text-slate-900 px-2 border-teal-300 focus:border-teal-500"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
