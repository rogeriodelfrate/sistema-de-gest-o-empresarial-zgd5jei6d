import React, { useState, useEffect } from 'react'
import {
  ShieldAlert,
  Plus,
  Trash2,
  ExternalLink,
  AlertTriangle,
  FileCheck,
  Search,
  Activity,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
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
import { sanitizeRelation, sanitizeDate } from '@/lib/pocketbase/payload'
import { EmployeeModel, EmployeeAccidentModel } from '@/types/erp'
import { formatDate } from '@/lib/formatters'

interface DpAcidentesTabProps {
  employees: EmployeeModel[]
  canManage: boolean
  currentEmployeeId?: string
}

export function DpAcidentesTab({ employees, canManage, currentEmployeeId }: DpAcidentesTabProps) {
  const { toast } = useToast()
  const [accidents, setAccidents] = useState<EmployeeAccidentModel[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(currentEmployeeId || 'todos')
  const [search, setSearch] = useState('')
  const [showAddDialog, setShowAddDialog] = useState(false)
  const [saving, setSaving] = useState(false)

  // Form states
  const [funcionarioId, setFuncionarioId] = useState<string>(currentEmployeeId || '')
  const [dataAcidente, setDataAcidente] = useState('')
  const [horaAcidente, setHoraAcidente] = useState('')
  const [localAcidente, setLocalAcidente] = useState('')
  const [tipoAcidente, setTipoAcidente] = useState<EmployeeAccidentModel['tipo_acidente']>(
    'Típico (no local de trabalho)',
  )
  const [gravidade, setGravidade] =
    useState<EmployeeAccidentModel['gravidade']>('Leve (sem afastamento)')
  const [houveAfastamento, setHouveAfastamento] = useState(false)
  const [diasAfastamento, setDiasAfastamento] = useState('')
  const [descricaoOcorrencia, setDescricaoOcorrencia] = useState('')
  const [parteCorpoAtingida, setParteCorpoAtingida] = useState('')
  const [agenteCausador, setAgenteCausador] = useState('')
  const [houveCat, setHouveCat] = useState(false)
  const [numeroCat, setNumeroCat] = useState('')
  const [dataEmissaoCat, setDataEmissaoCat] = useState('')
  const [medidasPreventivas, setMedidasPreventivas] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)

  const loadAccidents = async () => {
    setLoading(true)
    try {
      let filter = ''
      if (selectedEmployeeId && selectedEmployeeId !== 'todos') {
        filter = `funcionario = "${selectedEmployeeId}"`
      }
      const records = await pb.collection('employee_accidents').getFullList<EmployeeAccidentModel>({
        filter,
        sort: '-data_acidente',
        expand: 'funcionario',
      })
      setAccidents(records)
    } catch (err) {
      console.error('Erro ao carregar acidentes:', err)
      toast({
        title: 'Erro ao carregar',
        description: 'Não foi possível carregar o livro de acidentes de trabalho.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAccidents()
  }, [selectedEmployeeId])

  const handleSaveAccident = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!funcionarioId) {
      toast({
        title: 'Colaborador obrigatório',
        description: 'Selecione o colaborador acidentado.',
        variant: 'destructive',
      })
      return
    }
    if (!dataAcidente) {
      toast({
        title: 'Data do acidente obrigatória',
        description: 'Informe o dia do ocorrido.',
        variant: 'destructive',
      })
      return
    }
    if (!descricaoOcorrencia.trim()) {
      toast({
        title: 'Descrição obrigatória',
        description: 'Descreva a ocorrência do acidente.',
        variant: 'destructive',
      })
      return
    }

    setSaving(true)
    try {
      const formData = new FormData()
      const cleanFuncId = sanitizeRelation(funcionarioId)
      if (cleanFuncId) formData.append('funcionario', cleanFuncId)
      const cleanDataAcidente = sanitizeDate(dataAcidente) || dataAcidente
      formData.append('data_acidente', cleanDataAcidente)
      if (horaAcidente) formData.append('hora_acidente', horaAcidente)
      if (localAcidente) formData.append('local_acidente', localAcidente)
      if (tipoAcidente) formData.append('tipo_acidente', tipoAcidente)
      if (gravidade) formData.append('gravidade', gravidade)
      formData.append('houve_afastamento', houveAfastamento ? 'true' : 'false')
      if (diasAfastamento) formData.append('dias_afastamento', diasAfastamento)
      formData.append('descricao_ocorrencia', descricaoOcorrencia.trim())
      if (parteCorpoAtingida) formData.append('parte_corpo_atingida', parteCorpoAtingida.trim())
      if (agenteCausador) formData.append('agente_causador', agenteCausador.trim())
      formData.append('houve_cat', houveCat ? 'true' : 'false')
      if (numeroCat) formData.append('numero_cat', numeroCat.trim())
      const cleanDataCat = sanitizeDate(dataEmissaoCat)
      if (cleanDataCat) formData.append('data_emissao_cat', cleanDataCat)
      if (medidasPreventivas)
        formData.append('medidas_preventivas_adotadas', medidasPreventivas.trim())
      if (selectedFile) formData.append('arquivo_cat', selectedFile)

      await pb.collection('employee_accidents').create(formData)

      toast({
        title: 'Acidente registrado',
        description:
          'Registro de acidente / CAT cadastrado com sucesso para fins de SST e eSocial.',
      })

      // Reset
      setDataAcidente('')
      setHoraAcidente('')
      setLocalAcidente('')
      setDescricaoOcorrencia('')
      setParteCorpoAtingida('')
      setAgenteCausador('')
      setHouveAfastamento(false)
      setDiasAfastamento('')
      setHouveCat(false)
      setNumeroCat('')
      setDataEmissaoCat('')
      setMedidasPreventivas('')
      setSelectedFile(null)
      setShowAddDialog(false)
      loadAccidents()
    } catch (err) {
      console.error('Erro ao salvar acidente:', err)
      toast({
        title: 'Erro ao registrar',
        description: 'Houve uma falha ao gravar o acidente no servidor.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteAccident = async (id: string) => {
    if (!confirm('Deseja excluir este registro de acidente?')) return
    try {
      await pb.collection('employee_accidents').delete(id)
      toast({
        title: 'Registro excluído',
        description: 'Ocorrência removida com sucesso.',
      })
      loadAccidents()
    } catch (err) {
      console.error('Erro ao deletar:', err)
    }
  }

  const getFileUrl = (item: EmployeeAccidentModel) => {
    if (!item.arquivo_cat) return null
    return pb.files.getURL(item, item.arquivo_cat)
  }

  const filteredAccidents = accidents.filter((acc) => {
    const empNome = acc.expand?.funcionario?.nome || ''
    return (
      !search.trim() ||
      acc.descricao_ocorrencia.toLowerCase().includes(search.toLowerCase()) ||
      (acc.numero_cat && acc.numero_cat.toLowerCase().includes(search.toLowerCase())) ||
      (acc.local_acidente && acc.local_acidente.toLowerCase().includes(search.toLowerCase())) ||
      empNome.toLowerCase().includes(search.toLowerCase())
    )
  })

  return (
    <div className="space-y-4">
      {/* Barra de ações e filtros */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              type="text"
              placeholder="Buscar ocorrência, nº da CAT, colaborador..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>

          <div className="w-56">
            <Select value={selectedEmployeeId} onValueChange={setSelectedEmployeeId}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Filtrar por Colaborador" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os Colaboradores</SelectItem>
                {employees.map((emp) => (
                  <SelectItem key={emp.id} value={emp.id}>
                    {emp.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {canManage && (
          <Button
            type="button"
            onClick={() => setShowAddDialog(true)}
            size="sm"
            className="h-9 bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold shrink-0"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Registrar Acidente / CAT
          </Button>
        )}
      </div>

      {/* Grid de Acidentes */}
      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500 bg-white rounded-xl border border-slate-200">
          Carregando registros de acidentes e ocorrências...
        </div>
      ) : filteredAccidents.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-xl border border-slate-200 space-y-2">
          <ShieldAlert className="h-10 w-10 text-slate-300 mx-auto" />
          <h4 className="text-sm font-semibold text-slate-700">Nenhum acidente registrado</h4>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Excelente! Não há histórico de acidentes de trabalho para os critérios selecionados.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredAccidents.map((acc) => {
            const fileUrl = getFileUrl(acc)
            const empNome = acc.expand?.funcionario?.nome || 'Colaborador não identificado'

            return (
              <div
                key={acc.id}
                className="p-4 rounded-xl border border-rose-200/80 bg-white shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between space-y-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900 text-sm">{empNome}</span>
                        <Badge
                          variant="outline"
                          className={
                            acc.gravidade === 'Leve (sem afastamento)'
                              ? 'bg-amber-50 text-amber-900 border-amber-200 text-[10px]'
                              : 'bg-rose-50 text-rose-900 border-rose-200 text-[10px] font-bold'
                          }
                        >
                          {acc.gravidade}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {acc.tipo_acidente} — {formatDate(acc.data_acidente)}{' '}
                        {acc.hora_acidente ? `às ${acc.hora_acidente}` : ''}
                      </p>
                    </div>

                    {acc.houve_cat ? (
                      <Badge className="bg-emerald-600 text-white text-[10px] font-semibold flex items-center gap-1">
                        <FileCheck className="h-3 w-3" />
                        CAT Emitida
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="text-slate-500 border-slate-300 text-[10px]"
                      >
                        Sem CAT
                      </Badge>
                    )}
                  </div>

                  <div className="text-xs text-slate-800 bg-rose-50/50 p-2.5 rounded-lg border border-rose-100">
                    <span className="font-semibold text-rose-950 block mb-0.5">Ocorrência:</span>
                    {acc.descricao_ocorrencia}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                    {acc.local_acidente && (
                      <div>
                        <span className="text-slate-400">Local: </span>
                        <strong>{acc.local_acidente}</strong>
                      </div>
                    )}
                    {acc.parte_corpo_atingida && (
                      <div>
                        <span className="text-slate-400">Parte Atingida: </span>
                        <strong>{acc.parte_corpo_atingida}</strong>
                      </div>
                    )}
                    {acc.agente_causador && (
                      <div>
                        <span className="text-slate-400">Agente Causador: </span>
                        <strong>{acc.agente_causador}</strong>
                      </div>
                    )}
                    <div>
                      <span className="text-slate-400">Afastamento: </span>
                      <strong>
                        {acc.houve_afastamento
                          ? `${acc.dias_afastamento || 0} dia(s)`
                          : 'Sem afastamento'}
                      </strong>
                    </div>
                    {acc.numero_cat && (
                      <div className="col-span-2">
                        <span className="text-slate-400">Nº da CAT: </span>
                        <strong className="font-mono text-emerald-800">{acc.numero_cat}</strong>
                        {acc.data_emissao_cat && (
                          <span className="text-slate-500 text-[10px] ml-1">
                            ({formatDate(acc.data_emissao_cat)})
                          </span>
                        )}
                      </div>
                    )}
                    {acc.medidas_preventivas_adotadas && (
                      <div className="col-span-2 italic text-slate-500 border-t border-slate-200/60 pt-1">
                        Prevenção: {acc.medidas_preventivas_adotadas}
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                  {fileUrl ? (
                    <Button
                      variant="outline"
                      size="sm"
                      asChild
                      className="h-8 px-2.5 text-xs text-rose-900 border-rose-200 hover:bg-rose-50"
                    >
                      <a href={fileUrl} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="h-3.5 w-3.5 mr-1" />
                        Ver Documento da CAT
                      </a>
                    </Button>
                  ) : (
                    <span className="text-[11px] text-slate-400 italic">Sem anexo de CAT</span>
                  )}

                  {canManage && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDeleteAccident(acc.id)}
                      className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600"
                      title="Excluir ocorrência"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Modal de cadastro de acidente */}
      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2 text-rose-900">
              <ShieldAlert className="h-5 w-5 text-rose-600" />
              Registrar Acidente de Trabalho / CAT
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Preencha com exatidão para cumprir os requisitos de Saúde e Segurança do Trabalho
              (SST).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveAccident} className="space-y-3 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Colaborador Acidentado *
              </Label>
              <Select value={funcionarioId} onValueChange={setFuncionarioId} required>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o colaborador" />
                </SelectTrigger>
                <SelectContent>
                  {employees.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.nome} ({emp.cargo})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data do Acidente *</Label>
                <Input
                  type="date"
                  value={dataAcidente}
                  onChange={(e) => setDataAcidente(e.target.value)}
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Horário Aproximado</Label>
                <Input
                  type="time"
                  value={horaAcidente}
                  onChange={(e) => setHoraAcidente(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Tipo de Acidente</Label>
                <Select
                  value={tipoAcidente}
                  onValueChange={(val: EmployeeAccidentModel['tipo_acidente']) =>
                    setTipoAcidente(val)
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Típico (no local de trabalho)">
                      Típico (no local de trabalho)
                    </SelectItem>
                    <SelectItem value="Trajeto (ida/volta do trabalho)">
                      Trajeto (ida/volta do trabalho)
                    </SelectItem>
                    <SelectItem value="Doença Ocupacional">Doença Ocupacional</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Gravidade</Label>
                <Select
                  value={gravidade}
                  onValueChange={(val: EmployeeAccidentModel['gravidade']) => setGravidade(val)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Leve (sem afastamento)">Leve (sem afastamento)</SelectItem>
                    <SelectItem value="Moderada (afastamento temporário)">
                      Moderada (afastamento temporário)
                    </SelectItem>
                    <SelectItem value="Grave">Grave</SelectItem>
                    <SelectItem value="Fatal">Fatal</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">Local da Ocorrência</Label>
                <Input
                  value={localAcidente}
                  onChange={(e) => setLocalAcidente(e.target.value)}
                  placeholder="Ex: Obra no Cliente FM Logística, Rua dos Pinheiros, Galpão 3..."
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">
                  Descrição Detalhada do Acidente *
                </Label>
                <Textarea
                  rows={2}
                  value={descricaoOcorrencia}
                  onChange={(e) => setDescricaoOcorrencia(e.target.value)}
                  placeholder="Descreva a dinâmica do fato, o que estava sendo executado..."
                  required
                  className="text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Parte do Corpo Atingida
                </Label>
                <Input
                  value={parteCorpoAtingida}
                  onChange={(e) => setParteCorpoAtingida(e.target.value)}
                  placeholder="Ex: Mão direita, pé, olho..."
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Agente Causador / Ferramenta
                </Label>
                <Input
                  value={agenteCausador}
                  onChange={(e) => setAgenteCausador(e.target.value)}
                  placeholder="Ex: Escada, esmerilhadeira, cabo elétrico..."
                  className="h-9 text-xs"
                />
              </div>

              <div className="sm:col-span-2 p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={houveAfastamento}
                    onCheckedChange={(checked) => setHouveAfastamento(!!checked)}
                  />
                  <span className="text-xs font-semibold text-slate-800">
                    Houve afastamento do colaborador?
                  </span>
                </label>

                {houveAfastamento && (
                  <div className="space-y-1 pt-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Dias de Afastamento
                    </Label>
                    <Input
                      type="number"
                      value={diasAfastamento}
                      onChange={(e) => setDiasAfastamento(e.target.value)}
                      placeholder="Ex: 5"
                      className="h-8 text-xs font-mono max-w-[150px]"
                    />
                  </div>
                )}
              </div>

              <div className="sm:col-span-2 p-3 bg-emerald-50/50 rounded-lg border border-emerald-200 space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <Checkbox
                    checked={houveCat}
                    onCheckedChange={(checked) => setHouveCat(!!checked)}
                  />
                  <span className="text-xs font-semibold text-emerald-950">
                    Foi emitida a CAT (Comunicação de Acidente de Trabalho)?
                  </span>
                </label>

                {houveCat && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Número da CAT</Label>
                      <Input
                        value={numeroCat}
                        onChange={(e) => setNumeroCat(e.target.value)}
                        placeholder="Ex: 2026.001.998"
                        className="h-8 text-xs font-mono bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Data da Emissão
                      </Label>
                      <Input
                        type="date"
                        value={dataEmissaoCat}
                        onChange={(e) => setDataEmissaoCat(e.target.value)}
                        className="h-8 text-xs bg-white"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label className="text-xs font-semibold text-slate-700">
                        Anexo da CAT (PDF ou Imagem)
                      </Label>
                      <Input
                        type="file"
                        accept="application/pdf,image/jpeg,image/png"
                        onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                        className="h-8 text-xs bg-white file:text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">
                  Medidas Preventivas Adotadas
                </Label>
                <Textarea
                  rows={2}
                  value={medidasPreventivas}
                  onChange={(e) => setMedidasPreventivas(e.target.value)}
                  placeholder="Quais ações corretivas foram tomadas para evitar reincidência..."
                  className="text-xs"
                />
              </div>
            </div>

            <DialogFooter className="pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowAddDialog(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saving}
                size="sm"
                className="text-xs bg-rose-700 hover:bg-rose-800 text-white font-semibold"
              >
                {saving ? 'Gravando...' : 'Salvar Registro de Acidente'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
