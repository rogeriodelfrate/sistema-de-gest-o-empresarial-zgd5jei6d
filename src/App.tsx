import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from '@/contexts/AuthContext'
import { ProtectedRoute, PublicRoute } from '@/components/ProtectedRoute'
import Layout from '@/components/Layout'
import { useAuth } from '@/contexts/AuthContext'
import { Toaster } from '@/components/ui/toaster'
import { PublicLgpdChannelPage } from '@/pages/lgpd/PublicLgpdChannelPage'
import { LgpdManagementPage } from '@/pages/lgpd/LgpdManagementPage'
import LgpdPage from '@/pages/settings/LgpdPage'
import PublicTermoResponsabilidadePage from '@/pages/lgpd/PublicTermoResponsabilidadePage'

// Auth Pages
import Login from '@/pages/auth/Login'
import Register from '@/pages/auth/Register'
import ForgotPassword from '@/pages/auth/ForgotPassword'
import ResetPassword from '@/pages/auth/ResetPassword'
import VerifyEmail from '@/pages/auth/VerifyEmail'
import ConfirmEmailChange from '@/pages/auth/ConfirmEmailChange'

// App Pages
import Dashboard from '@/pages/dashboard/Dashboard'
import CustomersList from '@/pages/customers/CustomersList'
import CustomerForm from '@/pages/customers/CustomerForm'

import ProductsList from '@/pages/products/ProductsList'
import ProductForm from '@/pages/products/ProductForm'
import ProductGroups from '@/pages/products/ProductGroups'

import QuotesList from '@/pages/quotes/QuotesList'
import QuoteForm from '@/pages/quotes/QuoteForm'

import ProposalsList from '@/pages/proposals/ProposalsList'
import ProposalForm from '@/pages/proposals/ProposalForm'
import ContractsList from '@/pages/proposals/ContractsList'
import ContractForm from '@/pages/proposals/ContractForm'

import ServiceOrdersList from '@/pages/service-orders/ServiceOrdersList'
import ServiceOrderForm from '@/pages/service-orders/ServiceOrderForm'

import pb from '@/lib/pocketbase/client'
import InventoryOverview from '@/pages/inventory/InventoryOverview'
import StockMovements from '@/pages/inventory/StockMovements'

import FinancialOverview from '@/pages/financial/FinancialOverview'
import InvoicesList from '@/pages/financial/InvoicesList'
import InvoiceForm from '@/pages/financial/InvoiceForm'
import ExpensesList from '@/pages/financial/ExpensesList'
import ExpenseForm from '@/pages/financial/ExpenseForm'
import FinancialWallets from '@/pages/financial/FinancialWallets'
import AccountingPage from '@/pages/financial/AccountingPage'
import FiscalHubPage from '@/pages/fiscal/FiscalHubPage'
import { ReceivedInvoicesPage } from '@/pages/fiscal/ReceivedInvoicesPage'
import SettingsPage from '@/pages/settings/SettingsPage'
import PublicProposalApprovalPage from '@/pages/proposals/PublicProposalApprovalPage'
import NotFound from '@/pages/NotFound'

import { AssistantPage } from './pages/assistant/AssistantPage'
import { MobileMenuPageErrorBoundary, SafeMobileMenuPage } from '@/pages/MobileMenuPage'
import PublicPageErrorBoundary from '@/components/common/PublicPageErrorBoundary'
import DiarioBordoMobileHub from '@/pages/fleet/DiarioBordoMobileHub'
import LancamentoDespesasPage from '@/pages/operacional/LancamentoDespesasPage'
import EmBrevePage from '@/pages/common/EmBrevePage'
import DocumentosCorporativosPage from '@/pages/documents/DocumentosCorporativosPage'

// Componente de redirecionamento para o ponto de entrada correto conforme nível de acesso/permissões
// v0.0.915 — visitante deslogado (authStore inválido) vai DIRETO para /login, sem
// passar por rota protegida (evita flash de tela protegida/redirect duplo).
const RootRedirect: React.FC = () => {
  const { getFirstAllowedPath } = useAuth()
  if (!pb.authStore.isValid) return <Navigate to="/login" replace />
  return <Navigate to={getFirstAllowedPath()} replace />
}

// Componente de guarda para a rota /inicio no celular: se tela for desktop (>= 1024px), vai para /dashboard.
// Blindagem contra quebra no mount com valor indefinido: ErrorBoundary + renderização defensiva
// garantem que a rota nunca abra em tela branca, mesmo com dados de menu vazios.
const MobileMenuRoute: React.FC = () => {
  const isDesktop =
    typeof window !== 'undefined' &&
    typeof window.innerWidth === 'number' &&
    window.innerWidth >= 1024
  if (isDesktop) {
    return <Navigate to="/dashboard" replace />
  }
  return (
    <MobileMenuPageErrorBoundary>
      <SafeMobileMenuPage />
    </MobileMenuPageErrorBoundary>
  )
}

// Novos Módulos RD
import SuppliersList from '@/pages/suppliers/SuppliersList'
import EnvironmentsSystems from '@/pages/products/EnvironmentsSystems'
import ProductSubgroups from '@/pages/products/ProductSubgroups'
import PriceTables from '@/pages/products/PriceTables'
import FleetModule from '@/pages/fleet/FleetModule'
import EmployeesModule from '@/pages/employees/EmployeesModule'
import CostCenters from '@/pages/financial/CostCenters'
import InboundInvoicesModule from '@/pages/financial/InboundInvoicesModule'
import { ProjectsList } from '@/pages/financial/projects/ProjectsList'
import { ProjectDetailView } from '@/pages/financial/projects/ProjectDetailView'
import SerialNumbersModule from '@/pages/inventory/SerialNumbersModule'
import PontoJornadaPage from '@/pages/ponto/PontoJornadaPage'
import DpRhPage from '@/pages/dprh/DpRhPage'

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Public Approval & Shared Document Routes (sem autenticação).
              Todas envoltas em PublicPageErrorBoundary: qualquer erro de render
              mostra fallback amigável em vez de tela branca. */}
          <Route
            path="/proposta/:token"
            element={
              <PublicPageErrorBoundary>
                <PublicProposalApprovalPage />
              </PublicPageErrorBoundary>
            }
          />
          <Route
            path="/p/:token"
            element={
              <PublicPageErrorBoundary>
                <PublicProposalApprovalPage />
              </PublicPageErrorBoundary>
            }
          />

          {/* LGPD - Canal do Titular Público (acessível sem login) */}
          <Route
            path="/lgpd"
            element={
              <PublicPageErrorBoundary>
                <PublicLgpdChannelPage />
              </PublicPageErrorBoundary>
            }
          />
          <Route
            path="/canal-do-titular"
            element={
              <PublicPageErrorBoundary>
                <PublicLgpdChannelPage />
              </PublicPageErrorBoundary>
            }
          />

          {/* LGPD - Termo de Responsabilidade e Confidencialidade para Terceiros (sem login) */}
          <Route
            path="/termo-lgpd/:token"
            element={
              <PublicPageErrorBoundary>
                <PublicTermoResponsabilidadePage />
              </PublicPageErrorBoundary>
            }
          />

          {/* Public Auth Routes */}
          <Route element={<PublicRoute />}>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/confirm-email-change" element={<ConfirmEmailChange />} />
          </Route>

          {/* Protected Business ERP Routes */}
          <Route element={<ProtectedRoute />}>
            {/* Tela de Menu Inicial em Tela Cheia no Mobile */}
            <Route path="/inicio" element={<MobileMenuRoute />} />
            <Route path="/menu" element={<MobileMenuRoute />} />

            {/* Tela Hub do Diário de Bordo (celular) com 4 botões grandes empilhados */}
            <Route
              path="/diario-bordo"
              element={
                <ProtectedRoute requiredModule="frota" requiredAction="consultar">
                  <DiarioBordoMobileHub />
                </ProtectedRoute>
              }
            />

            {/* Lançamento de Despesas — recurso dedicado do módulo Operacional (mobile) */}
            <Route
              path="/operacional/despesas"
              element={
                <ProtectedRoute requiredModule="operacional" requiredAction="consultar">
                  <LancamentoDespesasPage />
                </ProtectedRoute>
              }
            />

            {/* Módulos em breve dos blocos (Projetos, Controle de Obras, Instaladores) */}
            <Route
              path="/projetos-comerciais"
              element={
                <EmBrevePage
                  title="Projetos"
                  description="O módulo de Projetos será configurado depois, conforme parâmetros da gestão comercial."
                  backPath="/inicio?bloco=comercial"
                />
              }
            />
            <Route
              path="/controle-obras"
              element={
                <EmBrevePage
                  title="Controle de Obras"
                  description="O módulo de Controle de Obras fará a apuração de custos das obras e será configurado em breve."
                  backPath="/inicio?bloco=operacional"
                />
              }
            />
            <Route
              path="/instaladores-parceiros"
              element={
                <EmBrevePage
                  title="Instaladores Parceiros"
                  description="O cadastro e credenciamento de Instaladores Parceiros / Instalações Periciais será configurado em breve."
                  backPath="/inicio?bloco=operacional"
                />
              }
            />

            <Route element={<Layout />}>
              {' '}
              <Route path="/" element={<RootRedirect />} />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute requiredModule="dashboard" requiredAction="consultar">
                    <Dashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/comercial"
                element={
                  <ProtectedRoute requiredModule="dashboard" requiredAction="consultar">
                    <Dashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/operacional"
                element={
                  <ProtectedRoute requiredModule="dashboard" requiredAction="consultar">
                    <Dashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/administrativo"
                element={
                  <ProtectedRoute requiredModule="dashboard" requiredAction="consultar">
                    <Dashboard />
                  </ProtectedRoute>
                }
              />
              {/* Clientes */}
              <Route
                path="/clientes"
                element={
                  <ProtectedRoute requiredModule="clientes" requiredAction="consultar">
                    <CustomersList />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/clientes/novo"
                element={
                  <ProtectedRoute requiredModule="clientes" requiredAction="incluir">
                    <CustomerForm />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/clientes/:id/editar"
                element={
                  <ProtectedRoute requiredModule="clientes" requiredAction="editar">
                    <CustomerForm />
                  </ProtectedRoute>
                }
              />
              {/* Produtos & Serviços */}
              <Route
                path="/produtos-servicos"
                element={
                  <ProtectedRoute requiredModule="produtos" requiredAction="consultar">
                    <ProductsList />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/produtos-servicos/novo"
                element={
                  <ProtectedRoute requiredModule="produtos" requiredAction="incluir">
                    <ProductForm />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/produtos-servicos/:id/editar"
                element={
                  <ProtectedRoute requiredModule="produtos" requiredAction="editar">
                    <ProductForm />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/produtos-servicos/grupos"
                element={
                  <ProtectedRoute requiredModule="grupos" requiredAction="consultar">
                    <ProductGroups />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/ambientes-sistemas"
                element={
                  <ProtectedRoute requiredModule="ambientes_sistemas" requiredAction="consultar">
                    <EnvironmentsSystems />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/subgrupos-produtos"
                element={<Navigate to="/produtos-servicos/grupos?tab=subgroups" replace />}
              />
              <Route
                path="/fornecedores"
                element={
                  <ProtectedRoute requiredModule="fornecedores" requiredAction="consultar">
                    <SuppliersList />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/tabelas-preco"
                element={
                  <ProtectedRoute requiredModule="produtos" requiredAction="consultar">
                    <PriceTables />
                  </ProtectedRoute>
                }
              />
              {/* Propostas Comerciais & Orçamentos Unificados */}
              <Route path="/orcamentos" element={<Navigate to="/propostas-contratos" replace />} />
              <Route
                path="/orcamentos/novo"
                element={<Navigate to="/propostas-contratos/novo" replace />}
              />
              <Route
                path="/orcamentos/:id/editar"
                element={
                  <ProtectedRoute requiredModule="propostas_contratos" requiredAction="editar">
                    <ProposalForm />
                  </ProtectedRoute>
                }
              />
              {/* Propostas Comerciais & Contratos */}
              <Route
                path="/propostas-contratos"
                element={
                  <ProtectedRoute requiredModule="propostas_contratos" requiredAction="consultar">
                    <ProposalsList />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/propostas-contratos/novo"
                element={
                  <ProtectedRoute requiredModule="propostas_contratos" requiredAction="incluir">
                    <ProposalForm />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/propostas-contratos/:id/editar"
                element={
                  <ProtectedRoute requiredModule="propostas_contratos" requiredAction="editar">
                    <ProposalForm />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/propostas-contratos/contratos"
                element={
                  <ProtectedRoute requiredModule="propostas_contratos" requiredAction="consultar">
                    <ContractsList />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/propostas-contratos/contratos/novo"
                element={
                  <ProtectedRoute requiredModule="propostas_contratos" requiredAction="incluir">
                    <ContractForm />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/propostas-contratos/contratos/:id/editar"
                element={
                  <ProtectedRoute requiredModule="propostas_contratos" requiredAction="editar">
                    <ContractForm />
                  </ProtectedRoute>
                }
              />
              {/* Ordens de Serviço */}
              <Route
                path="/ordens-servico"
                element={
                  <ProtectedRoute requiredModule="ordens_servico" requiredAction="consultar">
                    <ServiceOrdersList />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/ordens-servico/novo"
                element={
                  <ProtectedRoute requiredModule="ordens_servico" requiredAction="incluir">
                    <ServiceOrderForm />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/ordens-servico/:id/editar"
                element={
                  <ProtectedRoute requiredModule="ordens_servico" requiredAction="editar">
                    <ServiceOrderForm />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/frota"
                element={
                  <ProtectedRoute requiredModule="frota" requiredAction="consultar">
                    <FleetModule />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/funcionarios"
                element={
                  <ProtectedRoute requiredModule="funcionarios" requiredAction="consultar">
                    <EmployeesModule />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/ponto-jornada"
                element={
                  <ProtectedRoute requiredModule="ponto_jornada" requiredAction="consultar">
                    <PontoJornadaPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dp-rh"
                element={
                  <ProtectedRoute requiredModule="funcionarios" requiredAction="consultar">
                    <DpRhPage />
                  </ProtectedRoute>
                }
              />
              {/* Estoque */}
              <Route
                path="/estoque"
                element={
                  <ProtectedRoute requiredModule="estoque" requiredAction="consultar">
                    <InventoryOverview />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/estoque/movimentacoes"
                element={
                  <ProtectedRoute requiredModule="estoque" requiredAction="consultar">
                    <StockMovements />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/numeros-serie"
                element={
                  <ProtectedRoute requiredModule="estoque" requiredAction="consultar">
                    <SerialNumbersModule />
                  </ProtectedRoute>
                }
              />
              {/* Financeiro */}
              <Route
                path="/financeiro"
                element={
                  <ProtectedRoute requiredModule="financeiro" requiredAction="consultar">
                    <FinancialOverview />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/financeiro/faturas"
                element={
                  <ProtectedRoute requiredModule="financeiro" requiredAction="consultar">
                    <InvoicesList />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/financeiro/faturas/novo"
                element={
                  <ProtectedRoute requiredModule="financeiro" requiredAction="incluir">
                    <InvoiceForm />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/financeiro/faturas/:id/editar"
                element={
                  <ProtectedRoute requiredModule="financeiro" requiredAction="editar">
                    <InvoiceForm />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/financeiro/despesas"
                element={
                  <ProtectedRoute requiredModule="financeiro" requiredAction="consultar">
                    <ExpensesList />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/financeiro/despesas/novo"
                element={
                  <ProtectedRoute requiredModule="financeiro" requiredAction="incluir">
                    <ExpenseForm />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/financeiro/despesas/:id/editar"
                element={
                  <ProtectedRoute requiredModule="financeiro" requiredAction="editar">
                    <ExpenseForm />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/centros-custo"
                element={
                  <ProtectedRoute requiredModule="financeiro" requiredAction="consultar">
                    <CostCenters />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/financeiro/carteiras"
                element={
                  <ProtectedRoute requiredModule="financeiro" requiredAction="consultar">
                    <FinancialWallets />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/contabilidade"
                element={
                  <ProtectedRoute requiredModule="financeiro" requiredAction="consultar">
                    <AccountingPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/financeiro/contabilidade"
                element={<Navigate to="/contabilidade" replace />}
              />
              <Route
                path="/financeiro/projetos"
                element={
                  <ProtectedRoute requiredModule="financeiro" requiredAction="consultar">
                    <ProjectsList />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/financeiro/projetos/:id"
                element={
                  <ProtectedRoute requiredModule="financeiro" requiredAction="consultar">
                    <ProjectDetailView />
                  </ProtectedRoute>
                }
              />{' '}
              <Route
                path="/notas-compra"
                element={
                  <ProtectedRoute requiredModule="fiscal" requiredAction="consultar">
                    <InboundInvoicesModule />
                  </ProtectedRoute>
                }
              />
              {/* Fiscal & Notas Recebidas */}
              {/* Documentos Corporativos da Empresa */}
              <Route
                path="/documentos-empresa"
                element={
                  <ProtectedRoute requiredModule="configuracoes" requiredAction="consultar">
                    <DocumentosCorporativosPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/fiscal"
                element={
                  <ProtectedRoute requiredModule="fiscal" requiredAction="consultar">
                    <FiscalHubPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/notas-recebidas"
                element={
                  <ProtectedRoute requiredModule="fiscal" requiredAction="consultar">
                    <ReceivedInvoicesPage />
                  </ProtectedRoute>
                }
              />
              {/* LGPD - Gestão de Solicitações e Termos (Admin/Gestor) */}
              <Route
                path="/lgpd-gestao"
                element={
                  <ProtectedRoute requiredModule="configuracoes" requiredAction="consultar">
                    <LgpdManagementPage />
                  </ProtectedRoute>
                }
              />
              {/* Configurações - LGPD (política de privacidade + aceites registrados) */}
              <Route
                path="/configuracoes/lgpd"
                element={
                  <ProtectedRoute requiredModule="configuracoes" requiredAction="consultar">
                    <LgpdPage />
                  </ProtectedRoute>
                }
              />
              {/* Configurações */}
              <Route
                path="/configuracoes"
                element={
                  <ProtectedRoute requiredModule="configuracoes" requiredAction="consultar">
                    <SettingsPage />
                  </ProtectedRoute>
                }
              />
              {/* Assistente Inteligente IA Skip Cloud (bloqueado para Contratado) */}
              <Route
                path="/assistente"
                element={
                  <ProtectedRoute requiredModule="dashboard" requiredAction="consultar">
                    <AssistantPage />
                  </ProtectedRoute>
                }
              />
            </Route>
          </Route>

          {/* 404 Catch-All */}
          <Route path="*" element={<NotFound />} />
        </Routes>
        <Toaster />
      </AuthProvider>
    </BrowserRouter>
  )
}
