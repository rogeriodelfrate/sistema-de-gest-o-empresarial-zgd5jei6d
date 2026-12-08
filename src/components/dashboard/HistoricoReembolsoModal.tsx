import React, { useEffect, useState } from 'react'
import { ImageIcon, Loader2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { formatCurrency, formatDate, formatDateTime } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import {
  REEMBOLSO_STATUS_LABELS,
  classesBadgeReembolso,
  comprovanteFotoUrl,
  type ExpenseEntry,
} from '@/services/despesasCampoService'

// ————————————————————————————————————————————————————————————————
// Rodada 2 do ciclo de reembolso — histórico completo da despesa no
// dashboard administrativo. Leitura pura: NÃO há botões de decisão aqui
// (rodada 3). Foto do comprovante apenas EXIBIDA (já comprimida no
// frontend na hora do lançamento via src/lib/imagem.ts — não re-comprimir).
// ————————————————————————————————————————————————————————————————

interface LinhaProps {
  rotulo: string
  children: React.ReactNode
}

/** Linha rótulo/valor do histórico. */
const Linha: React.FC<LinhaProps> = ({ rotulo, children }) => (
  <div className="flex items-start justify-between gap-3 py-1.5">
    <span className="text-[11px] font-semibold text-slate-500 shrink-0 pt-0.5">{rotulo}</span>
    <span className="text-[12px] text-slate-900 text-right min-w-0 break-words">{children}</span>
  </div>
)

/** Nome de usuário pelo id (coleção users — mesmo padrão do card). */
function useNomeUsuario(id: string | null | undefined): string {
  const [nome, setNome] = useState('')

  useEffect(() => {
    if (!id) {
      setNome('')
      return
    }
    let vivo = true
    void (async () => {
      try {
        const u = (await pb.collection('users').getOne(id)) as Record<string, unknown>
        if (!vivo) return
        setNome(
          (typeof u['name'] === 'string' && u['name']) ||
            (typeof u['email'] === 'string' ? u['email'] : ''),
        )
      } catch {
        if (vivo) setNome('')
      }
    })()
    return () => {
      vivo = false
    }
  }, [id])

  return nome
}

/** Foto com estado de carregamento próprio; clique abre a ampliada. */
const FotoComprovante: React.FC<{ despesa: ExpenseEntry }> = ({ despesa }) => {
  const [carregando, setCarregando] = useState(true)
  const [ampliada, setAmpliada] = useState(false)

  return (
    <>
      <button
        type="button"
        className="relative block w-full rounded-lg border border-slate-200 overflow-hidden bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-safe:transition-opacity hover:opacity-90"
        aria-label="Ampliar foto do comprovante"
        aria-haspopup="dialog"
        onClick={() => setAmpliada(true)}
      >
        <img
          src={comprovanteFotoUrl(despesa, { thumb: '600x0' })}
          alt={`Comprovante da despesa de ${despesa.categoria}`}
          width={600}
          height={400}
          className="w-full h-auto object-contain"
          onLoad={() => setCarregando(false)}
        />
        {carregando && (
          <span className="absolute inset-0 flex items-center justify-center bg-white/70">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" aria-hidden="true" />
          </span>
        )}
      </button>
      <p className="text-[10px] text-slate-400 text-center mt-1">Clique na foto para ampliar</p>

      {/* Visualização em tamanho maior */}
      <Dialog open={ampliada} onOpenChange={setAmpliada}>
        <DialogContent className="max-w-3xl p-2">
          <DialogHeader className="sr-only">
            <DialogTitle>Foto do comprovante — ampliada</DialogTitle>
            <DialogDescription>
              Comprovante da despesa de {despesa.categoria}, lançada em{' '}
              {formatDate(despesa.data_despesa)}.
            </DialogDescription>
          </DialogHeader>
          <img
            src={comprovanteFotoUrl(despesa)}
            alt={`Comprovante da despesa de ${despesa.categoria} em tamanho maior`}
            className="max-h-[75dvh] w-auto max-w-full mx-auto rounded object-contain"
          />
        </DialogContent>
      </Dialog>
    </>
  )
}

interface HistoricoReembolsoModalProps {
  despesa: ExpenseEntry | null
  /** Nomes já resolvidos pelo card (evita re-buscar). */
  nomesUsuarios: Record<string, string>
  onClose: () => void
}

/** Modal: histórico completo da operação da despesa (dashboard admin). */
export const HistoricoReembolsoModal: React.FC<HistoricoReembolsoModalProps> = ({
  despesa,
  nomesUsuarios,
  onClose,
}) => {
  const { isAdmin, isGestor } = useAuth()
  const aberto = Boolean(despesa && (isAdmin || isGestor))

  // Nome do decisor do administrativo (ainda fora do mapa do card)
  const nomeDecisao = useNomeUsuario(despesa?.reembolso_decisao_por ?? null)
  const nomeAprovador = (despesa?.aprovada_por && nomesUsuarios[despesa.aprovada_por]) || ''
  const nomeColaborador =
    (despesa && (despesa.usuario_nome || nomesUsuarios[despesa.usuario])) || ''

  if (!despesa) return null

  return (
    <Dialog open={aberto} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-900">
            Histórico da despesa
          </DialogTitle>
          <DialogDescription className="text-xs">
            {despesa.categoria} · lançada em {formatDate(despesa.data_despesa)} — ciclo do reembolso
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {/* Status atual do ciclo (labels/cores oficiais do service) */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500">Status do reembolso</span>
            {despesa.reembolso_status ? (
              <Badge className={classesBadgeReembolso(despesa.reembolso_status)}>
                {REEMBOLSO_STATUS_LABELS[despesa.reembolso_status]}
              </Badge>
            ) : (
              <span className="text-[12px] text-slate-500">—</span>
            )}
          </div>

          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-1">
            <Linha rotulo="Quem realizou">
              <strong className="font-semibold">{nomeColaborador || '—'}</strong>
            </Linha>
            <Linha rotulo="Valor da despesa">
              <strong className="font-mono font-semibold">{formatCurrency(despesa.valor)}</strong>
            </Linha>
            <Linha rotulo="Aprovada por">
              {nomeAprovador || '—'}
              {despesa.aprovada_em ? (
                <span className="block text-[10.5px] text-slate-500">
                  {formatDateTime(despesa.aprovada_em)}
                </span>
              ) : null}
            </Linha>
            {despesa.reembolso_justificativa ? (
              <Linha rotulo="Justificativa do reembolso">
                <span className="block text-left italic text-slate-700">
                  “{despesa.reembolso_justificativa}”
                </span>
              </Linha>
            ) : null}
            {despesa.reembolso_valor !== null ? (
              <Linha rotulo="Valor do reembolso">
                <strong className="font-mono font-semibold text-emerald-800">
                  {formatCurrency(despesa.reembolso_valor)}
                </strong>
                {despesa.reembolso_valor !== despesa.valor && despesa.reembolso_motivo_parcial ? (
                  <span className="block text-[10.5px] text-slate-500">
                    Parcial: {despesa.reembolso_motivo_parcial}
                  </span>
                ) : null}
              </Linha>
            ) : null}
            {despesa.reembolso_decisao_por ? (
              <Linha rotulo="Decisão do administrativo">
                {nomeDecisao || '—'}
                {despesa.reembolso_decisao_em ? (
                  <span className="block text-[10.5px] text-slate-500">
                    {formatDateTime(despesa.reembolso_decisao_em)}
                  </span>
                ) : null}
              </Linha>
            ) : null}
            {despesa.reembolso_parecer ? (
              <Linha rotulo="Parecer">
                <span className="block text-left italic text-slate-700">
                  “{despesa.reembolso_parecer}”
                </span>
              </Linha>
            ) : null}
          </div>

          {/* Foto do comprovante — apenas exibida (sem re-compressão) */}
          <div>
            <p className="text-[11px] font-semibold text-slate-500 mb-1.5">
              Comprovante (nota/cupom)
            </p>
            {despesa.comprovante_foto ? (
              <FotoComprovante despesa={despesa} />
            ) : (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-4 text-center">
                <ImageIcon className="h-5 w-5 mx-auto text-slate-400" aria-hidden="true" />
                <p className="text-[11px] text-slate-500 mt-1.5 font-semibold">
                  Não há comprovante anexo a esta despesa
                </p>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default HistoricoReembolsoModal
