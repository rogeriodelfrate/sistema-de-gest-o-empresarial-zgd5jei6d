import React, { useState, useEffect } from 'react'
import {
  HeartHandshake,
  Plus,
  Trash2,
  DollarSign,
  Percent,
  CheckCircle2,
  Users,
  Search,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { EmployeeModel, RhBenefitCatalogModel, BeneficioItem } from '@/types/erp'
import { formatCurrency } from '@/lib/formatters'

interface DpBeneficiosTabProps {
  employees: EmployeeModel[]
  canManage: boolean
  onEmployeeUpdated?: () => void
}

export function DpBeneficiosTab({ employees, canManage, onEmployeeUpdated }: DpBeneficiosTabProps) {
  const { toast } = useToast()
  const [catalog, setCatalog] = useState<RhBenefitCatalogModel[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeModel | null>(null)
  const [showManageModal, setShowManageModal] = useState(false)
  const [saving, setSaving] = useState(false)

  // Local draft of employee benefits when modal opens
  const [employeeBenefits, setEmployeeBenefits] = useState<BeneficioItem[]>([])
  const [selectedCatalogId, setSelectedCatalogId] = useState<string>('')
  const [customValor, setCustomValor] = useState<string>('')
  const [customDesconto, setCustomDesconto] = useState<string>('')

  // Carrega o catálogo central do RH
  const loadCatalog = async () => {
    setLoading(true)
    try {
      const records = await pb.collection('rh_benefit_catalog').getFullList<RhBenefitCatalogModel>({
        sort: 'categoria,nome',
      })
      setCatalog(records)
    } catch (err) {
      console.error('Erro ao carregar catálogo de benefícios:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadCatalog()
  }, [])

  const handleOpenManageModal = (emp: EmployeeModel) => {
    setSelectedEmployee(emp)
    setEmployeeBenefits(emp.beneficios ? [...emp.beneficios] : [])
    setSelectedCatalogId('')
    setCustomValor('')
    setCustomDesconto('')
    setShowManageModal(true)
  }

  const handleAddBenefitToEmployee = () => {
    if (!selectedCatalogId) {
      toast({
        title: 'Selecione um benefício',
        description: 'Escolha um benefício da tabela do RH.',
        variant: 'destructive',
      })
      return
    }

    const catItem = catalog.find((c) => c.id === selectedCatalogId)
    if (!catItem) return

    // Checar se já tem
    if (employeeBenefits.some((b) => b.nome.toLowerCase() === catItem.nome.toLowerCase())) {
      toast({
        title: 'Benefício já concedido',
        description: 'Este benefício já está cadastrado para o colaborador.',
        variant: 'destructive',
      })
      return
    }

    const val = customValor !== '' ? Number(customValor) : catItem.valor_padrao || 0
    const desc =
      customDesconto !== '' ? Number(customDesconto) : catItem.percentual_desconto_clt || 0

    const newItem: BeneficioItem = {
      id: `ben_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      nome: catItem.nome,
      valor: val,
      desconto_percentual: desc,
      tipo_desconto: 'fixo',
      descricao: catItem.categoria
        ? `[${catItem.categoria}] ${catItem.fornecedor_operadora || ''}`
        : '',
      ativo: true,
    }

    setEmployeeBenefits([...employeeBenefits, newItem])
    setSelectedCatalogId('')
    setCustomValor('')
    setCustomDesconto('')
  }

  const handleRemoveBenefit = (id?: string) => {
    setEmployeeBenefits(employeeBenefits.filter((b) => b.id !== id))
  }

  const handleSaveEmployeeBenefits = async () => {
    if (!selectedEmployee) return
    setSaving(true)
    try {
      await pb.collection('employees').update(selectedEmployee.id, {
        beneficios: employeeBenefits,
      })
      toast({
        title: 'Benefícios atualizados',
        description: `Pacote de benefícios de ${selectedEmployee.nome} salvo com sucesso.`,
      })
      setShowManageModal(false)
      if (onEmployeeUpdated) onEmployeeUpdated()
    } catch (err) {
      console.error('Erro ao salvar benefícios do colaborador:', err)
      toast({
        title: 'Erro ao salvar',
        description: 'Não foi possível gravar as alterações.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  // Filtragem
  const filteredEmployees = employees.filter((emp) => {
    const bensStr = (emp.beneficios || []).map((b) => b.nome).join(' ')
    return (
      !search.trim() ||
      emp.nome.toLowerCase().includes(search.toLowerCase()) ||
      emp.cargo.toLowerCase().includes(search.toLowerCase()) ||
      bensStr.toLowerCase().includes(search.toLowerCase())
    )
  })

  return (
    <div className="space-y-4">
      {/* Topo com resumo e busca */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            type="text"
            placeholder="Buscar colaborador ou benefício (ex: Vale Refeição, Saúde)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-xs"
          />
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500">
          <HeartHandshake className="h-4 w-4 text-teal-600" />
          <span>
            <strong>{catalog.length}</strong> benefícios cadastrados no Catálogo Central RH
          </span>
        </div>
      </div>

      {/* Grid de colaboradores e benefícios */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredEmployees.map((emp) => {
          const bens = emp.beneficios || []
          const totalBeneficiosValor = bens.reduce((acc, b) => acc + (b.valor || 0), 0)

          return (
            <div
              key={emp.id}
              className="p-4 rounded-xl border border-slate-200 bg-white shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">{emp.nome}</h4>
                    <p className="text-xs text-slate-500">{emp.cargo}</p>
                    <Badge variant="outline" className="text-[10px] mt-1">
                      {emp.tipo_contrato || 'CLT'}
                    </Badge>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 block">Total Concedido</span>
                    <span className="font-mono text-xs font-bold text-teal-700">
                      {formatCurrency(totalBeneficiosValor)}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-slate-700 flex items-center justify-between">
                    <span>Benefícios Ativos</span>
                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                      {bens.length}
                    </Badge>
                  </span>

                  {bens.length === 0 ? (
                    <div className="text-xs text-slate-400 italic bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                      Nenhum benefício concedido no momento.
                    </div>
                  ) : (
                    <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                      {bens.map((b) => (
                        <div
                          key={b.id || b.nome}
                          className="flex items-center justify-between p-2 rounded-lg bg-teal-50/50 border border-teal-100/60 text-xs"
                        >
                          <div className="truncate mr-2">
                            <span className="font-semibold text-slate-800 truncate block">
                              {b.nome}
                            </span>
                            {b.descricao && (
                              <span className="text-[10px] text-slate-500 truncate block">
                                {b.descricao}
                              </span>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <span className="font-mono font-bold text-teal-900 block">
                              {formatCurrency(b.valor || 0)}
                            </span>
                            {b.desconto_percentual ? (
                              <span className="text-[10px] text-rose-600 block">
                                Desc. {b.desconto_percentual}%
                              </span>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {canManage && (
                <div className="pt-3 mt-3 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenManageModal(emp)}
                    className="w-full h-8 text-xs font-semibold text-teal-800 border-teal-200 hover:bg-teal-50"
                  >
                    Gerenciar Benefícios
                  </Button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Modal para Gerenciar Benefícios do Colaborador Selecionado */}
      <Dialog open={showManageModal} onOpenChange={setShowManageModal}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <HeartHandshake className="h-5 w-5 text-teal-600" />
              Benefícios — {selectedEmployee?.nome}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Vincule benefícios cadastrados no Catálogo Central do RH à ficha deste colaborador.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            {/* Bloco de Adicionar Novo Benefício a partir do catálogo */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
              <h5 className="text-xs font-bold uppercase tracking-wider text-teal-900">
                Adicionar da Tabela de Benefícios
              </h5>

              <div className="space-y-2">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Selecione o Benefício (Tabela RH) *
                  </Label>
                  <Select
                    value={selectedCatalogId}
                    onValueChange={(val) => {
                      setSelectedCatalogId(val)
                      const item = catalog.find((c) => c.id === val)
                      if (item) {
                        setCustomValor(item.valor_padrao ? String(item.valor_padrao) : '')
                        setCustomDesconto(
                          item.percentual_desconto_clt ? String(item.percentual_desconto_clt) : '',
                        )
                      }
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs bg-white">
                      <SelectValue placeholder="Escolha um benefício do catálogo..." />
                    </SelectTrigger>
                    <SelectContent>
                      {catalog.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.nome} {cat.categoria ? `(${cat.categoria})` : ''} — Padrão:{' '}
                          {formatCurrency(cat.valor_padrao || 0)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Valor Concedido (R$)
                    </Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={customValor}
                      onChange={(e) => setCustomValor(e.target.value)}
                      placeholder="0,00"
                      className="h-8 text-xs bg-white font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Desconto em Folha (%)
                    </Label>
                    <Input
                      type="number"
                      step="0.1"
                      value={customDesconto}
                      onChange={(e) => setCustomDesconto(e.target.value)}
                      placeholder="Ex: 6 para VT"
                      className="h-8 text-xs bg-white font-mono"
                    />
                  </div>
                </div>

                <Button
                  type="button"
                  size="sm"
                  onClick={handleAddBenefitToEmployee}
                  className="w-full h-8 text-xs bg-teal-700 hover:bg-teal-800 text-white font-semibold"
                >
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  Incluir na Lista do Colaborador
                </Button>
              </div>
            </div>

            {/* Lista dos Benefícios Atual */}
            <div className="space-y-2">
              <Label className="text-xs font-bold text-slate-800">
                Benefícios Atribuídos ({employeeBenefits.length})
              </Label>

              {employeeBenefits.length === 0 ? (
                <div className="text-center py-6 text-xs text-slate-400 bg-slate-50 rounded-lg border border-slate-200">
                  Nenhum benefício atribuído ainda.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {employeeBenefits.map((b) => (
                    <div
                      key={b.id || b.nome}
                      className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 bg-white shadow-2xs"
                    >
                      <div className="overflow-hidden mr-2">
                        <span className="font-bold text-slate-900 text-xs block truncate">
                          {b.nome}
                        </span>
                        {b.descricao && (
                          <span className="text-[10px] text-slate-500 block truncate">
                            {b.descricao}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <span className="font-mono text-xs font-bold text-teal-800 block">
                            {formatCurrency(b.valor || 0)}
                          </span>
                          {b.desconto_percentual ? (
                            <span className="text-[10px] text-rose-600 block">
                              -{b.desconto_percentual}%
                            </span>
                          ) : null}
                        </div>

                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveBenefit(b.id)}
                          className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowManageModal(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={saving}
              size="sm"
              onClick={handleSaveEmployeeBenefits}
              className="text-xs bg-teal-700 hover:bg-teal-800 text-white font-semibold"
            >
              {saving ? 'Gravando...' : 'Salvar Pacote de Benefícios'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
