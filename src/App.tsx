import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from '@/contexts/AuthContext'
import { ProtectedRoute, PublicRoute } from '@/components/ProtectedRoute'
import Layout from '@/components/Layout'
import { Toaster } from '@/components/ui/toaster'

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

import InventoryOverview from '@/pages/inventory/InventoryOverview'
import StockMovements from '@/pages/inventory/StockMovements'

import FinancialOverview from '@/pages/financial/FinancialOverview'
import InvoicesList from '@/pages/financial/InvoicesList'
import InvoiceForm from '@/pages/financial/InvoiceForm'
import ExpensesList from '@/pages/financial/ExpensesList'
import ExpenseForm from '@/pages/financial/ExpenseForm'

import FiscalModule from '@/pages/fiscal/FiscalModule'
import SettingsPage from '@/pages/settings/SettingsPage'
import NotFound from '@/pages/NotFound'

// Novos Módulos RD
import SuppliersList from '@/pages/suppliers/SuppliersList'
import EnvironmentsSystems from '@/pages/products/EnvironmentsSystems'
import ProductSubgroups from '@/pages/products/ProductSubgroups'
import PriceTables from '@/pages/products/PriceTables'
import FleetModule from '@/pages/fleet/FleetModule'
import EmployeesModule from '@/pages/employees/EmployeesModule'
import CostCenters from '@/pages/financial/CostCenters'
import InboundInvoicesModule from '@/pages/financial/InboundInvoicesModule'
import SerialNumbersModule from '@/pages/inventory/SerialNumbersModule'

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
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
            <Route element={<Layout />}>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />

              {/* Clientes */}
              <Route path="/clientes" element={<CustomersList />} />
              <Route path="/clientes/novo" element={<CustomerForm />} />
              <Route path="/clientes/:id/editar" element={<CustomerForm />} />

              {/* Produtos & Serviços */}
              <Route path="/produtos-servicos" element={<ProductsList />} />
              <Route path="/produtos-servicos/novo" element={<ProductForm />} />
              <Route path="/produtos-servicos/:id/editar" element={<ProductForm />} />
              <Route path="/produtos-servicos/grupos" element={<ProductGroups />} />
              <Route path="/ambientes-sistemas" element={<EnvironmentsSystems />} />
              <Route
                path="/subgrupos-produtos"
                element={<Navigate to="/produtos-servicos/grupos?tab=subgroups" replace />}
              />
              <Route path="/fornecedores" element={<SuppliersList />} />
              <Route path="/tabelas-preco" element={<PriceTables />} />

              {/* Propostas Comerciais & Orçamentos Unificados */}
              <Route path="/orcamentos" element={<Navigate to="/propostas-contratos" replace />} />
              <Route
                path="/orcamentos/novo"
                element={<Navigate to="/propostas-contratos/novo" replace />}
              />
              <Route path="/orcamentos/:id/editar" element={<ProposalForm />} />

              {/* Propostas Comerciais & Contratos */}
              <Route path="/propostas-contratos" element={<ProposalsList />} />
              <Route path="/propostas-contratos/novo" element={<ProposalForm />} />
              <Route path="/propostas-contratos/:id/editar" element={<ProposalForm />} />
              <Route path="/propostas-contratos/contratos" element={<ContractsList />} />
              <Route path="/propostas-contratos/contratos/novo" element={<ContractForm />} />
              <Route path="/propostas-contratos/contratos/:id/editar" element={<ContractForm />} />

              {/* Ordens de Serviço */}
              <Route path="/ordens-servico" element={<ServiceOrdersList />} />
              <Route path="/ordens-servico/novo" element={<ServiceOrderForm />} />
              <Route path="/ordens-servico/:id/editar" element={<ServiceOrderForm />} />
              <Route path="/frota" element={<FleetModule />} />
              <Route path="/funcionarios" element={<EmployeesModule />} />

              {/* Estoque */}
              <Route path="/estoque" element={<InventoryOverview />} />
              <Route path="/estoque/movimentacoes" element={<StockMovements />} />
              <Route path="/numeros-serie" element={<SerialNumbersModule />} />

              {/* Financeiro */}
              <Route path="/financeiro" element={<FinancialOverview />} />
              <Route path="/financeiro/faturas" element={<InvoicesList />} />
              <Route path="/financeiro/faturas/novo" element={<InvoiceForm />} />
              <Route path="/financeiro/faturas/:id/editar" element={<InvoiceForm />} />
              <Route path="/financeiro/despesas" element={<ExpensesList />} />
              <Route path="/financeiro/despesas/novo" element={<ExpenseForm />} />
              <Route path="/financeiro/despesas/:id/editar" element={<ExpenseForm />} />
              <Route path="/centros-custo" element={<CostCenters />} />
              <Route path="/notas-compra" element={<InboundInvoicesModule />} />

              {/* Fiscal */}
              <Route path="/fiscal" element={<FiscalModule />} />

              {/* Configurações */}
              <Route path="/configuracoes" element={<SettingsPage />} />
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
