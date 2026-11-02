import React, { useState } from 'react'
import {
  Plus,
  Trash2,
  Download,
  Package,
  Wrench,
  AlertCircle,
  Sparkles,
  PlusCircle,
  HelpCircle,
  CheckCircle2,
  Info,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { formatCurrency } from '@/lib/formatters'
import { ContractItemComposition, ProductModel } from '@/types/erp'
import { ProductCombobox } from '@/components/products/ProductCombobox'

import { ImportProposalItemsModal, ProposalImportMode } from './ImportProposalItemsModal'

interface ContractItemsCompositionCardProps {
  items: ContractItemComposition[]
  onChange: (items: ContractItemComposition[]) => void
  products: ProductModel[]
  propostaId?: string
  propostaNumero?: string
  onImportPropostaItems?: (mode: ProposalImportMode) => Promise<void>
  loadingImport?: boolean
  valorMensalContrato?: number
  onSyncValorMensal?: (totalItens: number) => void
  isLocacao?: boolean
}

export function ContractItemsCompositionCard({
  items,
  onChange,
  products,
  propostaId,
  propostaNumero,
  onImportPropostaItems,
  loadingImport,
  valorMensalContrato,
  onSyncValorMensal,
  isLocacao = false,
}: ContractItemsCompositionCardProps) {
  const [modalImportOpen, setModalImportOpen] = useState(false)
  const handleAddItemFromProduct = (productId: string) => {
    if (!productId) return
    const prod = products.find((p) => p.id === productId)
    if (!prod) return

    const prodTipoStr = String(prod.tipo || '')
      .toLowerCase()
      .trim()
    const isServico =
      prodTipoStr === 'serviço' ||
      prodTipoStr === 'servico' ||
      Boolean(!prod.ncm && (prod.lc116 || (prod as any).codigo_servico_municipal))

    const newItem: ContractItemComposition = {
      id: 'item_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      produtoId: prod.id,
      tipo_item: isServico ? 'servico' : 'produto',
      nome: prod.nome || 'Item Recorrente',
      quantidade: 1,
      preco: Number(prod.preco_venda || 0),
      subtotal: Number(prod.preco_venda || 0),
      cobrar_mensalmente: true,
      informativo: false,
      ncm: isServico ? '' : prod.ncm || '',
      cfop: isServico ? '' : prod.cfop || '5.102',
      codigo_municipal: isServico
        ? (prod as any).codigo_servico_municipal || prod.codigo_municipal || ''
        : '',
      lc116: isServico ? prod.lc116 || '14.01' : '',
      cnae: isServico ? prod.cnae || '' : '',
    }

    onChange([...items, newItem])
  }

  const handleAddManualItem = (e: React.MouseEvent, tipo: 'servico' | 'produto') => {
    e.preventDefault()
    e.stopPropagation()
    const isServico = tipo === 'servico'
    const newItem: ContractItemComposition = {
      id: 'item_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      tipo_item: tipo,
      nome: isServico ? 'Prestação de Serviço Mensal' : 'Equipamento / Material Recorrente',
      quantidade: 1,
      preco: 0,
      subtotal: 0,
      cobrar_mensalmente: true,
      informativo: false,
      ncm: isServico ? '' : '85258019',
      cfop: isServico ? '' : '5.102',
      codigo_municipal: isServico ? '07498' : '',
      lc116: isServico ? '14.01' : '',
      cnae: isServico ? '' : '',
    }
    onChange([...items, newItem])
  }

  const handleUpdateItem = (index: number, patch: Partial<ContractItemComposition>) => {
    const next = items.map((it, idx) => {
      if (idx !== index) return it
      const updated = { ...it, ...patch }
      const qtd = Number(updated.quantidade) || 0
      const preco = Number(updated.preco) || 0
      updated.subtotal = Math.round(qtd * preco * 100) / 100
      return updated
    })
    onChange(next)
  }

  const handleRemoveItem = (index: number) => {
    onChange(items.filter((_, idx) => idx !== index))
  }

  // Apenas itens marcados como cobrar_mensalmente entram no faturamento mensal
  const itensCobrados = items.filter(
    (it) => it.cobrar_mensalmente !== false && it.informativo !== true,
  )
  const itensInformativos = items.filter(
    (it) => it.cobrar_mensalmente === false || it.informativo === true,
  )

  const totalServicos = itensCobrados
    .filter((it) => it.tipo_item === 'servico')
    .reduce((acc, it) => acc + (Number(it.subtotal) || 0), 0)

  const totalProdutos = itensCobrados
    .filter((it) => it.tipo_item === 'produto')
    .reduce((acc, it) => acc + (Number(it.subtotal) || 0), 0)

  const totalGeral = Math.round((totalServicos + totalProdutos) * 100) / 100
  const temDivergenciaValor =
    !isLocacao &&
    valorMensalContrato !== undefined &&
    valorMensalContrato > 0 &&
    itensCobrados.length > 0 &&
    Math.abs(totalGeral - valorMensalContrato) > 0.05

  return (
    <Card className="border-teal-200 shadow-sm bg-white">
      <CardHeader className="pb-3 border-b border-teal-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-teal-700" />
            <CardTitle className="text-sm font-semibold text-slate-900">
              Composição de Itens do Contrato (Faturamento Mensal)
            </CardTitle>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Cadastre as linhas recorrentes que instruirão a fatura mensal e as notas fiscais (NFS-e
            de serviços e NF-e de materiais, mantidas separadas).{' '}
            <span className="font-semibold text-teal-800">
              Itens informativos não entram na nota mensal.
            </span>
          </p>
        </div>

        {/* Botão de Importar Itens da Proposta quando vinculado */}
        {Boolean(propostaId) && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={loadingImport}
            onClick={() => setModalImportOpen(true)}
            className="h-8 text-xs border-teal-300 text-teal-800 hover:bg-teal-50 gap-1.5 shrink-0"
          >
            <Download className="h-3.5 w-3.5 text-teal-600" />
            Importar itens da proposta {propostaNumero ? `(${propostaNumero})` : ''}
          </Button>
        )}
      </CardHeader>

      {/* Modal de Escolha de Modo de Importação (Substituir ou Acrescentar) */}
      {Boolean(propostaId) && onImportPropostaItems && (
        <ImportProposalItemsModal
          open={modalImportOpen}
          onOpenChange={setModalImportOpen}
          propostaNumero={propostaNumero}
          currentItemsCount={items.length}
          loading={loadingImport}
          onConfirm={async (mode) => {
            await onImportPropostaItems(mode)
          }}
        />
      )}

      <CardContent className="pt-4 space-y-4">
        {/* AVISO QUANDO FOR CONTRATO DE LOCAÇÃO */}
        {isLocacao && (
          <div className="p-3 rounded-lg border border-blue-200 bg-blue-50/80 text-xs text-blue-900 flex items-start gap-2.5">
            <Info className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-blue-950">
                Contrato de locação: a nota mensal é gerada com o valor mensal do contrato,
                independentemente dos itens informativos.
              </p>
              <p className="text-[11px] text-blue-800">
                Os itens listados abaixo servem como discriminação dos equipamentos locados e de
                patrimônio, sem alterar o valor fixo da nota mensal de locação.
              </p>
            </div>
          </div>
        )}

        {/* Seção de Adição de Itens (Opção 1: Manual / Catálogo e Opção 2: Importar da Proposta) */}
        <div className="p-3 bg-slate-50/80 rounded-lg border border-slate-200 flex flex-col md:flex-row items-stretch md:items-center gap-2">
          <div className="flex-1">
            <ProductCombobox
              products={products}
              allProducts={products}
              onSelectProduct={(val) => {
                if (val) handleAddItemFromProduct(val)
              }}
              placeholder="Buscar produto ou serviço do catálogo para adicionar..."
            />
          </div>
          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={(e) => handleAddManualItem(e, 'servico')}
              className="h-9 text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50 gap-1"
              title="Adicionar linha manual de serviço recorrente"
            >
              <Wrench className="h-3 w-3" /> + Serviço Manual
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={(e) => handleAddManualItem(e, 'produto')}
              className="h-9 text-xs border-amber-200 text-amber-800 hover:bg-amber-50 gap-1"
              title="Adicionar linha manual de material/equipamento recorrente"
            >
              <Package className="h-3 w-3" /> + Material Manual
            </Button>
            {Boolean(propostaId) && onImportPropostaItems && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loadingImport}
                onClick={() => setModalImportOpen(true)}
                className="h-9 text-xs border-teal-300 text-teal-800 hover:bg-teal-50 gap-1"
                title="Importar linhas da proposta vinculada (acrescentando ou substituindo)"
              >
                <Download className="h-3 w-3 text-teal-600" /> Importar da Proposta
              </Button>
            )}
          </div>
        </div>

        {/* Lista / Tabela de Itens */}
        {items.length === 0 ? (
          <div className="p-6 text-center border border-dashed rounded-lg border-slate-200 bg-slate-50/40 space-y-2.5">
            <AlertCircle className="h-6 w-6 text-amber-500 mx-auto" />
            <p className="text-xs font-semibold text-slate-700">
              Nenhum item cadastrado neste contrato recorrente
            </p>
            <p className="text-[11px] text-slate-500 max-w-md mx-auto">
              Contratos sem itens gerarão a fatura mensal em{' '}
              <strong>&quot;Aguardando emissão manual (Rascunho)&quot;</strong> sem tentativa
              automática no Focus NFe. Escolha uma das opções abaixo para iniciar a composição:
            </p>
            <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={(e) => handleAddManualItem(e, 'servico')}
                className="h-8 text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50 gap-1"
              >
                <Wrench className="h-3 w-3" /> + Serviço Manual
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={(e) => handleAddManualItem(e, 'produto')}
                className="h-8 text-xs border-amber-200 text-amber-800 hover:bg-amber-50 gap-1"
              >
                <Package className="h-3 w-3" /> + Material Manual
              </Button>
              {Boolean(propostaId) && onImportPropostaItems && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={loadingImport}
                  onClick={() => setModalImportOpen(true)}
                  className="h-8 text-xs border-teal-300 text-teal-800 hover:bg-teal-50 gap-1"
                >
                  <Download className="h-3 w-3 text-teal-600" /> Importar da Proposta
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {items.map((item, idx) => {
              const isServico = item.tipo_item === 'servico'
              const isCobrarMensal = item.cobrar_mensalmente !== false && item.informativo !== true
              return (
                <div
                  key={item.id || idx}
                  className={`p-3 rounded-lg border transition-all ${
                    !isCobrarMensal
                      ? 'bg-slate-50/70 border-slate-300 opacity-90'
                      : isServico
                        ? 'bg-indigo-50/20 border-indigo-200/80'
                        : 'bg-amber-50/20 border-amber-200/80'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-col lg:flex-row items-start lg:items-center gap-2.5">
                      {/* Badge Tipo & Seletor */}
                      <div className="w-full lg:w-32 shrink-0">
                        <Select
                          value={item.tipo_item}
                          onValueChange={(val: 'produto' | 'servico') =>
                            handleUpdateItem(idx, {
                              tipo_item: val,
                              // Limpar códigos do tipo oposto
                              ncm: val === 'servico' ? '' : item.ncm || '85258019',
                              cfop: val === 'servico' ? '' : item.cfop || '5.102',
                              codigo_municipal:
                                val === 'produto' ? '' : item.codigo_municipal || '07498',
                              lc116: val === 'produto' ? '' : item.lc116 || '14.01',
                            })
                          }
                        >
                          <SelectTrigger className="h-8 text-[11px] font-bold">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="servico">🛠️ Serviço (NFS-e)</SelectItem>
                            <SelectItem value="produto">📦 Material (NF-e)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Descrição do item */}
                      <div className="flex-1 w-full">
                        <Input
                          value={item.nome}
                          onChange={(e) => handleUpdateItem(idx, { nome: e.target.value })}
                          placeholder="Descrição do item recorrente..."
                          className="h-8 text-xs font-medium bg-white"
                        />
                      </div>

                      {/* Quantidade */}
                      <div className="w-20 shrink-0">
                        <Input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={item.quantidade}
                          onChange={(e) =>
                            handleUpdateItem(idx, { quantidade: parseFloat(e.target.value) || 0 })
                          }
                          placeholder="Qtd"
                          className="h-8 text-xs text-center bg-white"
                        />
                      </div>

                      {/* Valor Unitário */}
                      <div className="w-28 shrink-0">
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={item.preco}
                          onChange={(e) =>
                            handleUpdateItem(idx, { preco: parseFloat(e.target.value) || 0 })
                          }
                          placeholder="R$ Unit"
                          className="h-8 text-xs text-right font-medium bg-white"
                        />
                      </div>

                      {/* Subtotal */}
                      <div className="w-28 text-right font-bold text-xs text-slate-800 shrink-0 px-1">
                        {formatCurrency(item.subtotal || 0)}
                      </div>

                      {/* Excluir */}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoveItem(idx)}
                        className="h-8 w-8 text-slate-400 hover:text-red-600 shrink-0"
                        title="Remover item da composição"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>

                    {/* CONTROLE: Cobrar na mensalidade vs Informativo */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1 py-1 rounded bg-white/60 border border-slate-200/50 text-[11px]">
                      <div className="flex items-center gap-2">
                        <Checkbox
                          id={`cobrar-${item.id || idx}`}
                          checked={isCobrarMensal}
                          onCheckedChange={(checked) => {
                            const cobrar = Boolean(checked)
                            handleUpdateItem(idx, {
                              cobrar_mensalmente: cobrar,
                              informativo: !cobrar,
                            })
                          }}
                          className="data-[state=checked]:bg-teal-700 data-[state=checked]:border-teal-700"
                        />
                        <Label
                          htmlFor={`cobrar-${item.id || idx}`}
                          className="text-xs font-semibold cursor-pointer text-slate-800 flex items-center gap-1.5"
                        >
                          {isCobrarMensal ? (
                            <span className="text-teal-900 font-bold flex items-center gap-1">
                              Cobrar na mensalidade
                            </span>
                          ) : (
                            <span className="text-slate-600 font-medium">
                              Cobrar na mensalidade
                            </span>
                          )}
                        </Label>

                        <Badge
                          variant="outline"
                          className={`text-[10px] font-semibold ${
                            isCobrarMensal
                              ? 'bg-teal-100 text-teal-900 border-teal-300'
                              : 'bg-slate-200 text-slate-700 border-slate-300'
                          }`}
                        >
                          {isCobrarMensal ? 'Faturar todo mês' : 'Informativo'}
                        </Badge>
                      </div>

                      <div className="text-[11px] text-slate-500 flex items-center gap-1">
                        {isCobrarMensal ? (
                          <span className="text-teal-800 font-medium">
                            Entra no cálculo da fatura/nota mensal
                          </span>
                        ) : (
                          <span className="text-amber-800 font-medium flex items-center gap-1">
                            <Info className="h-3 w-3 text-amber-600 inline shrink-0" />
                            Item informativo — não entra na nota mensal
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Linha de Códigos Fiscais (Específica por tipo) */}
                  <div className="mt-2 pt-2 border-t border-slate-200/60 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    {isServico ? (
                      <>
                        <div>
                          <Label className="text-[10px] text-slate-500 font-semibold">
                            LC 116 (Federal):
                          </Label>
                          <Input
                            value={item.lc116 || ''}
                            onChange={(e) => handleUpdateItem(idx, { lc116: e.target.value })}
                            placeholder="14.01 / 11.02"
                            className="h-7 text-[11px] font-mono bg-white"
                          />
                        </div>
                        <div>
                          <Label className="text-[10px] text-slate-500 font-semibold">
                            Cód. Municipal (SP):
                          </Label>
                          <Input
                            value={item.codigo_municipal || ''}
                            onChange={(e) =>
                              handleUpdateItem(idx, { codigo_municipal: e.target.value })
                            }
                            placeholder="07498"
                            className="h-7 text-[11px] font-mono bg-white"
                          />
                        </div>
                        <div>
                          <Label className="text-[10px] text-slate-500 font-semibold">CNAE:</Label>
                          <Input
                            value={item.cnae || ''}
                            onChange={(e) => handleUpdateItem(idx, { cnae: e.target.value })}
                            placeholder="Ex: 8020-0/01"
                            className="h-7 text-[11px] font-mono bg-white"
                          />
                        </div>
                        <div className="flex items-end text-slate-500 pb-1 text-[10px]">
                          Enviado para NFS-e (Prefeitura)
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <Label className="text-[10px] text-slate-500 font-semibold">NCM:</Label>
                          <Input
                            value={item.ncm || ''}
                            onChange={(e) => handleUpdateItem(idx, { ncm: e.target.value })}
                            placeholder="85258019"
                            className="h-7 text-[11px] font-mono bg-white"
                          />
                        </div>
                        <div>
                          <Label className="text-[10px] text-slate-500 font-semibold">CFOP:</Label>
                          <Input
                            value={item.cfop || ''}
                            onChange={(e) => handleUpdateItem(idx, { cfop: e.target.value })}
                            placeholder="5.102"
                            className="h-7 text-[11px] font-mono bg-white"
                          />
                        </div>
                        <div className="col-span-2 flex items-end text-slate-500 pb-1 text-[10px]">
                          Enviado para NF-e de Materiais (SEFAZ)
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Resumo e Totais da Composição */}
        {items.length > 0 && (
          <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-50 p-3 rounded-lg text-xs">
            <div className="flex items-center gap-3 text-slate-600 flex-wrap">
              <span>
                Serviços faturados (NFS-e):{' '}
                <strong className="text-indigo-900">{formatCurrency(totalServicos)}</strong>
              </span>
              <span>
                Materiais faturados (NF-e):{' '}
                <strong className="text-amber-900">{formatCurrency(totalProdutos)}</strong>
              </span>
              <span className="text-slate-800 font-bold border-l pl-3 border-slate-300">
                Total a Faturar:{' '}
                <strong className="text-teal-900 text-sm">{formatCurrency(totalGeral)}</strong>
              </span>
              {itensInformativos.length > 0 && (
                <span className="text-[11px] text-slate-500 bg-slate-200/70 px-2 py-0.5 rounded">
                  {itensInformativos.length} item(ns) informativo(s) fora da nota
                </span>
              )}
            </div>

            {temDivergenciaValor && onSyncValorMensal && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onSyncValorMensal(totalGeral)}
                className="h-7 text-[11px] bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100 gap-1 shrink-0"
                title="Ajustar o valor mensal do contrato para bater com o somatório dos itens que faturam todo mês"
              >
                <Sparkles className="h-3 w-3 text-amber-600" />
                Sincronizar Valor Mensal ({formatCurrency(totalGeral)})
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
