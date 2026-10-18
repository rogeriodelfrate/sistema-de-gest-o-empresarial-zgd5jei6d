import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import {
  TrendingUp,
  Percent,
  CheckCircle2,
  AlertTriangle,
  UserCheck,
  Shield,
  HelpCircle,
} from 'lucide-react'
import { CommissionPolicyModel } from '@/types/erp'
import {
  recordCommissionPolicyAcceptance,
  resolveUserCommissionProfile,
  DEFAULT_COMMISSION_RULES,
  UserCommissionProfile,
} from '@/services/commissionPolicyService'
import { useToast } from '@/hooks/use-toast'

interface CommissionAcceptanceModalProps {
  open: boolean
  policy: CommissionPolicyModel
  userId: string
  userRoleContext: {
    isAdmin?: boolean
    isGestor?: boolean
    role?: string
    roles?: string[]
    nivelAcesso?: string | null
    cargo?: string
  }
  onAccepted: () => void
}

export const CommissionAcceptanceModal: React.FC<CommissionAcceptanceModalProps> = ({
  open,
  policy,
  userId,
  userRoleContext,
  onAccepted,
}) => {
  const [accepted, setAccepted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const { toast } = useToast()

  const profile: UserCommissionProfile = resolveUserCommissionProfile(userRoleContext)
  const rules = policy.regras_json || DEFAULT_COMMISSION_RULES

  const handleConfirm = async () => {
    if (!accepted || submitting) return

    setSubmitting(true)
    try {
      await recordCommissionPolicyAcceptance(userId, policy.versao)
      toast({
        title: 'Política de Comissão Aceita',
        description: `Termo da Política v${policy.versao} registrado com sucesso em seu nome.`,
      })
      onAccepted()
    } catch (err: unknown) {
      console.error('Erro ao registrar aceite da política de comissão:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao registrar aceite',
        description: 'Não foi possível registrar o aceite. Verifique a conexão e tente novamente.',
      })
    } finally {
      setSubmitting(false)
    }
  }

  const profileLabels: Record<UserCommissionProfile, { label: string; badge: string }> = {
    consultor: { label: 'Consultor Comercial', badge: 'bg-emerald-100 text-emerald-800' },
    executivo: { label: 'Executivo de Vendas', badge: 'bg-blue-100 text-blue-800' },
    gerente: { label: 'Gerente Comercial / Gestão', badge: 'bg-purple-100 text-purple-800' },
    admin: { label: 'Administrador / Gestor Geral', badge: 'bg-slate-800 text-white' },
  }

  return (
    <Dialog open={open} onOpenChange={() => {}}>
      <DialogContent
        className="max-w-2xl w-[95vw] max-h-[92vh] flex flex-col p-0 gap-0 overflow-hidden rounded-2xl sm:rounded-2xl border-slate-300 shadow-2xl [&>button]:hidden"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        {/* Cabeçalho */}
        <DialogHeader className="p-4 sm:p-5 pb-3 border-b bg-gradient-to-r from-emerald-50 via-teal-50 to-white">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-600 text-white shadow-xs">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                  Política de Comissões Comerciais
                </DialogTitle>
                <Badge
                  variant="outline"
                  className="text-[10px] font-mono border-emerald-300 text-emerald-800 bg-emerald-100/60"
                >
                  v{policy.versao}
                </Badge>
              </div>
              <DialogDescription className="text-[11px] sm:text-xs text-slate-600 mt-0.5">
                Vigência oficial: {policy.data_vigencia || 'Imediata'} • Leitura e concordância
                obrigatórias
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Identificação do perfil do usuário */}
        <div className="bg-slate-50 border-b border-slate-200 px-4 sm:px-6 py-2.5 flex items-center justify-between text-xs text-slate-700">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Seu perfil identificado:{' '}
              <strong className="text-slate-900">{profileLabels[profile].label}</strong>
            </span>
          </div>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${profileLabels[profile].badge}`}
          >
            Perfil Ativo
          </span>
        </div>

        {/* Conteúdo com regras aplicáveis (ScrollArea) */}
        <ScrollArea className="flex-1 p-4 sm:p-6 text-xs sm:text-sm text-slate-700 leading-relaxed bg-white">
          <div className="space-y-4">
            {policy.descricao && (
              <p className="text-xs text-slate-600 italic bg-emerald-50/50 p-3 rounded-lg border border-emerald-100">
                &ldquo;{policy.descricao}&rdquo;
              </p>
            )}

            {/* SEÇÃO 1: REGRAS ESPECÍFICAS DO PERFIL */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                <Percent className="w-4 h-4 text-emerald-600" />
                Resumo das Suas Regras de Comissão
              </h4>

              {(profile === 'consultor' || profile === 'admin') && (
                <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 text-xs sm:text-sm">
                      Regras de Consultor Comercial
                    </span>
                    <Badge className="bg-emerald-600 text-white text-[10px]">Consultor</Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-white p-2.5 rounded-lg border border-emerald-100">
                      <span className="text-[10px] text-slate-500 block uppercase font-medium">
                        Novos Clientes
                      </span>
                      <strong className="text-emerald-700 text-base">
                        {rules.consultor.novo_cliente}%
                      </strong>
                      <span className="text-[10px] text-slate-500 block mt-0.5">
                        sobre vendas fechadas
                      </span>
                    </div>
                    <div className="bg-white p-2.5 rounded-lg border border-emerald-100">
                      <span className="text-[10px] text-slate-500 block uppercase font-medium">
                        Carteira / Base
                      </span>
                      <strong className="text-emerald-700 text-base">
                        {rules.consultor.base}%
                      </strong>
                      <span className="text-[10px] text-slate-500 block mt-0.5">
                        clientes já ativos
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {(profile === 'executivo' || profile === 'admin') && (
                <div className="p-3.5 rounded-xl border border-blue-200 bg-blue-50/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 text-xs sm:text-sm">
                      Regras de Executivo de Vendas
                    </span>
                    <Badge className="bg-blue-600 text-white text-[10px]">Executivo</Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-white p-2.5 rounded-lg border border-blue-100">
                      <span className="text-[10px] text-slate-500 block uppercase font-medium">
                        Novos Clientes
                      </span>
                      <strong className="text-blue-700 text-base">
                        {rules.executivo.novo_cliente}%
                      </strong>
                      <span className="text-[10px] text-slate-500 block mt-0.5">
                        sobre novos contratos
                      </span>
                    </div>
                    <div className="bg-white p-2.5 rounded-lg border border-blue-100">
                      <span className="text-[10px] text-slate-500 block uppercase font-medium">
                        Carteira / Base
                      </span>
                      <strong className="text-blue-700 text-base">{rules.executivo.base}%</strong>
                      <span className="text-[10px] text-slate-500 block mt-0.5">
                        renovações e ampliações
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {(profile === 'gerente' || profile === 'admin') && (
                <div className="p-3.5 rounded-xl border border-purple-200 bg-purple-50/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 text-xs sm:text-sm">
                      Regras de Gerência Comercial
                    </span>
                    <Badge className="bg-purple-600 text-white text-[10px]">Gerente</Badge>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="bg-white p-2.5 rounded-lg border border-purple-100">
                      <span className="text-[10px] text-slate-500 block uppercase font-medium">
                        Vendas Diretas Novos
                      </span>
                      <strong className="text-purple-700 text-sm">
                        {rules.gerente.novo_cliente}%
                      </strong>
                    </div>
                    <div className="bg-white p-2.5 rounded-lg border border-purple-100">
                      <span className="text-[10px] text-slate-500 block uppercase font-medium">
                        Vendas Diretas Base
                      </span>
                      <strong className="text-purple-700 text-sm">{rules.gerente.base}%</strong>
                    </div>
                    <div className="bg-white p-2.5 rounded-lg border border-purple-100">
                      <span className="text-[10px] text-slate-500 block uppercase font-medium">
                        Override da Equipe
                      </span>
                      <strong className="text-purple-700 text-sm">
                        +{rules.gerente.override_equipe}%
                      </strong>
                      <span className="text-[10px] text-slate-500 block mt-0.5">
                        todas as vendas
                      </span>
                    </div>
                    <div className="bg-white p-2.5 rounded-lg border border-purple-100">
                      <span className="text-[10px] text-slate-500 block uppercase font-medium">
                        Recorrente Equipe
                      </span>
                      <strong className="text-purple-700 text-sm">
                        +{rules.gerente.recorrente_override_equipe}%
                      </strong>
                      <span className="text-[10px] text-slate-500 block mt-0.5">
                        1ª mensalidade
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* SEÇÃO 2: PENALIDADE POR DESCONTO */}
            <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 uppercase tracking-wider">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                Penalidade por Desconto Concedido na Proposta
              </div>
              <p className="text-xs text-amber-900 leading-snug">
                Descontos comerciais reduzem proporcionalmente o percentual de comissão apurado:
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                <div className="bg-white/90 p-2 rounded-lg border border-amber-200">
                  <span className="text-[10px] text-slate-600 block">
                    A cada 1% de desconto em Novos Clientes:
                  </span>
                  <strong className="text-red-600 text-xs">
                    −{rules.desconto_penalidade.por_um_porcento_novo}% na comissão
                  </strong>
                </div>
                <div className="bg-white/90 p-2 rounded-lg border border-amber-200">
                  <span className="text-[10px] text-slate-600 block">
                    A cada 1% de desconto em Clientes de Base:
                  </span>
                  <strong className="text-red-600 text-xs">
                    −{rules.desconto_penalidade.por_um_porcento_base}% na comissão
                  </strong>
                </div>
              </div>
            </div>

            {/* SEÇÃO 3: REGRAS DE PAGAMENTO */}
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5 text-xs text-slate-700">
              <div className="flex items-center gap-1.5 font-bold text-slate-900 uppercase tracking-wider text-[11px]">
                <Shield className="w-4 h-4 text-slate-600 shrink-0" />
                Condições de Pagamento e Liberação
              </div>
              <ul className="list-disc list-inside space-y-1 text-slate-600">
                <li>O pagamento das comissões segue as condições da proposta aceita.</li>
                <li>
                  Limite máximo de parcelamento da comissão:{' '}
                  <strong>{rules.max_parcelas} parcelas</strong>.
                </li>
                <li>
                  Comissões são liberadas mediante liquidação financeira das faturas pelo cliente.
                </li>
              </ul>
            </div>
          </div>
        </ScrollArea>

        {/* Rodapé com checkbox e botão */}
        <DialogFooter className="p-4 sm:p-5 pt-3 border-t bg-slate-50 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5">
            <Checkbox
              id="commission-policy-checkbox"
              checked={accepted}
              onCheckedChange={(c) => setAccepted(Boolean(c))}
              className="mt-0.5 sm:mt-0 data-[state=checked]:bg-emerald-600 data-[state=checked]:border-emerald-600"
            />
            <label
              htmlFor="commission-policy-checkbox"
              className="text-xs font-medium text-slate-800 cursor-pointer select-none leading-snug"
            >
              Li e concordo integralmente com os termos e regras da{' '}
              <span className="font-semibold text-emerald-700">
                Política de Comissões v{policy.versao}
              </span>
              .
            </label>
          </div>

          <Button
            type="button"
            size="sm"
            disabled={!accepted || submitting}
            onClick={handleConfirm}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs sm:text-sm min-w-[150px] shadow-sm"
          >
            <CheckCircle2 className="w-4 h-4 mr-1.5" />
            {submitting ? 'Gravando aceite...' : 'Li e concordo'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
