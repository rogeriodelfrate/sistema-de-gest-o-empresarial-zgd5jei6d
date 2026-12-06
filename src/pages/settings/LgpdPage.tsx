import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ShieldCheck, UserCheck, Inbox, FileText } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { getActivePrivacyPolicy, listLgpdRequests } from '@/services/lgpdService'
import type { PrivacyPolicyModel, PrivacyAcceptanceModel, LgpdRequestModel } from '@/types/erp'
import pb from '@/lib/pocketbase/client'
import { formatDateTime } from '@/lib/formatters'

/**
 * Tela LGPD & Privacidade — somente leitura.
 * Exibe a política de privacidade vigente da empresa e os aceites já
 * registrados na coleção privacy_acceptances, além de estrutura vazia
 * pronta para solicitações de titulares (sem fluxos de import/export
 * ou anonimização).
 */
export default function LgpdPage() {
  const [politica, setPolitica] = useState<PrivacyPolicyModel | null>(null)
  const [aceites, setAceites] = useState<PrivacyAcceptanceModel[]>([])
  const [solicitacoes, setSolicitacoes] = useState<LgpdRequestModel[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelado = false
    const carregar = async () => {
      // Política vigente (texto oficial registrado em privacy_policies)
      const politicaVigente = await getActivePrivacyPolicy()
      if (cancelado) return
      setPolitica(politicaVigente)

      // Aceites registrados (mais recentes primeiro)
      try {
        const lista = await pb
          .collection('privacy_acceptances')
          .getFullList<PrivacyAcceptanceModel>({ sort: '-created', expand: 'user' })
        if (!cancelado) setAceites(lista)
      } catch {
        if (!cancelado) setAceites([])
      }

      // Solicitações de titulares (coleção lgpd_requests, se existir)
      const reqs = await listLgpdRequests().catch(() => [] as LgpdRequestModel[])
      if (!cancelado) setSolicitacoes(reqs)

      if (!cancelado) setLoading(false)
    }
    carregar()
    return () => {
      cancelado = true
    }
  }, [])

  // Nome legível do usuário de um aceite (expand do relacionamento)
  const nomeUsuario = (a: PrivacyAcceptanceModel): string => {
    const exp = (a as unknown as { expand?: { user?: { name?: string; email?: string } } }).expand
      ?.user
    return exp?.name || exp?.email || a.user || '—'
  }

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-5xl mx-auto">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-teal-50 dark:bg-teal-950/50 flex items-center justify-center shrink-0">
            <ShieldCheck className="h-6 w-6 text-teal-600 dark:text-teal-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">LGPD &amp; Privacidade</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Política de privacidade e registros de aceite de termos.
            </p>
          </div>
        </div>
        <Link
          to="/configuracoes"
          className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar
        </Link>
      </div>

      {/* Política de privacidade */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-teal-600 dark:text-teal-400" />
            Política de Privacidade
            {politica?.versao && (
              <Badge variant="outline" className="font-mono text-[10px]">
                v{politica.versao}
              </Badge>
            )}
          </CardTitle>
          <CardDescription>
            {politica?.data_vigencia
              ? `Vigente desde ${formatDateTime(politica.data_vigencia)}`
              : 'Texto oficial registrado no sistema.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ) : politica?.conteudo ? (
            <div className="space-y-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
              {politica.conteudo}
            </div>
          ) : (
            <div className="space-y-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              <p>
                Este sistema trata dados pessoais em conformidade com a Lei Geral de Proteção de
                Dados Pessoais (Lei nº 13.709/2018 — LGPD). Os dados são coletados apenas para
                finalidades legítimas, específicas e informadas no momento da coleta, como execução
                de contratos, emissão de documentos fiscais, gestão de equipes e atendimento ao
                cliente.
              </p>
              <p>
                O acesso aos dados é restrito aos usuários autorizados do sistema, conforme o perfil
                de permissão de cada um. Medidas técnicas e administrativas são adotadas para
                proteger os dados contra acesso não autorizado, perda ou alteração indevida.
              </p>
              <p>
                O titular dos dados pode solicitar informações sobre o tratamento, bem como correção
                ou eliminação de dados desnecessários ou excessivos, por meio dos canais oficiais da
                empresa (Canal do Titular). Os registros de aceite de termos abaixo comprovam quando
                e qual versão do termo cada usuário aceitou.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Aceites registrados */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-teal-600 dark:text-teal-400" />
            Aceites de privacidade registrados
          </CardTitle>
          <CardDescription>
            Registros da coleção privacy_acceptances — usuário, versão aceita e data.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-3/4" />
            </div>
          ) : aceites.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Nenhum aceite registrado até o momento.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Usuário</TableHead>
                    <TableHead>Versão aceita</TableHead>
                    <TableHead>Data do aceite</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {aceites.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="font-medium">{nomeUsuario(a)}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {a.versao_termo || '—'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {a.data_aceite
                          ? formatDateTime(a.data_aceite)
                          : a.created
                            ? formatDateTime(a.created)
                            : '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Solicitações de titulares — estrutura vazia pronta (leitura apenas) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Inbox className="h-5 w-5 text-slate-400" />
            Solicitações de titulares
          </CardTitle>
          <CardDescription>Pedidos de titulares de dados recebidos pela empresa.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-8 w-full" />
          ) : solicitacoes.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Nenhuma solicitação registrada.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Protocolo</TableHead>
                    <TableHead>Titular</TableHead>
                    <TableHead>Categoria</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Data</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {solicitacoes.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="font-mono text-xs">{s.protocolo}</TableCell>
                      <TableCell>{s.nome_titular || '—'}</TableCell>
                      <TableCell>{s.categoria_pedido}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{s.status}</Badge>
                      </TableCell>
                      <TableCell>{s.created ? formatDateTime(s.created) : '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
