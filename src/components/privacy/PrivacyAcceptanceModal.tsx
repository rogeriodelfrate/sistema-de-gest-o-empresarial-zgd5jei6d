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
import { ShieldCheck, LogOut, CheckCircle2, AlertTriangle } from 'lucide-react'
import { PrivacyPolicyModel } from '@/types/erp'
import { recordPolicyAcceptance, markPendingAcceptance } from '@/services/lgpdService'
import { useToast } from '@/hooks/use-toast'

interface PrivacyAcceptanceModalProps {
  open: boolean
  policy: PrivacyPolicyModel
  userId: string
  onAccepted: () => void
  onLogout: () => void
}

export const PrivacyAcceptanceModal: React.FC<PrivacyAcceptanceModalProps> = ({
  open,
  policy,
  userId,
  onAccepted,
  onLogout,
}) => {
  const [accepted, setAccepted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const { toast } = useToast()

  const handleConfirm = async () => {
    if (!accepted || submitting) return

    setSubmitting(true)
    try {
      await recordPolicyAcceptance(userId, policy.versao)
      toast({
        title: 'Termo Aceito com Sucesso',
        description: `Política de Privacidade v${policy.versao} registrada em seu nome.`,
      })
    } catch (err: unknown) {
      // REGRA PERMANENTE: a gravação do aceite NUNCA bloqueia o acesso.
      // Marca aceite pendente localmente e segue — retry em segundo plano
      // acontece no próximo login/refresh (retryPendingAcceptance).
      console.error('Erro ao registrar aceite do termo (seguindo com aceite pendente):', err)
      markPendingAcceptance(policy.versao)
      toast({
        title: 'Aceite registrado localmente',
        description:
          'Você já pode usar o sistema. O registro no servidor será concluído automaticamente.',
      })
    } finally {
      setSubmitting(false)
      onAccepted()
    }
  }

  return (
    <Dialog open={open} onOpenChange={() => {}}>
      <DialogContent
        className="max-w-3xl w-[95vw] h-[90vh] max-h-[850px] flex flex-col p-0 gap-0 overflow-hidden sm:rounded-xl [&>button]:hidden"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        {/* Cabeçalho */}
        <DialogHeader className="p-5 sm:p-6 pb-4 border-b bg-slate-50/80">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-blue-100 text-blue-700">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <DialogTitle className="text-xl font-bold text-slate-900 leading-tight">
                {policy.titulo || 'Política de Privacidade e Proteção de Dados'}
              </DialogTitle>
              <DialogDescription className="text-xs sm:text-sm text-slate-600 mt-1">
                Versão {policy.versao} • Vigência: {policy.data_vigencia || 'Atual'} • Em
                conformidade com a LGPD (Lei nº 13.709/2018)
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Alerta de leitura obrigatória */}
        <div className="bg-amber-50 border-b border-amber-200 px-6 py-2.5 flex items-center gap-2 text-xs text-amber-900 font-medium">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Para utilizar a plataforma RD Engenharia e Segurança, é necessário ler e aceitar os
            termos abaixo. O uso do sistema fica condicionado ao seu consentimento.
          </span>
        </div>

        {/* Corpo do termo (rolável) */}
        <ScrollArea className="flex-1 p-6 text-sm text-slate-700 leading-relaxed bg-white">
          <div className="max-w-none prose prose-sm prose-slate whitespace-pre-wrap font-sans">
            {policy.conteudo}
          </div>
        </ScrollArea>

        {/* Rodapé com checkbox e botões */}
        <DialogFooter className="p-5 sm:p-6 pt-4 border-t bg-slate-50 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3">
            <Checkbox
              id="privacy-terms-checkbox"
              checked={accepted}
              onCheckedChange={(c) => setAccepted(Boolean(c))}
              className="mt-0.5 sm:mt-0 data-[state=checked]:bg-blue-600 data-[state=checked]:border-blue-600"
            />
            <label
              htmlFor="privacy-terms-checkbox"
              className="text-xs sm:text-sm font-medium text-slate-800 cursor-pointer select-none leading-snug"
            >
              Li, compreendi e concordo integralmente com a{' '}
              <span className="font-semibold text-blue-700">Política de Privacidade</span> (v
              {policy.versao}), inclusive com o registro de geolocalização para comprovação de
              atendimento.
            </label>
          </div>

          <div className="flex items-center gap-2.5 justify-end shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onLogout}
              className="text-slate-600 hover:text-red-700 hover:bg-red-50 text-xs sm:text-sm"
            >
              <LogOut className="w-4 h-4 mr-1.5" />
              Recusar e Sair
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!accepted || submitting}
              onClick={handleConfirm}
              aria-busy={submitting}
              className="bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs sm:text-sm min-w-[140px]"
            >
              <CheckCircle2 className="w-4 h-4 mr-1.5" />
              {submitting ? 'Registrando...' : 'Aceitar e Continuar'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
