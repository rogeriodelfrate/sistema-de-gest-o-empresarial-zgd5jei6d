import React from 'react'
import { Button, type ButtonProps } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Check, Loader2, RotateCcw } from 'lucide-react'
import { cn } from '@/lib/utils'

export type BotaoAcaoEstado = 'disponivel' | 'executada' | 'reversivel'

export interface BotaoAcaoProps extends Omit<ButtonProps, 'onClick'> {
  /**
   * Estado atual da ação, derivado SEMPRE do registro persistido:
   * - 'disponivel': ação pronta para ser executada pelo usuário
   * - 'executada': ação concluída com sucesso; botão fica desabilitado com selo visual (ex.: "Pago ✓")
   * - 'reversivel': ação concluída, mas com opção de desfazer/estornar/cancelar, reabilitando a ação original
   */
  estado?: BotaoAcaoEstado

  /**
   * Se true, é uma ação que não muta estado persistido (ex.: Atualizar varredura, Reenviar PDF, buscar)
   * mantendo-se repetível mas exibindo feedback visual quando aplicável.
   */
  repetivel?: boolean

  /**
   * Rótulo e ícone para o estado 'disponivel'
   */
  label: React.ReactNode
  icon?: React.ReactNode

  /**
   * Rótulo e ícone quando 'executada' (desabilitado)
   * Padrão: label original + " ✓"
   */
  labelExecutada?: React.ReactNode
  iconExecutada?: React.ReactNode

  /**
   * Rótulo e ícone quando 'reversivel' (vira a ação oposta: "Estornar", "Cancelar")
   */
  labelReversivel?: React.ReactNode
  iconReversivel?: React.ReactNode

  /**
   * Se true, no estado 'executada' exibe um Badge selo visual ao invés de um Button desabilitado
   */
  exibirBadgeQuandoExecutada?: boolean
  badgeVariant?: 'default' | 'secondary' | 'destructive' | 'outline'
  badgeClassName?: string

  /**
   * Indicador de loading durante chamada assíncrona
   */
  loading?: boolean
  loadingLabel?: React.ReactNode

  /**
   * Callback quando clicado no estado disponível (ou quando repetível)
   */
  onExecutar?: (e: React.MouseEvent<HTMLButtonElement>) => void | Promise<void>

  /**
   * Callback quando clicado no estado reversível
   */
  onReverter?: (e: React.MouseEvent<HTMLButtonElement>) => void | Promise<void>

  /**
   * Tooltips para os estados
   */
  titleDisponivel?: string
  titleExecutada?: string
  titleReversivel?: string
}

/**
 * Componente universal de botão de ação (Regra global do ERP):
 * "Toda ação realizada com sucesso desabilita seu botão ou vira botão de reversão/cancelamento.
 * Nada é repetível se alterar estado, evitando duplicações."
 */
export const BotaoAcao: React.FC<BotaoAcaoProps> = ({
  estado = 'disponivel',
  repetivel = false,
  label,
  icon,
  labelExecutada,
  iconExecutada,
  labelReversivel,
  iconReversivel,
  exibirBadgeQuandoExecutada = false,
  badgeVariant = 'secondary',
  badgeClassName,
  loading = false,
  loadingLabel,
  onExecutar,
  onReverter,
  titleDisponivel,
  titleExecutada,
  titleReversivel,
  disabled,
  className,
  variant = 'outline',
  size = 'sm',
  ...rest
}) => {
  // Estado efetivo: se for declarada repetível, comporta-se sempre como disponível
  const modoEfetivo: BotaoAcaoEstado = repetivel ? 'disponivel' : estado

  // 1. ESTADO REVERSÍVEL: vira botão da ação oposta (ex.: "Estornar pagamento", "Cancelar baixa")
  if (modoEfetivo === 'reversivel') {
    const revLabel = labelReversivel || 'Reverter'
    const revIcon = iconReversivel || <RotateCcw className="h-3 w-3 mr-1 text-amber-700" />
    return (
      <Button
        type="button"
        size={size}
        variant={variant}
        disabled={disabled || loading}
        onClick={(e) => {
          if (onReverter) onReverter(e)
        }}
        title={titleReversivel || 'Clique para desfazer ou reverter esta ação'}
        className={cn(
          'transition-all border-amber-300 text-amber-900 bg-amber-50/70 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-300',
          className,
        )}
        {...rest}
      >
        {loading ? (
          <>
            <Loader2 className="h-3 w-3 animate-spin mr-1 text-amber-700" />
            {loadingLabel || 'Revertendo...'}
          </>
        ) : (
          <>
            {revIcon}
            {revLabel}
          </>
        )}
      </Button>
    )
  }

  // 2. ESTADO EXECUTADA: ação concluída, indisponível para nova execução
  if (modoEfetivo === 'executada') {
    const defaultLabelExec = labelExecutada || (
      <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
        {label} <Check className="h-3 w-3 text-emerald-600 inline" />
      </span>
    )
    const execIcon = iconExecutada || <Check className="h-3 w-3 mr-1 text-emerald-600" />

    if (exibirBadgeQuandoExecutada) {
      return (
        <Badge
          variant={badgeVariant}
          title={titleExecutada || 'Ação já executada com sucesso'}
          className={cn(
            'bg-emerald-100 text-emerald-800 border-emerald-300 font-medium inline-flex items-center gap-1 select-none',
            badgeClassName,
          )}
        >
          {iconExecutada || <Check className="h-2.5 w-2.5 text-emerald-700" />}
          <span>{labelExecutada || label}</span>
        </Badge>
      )
    }

    return (
      <Button
        type="button"
        size={size}
        variant={variant}
        disabled
        title={titleExecutada || 'Ação já concluída — indisponível para nova execução'}
        className={cn(
          'cursor-not-allowed opacity-90 border-emerald-200 bg-emerald-50/70 text-emerald-800 font-medium shadow-none select-none',
          className,
        )}
        {...rest}
      >
        {execIcon}
        {defaultLabelExec}
      </Button>
    )
  }

  // 3. ESTADO DISPONÍVEL (ou repetível): pronto para execução
  return (
    <Button
      type="button"
      size={size}
      variant={variant}
      disabled={disabled || loading}
      onClick={(e) => {
        if (onExecutar) onExecutar(e)
      }}
      title={titleDisponivel}
      className={cn('transition-all', className)}
      {...rest}
    >
      {loading ? (
        <>
          <Loader2 className="h-3 w-3 animate-spin mr-1" />
          {loadingLabel || 'Executando...'}
        </>
      ) : (
        <>
          {icon && <span className="mr-1 inline-flex items-center">{icon}</span>}
          {label}
        </>
      )}
    </Button>
  )
}

export default BotaoAcao
