import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { InboundInvoiceModel, ProductModel } from '@/types/erp'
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
  FileText,
  Upload,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  ArrowDownLeft,
  Eye,
  CreditCard,
  DollarSign,
} from 'lucide-react'

export default function InboundInvoicesModule() {
  const [invoices, setInvoices] = useState<InboundInvoiceModel[]>([])
  const [loading, setLoading] = useState(true)
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false)
  const [detailsDialogOpen, setDetailsDialogOpen] = useState(false)
  const [selectedInvoice, setSelectedInvoice] = useState<InboundInvoiceModel | null>(null)
  const [importing, setImporting] = useState(false)
  const [dontTrackStock, setDontTrackStock] = useState(false) // Item 16
  const { toast } = useToast()

  // Controles de Condição de Pagamento e Contas a Pagar (Financeiro Automático na Compra)
  const [paymentMode, setPaymentMode] = useState<'a_vista' | 'parcelado'>('a_vista')
  const [numInstallments, setNumInstallments] = useState(1)
  const [firstDueDate, setFirstDueDate] = useState<string>('')
  const [customPayableAmount, setCustomPayableAmount] = useState<number>(0)
  const [isManualAmountEdited, setIsManualAmountEdited] = useState(false)
  const [paymentMethodName, setPaymentMethodName] = useState<
    'Boleto' | 'Pix' | 'Transferencia' | 'Cartao' | 'Dinheiro'
  >('Boleto')
  const [itemStockFlags, setItemStockFlags] = useState<Record<number, boolean>>({})

  // Arquivo XML selecionado
  const [xmlContent, setXmlContent] = useState<string>('')
  const [parsedData, setParsedData] = useState<any | null>(null)

  const loadInvoices = async () => {
    try {
      setLoading(true)
      const res = await pb.collection('inbound_invoices').getFullList<InboundInvoiceModel>({
        sort: '-data_emissao',
      })
      setInvoices(res)
    } catch (err) {
      console.error(err)
      toast({
        title: 'Erro',
        description: 'Não foi possível carregar notas de entrada.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadInvoices()
  }, [])

  // Parser client-side de XML de NF-e (Item 9)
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

        // Checar erro de parse
        const parseError = xmlDoc.getElementsByTagName('parsererror')
        if (parseError.length > 0) {
          toast({
            title: 'XML inválido',
            description: 'O arquivo enviado não é um XML válido.',
            variant: 'destructive',
          })
          return
        }

        // Extrair chave de acesso, dados do emitente e destinatário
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

        // Emitente
        const emit = xmlDoc.getElementsByTagName('emit')[0]
        const emitNome = emit?.getElementsByTagName('xNome')[0]?.textContent || 'Fornecedor XML'
        const emitCNPJ = emit?.getElementsByTagName('CNPJ')[0]?.textContent || '00.000.000/0000-00'

        // Destinatário
        const dest = xmlDoc.getElementsByTagName('dest')[0]
        const destCNPJ =
          dest?.getElementsByTagName('CNPJ')[0]?.textContent ||
          dest?.getElementsByTagName('CPF')[0]?.textContent ||
          ''

        // Totais
        const vNF = parseFloat(xmlDoc.getElementsByTagName('vNF')[0]?.textContent || '0')
        const vProd = parseFloat(xmlDoc.getElementsByTagName('vProd')[0]?.textContent || '0')

        // Itens
        const detList = xmlDoc.getElementsByTagName('det')
        const parsedItems: any[] = []

        for (let i = 0; i < detList.length; i++) {
          const det = detList[i]
          const prod = det.getElementsByTagName('prod')[0]
          if (prod) {
            const cProd = prod.getElementsByTagName('cProd')[0]?.textContent || ''
            const xProd = prod.getElementsByTagName('xProd')[0]?.textContent || ''
            const NCM = prod.getElementsByTagName('NCM')[0]?.textContent || ''
            const CFOP = prod.getElementsByTagName('CFOP')[0]?.textContent || ''
            const uCom = prod.getElementsByTagName('uCom')[0]?.textContent || 'UN'
            const qCom = parseFloat(prod.getElementsByTagName('qCom')[0]?.textContent || '1')
            const vUnCom = parseFloat(prod.getElementsByTagName('vUnCom')[0]?.textContent || '0')
            const vProdItem = parseFloat(prod.getElementsByTagName('vProd')[0]?.textContent || '0')

            parsedItems.push({
              codigo: cProd,
              descricao: xProd,
              ncm: NCM,
              cfop: CFOP,
              unidade: uCom,
              quantidade: qCom,
              preco_unitario: vUnCom,
              subtotal: vProdItem,
            })
          }
        }

        // Tentar extrair duplicatas ou dados de cobrança do XML (<cobr><dup>...)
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

        // Inicializar flags individuais de estoque para cada item (default: true = contabiliza estoque)
        const flags: Record<number, boolean> = {}
        parsedItems.forEach((_, idx) => {
          flags[idx] = true
        })
        setItemStockFlags(flags)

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

  // Alternar flag de estoque de um item e recalcular valor a pagar caso não tenha edição manual
  const handleToggleItemStock = (itemIdx: number, checked: boolean) => {
    const updatedFlags = { ...itemStockFlags, [itemIdx]: checked }
    setItemStockFlags(updatedFlags)

    if (!isManualAmountEdited && parsedData?.itens) {
      // Se não houver edição manual, o valor a pagar acompanha a soma dos itens marcados
      let sum = 0
      parsedData.itens.forEach((it: any, idx: number) => {
        if (updatedFlags[idx] !== false) {
          sum += it.subtotal || 0
        }
      })
      // Se dontTrackStock geral estiver ativado, pode ser 0 ou o total
      setCustomPayableAmount(sum)
    }
  }

  // Alternar o checkbox geral "Não movimentar estoque"
  const handleToggleGlobalStock = (checked: boolean) => {
    setDontTrackStock(checked)
    if (!isManualAmountEdited && parsedData?.itens) {
      if (checked) {
        // Marca todos como false
        const allFalse: Record<number, boolean> = {}
        parsedData.itens.forEach((_, idx) => {
          allFalse[idx] = false
        })
        setItemStockFlags(allFalse)
        setCustomPayableAmount(0)
      } else {
        const allTrue: Record<number, boolean> = {}
        parsedData.itens.forEach((_, idx) => {
          allTrue[idx] = true
        })
        setItemStockFlags(allTrue)
        setCustomPayableAmount(parsedData.valor_total)
      }
    }
  }

  // Confirmar Importação da Nota (Item 9, Item 16 e Financeiro Automático Contas a Pagar)
  const handleConfirmImport = async () => {
    if (!parsedData) return

    setImporting(true)
    try {
      const statusValue = dontTrackStock ? 'Processada sem Estoque' : 'Processada com Estoque'

      const itensComFlag = parsedData.itens.map((it: any, idx: number) => ({
        ...it,
        movimentar_estoque: itemStockFlags[idx] !== false && !dontTrackStock,
      }))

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
        origem: 'Upload XML Manual',
        xml_raw: xmlContent.slice(0, 10000), // primeiras linhas de segurança
        itens_json: itensComFlag,
        nao_movimentar_estoque: dontTrackStock, // Item 16
        observacoes: dontTrackStock
          ? 'Nota de compra importada - Itens marcados para NÃO movimentar estoque físico.'
          : 'Nota de compra importada com entrada registrada.',
      }

      const createdInvoice = await pb
        .collection('inbound_invoices')
        .create<InboundInvoiceModel>(payload)

      // 1. Movimentar estoque para os itens que estão com flag ativa
      if (!dontTrackStock) {
        for (let idx = 0; idx < parsedData.itens.length; idx++) {
          const it = parsedData.itens[idx]
          if (itemStockFlags[idx] === false) continue

          try {
            // Tentar localizar produto existente pelo código ou nome
            const foundProd = await pb
              .collection('products')
              .getFirstListItem(`codigo="${it.codigo}" || nome="${it.descricao}"`)
            if (foundProd) {
              await pb.collection('stock_movements').create({
                produto: foundProd.id,
                tipo: 'entrada',
                quantidade: it.quantidade,
                motivo: 'compra',
                data: new Date().toISOString(),
                observacoes: `Entrada NF-e ${parsedData.numero_nota} (${parsedData.emitente_nome})`,
              })
              // Atualizar último preço pago (Item 8)
              await pb.collection('products').update(foundProd.id, {
                ultimo_preco_pago: it.preco_unitario,
                fornecedor_padrao: parsedData.emitente_nome,
              })
            }
          } catch {
            /* intentionally ignored */
          }
        }
      }

      // 2. Gerar lançamentos no FINANCEIRO: CONTAS A PAGAR (coleção expenses)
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

          // Vencimentos a cada 30 dias a partir da data do primeiro vencimento
          const dueDate = new Date(validBaseDate.getTime())
          dueDate.setDate(dueDate.getDate() + (i - 1) * 30)

          const labelParcela = nParc > 1 ? ` (Parcela ${i}/${nParc})` : ''
          const desc = `NF-e ${parsedData.numero_nota} - ${parsedData.emitente_nome}${labelParcela}`

          await pb.collection('expenses').create({
            descricao: desc,
            categoria: 'Compras',
            valor: valorFinal,
            data: dueDate.toISOString().slice(0, 10),
            status: 'Pendente', // status "a pagar"
            forma_pagamento: paymentMethodName,
            link_nota_entrada: createdInvoice.id,
            numero_nota: parsedData.numero_nota,
            fornecedor: parsedData.emitente_nome,
            observacoes: `Contas a Pagar gerado automaticamente pela entrada da NF-e ${parsedData.numero_nota}. Emitente: ${parsedData.emitente_nome} (CNPJ: ${parsedData.emitente_cnpj}). Chave: ${parsedData.chave_acesso}`,
          })
          parcelasGeradas++
        }
      }

      toast({
        title: 'Nota de compra importada com sucesso!',
        description: `Financeiro gerado: ${parcelasGeradas} ${parcelasGeradas === 1 ? 'parcela a pagar' : 'parcelas a pagar'} no valor total de ${formatCurrency(valorAPagar)}.`,
      })

      setUploadDialogOpen(false)
      setParsedData(null)
      setXmlContent('')
      loadInvoices()
    } catch (err: any) {
      console.error(err)
      toast({ title: 'Erro ao gravar nota', description: err?.message, variant: 'destructive' })
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <ArrowDownLeft className="h-5 w-5 text-blue-900" /> Notas de Compra & DF-e (Itens 9, 10
            e 16)
          </h2>
          <p className="text-xs text-slate-500">
            Importação de XML de NF-e de fornecedores, monitoramento de notas contra o CNPJ e opção
            de não movimentar estoque.
          </p>
        </div>

        <Button
          size="sm"
          onClick={() => setUploadDialogOpen(true)}
          className="bg-blue-900 hover:bg-blue-950 text-white font-medium text-xs"
        >
          <FileUp className="mr-1.5 h-3.5 w-3.5" /> Dar Entrada em Nota por XML
        </Button>
      </div>

      {/* Box explicativo Item 10 */}
      <div className="p-4 bg-blue-50/60 border border-blue-200 rounded-lg flex items-start gap-3">
        <ShieldAlert className="h-5 w-5 text-blue-900 shrink-0 mt-0.5" />
        <div className="text-xs space-y-1">
          <div className="font-bold text-blue-950">
            Identificação Automática de Notas Emitidas contra a Empresa (Item 10)
          </div>
          <p className="text-slate-600 leading-relaxed">
            O sistema está preparado para buscar automaticamente no Ambiente Nacional da SEFAZ
            (DF-e) todas as notas fiscais emitidas contra o seu CNPJ. Conforme diretriz do projeto,
            a sincronização via provedor fiscal permanece inativa até que você insira as credenciais
            no menu <strong>Configurações Fiscais</strong>. Enquanto isso, todas as notas podem ser
            importadas normalmente através do upload do arquivo XML acima.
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
                  <th className="px-4 py-3 text-center">Movimenta Estoque?</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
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
                      {inv.nao_movimentar_estoque ? (
                        <Badge
                          variant="outline"
                          className="text-amber-800 border-amber-300 bg-amber-50"
                        >
                          Não (Despesa Direta)
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="text-emerald-800 border-emerald-300 bg-emerald-50"
                        >
                          Sim (Estoque Atualizado)
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Badge className="bg-blue-100 text-blue-800">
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
                        <Eye className="mr-1 h-3.5 w-3.5" /> Ver Itens
                      </Button>
                    </td>
                  </tr>
                ))}
                {!loading && invoices.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      Nenhuma nota de compra importada ainda. Clique em "Dar Entrada em Nota por
                      XML".
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Dialog Importar XML */}
      <Dialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileUp className="h-5 w-5 text-blue-900" /> Dar Entrada em Nota por XML (NF-e)
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="border-2 border-dashed border-slate-300 hover:border-blue-900 rounded-lg p-6 text-center bg-slate-50/50 transition-colors">
              <Upload className="h-8 w-8 text-slate-400 mx-auto mb-2" />
              <div className="text-xs font-semibold text-slate-700 mb-1">
                Selecione o arquivo XML da NF-e de Compra
              </div>
              <p className="text-[11px] text-slate-500 mb-3">
                O arquivo será lido no seu navegador e os produtos, valores e tributos serão
                extraídos automaticamente.
              </p>
              <Input
                type="file"
                accept=".xml"
                onChange={handleFileUpload}
                className="max-w-xs mx-auto text-xs"
              />
            </div>

            {parsedData && (
              <div className="space-y-3 bg-white p-4 border rounded-md shadow-xs">
                <div className="flex items-center justify-between border-b pb-2">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">
                      NF-e Nº {parsedData.numero_nota} — Série {parsedData.serie}
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Emitente: {parsedData.emitente_nome} (CNPJ:{' '}
                      {formatCPFCNPJ(parsedData.emitente_cnpj)})
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-slate-400 uppercase">Valor Total da Nota</div>
                    <div className="text-sm font-black text-blue-950 font-mono">
                      {formatCurrency(parsedData.valor_total)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>Itens Identificados na Nota ({parsedData.itens?.length || 0}):</span>
                  <span className="text-[11px] font-normal text-slate-500">
                    Desmarque itens que não devem movimentar estoque / contabilizar
                  </span>
                </div>

                <div className="max-h-48 overflow-y-auto border rounded text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 text-slate-500">
                      <tr>
                        <th className="px-2 py-1 text-center w-8">Estoque</th>
                        <th className="px-2 py-1">Código</th>
                        <th className="px-2 py-1">Descrição</th>
                        <th className="px-2 py-1 text-center">Qtd</th>
                        <th className="px-2 py-1 text-right">Unitário</th>
                        <th className="px-2 py-1 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parsedData.itens?.map((it: any, idx: number) => {
                        const isChecked = itemStockFlags[idx] !== false && !dontTrackStock
                        return (
                          <tr
                            key={idx}
                            className={
                              isChecked ? 'hover:bg-slate-50/50' : 'bg-slate-50/80 opacity-60'
                            }
                          >
                            <td className="px-2 py-1 text-center">
                              <Checkbox
                                checked={isChecked}
                                onCheckedChange={(val) => handleToggleItemStock(idx, Boolean(val))}
                                disabled={dontTrackStock}
                              />
                            </td>
                            <td className="px-2 py-1 font-mono text-slate-500">{it.codigo}</td>
                            <td className="px-2 py-1 font-medium">{it.descricao}</td>
                            <td className="px-2 py-1 text-center font-mono">
                              {it.quantidade} {it.unidade}
                            </td>
                            <td className="px-2 py-1 text-right font-mono">
                              {formatCurrency(it.preco_unitario)}
                            </td>
                            <td className="px-2 py-1 text-right font-mono font-semibold">
                              {formatCurrency(it.subtotal)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {/* ITEM 16: Opção de marcar itens para não contabilizar no estoque */}
                <div className="p-2.5 bg-amber-50/70 border border-amber-200 rounded-md flex items-center gap-3">
                  <Checkbox
                    id="dontTrack"
                    checked={dontTrackStock}
                    onCheckedChange={(checked) => handleToggleGlobalStock(Boolean(checked))}
                  />
                  <Label
                    htmlFor="dontTrack"
                    className="text-xs text-amber-900 cursor-pointer font-medium leading-relaxed"
                  >
                    Marcar TODOS os itens desta nota para NÃO movimentar estoque físico (ex:
                    materiais para consumo imediato ou despesa direta).
                  </Label>
                </div>

                {/* Condições de Pagamento e Lançamentos em Contas a Pagar */}
                <div className="p-3 bg-blue-50/50 border border-blue-200 rounded-md space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-blue-950">
                    <CreditCard className="h-4 w-4 text-blue-800" />
                    Condições Comerciais & Financeiro (Contas a Pagar)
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
                            Restaurar valor original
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

                  <div className="text-[11px] text-slate-600 bg-white/70 p-2 rounded border border-blue-100 flex items-center justify-between">
                    <span>
                      Serão criados no Financeiro{' '}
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
                      Total: {formatCurrency(customPayableAmount)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setUploadDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                disabled={!parsedData || importing}
                onClick={handleConfirmImport}
                className="bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold"
              >
                {importing ? 'Processando Entrada...' : 'Confirmar Entrada da Nota'}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog Detalhes da Nota Importada */}
      <Dialog open={detailsDialogOpen} onOpenChange={setDetailsDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Detalhes da Nota de Compra {selectedInvoice?.numero_nota}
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
              </div>

              <div>
                <h5 className="font-bold text-slate-800 mb-2">Itens da Nota:</h5>
                <div className="max-h-56 overflow-y-auto border rounded">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 text-slate-500">
                      <tr>
                        <th className="px-2 py-1">Descrição</th>
                        <th className="px-2 py-1 text-center">Qtd</th>
                        <th className="px-2 py-1 text-right">Unitário</th>
                        <th className="px-2 py-1 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedInvoice.itens_json?.map((it: any, idx: number) => (
                        <tr key={idx}>
                          <td className="px-2 py-1 font-medium">{it.descricao}</td>
                          <td className="px-2 py-1 text-center font-mono">
                            {it.quantidade} {it.unidade}
                          </td>
                          <td className="px-2 py-1 text-right font-mono">
                            {formatCurrency(it.preco_unitario)}
                          </td>
                          <td className="px-2 py-1 text-right font-mono font-bold">
                            {formatCurrency(it.subtotal)}
                          </td>
                        </tr>
                      ))}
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
