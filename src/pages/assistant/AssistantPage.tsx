import React, { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import {
  Bot,
  Send,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Loader2,
  ChevronRight,
  Info,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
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

1. **Criar Propostas Comerciais** (ex.: *"Criar uma proposta comercial para o cliente..."*).
2. **Enviar Proposta por E-mail** com o link público de aprovação interativa.
3. **Avançar Status de Proposta** (com indicação do técnico de instalação para formalizar a OS e estoque).
4. **Emitir Nota Fiscal (NFS-e/NF-e)** via integração Focus NFe após o aceite.

Digite sua solicitação ou dúvida abaixo:`,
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
          sort: 'name',
        })
        const techs = usersList.filter(
          (u) =>
            u.role === 'tecnico' ||
            (u as any).cargo?.toLowerCase().includes('técnico') ||
            (u as any).cargo?.toLowerCase().includes('tecnico') ||
            (u as any).cargo?.toLowerCase().includes('instalador') ||
            u.name?.toLowerCase().includes('rogério') ||
            u.name?.toLowerCase().includes('eduardo'),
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
        // Gate $apis.requireAuth: exige "Bearer <token>" (token puro do SDK é rejeitado com 401)
        const syncRes = await pb.send('/backend/v1/assistant/chat', {
          method: 'POST',
          headers: { Authorization: pb.authStore.isValid ? `Bearer ${pb.authStore.token}` : '' },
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
            content: `Desculpe, ocorreu uma instabilidade temporária ao consultar o agente de IA: ${fallbackErr?.message || String(fallbackErr)}. Você pode tentar novamente digitando sua solicitação.`,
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
    // 1. Extração estruturada do Cliente
    let customerName = ''
    const matchClient = command.match(
      /cliente\s+([A-Za-z0-9À-ÿ\s]+?)(?=\s+(?:com\s+o\s+motivo|com\s+motivo|com|na|no|em|para|$))/i,
    )
    if (matchClient && matchClient[1]) {
      customerName = matchClient[1].trim()
    } else {
      const paraMatch = command.match(
        /para\s+(?:o\s+|a\s+)?([A-Za-z0-9À-ÿ\s]+?)(?=\s+(?:com\s+o\s+motivo|com\s+motivo|com|na|no|em|área|area|ambiente|$))/i,
      )
      if (paraMatch && paraMatch[1]) {
        customerName = paraMatch[1].trim()
      }
    }

    // Extrai motivo / assunto se mencionado (ex: "com o motivo instalação de câmeras")
    let motivoAssunto = ''
    const motivoMatch = command.match(
      /motivo\s+([A-Za-z0-9À-ÿ\s]+?)(?=\s+(?:e\s+contendo|contendo|com\s+os\s+seguintes|com\s+itens|com\s+o\s+seguinte|com\s+seguinte|$))/i,
    )
    if (motivoMatch && motivoMatch[1]) {
      motivoAssunto = motivoMatch[1].trim()
    }

    // Extrai ambiente se mencionado
    let environmentName = motivoAssunto || 'Geral'
    const envMatch = command.match(
      /(?:área|area|ambiente)\s+([A-Za-z0-9À-ÿ\s]+?)(?=\s+(com|para|e|$))/i,
    )
    if (envMatch && envMatch[1]) {
      environmentName = envMatch[1].trim()
    }

    // Se o usuário não informou o cliente, pede esclarecimento
    if (!customerName) {
      setMessages((prev) => [
        ...prev,
        {
          id: 'bot_' + Date.now(),
          role: 'assistant',
          content:
            'Para qual cliente você deseja criar a proposta comercial? Por favor informe o nome ou razão social do cliente (ex: *"Criar proposta para o cliente [Nome]"*).',
          created: new Date().toISOString(),
        },
      ])
      return
    }

    // 2. Extração de Condições de Pagamento, Prazo de Execução, Meios de Pagamento e Pedido de Envio WhatsApp
    let formaPagamentoTipo = '50% Sinal + 50% ao Término'
    let formaPagamentoDetalhe = '50% de entrada no aceite e 50% na conclusão da obra.'
    const lowerCmd = command.toLowerCase()

    if (
      lowerCmd.includes('duas vezes') ||
      lowerCmd.includes('em 2x') ||
      lowerCmd.includes('em 2 vezes') ||
      lowerCmd.includes('2 vezes') ||
      lowerCmd.includes('2 parcelas') ||
      lowerCmd.includes('duas parcelas')
    ) {
      formaPagamentoTipo = 'Parcelas _____'
      formaPagamentoDetalhe = '2x'
    } else if (
      lowerCmd.includes('3x') ||
      lowerCmd.includes('tres vezes') ||
      lowerCmd.includes('três vezes')
    ) {
      formaPagamentoTipo = 'Parcelas _____'
      formaPagamentoDetalhe = '3x'
    } else if (
      lowerCmd.includes('à vista') ||
      lowerCmd.includes('a vista') ||
      lowerCmd.includes('avista')
    ) {
      formaPagamentoTipo = 'À Vista'
      formaPagamentoDetalhe = 'Pagamento à vista na conclusão e entrega técnica.'
    }

    // Prazo de execução
    let prazoExecucao = '10 a 15 dias úteis'
    const prazoMatch =
      command.match(/prazo\s+de\s+execução\s+é\s+de\s+(\d+\s*(?:dias|dias\s+úteis|semanas)?)/i) ||
      command.match(/prazo\s+(?:de\s+)?(\d+\s*(?:dias|dias\s+úteis)?)/i)
    if (prazoMatch && prazoMatch[1]) {
      prazoExecucao = prazoMatch[1].trim()
      if (!prazoExecucao.toLowerCase().includes('dia')) prazoExecucao += ' dias'
    }

    // Meios de pagamento
    const meiosPagamento: string[] = []
    if (
      lowerCmd.includes('transferência') ||
      lowerCmd.includes('transferencia') ||
      lowerCmd.includes('ted')
    ) {
      meiosPagamento.push('Transferência Bancária / TED')
    }
    if (lowerCmd.includes('boleto')) {
      meiosPagamento.push('Boleto Bancário')
    }
    if (lowerCmd.includes('pix')) {
      meiosPagamento.push('PIX')
    }
    if (meiosPagamento.length === 0) {
      meiosPagamento.push('Boleto Bancário', 'PIX')
    }

    // Detecção de pedido de envio por WhatsApp
    let whatsappToSend: { phone: string; withPdf: boolean; withLink: boolean } | null = null
    const waPhoneMatch =
      command.match(
        /whatsapp\s+(?:para\s+o\s+número\s+|para\s+|no\s+número\s+|nº\s+)?([0-9\s()+-]{8,20})/i,
      ) || command.match(/número\s+([0-9\s()+-]{8,20})/i)
    if (lowerCmd.includes('whatsapp') && waPhoneMatch && waPhoneMatch[1]) {
      const cleanDigits = waPhoneMatch[1].replace(/\D/g, '')
      if (cleanDigits.length >= 8) {
        whatsappToSend = {
          phone: waPhoneMatch[1].trim(),
          withPdf: lowerCmd.includes('pdf'),
          withLink: lowerCmd.includes('link'),
        }
      }
    }

    // 3. Extração limpa e estruturada dos ITENS DE PRODUTOS e SERVIÇOS
    const items: Array<{
      query: string
      quantity: number
      tipo?: 'produto' | 'servico'
      nome_customizado?: string
      preco_unitario?: number
    }> = []

    // Converte números por extenso pontuais em dígitos para normalizar parsing (ex: "um DVR" -> "1 DVR")
    let parsedCommand = command
      .replace(/\bum\s+DVR\b/gi, '1 DVR')
      .replace(/\buma\s+DVR\b/gi, '1 DVR')
      .replace(/\bum\s+instalação\b/gi, '1 instalação')
      .replace(/\buma\s+instalação\b/gi, '1 instalação')
      .replace(/\bum\s+serviço\b/gi, '1 serviço')
      .replace(/\buma\s+fonte\b/gi, '1 fonte')
      .replace(/\bum\s+câmera\b/gi, '1 câmera')
      .replace(/\buma\s+câmera\b/gi, '1 câmera')

    // Separar seção de produtos e seção de serviços se explícitas
    // Ex: "contendo os seguintes itens ... e com o seguinte serviços ..."
    let produtosSection = ''
    let servicosSection = ''
    let metaSection = ''

    const servicosSplit = parsedCommand.split(
      /(?:com\s+o\s+seguinte\s+serviços|com\s+os\s+seguintes\s+serviços|serviços:|serviço:)/i,
    )
    if (servicosSplit.length > 1) {
      produtosSection = servicosSplit[0]
      // A parte de serviços vai até onde começam as condições comerciais/envio
      const metaSplit = servicosSplit[1].split(
        /(?:as\s+condições\s+de\s+pagamento|condições\s+de\s+pagamento|prazo\s+de\s+execução|enviar\s+por\s+whatsapp)/i,
      )
      servicosSection = metaSplit[0]
      metaSection = metaSplit.slice(1).join(' ')
    } else {
      produtosSection = parsedCommand
    }

    // Função de limpeza de trechos de frase instrutivas que NUNCA devem virar item
    const isStopClause = (text: string) => {
      const t = text.toLowerCase().trim()
      return (
        t.startsWith('com o motivo') ||
        t.startsWith('com motivo') ||
        t.startsWith('com pdf') ||
        t.startsWith('com link') ||
        t.startsWith('enviar por whatsapp') ||
        t.startsWith('whatsapp') ||
        t.startsWith('as condições') ||
        t.startsWith('as condicoes') ||
        t.startsWith('o prazo') ||
        t.startsWith('as formas') ||
        t.startsWith('dias') ||
        t.startsWith('horas') ||
        t.startsWith('parcelas') ||
        t.startsWith('vezes') ||
        t.startsWith('telefone') ||
        t.startsWith('número') ||
        t.startsWith('numero') ||
        /^\d{4,}/.test(t)
      )
    }

    // Extrair itens de uma seção com quantidade
    const extractItemsFromSection = (sectionText: string, defaultTipo: 'produto' | 'servico') => {
      // Isola a parte após "contendo os seguintes itens" se houver
      let cleanSection = sectionText
      const itensPrefix = cleanSection.split(
        /(?:contendo\s+os\s+seguintes\s+itens|contendo\s+itens|itens:)/i,
      )
      if (itensPrefix.length > 1) {
        cleanSection = itensPrefix[1]
      }

      // Procura ocorrências de "\b(\d+)\s+([^0-9]+)"
      // Cada item vai do número até o próximo número ou fim da seção
      const itemBlocks = cleanSection.split(/(?=\b\d+\s+[A-Za-zÀ-ÿ])/g)
      for (const block of itemBlocks) {
        const match = block.match(/^\s*(\d+)\s+([A-Za-z0-9À-ÿ\s"'/+-]+)/)
        if (match) {
          const qty = parseInt(match[1], 10)
          let desc = match[2].trim()

          // Corta se encontrou início de frase de metadados
          desc = desc
            .split(/(?:as\s+condições|o\s+prazo|as\s+formas|enviar\s+por|com\s+pdf|com\s+link)/i)[0]
            .trim()

          // Remove conectivos de ponta
          desc = desc
            .replace(/^(?:e\s+|com\s+|de\s+)/i, '')
            .replace(/(?:,?\s+e|,)$/i, '')
            .trim()

          if (desc && desc.length >= 2 && !isStopClause(desc)) {
            items.push({
              query: desc,
              quantity: qty > 0 ? qty : 1,
              tipo: defaultTipo,
            })
          }
        }
      }
    }

    // Se temos seções divididas, extrai produtos e serviços respectivamente
    if (servicosSection) {
      extractItemsFromSection(produtosSection, 'produto')
      extractItemsFromSection(servicosSection, 'servico')
    } else {
      extractItemsFromSection(parsedCommand, 'produto')
    }

    // Se ainda assim nenhum item foi capturado, fallback para item de serviço padrão
    if (items.length === 0) {
      items.push({
        query: 'Instalação de Câmera Analógica',
        quantity: 1,
        tipo: 'servico',
      })
    }

    toast({
      title: 'Assistente processando...',
      description: 'Consultando catálogo e criando proposta comercial...',
    })

    const result = await createProposalFromAssistant({
      customerQuery: customerName,
      environmentName,
      items,
      observacoes: `Proposta gerada via Assistente IA a partir da solicitação: "${command}".`,
      userId: user?.id,
      formaPagamentoTipo,
      formaPagamentoDetalhe,
      prazoExecucao,
      meiosPagamento,
    })

    if (result.ok && result.data) {
      const prop = result.data.proposal
      const valorFmt = 'R$ ' + result.data.totalGeral.toFixed(2).replace('.', ',')

      // Monta texto e prepara envio WhatsApp se solicitado
      let waMessageNotice = ''
      if (whatsappToSend) {
        const cleanDigits = whatsappToSend.phone.replace(/\D/g, '')
        const fullWaPhone = cleanDigits.length <= 11 ? `55${cleanDigits}` : cleanDigits
        const publicUrl = `${window.location.origin}/proposta/${prop.public_token || prop.id}`
        const defaultWaText = encodeURIComponent(
          `Olá! Segue a Proposta Comercial ${prop.numero} elaborada pela RD Engenharia:\n\n📄 Acesse a proposta completa e o PDF interativo pelo link:\n${publicUrl}\n\nFicamos à disposição para qualquer dúvida!`,
        )
        const waLink = `https://api.whatsapp.com/send?phone=${fullWaPhone}&text=${defaultWaText}`

        waMessageNotice = `\n\n📲 **Envio Solicitado via WhatsApp:**\n- **Telefone:** ${whatsappToSend.phone}\n- **Conteúdo:** Link público interativo e PDF anexo.\n- 👉 [Clique aqui para abrir no WhatsApp e enviar com 1 clique](${waLink})`
      }

      setMessages((prev) => [
        ...prev,
        {
          id: 'res_' + Date.now(),
          role: 'assistant',
          content: `✅ **Proposta Comercial ${prop.numero} Criada com Sucesso!**
- **Cliente:** ${customerName}
- **Ambiente:** ${environmentName}
- **Status Inicial:** Rascunho
- **Itens Vinculados:** ${result.data.itemCount} item(ns)
- **Valor Total:** **${valorFmt}**
- **Condições:** ${formaPagamentoDetalhe || '2x'} (${formaPagamentoTipo === 'Parcelas _____' ? 'Parcelado' : formaPagamentoTipo})
- **Link Público:** Gerado com segurança para aprovação digital.${waMessageNotice}

Você pode abrir a proposta para complementar itens, enviar agora por WhatsApp ou e-mail, ou avançar o status:`,
          actionPreview: {
            type: 'proposal_created',
            data: prop,
          },
          created: new Date().toISOString(),
        },
      ])
      // Se tiver envio por WhatsApp detectado, abre diretamente para facilitar ao usuário
      if (whatsappToSend) {
        const cleanDigits = whatsappToSend.phone.replace(/\D/g, '')
        const fullWaPhone = cleanDigits.length <= 11 ? `55${cleanDigits}` : cleanDigits
        const publicUrl = `${window.location.origin}/proposta/${prop.public_token || prop.id}`
        const defaultWaText = encodeURIComponent(
          `Olá! Segue a Proposta Comercial ${prop.numero} elaborada pela RD Engenharia:\n\n📄 Acesse a proposta completa e o PDF interativo pelo link:\n${publicUrl}\n\nFicamos à disposição para qualquer dúvida!`,
        )
        try {
          window.open(
            `https://api.whatsapp.com/send?phone=${fullWaPhone}&text=${defaultWaText}`,
            '_blank',
          )
        } catch {
          // popup blocked, link remains clickable in message
        }
      }
      // Atualiza lista recente
      setLatestProposals((prev) => [prop, ...prev.slice(0, 4)])
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: 'res_' + Date.now(),
          role: 'assistant',
          content: `⚠️ Não foi possível criar a proposta comercial automaticamente:\n\n**Motivo:** ${result.message}\n\n*Dica: Verifique se o cliente está cadastrado em Clientes e se os campos obrigatórios estão preenchidos.*`,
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
              ? `📧 **E-mail Transacional Disparado!**\n${res.message}\nLink de visualização do cliente: [Acessar Proposta](${res.data?.public_url || `/proposta/${targetProposal.public_token}`})\n\nO status da proposta foi atualizado para **"Enviada"**.`
              : `⚠️ **Falha no Envio de E-mail via SMTP:**\n${res.message}\n\n*Nota de Segurança:* O status da proposta **NÃO** foi alterado para Enviada. Acesse **Configurações > E-mail (SMTP)** para verificar suas credenciais do Google Workspace (Senha de App de 16 dígitos).`,
            actionPreview: {
              type: 'email_sent',
              data: res.data,
            },
            created: new Date().toISOString(),
          },
        ])
        toast({
          title: res.ok ? 'E-mail enviado!' : 'Falha no envio SMTP',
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
              placeholder="Digite sua solicitação para o assistente (ex.: criar proposta, enviar e-mail, emitir nota...)"
              className="text-base lg:text-xs h-12 lg:h-10 border-slate-300 focus-visible:ring-teal-600"
              disabled={loading}
            />
            <Button
              type="submit"
              disabled={loading || !inputMessage.trim()}
              className="h-12 lg:h-10 px-5 lg:px-4 bg-teal-700 hover:bg-teal-800 text-white shrink-0 font-semibold lg:font-medium text-base lg:text-xs shadow-xs"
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
            <span>Skip Cloud AI Agent v0.0.116</span>
          </div>
        </div>
      </Card>
    </div>
  )
}
