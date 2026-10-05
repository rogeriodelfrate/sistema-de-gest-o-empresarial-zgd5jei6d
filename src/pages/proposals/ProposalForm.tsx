import React, { useState, useEffect } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  CustomerModel,
  QuoteModel,
  QuoteItemModel,
  DocTemplateModel,
  CompanySettingsModel,
  getNextSequence,
  calculateLocacaoPricing,
} from '@/types/erp'
import { formatCurrency } from '@/lib/formatters'
import DocumentPreviewDialog from '@/components/documents/DocumentPreviewDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { ArrowLeft, Save, Loader2, Eye, Printer, Layers, Calculator } from 'lucide-react'

export default function ProposalForm() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { toast } = useToast()

  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [quotes, setQuotes] = useState<QuoteModel[]>([])
  const [quoteItems, setQuoteItems] = useState<QuoteItemModel[]>([])
  const [loading, setLoading] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)

  // Itens 1, 2, 21, 24, 25: Modalidade, Capa, Condições RD, Locação
  const [formData, setFormData] = useState({
    numero: '',
    cliente: '',
    descricao: '',
    valor: 0,
    modalidade: 'Venda' as 'Venda' | 'Locação',
    meses_locacao: 36,
    taxa_implantacao: 0,
    indice_reajuste: 'IPCA',
    modelo_capa: 'Classica RD Azul',
    condicoes_pagamento_texto: '',
    condicoes_garantia_texto: '',
    observacoes_padrao_texto: '',
    data: new Date().toISOString().slice(0, 10),
    validade: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    status: 'Rascunho' as 'Rascunho' | 'Enviada' | 'Aceita' | 'Rejeitada' | 'Contrato Gerado',
    orcamento_origem: '',
  })

  useEffect(() => {
    const init = async () => {
      try {
        const [custRes, quoteRes] = await Promise.all([
          pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
          pb.collection('quotes').getFullList<QuoteModel>({ sort: '-created' }),
        ])
        setCustomers(custRes)
        setQuotes(quoteRes)

        if (id) {
          const rec = await pb.collection('proposals').getOne(id)
          setFormData({
            numero: rec.numero,
            cliente: rec.cliente || '',
            descricao: rec.descricao || '',
            valor: rec.valor || 0,
            data: rec.data ? rec.data.slice(0, 10) : '',
            validade: rec.validade ? rec.validade.slice(0, 10) : '',
            status: rec.status || 'Rascunho',
            orcamento_origem: rec.orcamento_origem || '',
            modalidade: rec.modalidade || 'Venda',
            meses_locacao: rec.meses_locacao || 36,
            taxa_implantacao: rec.taxa_implantacao || 0,
            indice_reajuste: rec.indice_reajuste || 'IPCA',
            modelo_capa: rec.modelo_capa || 'Classica RD Azul',
            condicoes_pagamento_texto: rec.condicoes_pagamento_texto || '',
            condicoes_garantia_texto: rec.condicoes_garantia_texto || '',
            observacoes_padrao_texto: rec.observacoes_padrao_texto || '',
          })
          if (rec.orcamento_origem) {
            const its = await pb.collection('quote_items').getFullList<QuoteItemModel>({
              filter: `orcamento = "${rec.orcamento_origem}"`,
              expand: 'produto',
            })
            setQuoteItems(its)
          }
        } else {
          const num = await getNextSequence('proposals', 'PRP')
          setFormData((prev) => ({ ...prev, numero: num }))
        }
      } catch (err) {
        console.error(err)
      }
    }
    init()
  }, [id])

  const handleSelectQuote = async (quoteId: string) => {
    if (!quoteId) return
    try {
      const q = await pb.collection('quotes').getOne(quoteId)
      // Buscar total dos itens do orçamento
      const items = await pb.collection('quote_items').getFullList<QuoteItemModel>({
        filter: `orcamento = "${quoteId}"`,
        expand: 'produto',
      })
      setQuoteItems(items)
      const total = items.reduce((acc, it) => acc + (it.subtotal || 0), 0)

      setFormData((prev) => ({
        ...prev,
        orcamento_origem: quoteId,
        cliente: q.cliente || prev.cliente,
        descricao:
          prev.descricao ||
          `Proposta baseada no orçamento ${q.numero} (${q.ambiente || 'Geral'}) - RD Engenharia`,
        valor: total > 0 ? total : prev.valor,
      }))
    } catch (err) {
      console.error(err)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.cliente) {
      toast({ title: 'Atenção', description: 'Selecione um cliente.', variant: 'destructive' })
      return
    }

    setLoading(true)
    try {
      const payload = {
        ...formData,
        orcamento_origem: formData.orcamento_origem || null,
      }

      if (isEditing && id) {
        await pb.collection('proposals').update(id, payload)
        toast({ title: 'Proposta atualizada!' })
      } else {
        await pb.collection('proposals').create(payload)
        toast({ title: 'Proposta cadastrada!' })
      }
      navigate('/propostas-contratos')
    } catch (err: any) {
      toast({ title: 'Erro ao salvar', description: err?.message, variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  const selectedClient = customers.find((c) => c.id === formData.cliente) || null

  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/propostas-contratos">
            <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              {isEditing ? `Editar Proposta ${formData.numero}` : 'Nova Proposta Comercial RD'}
            </h2>
            <p className="text-xs text-slate-500">
              Identidade visual RD, tabelas separadas, capa e prévia de impressão (Item 1, 2 e 21).
            </p>
          </div>
        </div>

        {/* Botão de Prévia de Impressão (Item 21) */}
        <Button
          type="button"
          onClick={() => setPreviewOpen(true)}
          className="bg-blue-900 hover:bg-blue-950 text-white font-medium text-xs shadow-xs"
        >
          <Eye className="mr-1.5 h-3.5 w-3.5" /> Prévia do Documento RD
        </Button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">
              Dados da Proposta
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Número da Proposta</Label>
              <Input
                value={formData.numero}
                onChange={(e) => setFormData({ ...formData, numero: e.target.value })}
                className="h-9 text-xs font-mono font-bold"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Vincular a Orçamento (Opcional)
              </Label>
              <Select
                value={formData.orcamento_origem || 'none'}
                onValueChange={(val) => handleSelectQuote(val === 'none' ? '' : val)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione um orçamento..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum (Entrada Manual)</SelectItem>
                  {quotes.map((q) => (
                    <SelectItem key={q.id} value={q.id}>
                      {q.numero} - {q.ambiente || 'Geral'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Cliente *</Label>
              <Select
                value={formData.cliente}
                onValueChange={(val) => setFormData({ ...formData, cliente: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o cliente..." />
                </SelectTrigger>
                <SelectContent>
                  {customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome_razao}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Valor Total (R$) *</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={formData.valor || ''}
                onChange={(e) =>
                  setFormData({ ...formData, valor: parseFloat(e.target.value) || 0 })
                }
                placeholder="0,00"
                required
                className="h-9 text-xs font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Data de Envio</Label>
              <Input
                type="date"
                value={formData.data}
                onChange={(e) => setFormData({ ...formData, data: e.target.value })}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Validade da Proposta</Label>
              <Input
                type="date"
                value={formData.validade}
                onChange={(e) => setFormData({ ...formData, validade: e.target.value })}
                className="h-9 text-xs"
              />
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Status</Label>
              <Select
                value={formData.status}
                onValueChange={(val: any) => setFormData({ ...formData, status: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Rascunho">Rascunho</SelectItem>
                  <SelectItem value="Enviada">Enviada</SelectItem>
                  <SelectItem value="Aceita">Aceita</SelectItem>
                  <SelectItem value="Rejeitada">Rejeitada</SelectItem>
                  <SelectItem value="Contrato Gerado">Contrato Gerado</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Item 2: Seleção de Capa */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <Layers className="h-3.5 w-3.5 text-blue-900" /> Modelo de Capa (Item 2)
              </Label>
              <Select
                value={formData.modelo_capa}
                onValueChange={(val) => setFormData({ ...formData, modelo_capa: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Classica RD Azul">Clássica RD Azul (Oficial)</SelectItem>
                  <SelectItem value="Moderna Minimalista">Moderna Minimalista</SelectItem>
                  <SelectItem value="Corporativa Escura">Corporativa Escura</SelectItem>
                  <SelectItem value="Clean Simples">Clean Simples</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Modalidade Venda vs Locação (Item 25) */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <Calculator className="h-3.5 w-3.5 text-blue-900" /> Modalidade (Item 25)
              </Label>
              <Select
                value={formData.modalidade}
                onValueChange={(val: any) => setFormData({ ...formData, modalidade: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Venda">Venda Direta / À Vista</SelectItem>
                  <SelectItem value="Locação">Locação de Equipamentos (CFTV)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Descrição / Escopo de Fornecimento
              </Label>
              <Textarea
                value={formData.descricao}
                onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                placeholder="Resumo do escopo, termos de pagamento, garantias, prazos de entrega..."
                className="text-xs min-h-[80px]"
              />
            </div>
          </CardContent>
        </Card>

        {/* Textos Customizáveis da Proposta (Item 1) */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-sm font-semibold text-slate-900">
              Textos e Condições Específicas da Proposta (Item 1)
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Formas e Condições de Pagamento
              </Label>
              <Input
                value={formData.condicoes_pagamento_texto}
                onChange={(e) =>
                  setFormData({ ...formData, condicoes_pagamento_texto: e.target.value })
                }
                placeholder="Deixe em branco para usar o padrão (Sinal 50% e 2x 30/60 dias)"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Condições de Garantia</Label>
              <Input
                value={formData.condicoes_garantia_texto}
                onChange={(e) =>
                  setFormData({ ...formData, condicoes_garantia_texto: e.target.value })
                }
                placeholder="Deixe em branco para usar o padrão (Garantia total de 12 meses)"
                className="h-9 text-xs"
              />
            </div>
          </CardContent>
        </Card>

        {/* Document Preview Modal */}
        <DocumentPreviewDialog
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          type="proposta"
          documentNumber={formData.numero}
          title={formData.descricao || 'Proposta Técnica Comercial'}
          client={selectedClient}
          items={quoteItems}
          proposal={formData as any}
          customPayment={formData.condicoes_pagamento_texto}
          customWarranty={formData.condicoes_garantia_texto}
        />

        <div className="flex items-center justify-end gap-3">
          <Link to="/propostas-contratos">
            <Button type="button" variant="outline" className="text-xs">
              Cancelar
            </Button>
          </Link>
          <Button
            type="submit"
            disabled={loading}
            className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Salvando...
              </>
            ) : (
              <>
                <Save className="mr-2 h-4 w-4" /> Salvar Proposta
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  )
}
