import React, { useState, useEffect } from 'react'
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
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  AlertTriangle,
  Calculator,
  Calendar,
  CheckCircle2,
  DollarSign,
  FileCheck,
  Loader2,
  Receipt,
  Scale,
} from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { ContractModel, ContractRescisaoDados } from '@/types/erp'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'

interface ContractTerminationModalProps {
  contract: ContractModel | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: () => void
}

export const ContractTerminationModal: React.FC<ContractTerminationModalProps> = ({
  contract,
  open,
  onOpenChange,
  onSuccess,
}) => {
  const { toast } = useToast()
  const { user } = useAuth()

  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [invoices, setInvoices] = useState<any[]>([])

  const [dataRescisao, setDataRescisao] = useState<string>(new Date().toISOString().slice(0, 10))
  const [motivo, setMotivo] = useState<string>('')
  const [formaCobranca, setFormaCobranca] = useState<'unica' | 'parcelada'>('unica')
  const [numeroParcelas, setNumeroParcelas] = useState<number>(3)
  const [gerarFinanceiro, setGerarFinanceiro] = useState<boolean>(true)

  // Tipo do contrato e regras de rescisão
  // Equipamentos (Locação): Multa de 50% do saldo devedor
  // Serviços (Manutenção, Monitoramento, Portaria Remota, Alocação): SEM multa compensatória, com aviso prévio
  const isEquipamentos =
    contract?.tipo_contrato === 'Locação de Equipamentos' || contract?.modalidade === 'Locação'
  const isPortariaRemota = contract?.tipo_contrato === 'Portaria Remota'
  const diasAvisoPrevio = isPortariaRemota ? 60 : 30

  // Para serviços: opção de cumprir aviso prévio ou encerrar imediatamente pagando antecipado
  const [tipoEncerramentoServico, setTipoEncerramentoServico] = useState<'cumprir' | 'imediato'>(
    'imediato',
  )

  // Cálculos dinâmicos
  const [mesesRestantes, setMesesRestantes] = useState<number>(0)
  const [saldoDevedor, setSaldoDevedor] = useState<number>(0)
  const [multaCalculada, setMultaCalculada] = useState<number>(0)
  const [valorAvisoPrevio, setValorAvisoPrevio] = useState<number>(0)

  // Carregar faturas vinculadas ao contrato para ver o histórico real
  useEffect(() => {
    if (open && contract) {
      setLoading(true)
      setDataRescisao(new Date().toISOString().slice(0, 10))
      setMotivo('')
      setFormaCobranca('unica')
      setNumeroParcelas(3)
      setGerarFinanceiro(true)

      pb.collection('invoices')
        .getFullList({
          filter: `contrato_id = "${contract.id}"`,
          sort: 'data_vencimento',
          $autoCancel: false,
        })
        .then((list) => {
          setInvoices(list)
          recalcularSaldo(new Date().toISOString().slice(0, 10), list)
        })
        .catch((err) => {
          console.warn('[ContractTerminationModal] Falha ao listar faturas:', err)
          setInvoices([])
          recalcularSaldo(new Date().toISOString().slice(0, 10), [])
        })
        .finally(() => {
          setLoading(false)
        })
    }
  }, [open, contract])

  const recalcularSaldo = (dtRescStr: string, invList: any[]) => {
    if (!contract) return

    const valorMensal = Number(contract.valor_mensal) || 0
    let mesesTotal = Number(contract.meses_locacao) || 12

    // Se temos data de início e fim, calcular meses totais da vigência
    if (contract.data_inicio && contract.data_fim) {
      const dIni = new Date(contract.data_inicio)
      const dFim = new Date(contract.data_fim)
      const diffMonths =
        (dFim.getFullYear() - dIni.getFullYear()) * 12 + (dFim.getMonth() - dIni.getMonth())
      if (diffMonths > 0) mesesTotal = diffMonths
    }

    // Meses já transcorridos até a data de rescisão
    const dtIni = contract.data_inicio ? new Date(contract.data_inicio) : new Date()
    const dtResc = new Date(dtRescStr)

    let mesesPassados =
      (dtResc.getFullYear() - dtIni.getFullYear()) * 12 + (dtResc.getMonth() - dtIni.getMonth())
    if (dtResc.getDate() >= (contract.dia_referencia || 5)) {
      mesesPassados += 1
    }
    if (mesesPassados < 0) mesesPassados = 0

    // Faturas pagas ou emitidas
    const faturasPagas = invList.filter(
      (inv) => inv.status === 'Paga' || inv.status === 'Parcialmente Paga',
    ).length
    const parcelasJaCobradas = Math.max(mesesPassados, faturasPagas)

    let rest = mesesTotal - parcelasJaCobradas
    if (rest < 0) rest = 0
    setMesesRestantes(rest)

    // Saldo devedor das parcelas vincendas até o fim do contrato
    const saldo = rest * valorMensal
    setSaldoDevedor(saldo)

    // Se tiver equipamentos (Locação): multa compensatória de 50%
    // Se for só serviços: sem multa, aviso prévio proporcional (diasAviso / 30 * valorMensal)
    const isEquip =
      contract.tipo_contrato === 'Locação de Equipamentos' || contract.modalidade === 'Locação'
    const isPortaria = contract.tipo_contrato === 'Portaria Remota'
    const diasAviso = isPortaria ? 60 : 30
    const calcAviso = (valorMensal * diasAviso) / 30

    setValorAvisoPrevio(calcAviso)

    if (isEquip) {
      const multa = saldo * 0.5
      setMultaCalculada(multa)
    } else {
      setMultaCalculada(0)
    }
  }

  const handleDataRescisaoChange = (val: string) => {
    setDataRescisao(val)
    recalcularSaldo(val, invoices)
  }

  const handleConfirmTermination = async () => {
    if (!contract) return

    // Para contratos com equipamentos, a multa deve ser maior que 0 se houver saldo
    if (isEquipamentos && multaCalculada <= 0 && saldoDevedor > 0) {
      toast({
        title: 'Atenção',
        description: 'O valor da multa não pode ser zero para contrato com equipamentos.',
        variant: 'destructive',
      })
      return
    }

    try {
      setSubmitting(true)

      const valorACobrar = isEquipamentos
        ? multaCalculada
        : tipoEncerramentoServico === 'imediato'
          ? valorAvisoPrevio
          : 0

      const nParc = !isEquipamentos || formaCobranca === 'unica' ? 1 : Math.max(2, numeroParcelas)
      const valorParcela = Math.round((valorACobrar / nParc) * 100) / 100

      const parcelasDetalhes: Array<{
        numero: number
        valor: number
        vencimento: string
        fatura_id?: string
      }> = []

      const faturasIdsCriadas: string[] = []

      // Se solicitado e houver valor a cobrar, gerar lançamento(s) na coleção invoices
      if (gerarFinanceiro && valorACobrar > 0) {
        const baseDate = new Date(dataRescisao)

        for (let i = 1; i <= nParc; i++) {
          const vcto = new Date(baseDate)
          vcto.setMonth(vcto.getMonth() + (i - 1))
          const diaRef = contract.dia_referencia || 5
          vcto.setDate(Math.min(diaRef, 28))
          const vctoStr = vcto.toISOString().slice(0, 10)

          const invNumber = `FAT-REC-${contract.numero.replace(/\D/g, '')}-${i}${nParc > 1 ? `d${nParc}` : ''}-${Date.now().toString().slice(-4)}`

          const obsTexto = isEquipamentos
            ? `Multa rescisória do Contrato ${contract.numero} (50% do saldo devedor com equipamentos). Parcela ${i}/${nParc}. Motivo: ${motivo || 'Rescisão antecipada'}.`
            : `Aviso prévio indenizado (${diasAvisoPrevio} dias) do Contrato ${contract.numero} (Serviço sem multa). Encerramento imediato antecipado. Motivo: ${motivo || 'Rescisão imotivada'}.`

          const invCreated = await pb.collection('invoices').create({
            numero: invNumber,
            cliente: contract.cliente,
            tipo: 'servico',
            data_emissao: dataRescisao,
            data_vencimento: vctoStr,
            status: 'Emitida',
            valor: valorParcela,
            custo_total: 0,
            margem: 100,
            provedor: 'manual',
            contrato_id: contract.id,
            observacoes: obsTexto,
            nota_divisao: 'unica',
            valor_servicos: valorParcela,
            valor_produtos: 0,
            status_servico: 'Pendente',
            data_vencimento_servico: vctoStr,
            lancamento_financeiro_auto: true,
          })

          faturasIdsCriadas.push(invCreated.id)
          parcelasDetalhes.push({
            numero: i,
            valor: valorParcela,
            vencimento: vctoStr,
            fatura_id: invCreated.id,
          })
        }
      }

      // Montar objeto estruturado de rescisão
      const rescisaoDados: ContractRescisaoDados = {
        data_rescisao: dataRescisao,
        motivo: motivo || (isEquipamentos ? 'Rescisão antecipada' : 'Rescisão de serviços'),
        saldo_devedor_total: saldoDevedor,
        percentual_multa: isEquipamentos ? 50 : 0,
        multa_valor: valorACobrar,
        forma_cobranca: nParc > 1 ? 'parcelada' : 'unica',
        numero_parcelas: nParc,
        parcelas: parcelasDetalhes,
        faturas_geradas_ids: faturasIdsCriadas,
        registrado_em: new Date().toISOString(),
        registrado_por_nome: user?.name || user?.email || 'Usuário do Sistema',
      }

      const descComplemento = isEquipamentos
        ? `[RESCINDIDO EM ${formatDate(dataRescisao)}] Multa de 50%: ${formatCurrency(multaCalculada)}. Motivo: ${motivo || 'Sem observações'}.`
        : `[RESCINDIDO EM ${formatDate(dataRescisao)}] Sem multa (Serviço puro). Aviso prévio de ${diasAvisoPrevio} dias (${tipoEncerramentoServico === 'imediato' ? `Indenizado: ${formatCurrency(valorAvisoPrevio)}` : 'A cumprir'}). Motivo: ${motivo || 'Sem observações'}.`

      // Atualizar o contrato para Cancelado com dados da rescisão
      await pb.collection('contracts').update(contract.id, {
        status: 'Cancelado',
        data_rescisao: dataRescisao,
        multa_rescisoria_valor: valorACobrar,
        rescisao_dados: rescisaoDados,
        descricao: `${contract.descricao ? contract.descricao + '\n' : ''}${descComplemento}`,
      })

      toast({
        title: 'Rescisão processada com sucesso!',
        description: isEquipamentos
          ? `Multa rescisória de ${formatCurrency(multaCalculada)} registrada.`
          : tipoEncerramentoServico === 'imediato'
            ? `Rescisão sem multa com aviso prévio indenizado de ${formatCurrency(valorAvisoPrevio)}.`
            : `Rescisão sem multa registrada (cumprimento de aviso prévio de ${diasAvisoPrevio} dias).`,
      })

      onSuccess?.()
      onOpenChange(false)
    } catch (err: any) {
      console.error('[ContractTerminationModal] Erro ao rescindir:', err)
      toast({
        title: 'Erro ao processar rescisão',
        description: err?.message || 'Falha ao salvar dados da rescisão.',
        variant: 'destructive',
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl w-[94vw] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2 text-amber-600">
            <Scale className="h-6 w-6" />
            <DialogTitle className="text-xl text-slate-900">
              Cálculo de Multa Rescisória · Contrato {contract?.numero}
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-slate-500">
            Cálculo oficial de rescisão contratual estipulado em 50% do saldo devedor restante da
            vigência.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-500">
            <Loader2 className="h-8 w-8 animate-spin text-amber-600" />
            <p className="text-sm">Buscando histórico financeiro e parcelas vincendas...</p>
          </div>
        ) : (
          <div className="space-y-5 py-2">
            {/* Box com parâmetros do contrato */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-lg border text-xs">
              <div>
                <span className="text-slate-500 block">Mensalidade:</span>
                <strong className="text-slate-800 text-sm">
                  {formatCurrency(contract?.valor_mensal || 0)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Início da Vigência:</span>
                <strong className="text-slate-800 text-sm">
                  {contract?.data_inicio ? formatDate(contract.data_inicio) : 'N/I'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Fim / Meses:</span>
                <strong className="text-slate-800 text-sm">
                  {contract?.data_fim
                    ? formatDate(contract.data_fim)
                    : `${contract?.meses_locacao || 12} meses`}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Faturas Emitidas:</span>
                <strong className="text-slate-800 text-sm">{invoices.length} faturas</strong>
              </div>
            </div>

            {/* Configuração da Data de Rescisão */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Calendar className="h-4 w-4 text-slate-500" />
                Data Efetiva da Rescisão
              </Label>
              <Input
                type="date"
                value={dataRescisao}
                onChange={(e) => handleDataRescisaoChange(e.target.value)}
                className="max-w-xs"
              />
              <p className="text-[11px] text-slate-500">
                O saldo devedor é calculado a partir das parcelas vincendas após esta data.
              </p>
            </div>

            {/* PAINEL DE RESCISÃO: COM EQUIPAMENTOS (MULTA 50%) OU SÓ SERVIÇOS (SEM MULTA + AVISO PRÉVIO) */}
            {isEquipamentos ? (
              <>
                {/* Painel de Cálculo da Multa (50% do Saldo) para Locação / Equipamentos */}
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-amber-200/60 pb-2">
                    <div className="flex items-center gap-2">
                      <Calculator className="h-5 w-5 text-amber-700" />
                      <span className="text-xs font-bold uppercase tracking-wider text-amber-900">
                        Memória de Cálculo da Multa (Contrato com Equipamentos)
                      </span>
                    </div>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-amber-200 text-amber-900">
                      Regra Contratual: 50%
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
                    <div className="bg-white/80 p-2.5 rounded border border-amber-100">
                      <span className="text-slate-500 block">Parcelas/Meses Restantes:</span>
                      <span className="text-base font-bold text-slate-800">
                        {mesesRestantes} {mesesRestantes === 1 ? 'mês' : 'meses'}
                      </span>
                    </div>

                    <div className="bg-white/80 p-2.5 rounded border border-amber-100">
                      <span className="text-slate-500 block">Saldo Devedor Total:</span>
                      <span className="text-base font-bold text-slate-800">
                        {formatCurrency(saldoDevedor)}
                      </span>
                    </div>

                    <div className="bg-amber-100/90 p-2.5 rounded border border-amber-300">
                      <span className="text-amber-900 font-medium block">
                        Multa Rescisória (50%):
                      </span>
                      <span className="text-lg font-black text-amber-950">
                        {formatCurrency(multaCalculada)}
                      </span>
                    </div>
                  </div>

                  {mesesRestantes === 0 && (
                    <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-100 p-2 rounded">
                      <AlertTriangle className="h-4 w-4 flex-shrink-0" />
                      <span>
                        Todas as parcelas da vigência já foram atingidas ou o contrato está no fim.
                        Não há saldo devedor vincendo a calcular.
                      </span>
                    </div>
                  )}
                </div>

                {/* Opções de Cobrança: Parcela Única ou Parcelamento */}
                <div className="space-y-3 pt-1">
                  <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                    <DollarSign className="h-4 w-4 text-emerald-600" />
                    Condição de Cobrança da Multa
                  </Label>

                  <RadioGroup
                    value={formaCobranca}
                    onValueChange={(val: any) => setFormaCobranca(val)}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                  >
                    <div
                      className={`border rounded-lg p-3 cursor-pointer transition-all ${
                        formaCobranca === 'unica'
                          ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-600'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                      onClick={() => setFormaCobranca('unica')}
                    >
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="unica" id="cobranca-unica" />
                        <Label
                          htmlFor="cobranca-unica"
                          className="font-semibold text-xs cursor-pointer"
                        >
                          Cobrança em Parcela Única
                        </Label>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 pl-6">
                        Valor total de {formatCurrency(multaCalculada)} em um único vencimento.
                      </p>
                    </div>

                    <div
                      className={`border rounded-lg p-3 cursor-pointer transition-all ${
                        formaCobranca === 'parcelada'
                          ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-600'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                      onClick={() => setFormaCobranca('parcelada')}
                    >
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="parcelada" id="cobranca-parcelada" />
                        <Label
                          htmlFor="cobranca-parcelada"
                          className="font-semibold text-xs cursor-pointer"
                        >
                          Parcelamento por Conveniência
                        </Label>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 pl-6">
                        Dividir a multa em parcelas mensais sucessivas.
                      </p>
                    </div>
                  </RadioGroup>

                  {formaCobranca === 'parcelada' && (
                    <div className="bg-slate-50 p-3 rounded-lg border space-y-2 mt-2">
                      <div className="flex items-center gap-3">
                        <Label
                          htmlFor="num-parcelas"
                          className="text-xs font-medium text-slate-700"
                        >
                          Número de Parcelas:
                        </Label>
                        <Input
                          id="num-parcelas"
                          type="number"
                          min={2}
                          max={24}
                          value={numeroParcelas}
                          onChange={(e) =>
                            setNumeroParcelas(Math.max(2, Number(e.target.value) || 2))
                          }
                          className="w-24 h-8 text-xs font-bold"
                        />
                        <span className="text-xs text-slate-600">
                          = {numeroParcelas}x de{' '}
                          <strong className="text-blue-700">
                            {formatCurrency(multaCalculada / Math.max(1, numeroParcelas))}
                          </strong>
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* CONTRATO SÓ DE SERVIÇOS: SEM MULTA + AVISO PRÉVIO */
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-blue-200/60 pb-2">
                  <div className="flex items-center gap-2">
                    <FileCheck className="h-5 w-5 text-blue-700" />
                    <span className="text-xs font-bold uppercase tracking-wider text-blue-900">
                      Regra de Rescisão: Apenas Aviso Prévio (Sem Multa)
                    </span>
                  </div>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
                    Isento de Multa
                  </span>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">
                  Contratos de prestação continuada de serviços (
                  {contract?.tipo_contrato === 'Outro' && contract?.tipo_contrato_outro?.trim()
                    ? `Outro: ${contract.tipo_contrato_outro.trim()}`
                    : contract?.tipo_contrato}
                  ) não possuem multa rescisória compensatória. A rescisão exige aviso prévio formal
                  de <strong>{diasAvisoPrevio} dias</strong> (
                  {contract?.tipo_contrato === 'Portaria Remota'
                    ? '60 dias para Portaria Remota'
                    : '30 dias para Manutenção e Monitoramento'}
                  ).
                </p>

                <div className="space-y-2 pt-1">
                  <Label className="text-xs font-semibold text-slate-700 block">
                    Como o cliente deseja proceder com o Aviso Prévio?
                  </Label>

                  <RadioGroup
                    value={tipoEncerramentoServico}
                    onValueChange={(val: any) => setTipoEncerramentoServico(val)}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                  >
                    <div
                      className={`border rounded-lg p-3 cursor-pointer transition-all ${
                        tipoEncerramentoServico === 'imediato'
                          ? 'border-blue-600 bg-white ring-1 ring-blue-600'
                          : 'border-slate-200 bg-white/70 hover:border-slate-300'
                      }`}
                      onClick={() => setTipoEncerramentoServico('imediato')}
                    >
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="imediato" id="serv-imediato" />
                        <Label
                          htmlFor="serv-imediato"
                          className="font-semibold text-xs cursor-pointer text-slate-900"
                        >
                          Encerramento Imediato (Aviso Pago Antecipado)
                        </Label>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 pl-6">
                        O cliente encerra os serviços hoje e quita antecipadamente o valor de{' '}
                        <strong>{formatCurrency(valorAvisoPrevio)}</strong> ({diasAvisoPrevio}{' '}
                        dias).
                      </p>
                    </div>

                    <div
                      className={`border rounded-lg p-3 cursor-pointer transition-all ${
                        tipoEncerramentoServico === 'cumprir'
                          ? 'border-blue-600 bg-white ring-1 ring-blue-600'
                          : 'border-slate-200 bg-white/70 hover:border-slate-300'
                      }`}
                      onClick={() => setTipoEncerramentoServico('cumprir')}
                    >
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="cumprir" id="serv-cumprir" />
                        <Label
                          htmlFor="serv-cumprir"
                          className="font-semibold text-xs cursor-pointer text-slate-900"
                        >
                          Cumprir Aviso Prévio Trabalhado
                        </Label>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 pl-6">
                        Os serviços continuam normalmente até o término dos {diasAvisoPrevio} dias,
                        sendo faturados no ciclo usual.
                      </p>
                    </div>
                  </RadioGroup>
                </div>
              </div>
            )}

            {/* Motivo da Rescisão */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Motivo / Justificativa da Rescisão:
              </Label>
              <Textarea
                placeholder="Ex.: Solicitação do cliente por mudança de sede / encerramento de atividades..."
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                rows={2}
                className="text-xs"
              />
            </div>

            {/* Opção de Gerar Lançamento Financeiro */}
            <div className="flex items-start gap-2 pt-1 bg-slate-50 p-3 rounded-lg border">
              <input
                type="checkbox"
                id="gerar-lanc-financeiro"
                checked={gerarFinanceiro}
                onChange={(e) => setGerarFinanceiro(e.target.checked)}
                className="mt-0.5 rounded text-blue-600 focus:ring-blue-500"
              />
              <Label
                htmlFor="gerar-lanc-financeiro"
                className="text-xs text-slate-700 cursor-pointer font-medium"
              >
                Gerar fatura(s) de cobrança no módulo Financeiro / Contas a Receber
                <span className="block text-[11px] text-slate-500 font-normal">
                  Cria os títulos no financeiro vinculados ao cliente e contrato para cobrança
                  imediata ou controle das parcelas.
                </span>
              </Label>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            Cancelar
          </Button>

          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={handleConfirmTermination}
            disabled={submitting || loading}
            className={`${isEquipamentos ? 'bg-amber-600 hover:bg-amber-700' : 'bg-blue-600 hover:bg-blue-700'} text-white gap-1.5`}
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Processando Rescisão...
              </>
            ) : isEquipamentos ? (
              <>
                <CheckCircle2 className="h-4 w-4" /> Confirmar Rescisão e Multa de{' '}
                {formatCurrency(multaCalculada)}
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" /> Confirmar Rescisão
                {tipoEncerramentoServico === 'imediato' && ` (${formatCurrency(valorAvisoPrevio)})`}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
