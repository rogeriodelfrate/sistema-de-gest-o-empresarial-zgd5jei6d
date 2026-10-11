import React, { useState, useEffect } from 'react'
import {
  ShieldAlert,
  Car,
  Calendar,
  AlertTriangle,
  UploadCloud,
  FileText,
  DollarSign,
  User,
  Clock,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import {
  CnhFineModel,
  CnhFineSeverity,
  CnhFineStatus,
  EmployeeModel,
  VehicleModel,
} from '@/types/erp'
import {
  CNH_PONTOS_POR_GRAVIDADE,
  CNH_VALOR_BASE_CTB,
  saveCnhFine,
} from '@/services/cnhFinesService'
import { toast } from '@/hooks/use-toast'

interface FineFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  fineToEdit?: CnhFineModel | null
  employees: EmployeeModel[]
  vehicles: VehicleModel[]
  defaultEmployeeId?: string
  onSuccess: () => void
}

export function FineFormDialog({
  open,
  onOpenChange,
  fineToEdit,
  employees,
  vehicles,
  defaultEmployeeId,
  onSuccess,
}: FineFormDialogProps) {
  const [funcionario, setFuncionario] = useState('')
  const [veiculo, setVeiculo] = useState('')
  const [veiculoPlaca, setVeiculoPlaca] = useState('')
  const [veiculoModelo, setVeiculoModelo] = useState('')
  const [veiculoEmpresa, setVeiculoEmpresa] = useState(true)

  const [numeroAuto, setNumeroAuto] = useState('')
  const [dataInfracao, setDataInfracao] = useState('')
  const [horaInfracao, setHoraInfracao] = useState('')
  const [dataNotificacao, setDataNotificacao] = useState('')
  const [orgaoAutuador, setOrgaoAutuador] = useState('')
  const [descricaoInfracao, setDescricaoInfracao] = useState('')
  const [codigoInfracao, setCodigoInfracao] = useState('')
  const [gravidade, setGravidade] = useState<CnhFineSeverity>('Média')
  const [pontos, setPontos] = useState<number>(4)
  const [valorOriginal, setValorOriginal] = useState<number>(130.16)

  const [prazoIndicacao, setPrazoIndicacao] = useState('')
  const [prazoDefesa, setPrazoDefesa] = useState('')
  const [status, setStatus] = useState<CnhFineStatus>('notificada')
  const [observacoes, setObservacoes] = useState('')
  const [anexoFile, setAnexoFile] = useState<File | null>(null)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (fineToEdit) {
      setFuncionario(fineToEdit.funcionario || '')
      setVeiculo(fineToEdit.veiculo || '')
      setVeiculoPlaca(fineToEdit.veiculo_placa || '')
      setVeiculoModelo(fineToEdit.veiculo_modelo || '')
      setVeiculoEmpresa(fineToEdit.veiculo_empresa !== false)
      setNumeroAuto(fineToEdit.numero_auto || '')
      setDataInfracao(fineToEdit.data_infracao ? fineToEdit.data_infracao.slice(0, 10) : '')
      setHoraInfracao(fineToEdit.hora_infracao || '')
      setDataNotificacao(
        fineToEdit.data_notificacao ? fineToEdit.data_notificacao.slice(0, 10) : '',
      )
      setOrgaoAutuador(fineToEdit.orgao_autuador || '')
      setDescricaoInfracao(fineToEdit.descricao_infracao || '')
      setCodigoInfracao(fineToEdit.codigo_infracao || '')
      setGravidade(fineToEdit.gravidade || 'Média')
      setPontos(fineToEdit.pontos || 4)
      setValorOriginal(fineToEdit.valor_original || 130.16)
      setPrazoIndicacao(
        fineToEdit.prazo_indicacao_condutor ? fineToEdit.prazo_indicacao_condutor.slice(0, 10) : '',
      )
      setPrazoDefesa(fineToEdit.prazo_defesa ? fineToEdit.prazo_defesa.slice(0, 10) : '')
      setStatus(fineToEdit.status || 'notificada')
      setObservacoes(fineToEdit.observacoes || '')
      setAnexoFile(null)
    } else {
      setFuncionario(defaultEmployeeId || employees[0]?.id || '')
      setVeiculo('')
      setVeiculoPlaca('')
      setVeiculoModelo('')
      setVeiculoEmpresa(true)
      setNumeroAuto('')
      setDataInfracao(new Date().toISOString().slice(0, 10))
      setHoraInfracao('')
      setDataNotificacao(new Date().toISOString().slice(0, 10))
      setOrgaoAutuador('DER')
      setDescricaoInfracao('')
      setCodigoInfracao('')
      setGravidade('Média')
      setPontos(4)
      setValorOriginal(130.16)
      setPrazoIndicacao('')
      setPrazoDefesa('')
      setStatus('notificada')
      setObservacoes('')
      setAnexoFile(null)
    }
  }, [fineToEdit, open, defaultEmployeeId, employees])

  // Ao alterar o veículo pelo combo, autocompletar placa e modelo
  const handleVeiculoChange = (veicId: string) => {
    setVeiculo(veicId)
    if (veicId === 'outro') {
      setVeiculoPlaca('')
      setVeiculoModelo('')
      return
    }
    const found = vehicles.find((v) => v.id === veicId)
    if (found) {
      setVeiculoPlaca(found.placa || '')
      setVeiculoModelo(found.marca_modelo || '')
    }
  }

  // Ao alterar gravidade, autocompletar pontos e valor base do CTB
  const handleGravidadeChange = (grav: CnhFineSeverity) => {
    setGravidade(grav)
    setPontos(CNH_PONTOS_POR_GRAVIDADE[grav] || 3)
    if (!fineToEdit) {
      setValorOriginal(CNH_VALOR_BASE_CTB[grav] || 130.16)
    }
  }

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!funcionario) {
      toast({
        title: 'Funcionário Obrigatório',
        description: 'Selecione o funcionário condutor/responsável.',
        variant: 'destructive',
      })
      return
    }

    if (!numeroAuto.trim()) {
      toast({
        title: 'Número do Auto Obrigatório',
        description: 'Informe o número do auto de infração / autuação.',
        variant: 'destructive',
      })
      return
    }

    if (!dataInfracao) {
      toast({
        title: 'Data Obrigatória',
        description: 'Informe a data em que ocorreu a infração.',
        variant: 'destructive',
      })
      return
    }

    if (!descricaoInfracao.trim()) {
      toast({
        title: 'Descrição Obrigatória',
        description: 'Descreva a infração cometida.',
        variant: 'destructive',
      })
      return
    }

    setSalvando(true)
    try {
      await saveCnhFine({
        id: fineToEdit?.id,
        funcionario,
        veiculo: veiculo && veiculo !== 'outro' ? veiculo : undefined,
        veiculo_placa: veiculoPlaca,
        veiculo_modelo: veiculoModelo,
        veiculo_empresa: veiculoEmpresa,
        numero_auto: numeroAuto,
        data_infracao: dataInfracao,
        hora_infracao: horaInfracao,
        data_notificacao: dataNotificacao,
        orgao_autuador: orgaoAutuador,
        descricao_infracao: descricaoInfracao,
        codigo_infracao: codigoInfracao,
        gravidade,
        pontos,
        valor_original: valorOriginal,
        prazo_indicacao_condutor: prazoIndicacao,
        prazo_defesa: prazoDefesa,
        status,
        observacoes,
        anexo_notificacao: anexoFile,
      })

      toast({
        title: fineToEdit ? 'Multa Atualizada' : 'Multa Cadastrada com Sucesso',
        description: `Auto ${numeroAuto} registrado no histórico do condutor.`,
      })

      onSuccess()
      onOpenChange(false)
    } catch (err: any) {
      console.error('Erro ao salvar multa:', err)
      toast({
        title: 'Erro ao Salvar Multa',
        description: err?.message || 'Falha na comunicação com o servidor.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-slate-900 text-white">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900">
                {fineToEdit ? 'Editar Multa de Trânsito' : 'Cadastrar Nova Multa de Trânsito'}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Preencha os dados da autuação, órgão autuador, veículo, gravidade, prazos e anexos.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSalvar} className="space-y-4 pt-1 text-xs">
          {/* Seção 1: Vínculo Funcionário e Veículo */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <User className="h-4 w-4 text-blue-900" />
              Responsável e Veículo da Empresa
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">
                  Colaborador Responsável / Condutor *
                </Label>
                <Select value={funcionario} onValueChange={setFuncionario}>
                  <SelectTrigger className="h-8 text-xs bg-white">
                    <SelectValue placeholder="Selecione o colaborador" />
                  </SelectTrigger>
                  <SelectContent>
                    {employees.map((emp) => (
                      <SelectItem key={emp.id} value={emp.id}>
                        {emp.nome} {emp.cnh_numero ? `(CNH: ${emp.cnh_numero})` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">
                  Veículo da Frota (se cadastrado)
                </Label>
                <Select value={veiculo} onValueChange={handleVeiculoChange}>
                  <SelectTrigger className="h-8 text-xs bg-white">
                    <SelectValue placeholder="Selecione ou digite manual" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="outro">-- Outro veículo / Manual --</SelectItem>
                    {vehicles.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.placa} - {v.marca_modelo} ({v.tipo || 'Veículo'})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">Placa do Veículo</Label>
                <Input
                  value={veiculoPlaca}
                  onChange={(e) => setVeiculoPlaca(e.target.value.toUpperCase())}
                  placeholder="Ex: ABC1D23"
                  className="h-8 text-xs bg-white font-mono uppercase"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">Marca / Modelo</Label>
                <Input
                  value={veiculoModelo}
                  onChange={(e) => setVeiculoModelo(e.target.value)}
                  placeholder="Ex: Renault Kangoo Express"
                  className="h-8 text-xs bg-white"
                />
              </div>

              <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                <Checkbox
                  id="veic-empresa"
                  checked={veiculoEmpresa}
                  onCheckedChange={(checked) => setVeiculoEmpresa(!!checked)}
                />
                <label
                  htmlFor="veic-empresa"
                  className="text-xs text-slate-700 font-medium cursor-pointer"
                >
                  Veículo registrado em nome da empresa (PJ) — ativa a regra de indicação ou multa
                  dobrada (Art. 257 § 8º CTB)
                </label>
              </div>
            </div>
          </div>

          {/* Seção 2: Dados da Autuação */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 text-rose-700" />
              Dados da Infração e Órgão
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">
                  Nº do Auto de Infração *
                </Label>
                <Input
                  value={numeroAuto}
                  onChange={(e) => setNumeroAuto(e.target.value.toUpperCase())}
                  placeholder="Ex: 1A098765-B"
                  required
                  className="h-8 text-xs bg-white font-mono font-bold"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">Órgão Autuador *</Label>
                <Input
                  value={orgaoAutuador}
                  onChange={(e) => setOrgaoAutuador(e.target.value.toUpperCase())}
                  placeholder="Ex: DER, PREFEITURA, PRF, CET"
                  required
                  className="h-8 text-xs bg-white font-semibold"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">Código CTB</Label>
                <Input
                  value={codigoInfracao}
                  onChange={(e) => setCodigoInfracao(e.target.value)}
                  placeholder="Ex: 745-5-0"
                  className="h-8 text-xs bg-white font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">
                  Data da Infração *
                </Label>
                <Input
                  type="date"
                  value={dataInfracao}
                  onChange={(e) => setDataInfracao(e.target.value)}
                  required
                  className="h-8 text-xs bg-white"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">
                  Horário da Infração
                </Label>
                <Input
                  type="time"
                  value={horaInfracao}
                  onChange={(e) => setHoraInfracao(e.target.value)}
                  className="h-8 text-xs bg-white"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">
                  Data de Emissão Notificação
                </Label>
                <Input
                  type="date"
                  value={dataNotificacao}
                  onChange={(e) => setDataNotificacao(e.target.value)}
                  className="h-8 text-xs bg-white"
                />
              </div>

              <div className="sm:col-span-3 space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">
                  Descrição da Infração *
                </Label>
                <Input
                  value={descricaoInfracao}
                  onChange={(e) => setDescricaoInfracao(e.target.value)}
                  placeholder="Ex: Transitar em velocidade superior à máxima permitida em até 20%..."
                  required
                  className="h-8 text-xs bg-white"
                />
              </div>
            </div>
          </div>

          {/* Seção 3: Gravidade, Pontos e Valores */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <DollarSign className="h-4 w-4 text-emerald-700" />
              Gravidade, Pontos e Valores Legais
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">Gravidade *</Label>
                <Select value={gravidade} onValueChange={(val: any) => handleGravidadeChange(val)}>
                  <SelectTrigger className="h-8 text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Leve">Leve (3 pts)</SelectItem>
                    <SelectItem value="Média">Média (4 pts)</SelectItem>
                    <SelectItem value="Grave">Grave (5 pts)</SelectItem>
                    <SelectItem value="Gravíssima">Gravíssima (7 pts)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">Pontos na CNH *</Label>
                <Input
                  type="number"
                  min="0"
                  max="20"
                  value={pontos}
                  onChange={(e) => setPontos(parseInt(e.target.value) || 0)}
                  className="h-8 text-xs bg-white font-mono font-bold"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">
                  Valor Notificado (R$) *
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={valorOriginal}
                  onChange={(e) => setValorOriginal(parseFloat(e.target.value) || 0)}
                  className="h-8 text-xs bg-white font-mono font-bold"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">
                  Status do Processo
                </Label>
                <Select value={status} onValueChange={(val: any) => setStatus(val)}>
                  <SelectTrigger className="h-8 text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="notificada">Notificada</SelectItem>
                    <SelectItem value="aguardando_indicacao">Aguardando Indicação</SelectItem>
                    <SelectItem value="indicado">Condutor Indicado</SelectItem>
                    <SelectItem value="sem_indicacao_dobrada">Sem Indicação (Dobrada)</SelectItem>
                    <SelectItem value="em_defesa">Em Julgamento / Defesa</SelectItem>
                    <SelectItem value="paga">Paga / Baixada</SelectItem>
                    <SelectItem value="cancelada">Cancelada / Deferida</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-[11px] font-semibold text-slate-700">
                  Prazo Limite para Indicação do Condutor
                </Label>
                <Input
                  type="date"
                  value={prazoIndicacao}
                  onChange={(e) => setPrazoIndicacao(e.target.value)}
                  className="h-8 text-xs bg-white"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-[11px] font-semibold text-slate-700">
                  Prazo Limite para Defesa Prévia / JARI
                </Label>
                <Input
                  type="date"
                  value={prazoDefesa}
                  onChange={(e) => setPrazoDefesa(e.target.value)}
                  className="h-8 text-xs bg-white"
                />
              </div>
            </div>
          </div>

          {/* Anexo da Notificação */}
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold text-slate-700">
              Anexo / Foto / PDF da Notificação de Autuação
            </Label>
            <Input
              type="file"
              accept="application/pdf,image/*"
              onChange={(e) => setAnexoFile(e.target.files?.[0] || null)}
              className="text-xs bg-white"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-[11px] font-semibold text-slate-700">Observações Gerais</Label>
            <Textarea
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Anotações internas, local da infração, número do processo de defesa..."
              rows={2}
              className="text-xs resize-none bg-white"
            />
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button
              variant="outline"
              type="button"
              onClick={() => onOpenChange(false)}
              disabled={salvando}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={salvando}
              className="bg-slate-900 hover:bg-slate-950 text-white text-xs font-bold"
            >
              {salvando ? 'Salvando...' : fineToEdit ? 'Atualizar Multa' : 'Cadastrar Multa'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
