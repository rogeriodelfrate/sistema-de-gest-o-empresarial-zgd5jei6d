import React from 'react'
import { useSearchParams } from 'react-router-dom'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import InvoicesList from '@/pages/financial/InvoicesList'
import { ReceivedInvoicesPage } from '@/pages/fiscal/ReceivedInvoicesPage'
import { FiscalRastreioSection } from '@/pages/fiscal/FiscalRastreioSection'
import { EmissaoTravadasSection } from '@/pages/fiscal/EmissaoTravadasSection'
import FiscalModule from '@/pages/fiscal/FiscalModule'

const SECOES = ['emitidas', 'recebidas', 'rastreio', 'travadas', 'configuracao'] as const
type SecaoFiscal = (typeof SECOES)[number]

// Fase 3 (atalhos cruzados): deep-link opcional ?fatura=<id> para destacar/localizar
// uma fatura específica na aba "Notas Emitidas" (usado pelo atalho vindo do Financeiro).
export type FiscalHubDeepLink = { faturaId: string | null }

// Hub do módulo Fiscal: 4 seções (a última é a configuração do provedor, FiscalModule).
// Reaproveita as telas existentes
// (listagem de notas emitidas do Financeiro e a tela de DF-e), sem duplicá-las.
export default function FiscalHubPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const param = searchParams.get('secao') as SecaoFiscal | null
  const secao: SecaoFiscal = param && SECOES.includes(param) ? param : 'emitidas'
  const faturaParam = searchParams.get('fatura')
  const deepLink: FiscalHubDeepLink = {
    faturaId: faturaParam && faturaParam.trim() ? faturaParam.trim() : null,
  }

  const handleChange = (value: string) => {
    setSearchParams({ secao: value }, { replace: true })
  }

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Fiscal</h1>
        <p className="text-sm text-muted-foreground">
          Notas emitidas, notas recebidas (DF-e), rastreio de situação, emissões travadas e
          configuração do provedor.
        </p>
      </div>

      <Tabs value={secao} onValueChange={handleChange}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start">
          <TabsTrigger value="emitidas">Notas Emitidas</TabsTrigger>
          <TabsTrigger value="recebidas">Notas Recebidas (DF-e)</TabsTrigger>
          <TabsTrigger value="rastreio">Rastreio de Notas</TabsTrigger>
          <TabsTrigger value="travadas">Emissões travadas</TabsTrigger>
          <TabsTrigger value="configuracao">Configuração</TabsTrigger>
        </TabsList>

        <TabsContent value="emitidas">
          {/* Fase 2: no módulo Fiscal a emissão continua disponível (modo="fiscal");
              o Financeiro renderiza o mesmo componente em modo="financeiro", sem botões de emissão. */}
          <InvoicesList modo="fiscal" deepLinkFaturaId={deepLink.faturaId} />
        </TabsContent>
        <TabsContent value="recebidas">
          <ReceivedInvoicesPage />
        </TabsContent>
        <TabsContent value="rastreio">
          <FiscalRastreioSection />
        </TabsContent>
        <TabsContent value="travadas">
          {/* Peça 3: visibilidade das emissões bloqueadas (trava de soma / pré-voo).
              Leitura apenas — sem ação de desbloqueio, sem tocar em rotas fiscais. */}
          <EmissaoTravadasSection />
        </TabsContent>
        <TabsContent value="configuracao">
          <FiscalModule />
        </TabsContent>
      </Tabs>
    </div>
  )
}
