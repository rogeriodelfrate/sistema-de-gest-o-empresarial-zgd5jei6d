import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import PublicProposalApprovalPage from './PublicProposalApprovalPage'

describe('PublicProposalApprovalPage', () => {
  const sampleToken = 'LpLGnk1CcOaWs8sIwBI6McBcyfvaMlJb'

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders proposal details when token is valid', async () => {
    const mockProposalData = {
      ok: true,
      proposal: {
        id: 'prop-123',
        numero: '262/26',
        versao: '1.6',
        descricao: 'ESTACIONAMENTO (E/S) - TAG VEICULAR',
        valor: 10905.61,
        data: '2026-10-08',
        validade: '2026-10-23',
        status: 'Enviada',
        cliente: {
          id: 'cust-1',
          nome_razao: 'Condomínio Residencial Parque',
          documento: '12.345.678/0001-90',
        },
        empresa: {
          nome: 'RD ENGENHARIA E SEGURANÇA LTDA',
          cnpj: '34.324.237/0001-40',
        },
        items: [
          {
            id: 'it-1',
            ambiente: 'Portaria',
            grupo_nome: 'CFTV',
            nome_item: 'Antena Leitora TAG Veicular',
            quantidade: 2,
            preco_unitario: 1500,
            desconto_percentual: 0,
            subtotal: 3000,
            tipo_item: 'produto',
          },
        ],
        vendedor: {
          name: 'Consultor Técnico RD',
          email: 'consultor@rd-engseg.com',
        },
      },
    }

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes(`/backend/v1/rd/public/propostas/${sampleToken}`)) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockProposalData),
        } as Response)
      }
      return Promise.reject(new Error(`Unexpected fetch URL: ${url}`))
    })

    render(
      <MemoryRouter initialEntries={[`/proposta/${sampleToken}`]}>
        <Routes>
          <Route path="/proposta/:token" element={<PublicProposalApprovalPage />} />
        </Routes>
      </MemoryRouter>,
    )

    // Spinner inicial
    expect(screen.getByText(/Carregando Proposta Comercial/i)).toBeInTheDocument()

    // Aguardar carregamento da proposta
    await waitFor(() => {
      expect(screen.getByText(/262\/26/i)).toBeInTheDocument()
    })

    expect(screen.getByText(/Condomínio Residencial Parque/i)).toBeInTheDocument()
    expect(screen.getByText(/ESTACIONAMENTO \(E\/S\) - TAG VEICULAR/i)).toBeInTheDocument()
    expect(screen.getByText(/Antena Leitora TAG Veicular/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Aceitar Proposta/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Recusar/i })).toBeInTheDocument()
  })

  it('renders error banner when proposal is not found', async () => {
    global.fetch = vi.fn().mockImplementation(() => {
      return Promise.resolve({
        ok: false,
        json: () =>
          Promise.resolve({ ok: false, message: 'Proposta não encontrada ou link inválido.' }),
      } as Response)
    })

    render(
      <MemoryRouter initialEntries={['/proposta/token-invalido']}>
        <Routes>
          <Route path="/proposta/:token" element={<PublicProposalApprovalPage />} />
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText(/Proposta Não Encontrada/i)).toBeInTheDocument()
    })
    expect(screen.getByText(/Proposta não encontrada ou link inválido/i)).toBeInTheDocument()
  })
})
