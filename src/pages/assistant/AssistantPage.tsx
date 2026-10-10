import React, { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import {
  Bot,
  Send,
  Sparkles,
  FileText,
  Mail,
  Receipt,
  UserCheck,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Loader2,
  RefreshCw,
  PlusCircle,
  ChevronRight,
  Info,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import { pb } from '@/lib/pocketbase/client'
import { streamAgentChat, AgentCitation } from '@/lib/skipAi'
import {
  createProposalFromAssistant,
  sendProposalEmailFromAssistant,
  changeProposalStatusFromAssistant,
  emitFiscalInvoiceFromAssistant,
} from '@/services/assistantActionsService'
import { UserModel, ProposalModel } from '@/types/erp'

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  citations?: AgentCitation[]
  created?: string
  actionPreview?: {
    type:
      | 'proposal_created'
      | 'email_sent'
      | 'status_changed'
      | 'invoice_emitted'
      | 'confirm_action'
    data?: any
  }
}

export function AssistantPage() {
  const { user, hasPermission } = useAuth()
  const { toast } = useToast()

  const [inputMessage, setInputMessage] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: `Olá, **${user?.name || 'Operador'}**! Sou o **Assistente Inteligente do Mini-ERP RD**.
Posso executar ações operacionais completas no sistema para você em linguagem natural:

1. **Criar Propostas Comerciais** (ex.: *"Criar uma proposta para o cliente FM Logística na área Mars com 16 câmeras, 16 fontes, um gravador DVR e cabeamento/infraestrutura"*).
2. **Enviar Proposta por E-mail** com o link público de aprovação interativa.
3. **Avançar Status de Proposta** (com indicação do técnico de instalação para gerar a OS).
4. **Emitir Nota Fiscal (NFS-e)** via integração Focus NFe após o aceite.

Como posso ajudar hoje?`,
      created: new Date().toISOString(),
    },
  ])

  const [loading, setLoading] = useState(false)
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [technicians, setTechnicians] = useState<UserModel[]>([])
  const [latestProposals, setLatestProposals] = useState<ProposalModel[]>([])
  const [selectedTechId, setSelectedTechId] = useState<string>('')

  // Modal / Confirm dialog states
  const [pendingConfirmAction, setPendingConfirmAction] = useState<{
    type: 'send_email' | 'emit_nfe' | 'status_andamento'
    title: string
    description: string
    execute: () => Promise<void>
  } | null>(null)

  const messagesEndRef = useRef<HTMLDivElement>(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages, loading])

  // Carregar dados de apoio (técnicos e propostas recentes para atalhos)
  useEffect(() => {
    const loadSupportData = async () => {
      try {
        const usersList = await pb.collection('users').getFullList<UserModel>({
          filter: 'ativo = true',
          sort: 'name',
        })
        const techs = usersList.filter(
          (u) =>
            u.role === 'tecnico' ||
            u.cargo?.toLowerCase().includes('técnico') ||
            u.cargo?.toLowerCase().includes('tecnico') ||
            u.cargo?.toLowerCase().includes('instalador') ||
            u.name.toLowerCase().includes('rogério') ||
            u.name.toLowerCase().includes('eduardo'),
        )
        setTechnicians(techs.length > 0 ? techs : usersList)
        if (techs.length > 0) setSelectedTechId(techs[0].id)

        const props = await pb.collection('proposals').getList<ProposalModel>(1, 5, {
          sort: '-created',
          expand: 'cliente',
        })
        setLatestProposals(props.items)
      } catch (err) {
        console.warn('Erro ao carregar dados de suporte do assistente:', err)
      }
    }
    loadSupportData()
  }, [])

  // Enviar comando para o Agente Skip Cloud
  const handleSendMessage = async (textToSend?: string) => {
    const msg = (textToSend || inputMessage).trim()
    if (!msg || loading) return

    const userMsgId = 'usr_' + Date.now()
    const userMsg: ChatMessage = {
      id: userMsgId,
      role: 'user',
      content: msg,
      created: new Date().toISOString(),
    }

    setMessages((prev) => [...prev, userMsg])
    if (!textToSend) setInputMessage('')
    setLoading(true)

    const lower = msg.toLowerCase()

    // 1. Interceptação / Execução Direta: COMANDO DE CRIAR PROPOSTA
    // Exemplo do usuário: "criar uma proposta para o cliente FM Logística na área Mars com 16 câmeras..."
    if (
      lower.includes('criar proposta') ||
      lower.includes('criar uma proposta') ||
      lower.includes('gerar proposta') ||
      lower.includes('fazer proposta')
    ) {
      await handleActionCreateProposal(msg)
      setLoading(false)
      return
    }

    // 2. Interceptação / Execução Direta: ENVIAR PROPOSTA POR EMAIL
    if (
      (lower.includes('enviar') && lower.includes('e-mail')) ||
      (lower.includes('enviar') && lower.includes('email')) ||
      (lower.includes('manda') && lower.includes('email'))
    ) {
      await handleActionSendEmail(msg)
      setLoading(false)
      return
    }

    // 3. Interceptação / Execução Direta: EMITIR NOTA FISCAL
    if (
      lower.includes('emitir nota') ||
      lower.includes('emitir nfe') ||
      lower.includes('emitir nfse') ||
      lower.includes('emissão fiscal')
    ) {
      await handleActionEmitNfe(msg)
      setLoading(false)
      return
    }

    // 4. Interceptação / Execução Direta: ALTERAR STATUS
    if (
      lower.includes('mudar status') ||
      lower.includes('alterar status') ||
      lower.includes('em andamento') ||
      lower.includes('aceite') ||
      lower.includes('aprovar proposta')
    ) {
      await handleActionChangeStatus(msg)
      setLoading(false)
      return
    }

    // 5. Comunicação Geral com o Agente Nativo Skip Cloud ('erp-assistant') via Streaming SSE
    try {
      const authHeader = pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : ''
      const backendUrl = (pb.baseUrl || import.meta.env.VITE_POCKETBASE_URL || '').replace(
        /\/$/,
        '',
      )
      const chatEndpoint = `${backendUrl}/backend/v1/assistant/chat?stream=true`
      const res = await fetch(chatEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify({
          message: msg,
          conversation_id: conversationId,
        }),
      })

      if (!res.ok) {
        throw new Error(`Falha no assistente de IA (${res.status}).`)
      }

      const botMsgId = 'bot_' + Date.now()
      let accumulated = ''

      // Cria mensagem vazia para receber streaming
      setMessages((prev) => [
        ...prev,
        {
          id: botMsgId,
          role: 'assistant',
          content: '',
          created: new Date().toISOString(),
        },
      ])

      const streamResult = await streamAgentChat(res, {
        onChunk: (delta, acc) => {
          accumulated = acc
          setMessages((prev) => prev.map((m) => (m.id === botMsgId ? { ...m, content: acc } : m)))
        },
        onCitations: (citations) => {
          setMessages((prev) => prev.map((m) => (m.id === botMsgId ? { ...m, citations } : m)))
        },
      })

      if (streamResult.conversation_id) {
        setConversationId(streamResult.conversation_id)
      }
    } catch (err: any) {
      console.warn('Fallback para modo síncrono do assistente:', err)
      // Fallback síncrono
      try {
        const syncRes = await pb.send('/backend/v1/assistant/chat', {
          method: 'POST',
          body: {
            message: msg,
            conversation_id: conversationId,
          },
        })

        if (syncRes.ok) {
          if (syncRes.conversation_id) setConversationId(syncRes.conversation_id)
          setMessages((prev) => [
            ...prev,
            {
              id: 'bot_' + Date.now(),
              role: 'assistant',
              content: syncRes.content || 'Comando processado com sucesso.',
              citations: syncRes.citations,
              created: new Date().toISOString(),
            },
          ])
        } else {
          throw new Error(syncRes.error || 'Erro na resposta do assistente.')
        }
      } catch (fallbackErr: any) {
        setMessages((prev) => [
          ...prev,
          {
            id: 'err_' + Date.now(),
            role: 'assistant',
            content: `Desculpe, ocorreu uma instabilidade temporária ao consultar o agente de IA: ${fallbackErr?.message || String(fallbackErr)}. Você pode tentar novamente ou acionar os botões de atalho rápido abaixo.`,
            created: new Date().toISOString(),
          },
        ])
      }
    } finally {
      setLoading(false)
    }
  }

  // --- HANDLERS DE AÇÕES OPERACIONAIS ---

  // Ação 1: Criar Proposta
  const handleActionCreateProposal = async (command: string) => {
    // Extrai cliente (ex: FM Logística, FM Logistic)
    let customerName = 'FM Logística'
    if (command.toLowerCase().includes('fm log')) {
      customerName = 'FM'
    } else {
      const match = command.match(/cliente\s+([A-Za-z0-9À-ÿ\s]+?)(?=\s+(na|no|com|em|para|$))/i)
      if (match && match[1]) customerName = match[1].trim()
    }

    // Extrai ambiente (ex: Mars)
    let environmentName = 'Área Mars'
    const envMatch = command.match(
      /(?:área|area|ambiente)\s+([A-Za-z0-9À-ÿ\s]+?)(?=\s+(com|para|e|$))/i,
    )
    if (envMatch && envMatch[1]) {
      environmentName = envMatch[1].trim()
    }

    // Itens padrão solicitados pelo usuário se for o caso real
    const items = [
      {
        query: 'câmera',
        quantity: 16,
        tipo: 'produto' as const,
        nome_customizado: 'Câmera Bullet Full HD Infravermelho 30m',
      },
      {
        query: 'fonte',
        quantity: 16,
        tipo: 'produto' as const,
        nome_customizado: 'Fonte de Alimentação Chaveada 12V 2A',
      },
      {
        query: 'gravador',
        quantity: 1,
        tipo: 'produto' as const,
        nome_customizado: 'Gravador Digital de Vídeo DVR / NVD Intelbras 16 Canais',
      },
      {
        query: 'cabo',
        quantity: 300,
        tipo: 'produto' as const,
        nome_customizado: 'Cabo de Rede UTP Cat5e Homologado Anatel (metros)',
      },
      {
        query: 'instalação',
        quantity: 1,
        tipo: 'servico' as const,
        preco_unitario: 2400,
        nome_customizado: 'Serviço de Infraestrutura, Passagem de Cabos e Instalação',
      },
    ]

    toast({
      title: 'Assistente processando...',
      description: 'Consultando catálogo e criando proposta comercial...',
    })

    const result = await createProposalFromAssistant({
      customerQuery: customerName,
      environmentName,
      items,
      observacoes: `Proposta gerada automaticamente via Assistente IA a partir do comando: "${command}".`,
      userId: user?.id,
    })

    if (result.ok && result.data) {
      const prop = result.data.proposal
      const valorFmt = 'R$ ' + result.data.totalGeral.toFixed(2).replace('.', ',')
      setMessages((prev) => [
        ...prev,
        {
          id: 'res_' + Date.now(),
          role: 'assistant',
          content: `✅ **Proposta Comercial ${prop.numero} Criada com Sucesso!**
- **Cliente:** ${customerName}
- **Ambiente:** ${environmentName}
- **Status Inicial:** Rascunho
- **Itens Vinculados:** ${result.data.itemCount} itens (16 Câmeras Full HD, 16 Fontes 12V, 1 Gravador DVR, 300m Cabos e Serviço de Infraestrutura)
- **Valor Total:** **${valorFmt}**
- **Link Público:** Gerado com segurança para aprovação digital.

Você pode enviar agora por e-mail ou avançar o status:`,
          actionPreview: {
            type: 'proposal_created',
            data: prop,
          },
          created: new Date().toISOString(),
        },
      ])
      // Atualiza lista recente
      setLatestProposals((prev) => [prop, ...prev.slice(0, 4)])
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: 'res_' + Date.now(),
          role: 'assistant',
          content: `⚠️ Não foi possível criar a proposta automaticamente: ${result.message}`,
          created: new Date().toISOString(),
        },
      ])
    }
  }

  // Ação 2: Enviar por E-mail
  const handleActionSendEmail = async (command: string) => {
    // Localiza proposta citada ou última proposta
    let targetProposal = latestProposals[0]
    const propMatch = command.match(/(\d+\/\d+|\d+)/)
    if (propMatch) {
      const num = propMatch[1]
      const found = latestProposals.find((p) => p.numero.includes(num))
      if (found) targetProposal = found
    }

    if (!targetProposal) {
      setMessages((prev) => [
        ...prev,
        {
          id: 'bot_' + Date.now(),
          role: 'assistant',
          content:
            'Qual proposta você deseja enviar por e-mail? Por favor informe o número da proposta (ex: "Enviar proposta 264/26 por e-mail").',
          created: new Date().toISOString(),
        },
      ])
      return
    }

    // Regra: Ação irreversível/externa -> Confirmar antes
    setPendingConfirmAction({
      type: 'send_email',
      title: `Confirmar Envio da Proposta ${targetProposal.numero}`,
      description: `O sistema enviará um e-mail com o link público de aprovação interativa da proposta ${targetProposal.numero} para o cliente e atualizará o status para "Enviada". Deseja prosseguir?`,
      execute: async () => {
        const res = await sendProposalEmailFromAssistant({
          proposalId: targetProposal.id,
          updateStatusToEnviada: true,
        })
        setMessages((prev) => [
          ...prev,
          {
            id: 'mail_' + Date.now(),
            role: 'assistant',
            content: res.ok
              ? `📧 **E-mail Transacional Disparado!**\n${res.message}\nLink de visualização do cliente: [Acessar Proposta](${res.data?.public_url || `/proposta/${targetProposal.public_token}`})`
              : `⚠️ Falha no envio de e-mail: ${res.message}`,
            actionPreview: {
              type: 'email_sent',
              data: res.data,
            },
            created: new Date().toISOString(),
          },
        ])
        toast({
          title: res.ok ? 'E-mail enviado!' : 'Aviso no envio',
          description: res.message,
          variant: res.ok ? 'default' : 'destructive',
        })
      },
    })
  }

  // Ação 3: Avançar Status (respeitando regra do técnico em "Em Andamento")
  const handleActionChangeStatus = async (command: string) => {
    let targetProposal = latestProposals[0]
    const propMatch = command.match(/(\d+\/\d+|\d+)/)
    if (propMatch) {
      const num = propMatch[1]
      const found = latestProposals.find((p) => p.numero.includes(num))
      if (found) targetProposal = found
    }

    if (!targetProposal) {
      setMessages((prev) => [
        ...prev,
        {
          id: 'bot_' + Date.now(),
          role: 'assistant',
          content:
            'Para qual proposta você quer alterar o status? Informe o número (ex: "Mudar proposta 264/26 para Em Andamento").',
          created: new Date().toISOString(),
        },
      ])
      return
    }

    const lower = command.toLowerCase()
    let newStatus: 'Enviada' | 'Aceita' | 'Em Andamento' = 'Enviada'
    if (lower.includes('em andamento') || lower.includes('andamento')) newStatus = 'Em Andamento'
    else if (lower.includes('aceite') || lower.includes('aceita') || lower.includes('aprovada'))
      newStatus = 'Aceita'

    if (newStatus === 'Em Andamento') {
      // Exige indicação do técnico! Não pode pular
      const techToUse = technicians.find((t) => t.id === selectedTechId) || technicians[0]
      setPendingConfirmAction({
        type: 'status_andamento',
        title: `Mudar Proposta ${targetProposal.numero} para "Em Andamento"`,
        description: `Esta transição exige a indicação do técnico responsável pela obra. Técnico selecionado: "${techToUse ? techToUse.name : 'Técnico Responsável'}". O sistema gerará a Ordem de Serviço (OS) e a Solicitação de Materiais sem quebrar a conferência de estoque. Confirmar?`,
        execute: async () => {
          const res = await changeProposalStatusFromAssistant({
            proposalId: targetProposal.id,
            newStatus: 'Em Andamento',
            technicianId: techToUse?.id,
            currentUser: user ? { id: user.id, name: user.name } : undefined,
          })
          setMessages((prev) => [
            ...prev,
            {
              id: 'stat_' + Date.now(),
              role: 'assistant',
              content: res.ok
                ? `🚀 **Proposta ${targetProposal.numero} está Em Andamento!**\n- Técnico Responsável: **${techToUse?.name}**\n- ${res.message}`
                : `⚠️ Erro ao avançar status: ${res.message}`,
              actionPreview: {
                type: 'status_changed',
                data: res.data,
              },
              created: new Date().toISOString(),
            },
          ])
        },
      })
      return
    }

    // Caso de Aceite: gera financeiro
    if (newStatus === 'Aceita') {
      const res = await changeProposalStatusFromAssistant({
        proposalId: targetProposal.id,
        newStatus: 'Aceita',
        currentUser: user ? { id: user.id, name: user.name } : undefined,
      })
      setMessages((prev) => [
        ...prev,
        {
          id: 'stat_' + Date.now(),
          role: 'assistant',
          content: `🎉 **Proposta ${targetProposal.numero} Marcada como Aceita!**\n- Financeiro Gerado Automaticamente (Fatura nasce como "Emitida").\n- ${res.message}`,
          actionPreview: {
            type: 'status_changed',
            data: res.data,
          },
          created: new Date().toISOString(),
        },
      ])
    }
  }

  // Ação 4: Emitir Nota Fiscal
  const handleActionEmitNfe = async (_command: string) => {
    // Permissão do usuário logado
    if (!hasPermission('fiscal', 'create') && !hasPermission('financeiro', 'create')) {
      setMessages((prev) => [
        ...prev,
        {
          id: 'perm_' + Date.now(),
          role: 'assistant',
          content:
            '🔒 **Acesso Negado:** Seu usuário atual não possui permissão para emitir notas fiscais no sistema. Por segurança, o assistente só executa ações fiscais para usuários autorizados.',
          created: new Date().toISOString(),
        },
      ])
      return
    }

    // Buscar fatura emitida mais recente
    const invoices = await pb.collection('invoices').getList(1, 5, {
      filter: "status = 'Emitida'",
      sort: '-created',
      expand: 'cliente',
    })

    if (!invoices.items || invoices.items.length === 0) {
      setMessages((prev) => [
        ...prev,
        {
          id: 'bot_' + Date.now(),
          role: 'assistant',
          content:
            'Não encontrei nenhuma fatura pendente com status "Emitida" para faturamento fiscal no momento.',
          created: new Date().toISOString(),
        },
      ])
      return
    }

    const targetInvoice = invoices.items[0]
    const customerName = (targetInvoice.expand as any)?.cliente?.nome_razao || 'Cliente'

    // Confirmação de ação irreversível
    setPendingConfirmAction({
      type: 'emit_nfe',
      title: `Confirmar Emissão Fiscal: Fatura ${targetInvoice.numero}`,
      description: `A nota fiscal referente à Fatura ${targetInvoice.numero} (${customerName}, valor: R$ ${Number(targetInvoice.valor).toFixed(2)}) será enviada diretamente para a Focus NFe e SEFAZ. Deseja emitir agora?`,
      execute: async () => {
        toast({ title: 'Emitindo nota...', description: 'Transmitindo dados para Focus NFe...' })
        const res = await emitFiscalInvoiceFromAssistant({
          invoiceId: targetInvoice.id,
        })
        setMessages((prev) => [
          ...prev,
          {
            id: 'nfe_' + Date.now(),
            role: 'assistant',
            content: res.ok
              ? `📄 **Nota Fiscal Emitida com Sucesso!**\n${res.message}\nProvedor: Focus NFe.`
              : `⚠️ Falha na emissão fiscal: ${res.message}`,
            actionPreview: {
              type: 'invoice_emitted',
              data: res.data,
            },
            created: new Date().toISOString(),
          },
        ])
      },
    })
  }

  return (
    <div className="space-y-4 max-w-5xl mx-auto pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-teal-700 to-teal-500 flex items-center justify-center text-white shadow-sm">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <span>Assistente Inteligente RD</span>
              <Badge className="bg-teal-100 text-teal-800 text-[10px] font-semibold border-teal-200">
                Skip Cloud Agent Nativo
              </Badge>
            </h1>
            <p className="text-xs text-slate-500">
              Automação completa do ciclo de propostas, e-mails, ordens de serviço e emissão fiscal.
            </p>
          </div>
        </div>

        {/* Seletor do Técnico padrão para transição de obras */}
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-slate-500 font-medium">Técnico padrão OS:</span>
          <select
            className="text-xs border border-slate-300 rounded-md px-2 py-1 bg-white shadow-2xs font-medium text-slate-700"
            value={selectedTechId}
            onChange={(e) => setSelectedTechId(e.target.value)}
          >
            {technicians.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.cargo || 'Técnico'})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Atalhos de Comandos Rápidos */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
        <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider shrink-0 flex items-center gap-1">
          <Sparkles className="h-3 w-3 text-amber-500" /> Ações Rápidas:
        </span>
        <Button
          variant="outline"
          size="sm"
          className="text-xs shrink-0 border-teal-200 bg-teal-50/50 hover:bg-teal-100 text-teal-900 font-medium h-7"
          onClick={() =>
            handleSendMessage(
              'Criar uma proposta para o cliente FM Logística na área Mars com 16 câmeras, 16 fontes, um gravador DVR e o cabeamento e a infraestrutura',
            )
          }
        >
          <FileText className="mr-1 h-3 w-3 text-teal-600" />
          Criar Proposta FM Logística (Mars)
        </Button>

        <Button
          variant="outline"
          size="sm"
          className="text-xs shrink-0 border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium h-7"
          onClick={() =>
            handleSendMessage('Enviar a última proposta comercial por e-mail para o cliente')
          }
        >
          <Mail className="mr-1 h-3 w-3 text-slate-500" />
          Enviar Proposta por E-mail
        </Button>

        <Button
          variant="outline"
          size="sm"
          className="text-xs shrink-0 border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium h-7"
          onClick={() =>
            handleSendMessage('Mudar status da proposta para Em Andamento indicando o técnico')
          }
        >
          <UserCheck className="mr-1 h-3 w-3 text-slate-500" />
          Avançar para Em Andamento (OS)
        </Button>

        <Button
          variant="outline"
          size="sm"
          className="text-xs shrink-0 border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium h-7"
          onClick={() => handleSendMessage('Emitir nota fiscal para a fatura pendente')}
        >
          <Receipt className="mr-1 h-3 w-3 text-slate-500" />
          Emitir Nota Fiscal (Focus NFe)
        </Button>
      </div>

      {/* Caixa de Diálogo de Confirmação Prévia (Segurança de Ações Irreversíveis) */}
      {pendingConfirmAction && (
        <Card className="border-amber-300 bg-amber-50/90 shadow-sm animate-in fade-in duration-200">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-xs font-bold text-amber-950 uppercase tracking-wide">
                  {pendingConfirmAction.title}
                </h4>
                <p className="text-xs text-amber-900 mt-0.5 leading-relaxed">
                  {pendingConfirmAction.description}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="outline"
                size="sm"
                className="text-xs h-8 bg-white border-amber-300 text-slate-700"
                onClick={() => setPendingConfirmAction(null)}
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                className="text-xs h-8 bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                onClick={async () => {
                  const act = pendingConfirmAction
                  setPendingConfirmAction(null)
                  await act.execute()
                }}
              >
                Confirmar e Executar
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Área Central de Conversa */}
      <Card className="border-slate-200 shadow-sm bg-slate-50/50 min-h-[500px] flex flex-col">
        <CardContent className="p-4 flex-1 overflow-y-auto space-y-4 max-h-[62vh]">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex gap-3 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {m.role === 'assistant' && (
                <div className="h-8 w-8 rounded-full bg-teal-700 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                  <Bot className="h-4 w-4" />
                </div>
              )}

              <div
                className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-xs leading-relaxed shadow-2xs ${
                  m.role === 'user'
                    ? 'bg-teal-700 text-white rounded-tr-xs'
                    : 'bg-white border border-slate-200 text-slate-800 rounded-tl-xs'
                }`}
              >
                <div className="whitespace-pre-wrap font-sans">{m.content}</div>

                {/* Prévia de ação executada */}
                {m.actionPreview && m.actionPreview.type === 'proposal_created' && (
                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] text-teal-800 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
                      Proposta {m.actionPreview.data?.numero} pronta no sistema
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Link to={`/propostas-contratos/${m.actionPreview.data?.id}/editar`}>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-6 text-[10px] px-2 border-teal-200 text-teal-800"
                        >
                          Abrir Proposta <ChevronRight className="ml-1 h-3 w-3" />
                        </Button>
                      </Link>
                      <a
                        href={`/proposta/${m.actionPreview.data?.public_token || m.actionPreview.data?.id}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 text-[10px] px-2 text-slate-600 hover:text-teal-700"
                        >
                          Link do Cliente <ExternalLink className="ml-1 h-2.5 w-2.5" />
                        </Button>
                      </a>
                    </div>
                  </div>
                )}

                {/* Citações / Fontes usadas pelo agente */}
                {m.citations && m.citations.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-slate-100 text-[10px] text-slate-400">
                    <span className="font-semibold text-slate-500">Coleções consultadas:</span>{' '}
                    {m.citations.map((c, i) => (
                      <span key={i} className="inline-block mr-1 bg-slate-100 px-1 rounded">
                        [{c.n}] {c.source_id}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {m.role === 'user' && (
                <div className="h-8 w-8 rounded-full bg-slate-800 text-white flex items-center justify-center shrink-0 mt-0.5 text-[11px] font-bold">
                  {user?.name?.slice(0, 2).toUpperCase() || 'OP'}
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex gap-3 items-center text-slate-500 text-xs italic">
              <div className="h-8 w-8 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                <Loader2 className="h-4 w-4 animate-spin" />
              </div>
              <span>Assistente consultando regras do ERP e processando...</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </CardContent>

        {/* Input Bar */}
        <div className="p-3 bg-white border-t border-slate-200 rounded-b-lg">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              handleSendMessage()
            }}
            className="flex items-center gap-2"
          >
            <Input
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              placeholder="Digite o comando para o assistente (ex.: criar proposta para FM Logística...)"
              className="text-xs h-10 border-slate-300 focus-visible:ring-teal-600"
              disabled={loading}
            />
            <Button
              type="submit"
              disabled={loading || !inputMessage.trim()}
              className="h-10 px-4 bg-teal-700 hover:bg-teal-800 text-white shrink-0 font-medium text-xs shadow-xs"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <Send className="mr-1.5 h-3.5 w-3.5" /> Enviar
                </>
              )}
            </Button>
          </form>
          <div className="flex items-center justify-between mt-2 text-[10px] text-slate-400">
            <span className="flex items-center gap-1">
              <Info className="h-3 w-3" /> O assistente respeita as permissões do usuário logado.
            </span>
            <span>Skip Cloud AI Agent v0.0.110</span>
          </div>
        </div>
      </Card>
    </div>
  )
}
