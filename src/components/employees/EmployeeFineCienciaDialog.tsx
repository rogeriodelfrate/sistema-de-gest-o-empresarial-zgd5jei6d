import React, { useState } from 'react'
import {
  ShieldAlert,
  Car,
  AlertTriangle,
  FileCheck2,
  UserCheck,
  CheckCircle2,
  DollarSign,
  Info,
  Calendar,
  Clock,
  ExternalLink,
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
import { Badge } from '@/components/ui/badge'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Checkbox } from '@/components/ui/checkbox'
import { CnhFineModel, CnhFineDecision } from '@/types/erp'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { registerEmployeeCiencia } from '@/services/cnhFinesService'
import { toast } from '@/hooks/use-toast'

interface EmployeeFineCienciaDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  fine: CnhFineModel | null
  currentUserName: string
  onCienciaSuccess: () => void
}

export function EmployeeFineCienciaDialog({
  open,
  onOpenChange,
  fine,
  currentUserName,
  onCienciaSuccess,
}: EmployeeFineCienciaDialogProps) {
  const isVeiculoEmpresa = fine ? fine.veiculo_empresa !== false : true
  const valorOriginal = fine ? fine.valor_original || 130.16 : 130.16
  const valorDobrado = valorOriginal * 2

  const [decisao, setDecisao] = useState<CnhFineDecision>(() =>
    fine && fine.decisao_tipo && fine.decisao_tipo !== 'nenhuma'
      ? fine.decisao_tipo
      : isVeiculoEmpresa
        ? 'indicar_condutor'
        : 'assumir_sem_indicacao',
  )

  const [condutorForm, setCondutorForm] = useState(() => ({
    nome: fine?.condutor_indicado_nome || '',
    cpf: fine?.condutor_indicado_cpf || '',
    cnh: fine?.condutor_indicado_cnh || '',
    categoria: fine?.condutor_indicado_cnh_categoria || '',
    validade: fine?.condutor_indicado_cnh_validade || '',
  }))

  const [concordoDesconto, setConcordoDesconto] = useState(false)
  const [salvando, setSalvando] = useState(false)

  React.useEffect(() => {
    if (fine) {
      const isEmpresa = fine.veiculo_empresa !== false
      setDecisao(
        fine.decisao_tipo && fine.decisao_tipo !== 'nenhuma'
          ? fine.decisao_tipo
          : isEmpresa
            ? 'indicar_condutor'
            : 'assumir_sem_indicacao',
      )
      setCondutorForm({
        nome: fine.condutor_indicado_nome || '',
        cpf: fine.condutor_indicado_cpf || '',
        cnh: fine.condutor_indicado_cnh || '',
        categoria: fine.condutor_indicado_cnh_categoria || '',
        validade: fine.condutor_indicado_cnh_validade || '',
      })
      setConcordoDesconto(false)
    }
  }, [fine])

  if (!fine) return null

  const handleSalvar = async () => {
    if (!concordoDesconto) {
      toast({
        title: 'Ciência Obrigatória',
        description: 'Você precisa marcar a declaração de concordância para registrar sua ciência.',
        variant: 'destructive',
      })
      return
    }

    if (decisao === 'indicar_condutor') {
      if (!condutorForm.nome.trim() || !condutorForm.cpf.trim() || !condutorForm.cnh.trim()) {
        toast({
          title: 'Dados Incompletos',
          description: 'Preencha o Nome, CPF e número da CNH do condutor real a ser indicado.',
          variant: 'destructive',
        })
        return
      }
    }

    setSalvando(true)
    try {
      await registerEmployeeCiencia({
        fineId: fine.id,
        decisao,
        condutorIndicado:
          decisao === 'indicar_condutor'
            ? {
                nome: condutorForm.nome,
                cpf: condutorForm.cpf,
                cnh: condutorForm.cnh,
                categoria: condutorForm.categoria,
                validade: condutorForm.validade,
              }
            : undefined,
        usuarioNome: currentUserName || 'Colaborador',
        veiculoEmpresa: isVeiculoEmpresa,
        valorOriginal,
      })

      toast({
        title: 'Ciência Registrada com Sucesso',
        description:
          decisao === 'indicar_condutor'
            ? 'Indicação de condutor realizada e ciência formal arquivada.'
            : 'Responsabilidade assumida com valor de multa dobrada (veículo PJ) e termo de desconto registrado.',
      })

      onCienciaSuccess()
      onOpenChange(false)
    } catch (err: any) {
      console.error('Erro ao registrar ciência:', err)
      toast({
        title: 'Erro ao Registrar Ciência',
        description: err?.message || 'Ocorreu um erro ao gravar a decisão no servidor.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const isJaRegistrada = fine.ciencia_registrada

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-amber-500/10 text-amber-600 border border-amber-500/20">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <DialogTitle className="text-base sm:text-lg font-black text-slate-900">
                {isJaRegistrada
                  ? 'Comprovante de Ciência e Decisão da Multa'
                  : 'Ciência e Decisão do Condutor / Multa de Trânsito'}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Auto de Infração:{' '}
                <strong className="font-mono text-slate-800">{fine.numero_auto}</strong> • Órgão:{' '}
                {fine.orgao_autuador}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Resumo da Infração */}
        <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
            <div className="flex items-center gap-2">
              <Badge
                className={
                  fine.gravidade === 'Gravíssima'
                    ? 'bg-rose-100 text-rose-800 border-rose-300'
                    : fine.gravidade === 'Grave'
                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                      : 'bg-blue-100 text-blue-800 border-blue-300'
                }
              >
                {fine.gravidade} ({fine.pontos} pontos)
              </Badge>
              <span className="font-semibold text-slate-700">
                {formatDate(fine.data_infracao)}{' '}
                {fine.hora_infracao ? `às ${fine.hora_infracao}` : ''}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-slate-500 block">Valor Notificado</span>
              <span className="font-bold text-slate-900 text-sm font-mono">
                {formatCurrency(valorOriginal)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-600">
            <div>
              <span className="font-semibold text-slate-700">Veículo: </span>
              {fine.veiculo_placa ? (
                <span className="font-mono font-bold text-slate-900">
                  {fine.veiculo_placa} {fine.veiculo_modelo ? `(${fine.veiculo_modelo})` : ''}
                </span>
              ) : (
                'Não informado'
              )}
              {isVeiculoEmpresa && (
                <Badge
                  variant="outline"
                  className="ml-1.5 text-[9px] bg-blue-50 text-blue-700 border-blue-200"
                >
                  Veículo PJ da Empresa
                </Badge>
              )}
            </div>
            <div>
              <span className="font-semibold text-slate-700">Código CTB: </span>
              <span className="font-mono">{fine.codigo_infracao || 'Não informado'}</span>
            </div>
            <div className="sm:col-span-2">
              <span className="font-semibold text-slate-700">Descrição: </span>
              <span className="text-slate-800">{fine.descricao_infracao}</span>
            </div>
            {fine.prazo_indicacao_condutor && (
              <div className="text-amber-700 font-semibold flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                Prazo Limite para Indicação: {formatDate(fine.prazo_indicacao_condutor)}
              </div>
            )}
          </div>
        </div>

        {/* REGISTRO JÁ EFETUADO (MODO SOMENTE LEITURA / COMPROVANTE) */}
        {isJaRegistrada ? (
          <div className="space-y-3 bg-emerald-50/70 border border-emerald-300 p-4 rounded-xl text-xs">
            <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              <span>Ciência e Decisão Formalmente Registradas</span>
            </div>

            <div className="space-y-1 text-slate-700">
              <p>
                <strong>Decisão tomada:</strong>{' '}
                {fine.decisao_tipo === 'indicar_condutor'
                  ? 'Indicação de Condutor Real'
                  : 'Assumir Multa Sem Indicação (Multa Dobrada PJ)'}
              </p>
              {fine.multa_dobrada && (
                <div className="p-2 bg-amber-100/70 border border-amber-300 rounded text-amber-900 font-medium">
                  <strong>Atenção:</strong> Como o veículo é registrado em nome da empresa e não
                  houve indicação do condutor, a multa foi dobrada pelo CTB (NIC). Valor final a
                  descontar:{' '}
                  <strong className="text-rose-700 font-mono text-sm">
                    {formatCurrency(fine.valor_final || valorDobrado)}
                  </strong>
                  .
                </div>
              )}
              {fine.condutor_indicado_nome && (
                <div className="p-2 bg-white rounded border border-slate-200 space-y-1 mt-1">
                  <div className="font-semibold text-slate-800">Dados do Condutor Indicado:</div>
                  <div>Nome: {fine.condutor_indicado_nome}</div>
                  <div>
                    CPF: {fine.condutor_indicado_cpf} | CNH: {fine.condutor_indicado_cnh} (
                    {fine.condutor_indicado_cnh_categoria || 'Cat. -'})
                  </div>
                  {fine.condutor_indicado_cnh_validade && (
                    <div>Validade CNH: {formatDate(fine.condutor_indicado_cnh_validade)}</div>
                  )}
                </div>
              )}
              <div className="pt-2 border-t border-emerald-200">
                <p className="italic text-slate-600">"{fine.ciencia_texto_concordancia}"</p>
                <div className="mt-2 text-[11px] text-slate-500 flex items-center justify-between">
                  <span>
                    Assinado digitalmente por:{' '}
                    <strong>{fine.ciencia_usuario_nome || 'Colaborador'}</strong>
                  </span>
                  <span>
                    Data/Hora: {formatDate(fine.ciencia_data || fine.updated)}{' '}
                    {fine.ciencia_horario || ''}
                  </span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* FORMULÁRIO DE ESCOLHA E CIÊNCIA */
          <div className="space-y-4 pt-1">
            <div className="space-y-2">
              <Label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Car className="h-4 w-4 text-blue-900" />
                Escolha a Decisão Referente a esta Multa:
              </Label>
              <RadioGroup
                value={decisao}
                onValueChange={(val: string) => setDecisao(val as CnhFineDecision)}
                className="grid grid-cols-1 gap-2.5"
              >
                {/* Opção (a): Indicar Condutor Real */}
                <label
                  htmlFor="decisao-indicar"
                  className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                    decisao === 'indicar_condutor'
                      ? 'border-blue-600 bg-blue-50/50 shadow-xs'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <RadioGroupItem
                    value="indicar_condutor"
                    id="decisao-indicar"
                    className="mt-0.5"
                  />
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <UserCheck className="h-3.5 w-3.5 text-blue-700" />
                      (A) Indicar o Condutor Real do Veículo
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Se você não estava dirigindo o veículo no momento da infração, informe os
                      dados da CNH e CPF da pessoa que estava conduzindo para que a pontuação e
                      autuação sejam transferidas para ela perante o órgão autuador.
                    </p>
                  </div>
                </label>

                {/* Opção (b): Assumir Sem Indicação / Multa Dobrada PJ */}
                <label
                  htmlFor="decisao-assumir"
                  className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                    decisao === 'assumir_sem_indicacao'
                      ? 'border-rose-600 bg-rose-50/50 shadow-xs'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <RadioGroupItem
                    value="assumir_sem_indicacao"
                    id="decisao-assumir"
                    className="mt-0.5"
                  />
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <DollarSign className="h-3.5 w-3.5 text-rose-700" />
                      (B) Não Indicar Condutor / Assumir Multa em Dobro (Veículo da Empresa)
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {isVeiculoEmpresa ? (
                        <span>
                          Conforme o Art. 257 § 8º do CTB (multa NIC para veículos de Pessoa
                          Jurídica), na não indicação do condutor infrator,{' '}
                          <strong className="text-rose-700">
                            a multa é lavrada em DOBRO ({formatCurrency(valorDobrado)})
                          </strong>
                          , sendo de responsabilidade do colaborador responsável pelo veículo com o
                          devido desconto em folha.
                        </span>
                      ) : (
                        <span>
                          Assumir o pagamento da multa no valor original de{' '}
                          {formatCurrency(valorOriginal)} e o cômputo da pontuação na própria CNH.
                        </span>
                      )}
                    </p>
                  </div>
                </label>
              </RadioGroup>
            </div>

            {/* Campos do Condutor Indicado se escolheu (a) */}
            {decisao === 'indicar_condutor' && (
              <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl space-y-3">
                <div className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
                  <UserCheck className="h-4 w-4 text-blue-800" />
                  Dados do Condutor a Ser Indicado:
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Nome Completo do Condutor *
                    </Label>
                    <Input
                      placeholder="Ex: João da Silva Souza"
                      value={condutorForm.nome}
                      onChange={(e) => setCondutorForm({ ...condutorForm, nome: e.target.value })}
                      className="h-8 text-xs bg-white"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      CPF do Condutor *
                    </Label>
                    <Input
                      placeholder="000.000.000-00"
                      value={condutorForm.cpf}
                      onChange={(e) => setCondutorForm({ ...condutorForm, cpf: e.target.value })}
                      className="h-8 text-xs bg-white font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Nº Registro CNH *
                    </Label>
                    <Input
                      placeholder="Ex: 01234567890"
                      value={condutorForm.cnh}
                      onChange={(e) => setCondutorForm({ ...condutorForm, cnh: e.target.value })}
                      className="h-8 text-xs bg-white font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Categoria da CNH
                    </Label>
                    <Input
                      placeholder="Ex: B, AB, C, D"
                      value={condutorForm.categoria}
                      onChange={(e) =>
                        setCondutorForm({ ...condutorForm, categoria: e.target.value })
                      }
                      className="h-8 text-xs bg-white"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Validade da CNH
                    </Label>
                    <Input
                      type="date"
                      value={condutorForm.validade}
                      onChange={(e) =>
                        setCondutorForm({ ...condutorForm, validade: e.target.value })
                      }
                      className="h-8 text-xs bg-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Aviso de valor total a ser descontado */}
            <div
              className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
                decisao === 'assumir_sem_indicacao' && isVeiculoEmpresa
                  ? 'bg-rose-50 border-rose-300 text-rose-950'
                  : 'bg-slate-50 border-slate-200 text-slate-900'
              }`}
            >
              <div className="space-y-0.5">
                <span className="font-semibold block">
                  Valor Total a Ser Descontado / Liquidado:
                </span>
                <span className="text-[11px] text-slate-500">
                  {decisao === 'assumir_sem_indicacao' && isVeiculoEmpresa
                    ? 'Penalidade de multa em dobro para veículo da empresa sem condutor indicado'
                    : 'Valor padrão da notificação de infração'}
                </span>
              </div>
              <div className="text-right">
                <span className="text-base font-black font-mono">
                  {formatCurrency(
                    decisao === 'assumir_sem_indicacao' && isVeiculoEmpresa
                      ? valorDobrado
                      : valorOriginal,
                  )}
                </span>
              </div>
            </div>

            {/* Declaração de Ciência e Concordância de Desconto em Folha (Requisito Verbatim) */}
            <div className="p-3.5 bg-amber-50/70 border border-amber-300 rounded-xl space-y-2.5">
              <div className="flex items-start gap-2.5">
                <Checkbox
                  id="concordancia-desconto"
                  checked={concordoDesconto}
                  onCheckedChange={(checked) => setConcordoDesconto(!!checked)}
                  className="mt-0.5"
                />
                <label
                  htmlFor="concordancia-desconto"
                  className="text-xs text-slate-800 leading-relaxed cursor-pointer"
                >
                  <strong>Declaração de Ciência e Concordância:</strong> Eu,{' '}
                  <strong className="underline">{currentUserName || 'Colaborador'}</strong>, dou
                  plena ciência da autuação e concordo com as disposições legais e com o desconto em
                  folha de pagamento do respectivo valor relativo a esta multa (conforme Art. 462 §
                  1º da CLT), bem como atesto a veracidade da decisão assinalada acima perante a
                  empresa e os órgãos de trânsito.
                </label>
              </div>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 pt-2 border-t border-slate-100">
          <Button
            variant="outline"
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={salvando}
            className="text-xs"
          >
            Fechar
          </Button>
          {!isJaRegistrada && (
            <Button
              type="button"
              onClick={handleSalvar}
              disabled={salvando || !concordoDesconto}
              className="bg-slate-900 hover:bg-slate-950 text-white text-xs font-bold"
            >
              <FileCheck2 className="h-3.5 w-3.5 mr-1.5" />
              {salvando ? 'Gravando Ciência...' : 'Confirmar Ciência e Concordância'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
