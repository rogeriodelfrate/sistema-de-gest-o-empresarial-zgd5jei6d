import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { InboundInvoiceModel, UnitModel, InboundInvoiceItemDesmembramento } from '@/types/erp'
import { formatCurrency, formatDate, formatCPFCNPJ } from '@/lib/formatters'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import {
  FileUp,
  Upload,
  ShieldAlert,
  ArrowDownLeft,
  Eye,
  CreditCard,
  Split,
  Plus,
  Trash2,
  PackageOpen,
  Info,
} from 'lucide-react'

interface ParsedItemWithForm {
  codigo: string
  descricao: string
  ncm?: string
  cfop?: string
  unidade?: string
  quantidade: number
  preco_unitario: number
  subtotal: number
  movimentar_estoque: boolean
  desmembramento: {
    ativo: boolean
    fator_conversao: number
    unidade_destino: string
    quantidade_final: number
  }
}

export default function InboundInvoicesModule() {
  const [invoices, setInvoices] = useState<InboundInvoiceModel[]>([])
  const [units, setUnits] = useState<UnitModel[]>([])
  const [loading, setLoading] = useState(true)
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false)
  const [manualEntryDialogOpen, setManualEntryDialogOpen] = useState(false)
  const [detailsDialogOpen, setDetailsDialogOpen] = useState(false)
  const [selectedInvoice, setSelectedInvoice] = useState<InboundInvoiceModel | null>(null)
  const [importing, setImporting] = useState(false)
  const [dontTrackStock, setDontTrackStock] = useState(false)
  const { toast } = useToast()

  // Condições de pagamento
  const [paymentMode, setPaymentMode] = useState<'a_vista' | 'parcelado'>('a_vista')
  const [numInstallments, setNumInstallments] = useState(1)
  const [firstDueDate, setFirstDueDate] = useState<string>('')
  const [customPayableAmount, setCustomPayableAmount] = useState<number>(0)
  const [isManualAmountEdited, setIsManualAmountEdited] = useState(false)
  const [paymentMethodName, setPaymentMethodName] = useState<
    'Boleto' | 'Pix' | 'Transferencia' | 'Cartao' | 'Dinheiro'
  >('Boleto')

  // Arquivo XML e itens parseados
  const [xmlContent, setXmlContent] = useState<string>('')
  const [parsedData, setParsedData] = useState<{
    chave_acesso: string
    numero_nota: string
    serie: string
    emitente_nome: string
    emitente_cnpj: string
    destinatario_cnpj: string
    data_emissao: string
    data_entrada: string
    valor_total: number
    valor_produtos: number
    origem?: 'Upload XML Manual' | 'Digitação Manual'
    itens: ParsedItemWithForm[]
  } | null>(null)

  // Item sob edição de desmembramento no modal
  const [desmembramentoItemIndex, setDesmembramentoItemIndex] = useState<number | null>(null)
  const [desmembramentoForm, setDesmembramentoForm] = useState<{
    ativo: boolean
    fator_conversao: number
    unidade_destino: string
  }>({
    ativo: false,
    fator_conversao: 1,
    unidade_destino: 'un',
  })

  // Formulário de Entrada Manual
  const [manualNotaForm, setManualNotaForm] = useState({
    numero_nota: '',
    serie: '1',
    emitente_nome: '',
    emitente_cnpj: '',
    data_emissao: new Date().toISOString().split('T')[0],
  })
  const [manualItems, setManualItems] = useState<ParsedItemWithForm[]>([
    {
      codigo: 'ITEM-1',
      descricao: '',
      unidade: 'un',
      quantidade: 1,
      preco_unitario: 0,
      subtotal: 0,
      movimentar_estoque: true,
      desmembramento: {
        ativo: false,
        fator_conversao: 1,
        unidade_destino: 'un',
        quantidade_final: 1,
      },
    },
  ])

  // Carregar notas e unidades
  const loadData = async () => {
    try {
      setLoading(true)
      const [invRes, unitsRes] = await Promise.all([
        pb.collection('inbound_invoices').getFullList<InboundInvoiceModel>({
          sort: '-data_emissao',
        }),
        pb
          .collection('units')
          .getFullList<UnitModel>({
            sort: 'ordem,nome',
          })
          .catch(() => []),
      ])
      setInvoices(invRes)
      setUnits(unitsRes)
    } catch (err) {
      console.error(err)
      toast({
        title: 'Erro',
        description: 'Não foi possível carregar notas de entrada ou unidades.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // Parser client-side de XML de NF-e
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (event) => {
      const xmlStr = event.target?.result as string
      setXmlContent(xmlStr)

      try {
        const parser = new DOMParser()
        const xmlDoc = parser.parseFromString(xmlStr, 'text/xml')

        const parseError = xmlDoc.getElementsByTagName('parsererror')
        if (parseError.length > 0) {
          toast({
            title: 'XML inválido',
            description: 'O arquivo enviado não é um XML válido.',
            variant: 'destructive',
          })
          return
        }

        const chNFe =
          xmlDoc.getElementsByTagName('chNFe')[0]?.textContent ||
          xmlDoc.getElementsByTagName('infNFe')[0]?.getAttribute('Id')?.replace('NFe', '') ||
          `CHAVE-${Date.now()}`

        const nNF = xmlDoc.getElementsByTagName('nNF')[0]?.textContent || '0000'
        const serie = xmlDoc.getElementsByTagName('serie')[0]?.textContent || '1'
        const dhEmi =
          xmlDoc.getElementsByTagName('dhEmi')[0]?.textContent ||
          xmlDoc.getElementsByTagName('dEmi')[0]?.textContent ||
          new Date().toISOString().split('T')[0]

        const emit = xmlDoc.getElementsByTagName('emit')[0]
        const emitNome = emit?.getElementsByTagName('xNome')[0]?.textContent || 'Fornecedor XML'
        const emitCNPJ = emit?.getElementsByTagName('CNPJ')[0]?.textContent || '00.000.000/0000-00'

        const dest = xmlDoc.getElementsByTagName('dest')[0]
        const destCNPJ =
          dest?.getElementsByTagName('CNPJ')[0]?.textContent ||
          dest?.getElementsByTagName('CPF')[0]?.textContent ||
          ''

        const vNF = parseFloat(xmlDoc.getElementsByTagName('vNF')[0]?.textContent || '0')
        const vProd = parseFloat(xmlDoc.getElementsByTagName('vProd')[0]?.textContent || '0')

        const detList = xmlDoc.getElementsByTagName('det')
        const parsedItems: ParsedItemWithForm[] = []

        for (let i = 0; i < detList.length; i++) {
          const det = detList[i]
          const prod = det.getElementsByTagName('prod')[0]
          if (prod) {
            const cProd = prod.getElementsByTagName('cProd')[0]?.textContent || ''
            const xProd = prod.getElementsByTagName('xProd')[0]?.textContent || ''
            const NCM = prod.getElementsByTagName('NCM')[0]?.textContent || ''
            const CFOP = prod.getElementsByTagName('CFOP')[0]?.textContent || ''
            const uCom = (prod.getElementsByTagName('uCom')[0]?.textContent || 'UN').trim()
            const qCom = parseFloat(prod.getElementsByTagName('qCom')[0]?.textContent || '1')
            const vUnCom = parseFloat(prod.getElementsByTagName('vUnCom')[0]?.textContent || '0')
            const vProdItem = parseFloat(prod.getElementsByTagName('vProd')[0]?.textContent || '0')

            // Sugerir unidade de desmembramento padrão (m para rolo/bobina, un para pct/cx)
            const uComLower = uCom.toLowerCase()
            let suggestedDestUnit = 'un'
            if (
              uComLower.includes('rolo') ||
              uComLower.includes('bobina') ||
              uComLower.includes('rl')
            ) {
              suggestedDestUnit = 'm'
            } else if (
              uComLower.includes('cx') ||
              uComLower.includes('pct') ||
              uComLower.includes('pacote')
            ) {
              suggestedDestUnit = 'un'
            }

            parsedItems.push({
              codigo: cProd,
              descricao: xProd,
              ncm: NCM,
              cfop: CFOP,
              unidade: uCom,
              quantidade: qCom,
              preco_unitario: vUnCom,
              subtotal: vProdItem,
              movimentar_estoque: true, // padrão: contabiliza estoque individualmente
              desmembramento: {
                ativo: false,
                fator_conversao: 1,
                unidade_destino: suggestedDestUnit,
                quantidade_final: qCom,
              },
            })
          }
        }

        let extractedDueDate = ''
        let extractedCount = 1
        const dupList = xmlDoc.getElementsByTagName('dup')
        if (dupList.length > 0) {
          extractedCount = dupList.length
          const firstDupVenc = dupList[0].getElementsByTagName('dVenc')[0]?.textContent
          if (firstDupVenc) extractedDueDate = firstDupVenc
        }

        const emissaoDateStr = dhEmi.split('T')[0]
        const fallbackDueDate =
          extractedDueDate ||
          new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
        setFirstDueDate(fallbackDueDate)
        setNumInstallments(extractedCount > 1 ? extractedCount : 1)
        setPaymentMode(extractedCount > 1 ? 'parcelado' : 'a_vista')

        const totalNota = vNF || vProd
        setCustomPayableAmount(totalNota)
        setIsManualAmountEdited(false)
        setDontTrackStock(false)

        setParsedData({
          chave_acesso: chNFe,
          numero_nota: nNF,
          serie,
          emitente_nome: emitNome,
          emitente_cnpj: emitCNPJ,
          destinatario_cnpj: destCNPJ,
          data_emissao: emissaoDateStr,
          data_entrada: new Date().toISOString().split('T')[0],
          valor_total: totalNota,
          valor_produtos: vProd,
          origem: 'Upload XML Manual',
          itens: parsedItems,
        })

        toast({
          title: 'XML processado com sucesso!',
          description: `NF-e ${nNF} emitida por ${emitNome} (${parsedItems.length} itens).`,
        })
      } catch (err) {
        console.error('Erro ao processar XML:', err)
        toast({
          title: 'Erro de leitura',
          description: 'Não foi possível extrair dados da NF-e.',
          variant: 'destructive',
        })
      }
    }
    reader.readAsText(file)
  }

  // Alternar flag individual de estoque para um item
  const handleToggleItemStock = (itemIdx: number, checked: boolean) => {
    if (!parsedData) return
    const updated = [...parsedData.itens]
    updated[itemIdx] = {
      ...updated[itemIdx],
      movimentar_estoque: checked,
    }

    setParsedData({
      ...parsedData,
      itens: updated,
    })

    // Se todos ficarem desmarcados, atualizar visual do toggle global (apenas indicativo)
    const allUnchecked = updated.every((it) => !it.movimentar_estoque)
    if (allUnchecked) {
      setDontTrackStock(true)
    } else {
      setDontTrackStock(false)
    }
  }

  // Alternar toggle global: reflete em todos os itens da nota
  const handleToggleGlobalStock = (checked: boolean) => {
    setDontTrackStock(checked)
    if (!parsedData) return

    const updated = parsedData.itens.map((it) => ({
      ...it,
      movimentar_estoque: !checked,
    }))

    setParsedData({
      ...parsedData,
      itens: updated,
    })
  }

  // Abrir modal de desmembramento para um item
  const handleOpenDesmembramento = (itemIdx: number) => {
    if (!parsedData) return
    const it = parsedData.itens[itemIdx]
    setDesmembramentoItemIndex(itemIdx)
    setDesmembramentoForm({
      ativo: it.desmembramento?.ativo ?? false,
      fator_conversao: it.desmembramento?.fator_conversao || 1,
      unidade_destino: it.desmembramento?.unidade_destino || 'un',
    })
  }

  // Salvar configuração de desmembramento
  const handleSaveDesmembramento = () => {
    if (desmembramentoItemIndex === null || !parsedData) return
    const it = parsedData.itens[desmembramentoItemIndex]
    const fator = Math.max(1, Number(desmembramentoForm.fator_conversao) || 1)
    const isAtivo = desmembramentoForm.ativo
    const finalQty = isAtivo ? it.quantidade * fator : it.quantidade

    const updated = [...parsedData.itens]
    updated[desmembramentoItemIndex] = {
      ...it,
      desmembramento: {
        ativo: isAtivo,
        fator_conversao: fator,
        unidade_destino: desmembramentoForm.unidade_destino || 'un',
        quantidade_final: finalQty,
      },
    }

    setParsedData({
      ...parsedData,
      itens: updated,
    })

    setDesmembramentoItemIndex(null)
    toast({
      title: isAtivo ? 'Desmembramento configurado' : 'Desmembramento desativado',
      description: isAtivo
        ? `Item desmembrado em ${finalQty} ${desmembramentoForm.unidade_destino}.`
        : 'O item entrará com a quantidade original da nota.',
    })
  }

  // Confirmar Importação da Nota (com suporte a desmembramento e estoque individual)
  const handleConfirmImport = async () => {
    if (!parsedData) return

    setImporting(true)
    try {
      const itensProntos = parsedData.itens.map((it) => {
        const fator = it.desmembramento?.ativo
          ? Math.max(1, Number(it.desmembramento.fator_conversao) || 1)
          : 1
        const finalQty = it.desmembramento?.ativo ? it.quantidade * fator : it.quantidade

        return {
          codigo: it.codigo,
          descricao: it.descricao,
          ncm: it.ncm || '',
          cfop: it.cfop || '',
          unidade: it.unidade || 'UN',
          quantidade: it.quantidade,
          preco_unitario: it.preco_unitario,
          subtotal: it.subtotal,
          movimentar_estoque: Boolean(it.movimentar_estoque),
          desmembramento: it.desmembramento?.ativo
            ? {
                ativo: true,
                fator_conversao: fator,
                unidade_destino: it.desmembramento.unidade_destino || 'un',
                quantidade_final: finalQty,
              }
            : {
                ativo: false,
                fator_conversao: 1,
                unidade_destino: it.unidade || 'UN',
                quantidade_final: it.quantidade,
              },
        }
      })

      const anyStockMoved = itensProntos.some((it) => it.movimentar_estoque)
      const allStockMoved = itensProntos.every((it) => it.movimentar_estoque)
      const statusValue = anyStockMoved
        ? allStockMoved
          ? 'Processada com Estoque'
          : 'Processada com Estoque Parcial'
        : 'Processada sem Estoque'

      const payload = {
        chave_acesso: parsedData.chave_acesso,
        numero_nota: parsedData.numero_nota,
        serie: parsedData.serie,
        emitente_nome: parsedData.emitente_nome,
        emitente_cnpj: parsedData.emitente_cnpj,
        destinatario_cnpj: parsedData.destinatario_cnpj,
        data_emissao: parsedData.data_emissao,
        data_entrada: parsedData.data_entrada,
        valor_total: parsedData.valor_total,
        valor_produtos: parsedData.valor_produtos,
        status: statusValue,
        origem: parsedData.origem || 'Upload XML Manual',
        xml_raw: xmlContent ? xmlContent.slice(0, 10000) : '',
        itens_json: itensProntos,
        nao_movimentar_estoque: !anyStockMoved,
        observacoes: !anyStockMoved
          ? 'Nota de compra importada - Nenhum item movimentou estoque físico (despesa direta).'
          : `Nota de compra com entrada de estoque (${itensProntos.filter((i) => i.movimentar_estoque).length} de ${itensProntos.length} itens movimentados).`,
      }

      const createdInvoice = await pb
        .collection('inbound_invoices')
        .create<InboundInvoiceModel>(payload)

      // 1. Movimentar estoque para os itens marcados
      let itensMovimentadosCount = 0
      for (const it of itensProntos) {
        if (!it.movimentar_estoque) continue

        // Se houver desmembramento ativo, a quantidade no estoque é a quantidade final desmembrada
        const quantidadeParaEstoque = it.desmembramento?.ativo
          ? it.desmembramento.quantidade_final
          : it.quantidade

        const obsDesmembramento = it.desmembramento?.ativo
          ? ` [Desmembrado: ${it.quantidade} ${it.unidade} x ${it.desmembramento.fator_conversao} = ${quantidadeParaEstoque} ${it.desmembramento.unidade_destino}]`
          : ''

        try {
          const foundProd = await pb
            .collection('products')
            .getFirstListItem(`codigo="${it.codigo}" || nome="${it.descricao}"`)

          if (foundProd) {
            await pb.collection('stock_movements').create({
              produto: foundProd.id,
              tipo: 'entrada',
              quantidade: quantidadeParaEstoque,
              motivo: 'compra',
              data: new Date().toISOString(),
              observacoes: `Entrada NF-e ${parsedData.numero_nota} (${parsedData.emitente_nome})${obsDesmembramento}`,
            })

            // Atualizar último preço pago (calculado por unidade final se desmembrado)
            const precoUnitarioCalculado = it.desmembramento?.ativo
              ? Number((it.subtotal / quantidadeParaEstoque).toFixed(4))
              : it.preco_unitario

            await pb.collection('products').update(foundProd.id, {
              ultimo_preco_pago: precoUnitarioCalculado,
              fornecedor_padrao: parsedData.emitente_nome,
            })
            itensMovimentadosCount++
          }
        } catch {
          // Se o produto não existir no catálogo, o item fica registrado no histórico da nota
        }
      }

      // 2. Gerar lançamentos no FINANCEIRO: CONTAS A PAGAR
      let parcelasGeradas = 0
      const valorAPagar = customPayableAmount > 0 ? customPayableAmount : parsedData.valor_total

      if (valorAPagar > 0) {
        const nParc = paymentMode === 'parcelado' ? Math.max(1, numInstallments) : 1
        const valorPorParcela = Math.round((valorAPagar / nParc) * 100) / 100
        let acumulado = 0

        const baseVencDate = firstDueDate
          ? new Date(firstDueDate)
          : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        const validBaseDate = isNaN(baseVencDate.getTime()) ? new Date() : baseVencDate

        for (let i = 1; i <= nParc; i++) {
          const isLast = i === nParc
          const valorFinal = isLast
            ? Math.round((valorAPagar - acumulado) * 100) / 100
            : valorPorParcela
          acumulado += valorFinal

          const dueDate = new Date(validBaseDate.getTime())
          dueDate.setDate(dueDate.getDate() + (i - 1) * 30)

          const labelParcela = nParc > 1 ? ` (Parcela ${i}/${nParc})` : ''
          const desc = `NF-e ${parsedData.numero_nota} - ${parsedData.emitente_nome}${labelParcela}`

          await pb.collection('expenses').create({
            descricao: desc,
            categoria: 'Compras',
            valor: valorFinal,
            data: dueDate.toISOString().slice(0, 10),
            status: 'Pendente',
            forma_pagamento: paymentMethodName,
            link_nota_entrada: createdInvoice.id,
            numero_nota: parsedData.numero_nota,
            fornecedor: parsedData.emitente_nome,
            observacoes: `Contas a Pagar gerado pela entrada da NF-e ${parsedData.numero_nota}. Emitente: ${parsedData.emitente_nome}.`,
          })
          parcelasGeradas++
        }
      }

      toast({
        title: 'Nota de compra registrada!',
        description: `Itens movimentados no estoque: ${itensMovimentadosCount}. Parcelas no financeiro: ${parcelasGeradas}.`,
      })

      setUploadDialogOpen(false)
      setManualEntryDialogOpen(false)
      setParsedData(null)
      setXmlContent('')
      loadData()
    } catch (err: any) {
      console.error(err)
      toast({ title: 'Erro ao gravar nota', description: err?.message, variant: 'destructive' })
    } finally {
      setImporting(false)
    }
  }

  // ===================== ENTRADA MANUAL =====================
  const handleOpenManualEntry = () => {
    setManualNotaForm({
      numero_nota: '',
      serie: '1',
      emitente_nome: '',
      emitente_cnpj: '',
      data_emissao: new Date().toISOString().split('T')[0],
    })
    setManualItems([
      {
        codigo: 'PROD-1',
        descricao: '',
        unidade: 'un',
        quantidade: 1,
        preco_unitario: 0,
        subtotal: 0,
        movimentar_estoque: true,
        desmembramento: {
          ativo: false,
          fator_conversao: 1,
          unidade_destino: 'un',
          quantidade_final: 1,
        },
      },
    ])
    setManualEntryDialogOpen(true)
  }

  const handleAddManualItem = () => {
    setManualItems([
      ...manualItems,
      {
        codigo: `PROD-${manualItems.length + 1}`,
        descricao: '',
        unidade: 'un',
        quantidade: 1,
        preco_unitario: 0,
        subtotal: 0,
        movimentar_estoque: true,
        desmembramento: {
          ativo: false,
          fator_conversao: 1,
          unidade_destino: 'un',
          quantidade_final: 1,
        },
      },
    ])
  }

  const handleRemoveManualItem = (idx: number) => {
    setManualItems(manualItems.filter((_, i) => i !== idx))
  }

  const handleUpdateManualItem = (idx: number, patch: Partial<ParsedItemWithForm>) => {
    const updated = [...manualItems]
    const cur = updated[idx]
    const merged = { ...cur, ...patch }
    // recalcular subtotal
    if ('quantidade' in patch || 'preco_unitario' in patch) {
      merged.subtotal = Number((merged.quantidade * merged.preco_unitario).toFixed(2))
    }
    // recalcular quantidade final do desmembramento
    if (merged.desmembramento?.ativo) {
      merged.desmembramento.quantidade_final =
        merged.quantidade * merged.desmembramento.fator_conversao
    }
    updated[idx] = merged
    setManualItems(updated)
  }

  const handleProceedManualToConfirmation = () => {
    if (!manualNotaForm.numero_nota || !manualNotaForm.emitente_nome) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Informe o número da nota e o fornecedor.',
        variant: 'destructive',
      })
      return
    }

    if (manualItems.length === 0 || manualItems.some((i) => !i.descricao.trim())) {
      toast({
        title: 'Itens incompletos',
        description: 'Informe a descrição de todos os itens da nota.',
        variant: 'destructive',
      })
      return
    }

    const totalProd = manualItems.reduce((acc, it) => acc + (it.subtotal || 0), 0)

    setParsedData({
      chave_acesso: `MANUAL-${Date.now()}`,
      numero_nota: manualNotaForm.numero_nota,
      serie: manualNotaForm.serie || '1',
      emitente_nome: manualNotaForm.emitente_nome,
      emitente_cnpj: manualNotaForm.emitente_cnpj || '00.000.000/0000-00',
      destinatario_cnpj: '',
      data_emissao: manualNotaForm.data_emissao,
      data_entrada: new Date().toISOString().split('T')[0],
      valor_total: totalProd,
      valor_produtos: totalProd,
      origem: 'Digitação Manual',
      itens: manualItems,
    })

    setCustomPayableAmount(totalProd)
    setIsManualAmountEdited(false)
    setManualEntryDialogOpen(false)
    setUploadDialogOpen(true) // Abre a mesma tela de conferência/financeiro
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <ArrowDownLeft className="h-5 w-5 text-blue-900" /> Notas de Compra &amp; Entrada de
            Estoque
          </h2>
          <p className="text-xs text-slate-500">
            Importação de XML de NF-e e digitação manual, com desmembramento de embalagens e
            controle individual de entrada no estoque.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={handleOpenManualEntry}
            className="text-xs border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Entrada Manual
          </Button>
          <Button
            size="sm"
            onClick={() => setUploadDialogOpen(true)}
            className="bg-blue-900 hover:bg-blue-950 text-white font-medium text-xs shadow-xs"
          >
            <FileUp className="mr-1.5 h-3.5 w-3.5" /> Dar Entrada por XML (NF-e)
          </Button>
        </div>
      </div>

      {/* Box informativo */}
      <div className="p-3.5 bg-blue-50/60 border border-blue-200 rounded-lg flex items-start gap-3">
        <ShieldAlert className="h-5 w-5 text-blue-900 shrink-0 mt-0.5" />
        <div className="text-xs space-y-1">
          <div className="font-bold text-blue-950">
            Entrada de Estoque &amp; Desmembramento Inteligente
          </div>
          <p className="text-slate-600 leading-relaxed text-[11px]">
            &bull; <strong>Desmembramento:</strong> ao receber embalagens como bobinas, rolos de
            cabo (ex: 100 m) ou pacotes fechados (ex: 50 un), informe o fator de conversão para o
            estoque armazenar as unidades unitárias desmembradas.
            <br />
            &bull; <strong>Não Contabilizar no Estoque:</strong> cada item da nota possui checkbox
            próprio para que materiais de uso imediato ou despesas diretas não movimentem o saldo
            físico.
          </p>
        </div>
      </div>

      {/* Tabela de Notas de Entrada */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Número / Série</th>
                  <th className="px-4 py-3">Fornecedor / Emitente</th>
                  <th className="px-4 py-3">CNPJ Emitente</th>
                  <th className="px-4 py-3">Emissão / Entrada</th>
                  <th className="px-4 py-3 text-right">Valor Total</th>
                  <th className="px-4 py-3 text-center">Itens Desmembrados</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => {
                  const itensList = inv.itens_json || []
                  const hasDesmembrados = itensList.some(
                    (it: any) => it.desmembramento && it.desmembramento.ativo,
                  )
                  const hasIgnoredStock = itensList.some(
                    (it: any) => it.movimentar_estoque === false,
                  )

                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-mono font-bold text-blue-900">
                        NF-e {inv.numero_nota} (S: {inv.serie || '1'})
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">{inv.emitente_nome}</td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        {formatCPFCNPJ(inv.emitente_cnpj)}
                      </td>
                      <td className="px-4 py-3 text-slate-600 font-mono">
                        {formatDate(inv.data_emissao || inv.created)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                        {formatCurrency(inv.valor_total)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex flex-col items-center gap-1">
                          {hasDesmembrados ? (
                            <Badge className="bg-purple-100 text-purple-800 text-[10px] gap-1">
                              <Split className="h-3 w-3" /> Desmembrada
                            </Badge>
                          ) : (
                            <span className="text-slate-400 text-[11px]">-</span>
                          )}
                          {hasIgnoredStock && (
                            <span className="text-[10px] text-amber-700 font-medium">
                              (Itens fora do estoque)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Badge
                          variant="outline"
                          className={
                            inv.status?.includes('sem Estoque')
                              ? 'text-amber-800 border-amber-300 bg-amber-50'
                              : 'text-blue-900 border-blue-200 bg-blue-50'
                          }
                        >
                          {inv.status || 'Importada'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setSelectedInvoice(inv)
                            setDetailsDialogOpen(true)
                          }}
                          className="text-xs text-blue-900 hover:text-blue-950 font-medium"
                        >
                          <Eye className="mr-1 h-3.5 w-3.5" /> Ver Detalhes
                        </Button>
                      </td>
                    </tr>
                  )
                })}
                {!loading && invoices.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      Nenhuma nota de compra cadastrada ainda.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* ===================== MODAL ENTRADA POR XML / CONFERÊNCIA ===================== */}
      <Dialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileUp className="h-5 w-5 text-blue-900" /> Entrada de Nota de Compra (NF-e)
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            {!parsedData && (
              <div className="border-2 border-dashed border-slate-300 hover:border-blue-900 rounded-lg p-6 text-center bg-slate-50/50 transition-colors">
                <Upload className="h-8 w-8 text-slate-400 mx-auto mb-2" />
                <div className="text-xs font-semibold text-slate-700 mb-1">
                  Selecione o arquivo XML da NF-e de Compra
                </div>
                <p className="text-[11px] text-slate-500 mb-3">
                  Os produtos, tributos e duplicatas serão extraídos automaticamente.
                </p>
                <Input
                  type="file"
                  accept=".xml"
                  onChange={handleFileUpload}
                  className="max-w-xs mx-auto text-xs"
                />
              </div>
            )}

            {parsedData && (
              <div className="space-y-4 bg-white p-4 border rounded-md shadow-xs">
                {/* Cabeçalho da Nota */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b pb-3">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      NF-e Nº {parsedData.numero_nota} — Série {parsedData.serie}
                    </h4>
                    <p className="text-xs text-slate-600">
                      Fornecedor:{' '}
                      <strong className="text-slate-800">{parsedData.emitente_nome}</strong> (CNPJ:{' '}
                      {formatCPFCNPJ(parsedData.emitente_cnpj)})
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Origem: {parsedData.origem || 'Upload XML'} &bull; Emissão:{' '}
                      {formatDate(parsedData.data_emissao)}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-slate-400 uppercase font-semibold">
                      Total da Nota
                    </div>
                    <div className="text-base font-black text-blue-950 font-mono">
                      {formatCurrency(parsedData.valor_total)}
                    </div>
                  </div>
                </div>

                {/* Toggle Global (Item 3 do pedido) */}
                <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-lg flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Checkbox
                      id="globalDontTrack"
                      checked={dontTrackStock}
                      onCheckedChange={(checked) => handleToggleGlobalStock(Boolean(checked))}
                    />
                    <Label
                      htmlFor="globalDontTrack"
                      className="text-xs text-amber-950 cursor-pointer font-medium leading-relaxed"
                    >
                      Marcar <strong>TODOS</strong> os itens desta nota para NÃO contabilizar no
                      estoque (uso para despesas diretas/consumo).
                    </Label>
                  </div>
                  <span className="text-[10px] text-amber-800 shrink-0 font-medium">
                    (Ou ajuste individualmente item por item na tabela abaixo)
                  </span>
                </div>

                {/* Tabela de Itens com Desmembramento e Checkbox Individual */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <PackageOpen className="h-4 w-4 text-blue-900" /> Itens da Nota de Compra (
                      {parsedData.itens.length}):
                    </Label>
                    <span className="text-[11px] text-slate-500">
                      Configure o desmembramento e a entrada física de cada item
                    </span>
                  </div>

                  <div className="max-h-72 overflow-y-auto border rounded-lg text-xs">
                    <table className="w-full text-left">
                      <thead className="bg-slate-100 text-slate-600 font-semibold sticky top-0 z-10 border-b">
                        <tr>
                          <th className="px-3 py-2 text-center w-24">Entrar Estoque?</th>
                          <th className="px-3 py-2">Item / Descrição</th>
                          <th className="px-3 py-2 text-center">Qtd. Nota</th>
                          <th className="px-3 py-2 text-center">Desmembramento</th>
                          <th className="px-3 py-2 text-center">Qtd. Final Estoque</th>
                          <th className="px-3 py-2 text-right">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsedData.itens.map((it, idx) => {
                          const isStockOn = it.movimentar_estoque
                          const isDesmembrado = it.desmembramento?.ativo
                          const finalQty = isDesmembrado
                            ? it.desmembramento.quantidade_final
                            : it.quantidade
                          const finalUnit = isDesmembrado
                            ? it.desmembramento.unidade_destino
                            : it.unidade

                          return (
                            <tr
                              key={idx}
                              className={
                                isStockOn ? 'hover:bg-slate-50/70' : 'bg-slate-50/90 opacity-70'
                              }
                            >
                              {/* Toggle Individual de Estoque (Item 3) */}
                              <td className="px-3 py-2.5 text-center">
                                <div className="flex flex-col items-center gap-1">
                                  <Checkbox
                                    checked={isStockOn}
                                    onCheckedChange={(val) =>
                                      handleToggleItemStock(idx, Boolean(val))
                                    }
                                  />
                                  <span className="text-[10px] font-semibold text-slate-600">
                                    {isStockOn ? (
                                      <span className="text-emerald-700">Sim</span>
                                    ) : (
                                      <span className="text-rose-600">Não</span>
                                    )}
                                  </span>
                                </div>
                              </td>

                              {/* Descrição e Código */}
                              <td className="px-3 py-2.5">
                                <div className="font-semibold text-slate-900">{it.descricao}</div>
                                <div className="text-[11px] font-mono text-slate-500">
                                  Cód: {it.codigo} {it.ncm ? `• NCM ${it.ncm}` : ''}
                                </div>
                              </td>

                              {/* Qtd Original Nota */}
                              <td className="px-3 py-2.5 text-center font-mono">
                                <span className="font-bold text-slate-800">{it.quantidade}</span>{' '}
                                <span className="text-slate-500">{it.unidade}</span>
                              </td>

                              {/* Ação de Desmembramento (Item 2) */}
                              <td className="px-3 py-2.5 text-center">
                                {isDesmembrado ? (
                                  <div className="inline-flex flex-col items-center">
                                    <Badge className="bg-purple-100 text-purple-800 text-[10px] gap-1 font-semibold mb-1">
                                      <Split className="h-3 w-3" /> Fator:{' '}
                                      {it.desmembramento.fator_conversao}x
                                    </Badge>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => handleOpenDesmembramento(idx)}
                                      className="h-6 text-[10px] text-purple-700 underline p-0"
                                    >
                                      Editar fator
                                    </Button>
                                  </div>
                                ) : (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleOpenDesmembramento(idx)}
                                    className="h-7 text-[11px] gap-1 text-slate-700 border-slate-300 hover:bg-purple-50 hover:text-purple-800"
                                  >
                                    <Split className="h-3 w-3" /> Desmembrar
                                  </Button>
                                )}
                              </td>

                              {/* Qtd Final no Estoque */}
                              <td className="px-3 py-2.5 text-center">
                                {isStockOn ? (
                                  <div className="font-mono">
                                    <span className="font-bold text-blue-900 text-sm">
                                      +{finalQty}
                                    </span>{' '}
                                    <span className="text-slate-600 font-semibold">
                                      {finalUnit}
                                    </span>
                                    {isDesmembrado && (
                                      <div className="text-[10px] text-purple-700">
                                        ({it.quantidade} x {it.desmembramento.fator_conversao})
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-[11px] font-semibold text-rose-600">
                                    Não entra em estoque
                                  </span>
                                )}
                              </td>

                              {/* Subtotal */}
                              <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-900">
                                {formatCurrency(it.subtotal)}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Condições de Pagamento / Contas a Pagar */}
                <div className="p-3.5 bg-blue-50/50 border border-blue-200 rounded-lg space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-blue-950">
                    <CreditCard className="h-4 w-4 text-blue-800" />
                    Condições Comerciais &amp; Financeiro (Contas a Pagar Automático)
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <Label className="text-[11px] font-semibold text-slate-700">
                        Forma de Pagamento
                      </Label>
                      <Select
                        value={paymentMode}
                        onValueChange={(val: 'a_vista' | 'parcelado') => setPaymentMode(val)}
                      >
                        <SelectTrigger className="h-8 text-xs bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="a_vista">À Vista</SelectItem>
                          <SelectItem value="parcelado">Parcelado (30 em 30 dias)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {paymentMode === 'parcelado' && (
                      <div>
                        <Label className="text-[11px] font-semibold text-slate-700">
                          Número de Parcelas
                        </Label>
                        <Input
                          type="number"
                          min="2"
                          max="24"
                          value={numInstallments}
                          onChange={(e) =>
                            setNumInstallments(Math.max(2, parseInt(e.target.value, 10) || 2))
                          }
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                    )}

                    <div>
                      <Label className="text-[11px] font-semibold text-slate-700">
                        1º Vencimento
                      </Label>
                      <Input
                        type="date"
                        value={firstDueDate}
                        onChange={(e) => setFirstDueDate(e.target.value)}
                        className="h-8 text-xs bg-white"
                      />
                    </div>

                    <div>
                      <Label className="text-[11px] font-semibold text-slate-700">
                        Meio de Pagamento
                      </Label>
                      <Select
                        value={paymentMethodName}
                        onValueChange={(val: any) => setPaymentMethodName(val)}
                      >
                        <SelectTrigger className="h-8 text-xs bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Boleto">Boleto Bancário</SelectItem>
                          <SelectItem value="Pix">PIX</SelectItem>
                          <SelectItem value="Transferencia">Transferência</SelectItem>
                          <SelectItem value="Cartao">Cartão de Crédito</SelectItem>
                          <SelectItem value="Dinheiro">Dinheiro</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="sm:col-span-2">
                      <div className="flex items-center justify-between">
                        <Label className="text-[11px] font-semibold text-slate-700">
                          Valor Total a Pagar no Financeiro (R$)
                        </Label>
                        {isManualAmountEdited && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsManualAmountEdited(false)
                              setCustomPayableAmount(parsedData.valor_total)
                            }}
                            className="text-[10px] text-blue-800 hover:underline"
                          >
                            Restaurar valor total da nota
                          </button>
                        )}
                      </div>
                      <Input
                        type="number"
                        step="0.01"
                        value={customPayableAmount}
                        onChange={(e) => {
                          setIsManualAmountEdited(true)
                          setCustomPayableAmount(parseFloat(e.target.value) || 0)
                        }}
                        className="h-8 text-xs font-bold text-slate-900 bg-white"
                      />
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-600 bg-white/80 p-2.5 rounded border border-blue-100 flex items-center justify-between">
                    <span>
                      Serão criados no Financeiro:{' '}
                      <strong>
                        {paymentMode === 'parcelado' ? `${numInstallments} parcelas` : '1 parcela'}
                      </strong>{' '}
                      de{' '}
                      <strong>
                        {formatCurrency(
                          customPayableAmount / (paymentMode === 'parcelado' ? numInstallments : 1),
                        )}
                      </strong>{' '}
                      cada.
                    </span>
                    <span className="font-mono font-bold text-blue-900">
                      Total a pagar: {formatCurrency(customPayableAmount)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setUploadDialogOpen(false)
                  setParsedData(null)
                  setXmlContent('')
                }}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                disabled={!parsedData || importing}
                onClick={handleConfirmImport}
                className="bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold shadow-xs"
              >
                {importing ? 'Processando Entrada...' : 'Confirmar Entrada da Nota'}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL DE DESMEMBRAMENTO DE ITEM ===================== */}
      <Dialog
        open={desmembramentoItemIndex !== null}
        onOpenChange={(open) => !open && setDesmembramentoItemIndex(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Split className="h-5 w-5 text-purple-800" /> Desmembramento de Embalagem / Item
            </DialogTitle>
          </DialogHeader>

          {desmembramentoItemIndex !== null && parsedData && (
            <div className="space-y-4 pt-2 text-xs">
              <div className="p-3 bg-slate-50 border rounded-md">
                <div className="text-slate-500 font-semibold text-[11px]">Item Selecionado:</div>
                <div className="font-bold text-slate-900 text-sm">
                  {parsedData.itens[desmembramentoItemIndex].descricao}
                </div>
                <div className="text-slate-600 mt-1">
                  Quantidade original na nota:{' '}
                  <strong className="font-mono">
                    {parsedData.itens[desmembramentoItemIndex].quantidade}{' '}
                    {parsedData.itens[desmembramentoItemIndex].unidade}
                  </strong>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <Checkbox
                  id="desmembramentoAtivo"
                  checked={desmembramentoForm.ativo}
                  onCheckedChange={(checked) =>
                    setDesmembramentoForm({ ...desmembramentoForm, ativo: Boolean(checked) })
                  }
                />
                <Label
                  htmlFor="desmembramentoAtivo"
                  className="font-semibold text-slate-800 cursor-pointer"
                >
                  Ativar desmembramento para este item
                </Label>
              </div>

              {desmembramentoForm.ativo && (
                <div className="space-y-3 p-3 bg-purple-50/60 border border-purple-200 rounded-md">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-slate-700">
                        Qtd por Embalagem (Fator) *
                      </Label>
                      <Input
                        type="number"
                        min="1"
                        step="any"
                        value={desmembramentoForm.fator_conversao}
                        onChange={(e) =>
                          setDesmembramentoForm({
                            ...desmembramentoForm,
                            fator_conversao: parseFloat(e.target.value) || 1,
                          })
                        }
                        placeholder="Ex: 100 para rolo de 100m"
                        className="h-8 text-xs font-mono font-bold bg-white"
                      />
                      <span className="text-[10px] text-slate-500">
                        Ex: 1 rolo = 100 metros; 1 pct = 50 peças
                      </span>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-slate-700">
                        Unidade Resultante *
                      </Label>
                      <Select
                        value={desmembramentoForm.unidade_destino}
                        onValueChange={(val) =>
                          setDesmembramentoForm({ ...desmembramentoForm, unidade_destino: val })
                        }
                      >
                        <SelectTrigger className="h-8 text-xs bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {units.map((u) => {
                            const val = u.sigla || u.nome
                            return (
                              <SelectItem key={u.id} value={val}>
                                {u.nome} {u.sigla ? `(${u.sigla})` : ''}
                              </SelectItem>
                            )
                          })}
                        </SelectContent>
                      </Select>
                      <span className="text-[10px] text-slate-500">
                        Unidade que entrará no saldo do produto
                      </span>
                    </div>
                  </div>

                  {/* Resumo visual do cálculo */}
                  <div className="p-2.5 bg-white rounded border border-purple-200 text-xs text-purple-950 font-medium">
                    <div className="flex items-center gap-1.5 font-bold text-purple-900 mb-1">
                      <Info className="h-4 w-4" /> Resumo do Estoque:
                    </div>
                    <div>
                      {parsedData.itens[desmembramentoItemIndex].quantidade}{' '}
                      {parsedData.itens[desmembramentoItemIndex].unidade} &times;{' '}
                      {desmembramentoForm.fator_conversao} ={' '}
                      <span className="font-bold text-sm text-purple-900 font-mono">
                        {parsedData.itens[desmembramentoItemIndex].quantidade *
                          (Number(desmembramentoForm.fator_conversao) || 1)}{' '}
                        {desmembramentoForm.unidade_destino}
                      </span>{' '}
                      entrando no estoque físico.
                    </div>
                  </div>
                </div>
              )}

              <DialogFooter className="gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDesmembramentoItemIndex(null)}
                  className="text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  onClick={handleSaveDesmembramento}
                  className="bg-purple-800 hover:bg-purple-900 text-white text-xs font-semibold"
                >
                  Aplicar Desmembramento
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL ENTRADA MANUAL ===================== */}
      <Dialog open={manualEntryDialogOpen} onOpenChange={setManualEntryDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Plus className="h-5 w-5 text-blue-900" /> Digitação Manual de Nota de Compra
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Número da NF-e *</Label>
                <Input
                  value={manualNotaForm.numero_nota}
                  onChange={(e) =>
                    setManualNotaForm({ ...manualNotaForm, numero_nota: e.target.value })
                  }
                  placeholder="Ex: 12345"
                  className="h-8 text-xs font-mono"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Série</Label>
                <Input
                  value={manualNotaForm.serie}
                  onChange={(e) => setManualNotaForm({ ...manualNotaForm, serie: e.target.value })}
                  placeholder="1"
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Fornecedor / Emitente *
                </Label>
                <Input
                  value={manualNotaForm.emitente_nome}
                  onChange={(e) =>
                    setManualNotaForm({ ...manualNotaForm, emitente_nome: e.target.value })
                  }
                  placeholder="Nome ou Razão Social do Fornecedor"
                  className="h-8 text-xs"
                  required
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold text-slate-700">CNPJ do Fornecedor</Label>
                <Input
                  value={manualNotaForm.emitente_cnpj}
                  onChange={(e) =>
                    setManualNotaForm({ ...manualNotaForm, emitente_cnpj: e.target.value })
                  }
                  placeholder="00.000.000/0000-00"
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data de Emissão</Label>
                <Input
                  type="date"
                  value={manualNotaForm.data_emissao}
                  onChange={(e) =>
                    setManualNotaForm({ ...manualNotaForm, data_emissao: e.target.value })
                  }
                  className="h-8 text-xs"
                />
              </div>
            </div>

            {/* Itens manuais */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold text-slate-900">Itens da Nota de Compra:</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddManualItem}
                  className="h-7 text-xs text-blue-900 border-blue-200 hover:bg-blue-50"
                >
                  <Plus className="h-3.5 w-3.5 mr-1" /> Adicionar Linha
                </Button>
              </div>

              <div className="border rounded-md overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 font-semibold border-b">
                    <tr>
                      <th className="px-3 py-2 w-28">Código</th>
                      <th className="px-3 py-2">Descrição do Produto</th>
                      <th className="px-3 py-2 w-24">Unidade</th>
                      <th className="px-3 py-2 w-20 text-center">Qtd</th>
                      <th className="px-3 py-2 w-24 text-right">Preço Unit.</th>
                      <th className="px-3 py-2 w-24 text-right">Subtotal</th>
                      <th className="px-3 py-2 w-10 text-center"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {manualItems.map((it, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2">
                          <Input
                            value={it.codigo}
                            onChange={(e) =>
                              handleUpdateManualItem(idx, { codigo: e.target.value })
                            }
                            className="h-7 text-xs font-mono"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <Input
                            value={it.descricao}
                            onChange={(e) =>
                              handleUpdateManualItem(idx, { descricao: e.target.value })
                            }
                            placeholder="Descrição do item"
                            className="h-7 text-xs"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <Select
                            value={it.unidade}
                            onValueChange={(val) => handleUpdateManualItem(idx, { unidade: val })}
                          >
                            <SelectTrigger className="h-7 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {units.map((u) => {
                                const val = u.sigla || u.nome
                                return (
                                  <SelectItem key={u.id} value={val}>
                                    {val}
                                  </SelectItem>
                                )
                              })}
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="px-3 py-2">
                          <Input
                            type="number"
                            min="1"
                            step="any"
                            value={it.quantidade}
                            onChange={(e) =>
                              handleUpdateManualItem(idx, {
                                quantidade: parseFloat(e.target.value) || 0,
                              })
                            }
                            className="h-7 text-xs font-mono text-center"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <Input
                            type="number"
                            step="0.01"
                            value={it.preco_unitario || ''}
                            onChange={(e) =>
                              handleUpdateManualItem(idx, {
                                preco_unitario: parseFloat(e.target.value) || 0,
                              })
                            }
                            placeholder="0,00"
                            className="h-7 text-xs font-mono text-right"
                          />
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-slate-800">
                          {formatCurrency(it.subtotal)}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {manualItems.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => handleRemoveManualItem(idx)}
                              className="h-7 w-7 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setManualEntryDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleProceedManualToConfirmation}
                className="bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold"
              >
                Avançar para Desmembramento &amp; Financeiro
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL DETALHES DA NOTA ===================== */}
      <Dialog open={detailsDialogOpen} onOpenChange={setDetailsDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Eye className="h-5 w-5 text-blue-900" /> Detalhes da Nota de Compra{' '}
              {selectedInvoice?.numero_nota}
            </DialogTitle>
          </DialogHeader>
          {selectedInvoice && (
            <div className="space-y-4 pt-2 text-xs">
              <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded border">
                <div>
                  <span className="text-slate-500 font-medium">Chave de Acesso:</span>
                  <div className="font-mono text-[11px] text-slate-800 break-all">
                    {selectedInvoice.chave_acesso}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 font-medium">Emitente:</span>
                  <div className="font-bold text-slate-900">{selectedInvoice.emitente_nome}</div>
                  <div className="font-mono text-[11px] text-slate-600">
                    {formatCPFCNPJ(selectedInvoice.emitente_cnpj)}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 font-medium">Data Emissão / Entrada:</span>
                  <div className="text-slate-800">
                    {formatDate(selectedInvoice.data_emissao)} (Entrada:{' '}
                    {formatDate(selectedInvoice.data_entrada || selectedInvoice.created)})
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 font-medium">Valor Total da Nota:</span>
                  <div className="font-bold font-mono text-blue-900 text-sm">
                    {formatCurrency(selectedInvoice.valor_total)}
                  </div>
                </div>
              </div>

              <div>
                <h5 className="font-bold text-slate-800 mb-2">
                  Itens da Nota &amp; Histórico de Desmembramento:
                </h5>
                <div className="max-h-72 overflow-y-auto border rounded">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 text-slate-500 font-semibold border-b">
                      <tr>
                        <th className="px-3 py-2">Item / Descrição</th>
                        <th className="px-3 py-2 text-center">Qtd. Nota</th>
                        <th className="px-3 py-2 text-center">Desmembramento</th>
                        <th className="px-3 py-2 text-center">Entrou no Estoque?</th>
                        <th className="px-3 py-2 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedInvoice.itens_json?.map((it: any, idx: number) => {
                        const hasDesmembr = it.desmembramento?.ativo
                        const isStockOn = it.movimentar_estoque !== false

                        return (
                          <tr key={idx}>
                            <td className="px-3 py-2 font-medium">
                              <div>{it.descricao}</div>
                              <div className="text-[10px] font-mono text-slate-400">
                                Cód: {it.codigo}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-center font-mono">
                              {it.quantidade} {it.unidade}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {hasDesmembr ? (
                                <Badge className="bg-purple-100 text-purple-800 text-[10px] gap-1">
                                  <Split className="h-3 w-3" /> Fator:{' '}
                                  {it.desmembramento.fator_conversao}x (
                                  {it.desmembramento.quantidade_final}{' '}
                                  {it.desmembramento.unidade_destino})
                                </Badge>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {isStockOn ? (
                                <Badge className="bg-emerald-50 text-emerald-800 border-emerald-300 text-[10px]">
                                  Sim (
                                  {hasDesmembr
                                    ? `+${it.desmembramento.quantidade_final} ${it.desmembramento.unidade_destino}`
                                    : `+${it.quantidade} ${it.unidade}`}
                                  )
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="text-amber-800 border-amber-300 bg-amber-50 text-[10px]"
                                >
                                  Não (Despesa Direta)
                                </Badge>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold">
                              {formatCurrency(it.subtotal)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
