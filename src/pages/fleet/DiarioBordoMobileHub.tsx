import React, { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import {
  Play,
  MapPin,
  CheckCircle2,
  Fuel,
  ArrowLeft,
  Car,
  Clock,
  Navigation2,
  Info,
  LogOut,
  AlertTriangle,
  RotateCw,
  Droplet,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { rdLogoUrl } from '@/assets/logo'
import { resolveCompanyLogoUrl, handleCompanyLogoError } from '@/lib/companyLogo'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import { CompanySettingsModel, VehicleModel, VehicleUsageLogType } from '@/types/erp'
import {
  listVehicles,
  getUserActiveVehicleSession,
  ActiveVehicleSession,
} from '@/services/vehicleFleetService'
import VehicleUsageLogDialog from '@/components/fleet/VehicleUsageLogDialog'
import VehicleRefuelingDialog from '@/components/fleet/VehicleRefuelingDialog'
import VehicleOilChangeDialog from '@/components/fleet/VehicleOilChangeDialog'
import { fetchAllKnownLocations, type KnownLocation } from '@/services/geolocationService'
import { RegisterSinistroModal } from '@/components/fleet/RegisterSinistroModal'
import { BUILD_INFO } from '@/lib/pwa-register'
import { AboutDialog } from '@/components/AboutDialog'
import { FleetNavigationActions } from '@/components/fleet/FleetNavigationActions'
import { useToast } from '@/hooks/use-toast'

export default function DiarioBordoMobileHub() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()

  const [companyLogo, setCompanyLogo] = useState<string>(rdLogoUrl)
  const [companyName, setCompanyName] = useState<string>('RD ENGENHARIA E SEGURANÇA')
  const [vehicles, setVehicles] = useState<VehicleModel[]>([])
  const [activeSession, setActiveSession] = useState<ActiveVehicleSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [aboutOpen, setAboutOpen] = useState(false)

  // Diálogos de ação do Diário de Bordo
  const [usageDialogOpen, setUsageDialogOpen] = useState(false)
  const [usageDialogType, setUsageDialogType] = useState<VehicleUsageLogType>('Início de Trajeto')
  const [refuelDialogOpen, setRefuelDialogOpen] = useState(false)
  const [oilChangeDialogOpen, setOilChangeDialogOpen] = useState(false)
  const [sinistroModalOpen, setSinistroModalOpen] = useState(false)

  // Locais conhecidos (clientes/unidades/fornecedores) p/ coordenada salva do destino
  const [knownLocationsHub, setKnownLocationsHub] = useState<KnownLocation[]>([])
  useEffect(() => {
    let isMounted = true
    fetchAllKnownLocations().then((locs) => {
      if (isMounted) setKnownLocationsHub(locs)
    })
    return () => {
      isMounted = false
    }
  }, [])

  // Buscar logo oficial e configurações da empresa
  useEffect(() => {
    const fetchCompanyData = async () => {
      try {
        const res = await pb.collection('company_settings').getFullList<CompanySettingsModel>({
          filter: 'singleton_key = "only"',
        })
        if (res.length > 0) {
          setCompanyLogo(resolveCompanyLogoUrl(res[0].logo_url))
          if (res[0].nome && res[0].nome.trim()) {
            setCompanyName(res[0].nome.trim())
          }
        }
      } catch {
        // fallback já preenchido
      }
    }
    fetchCompanyData()
  }, [])

  // Carregar veículos e sessão ativa do usuário
  const loadFleetData = async () => {
    try {
      setLoading(true)
      const [vRes, sRes] = await Promise.all([
        listVehicles().catch(() => []),
        user?.id ? getUserActiveVehicleSession(user.id).catch(() => null) : Promise.resolve(null),
      ])
      setVehicles(vRes)
      setActiveSession(sRes)
    } catch (err) {
      console.warn('Erro ao carregar dados do Diário de Bordo:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadFleetData()
  }, [user?.id])

  // Abertura com validação do diálogo de uso
  const handleOpenAction = (tipo: VehicleUsageLogType) => {
    if (tipo === 'Chegada a Destino') {
      if (!activeSession) {
        toast({
          title: 'Nenhum trajeto em andamento',
          description: 'Inicie um trajeto antes de registrar a chegada.',
        })
      }
      setUsageDialogType('Chegada a Destino')
      setUsageDialogOpen(true)
      return
    }

    if (tipo === 'Fim de Trajeto') {
      if (!activeSession) {
        toast({
          title: 'Nenhum trajeto em andamento',
          description: 'Não há veículo em uso para devolução neste momento.',
        })
      }
      setUsageDialogType('Fim de Trajeto')
      setUsageDialogOpen(true)
      return
    }

    // Início de Trajeto
    setUsageDialogType('Início de Trajeto')
    setUsageDialogOpen(true)
  }

  const handleOpenRefuel = () => {
    setRefuelDialogOpen(true)
  }

  const handleOpenSinistro = () => {
    setSinistroModalOpen(true)
  }

  const handleLogSuccess = () => {
    loadFleetData()
  }

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col selection:bg-teal-500 selection:text-white">
      {/* Topbar com logo oficial da empresa + Menu Principal + versão + logout */}
      <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-slate-800 bg-[#0F172A]/95 px-4 backdrop-blur shadow-md">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-white p-1 border border-slate-700 shadow-sm flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src={companyLogo}
              alt="RD Gestão"
              className="max-h-full max-w-full object-contain"
              onError={handleCompanyLogoError}
            />
          </div>

          <div className="flex flex-col">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-black tracking-tight text-white leading-tight">
                RD Gestão
              </span>
              <span className="text-xs text-slate-500">|</span>
              <Link
                to="/inicio"
                className="text-xs font-semibold text-teal-400 hover:text-teal-300 underline underline-offset-2"
              >
                Menu Principal
              </Link>
            </div>
            <span className="text-[10px] text-slate-400 font-medium truncate max-w-[200px]">
              {companyName}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setAboutOpen(true)}
            className="h-8 px-2.5 text-xs text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700/60 bg-slate-800/40 flex items-center gap-1.5 shrink-0"
            title="Sobre o Sistema e Versão do Build"
          >
            <Info className="h-3.5 w-3.5 text-teal-400" />
            <span className="font-mono text-[10px] text-teal-300">v{BUILD_INFO.version}</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={logout}
            className="text-slate-400 hover:text-rose-400 hover:bg-slate-800 h-8 w-8 shrink-0"
            title="Sair do sistema"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </header>

      {/* Sub-barra de contexto com botão de voltar para o bloco Operacional */}
      <div className="bg-slate-800/60 border-b border-slate-800 px-4 py-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('/inicio?bloco=operacional')}
          className="flex items-center gap-1.5 text-xs text-slate-300 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-teal-400" />
          <span className="font-medium">Voltar ao Operacional</span>
        </button>
        <Link
          to="/frota?tab=diario"
          className="text-[11px] font-semibold text-teal-300 hover:underline flex items-center gap-1"
        >
          <Car className="h-3.5 w-3.5" />
          <span>Ver Frota Completa</span>
        </Link>
      </div>

      {/* Conteúdo Principal do Hub Diário de Bordo */}
      <main className="flex-1 p-4 pb-12 max-w-md mx-auto w-full space-y-4">
        {/* Título grande no topo: "Diário de Bordo" exatamente como no desenho */}
        <div className="pt-2">
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2">
            Diário de Bordo
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Apontamento de quilometragem, rotas, paradas e abastecimento da frota
          </p>
        </div>

        {/* Card de Sessão Ativa (se houver veículo em uso) */}
        {activeSession && (
          <div className="rounded-xl border border-blue-500/40 bg-gradient-to-r from-blue-950/80 via-slate-800 to-slate-900 p-3.5 text-xs space-y-2.5 shadow-md">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-400 animate-ping" />
                <span className="font-bold text-blue-200">Trajeto em Andamento</span>
              </div>
              <Badge className="bg-blue-500/20 text-blue-300 border-blue-400/40 font-mono text-[10px]">
                {activeSession.vehicle.placa}
              </Badge>
            </div>

            <div className="grid grid-cols-2 gap-2 text-slate-300">
              <div>
                <span className="text-[10px] text-slate-400 block uppercase">Veículo</span>
                <span className="font-semibold text-white">
                  {activeSession.vehicle.marca_modelo}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block uppercase">Km Inicial</span>
                <span className="font-mono font-bold text-white">
                  {(activeSession.initialKm || activeSession.currentKm || 0).toLocaleString(
                    'pt-BR',
                  )}{' '}
                  km
                </span>
              </div>
            </div>

            {activeSession.lastLogDestino && (
              <div className="pt-1 border-t border-slate-700/60">
                <span className="text-[10px] text-slate-400 block uppercase">Destino atual</span>
                <span className="font-medium text-slate-100 line-clamp-1">
                  {activeSession.lastLogDestino}
                </span>
              </div>
            )}

            {/* Ações GPS para o destino em curso.
                Falha B: coordenada SALVA do local conhecido tem prioridade; só
                cai para endereço textual se não houver coordenada salva. */}
            {activeSession.lastLogDestino &&
              (() => {
                const locSalva = activeSession.lastLogDestinoConhecidoId
                  ? knownLocationsHub.find((l) => l.id === activeSession.lastLogDestinoConhecidoId)
                  : undefined
                return (
                  <FleetNavigationActions
                    target={{
                      title: locSalva?.label || locSalva?.nome || activeSession.lastLogDestino,
                      addressText:
                        locSalva?.enderecoTexto ||
                        activeSession.lastLogDestinoTexto ||
                        activeSession.lastLogDestino,
                      latitude: locSalva?.latitude ?? activeSession.lastLogDestinoLatitude,
                      longitude: locSalva?.longitude ?? activeSession.lastLogDestinoLongitude,
                    }}
                    variant="card"
                    showAppOpenNotice={false}
                  />
                )
              })()}
          </div>
        )}

        {/* OS 4 BOTÕES GRANDES EMPILHADOS — EXATAMENTE COMO NO DESENHO "AJUSTE DIARIO DE BORDO" */}
        <div className="space-y-3 pt-1">
          {/* 1. Iniciar Trajeto (ou Retomar Trajeto caso já exista sessão ativa) — Azul */}
          <button
            type="button"
            onClick={() => handleOpenAction('Início de Trajeto')}
            className="w-full min-h-[72px] px-5 py-3.5 rounded-2xl bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-500 hover:to-blue-600 active:scale-[0.99] transition-all text-white shadow-lg shadow-blue-950/40 border border-blue-400/40 flex items-center justify-between gap-4 text-left"
          >
            <div className="flex items-center gap-4">
              <div className="h-12 w-12 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center shrink-0 shadow-inner">
                <Play className="h-6 w-6 text-white fill-white" />
              </div>
              <div className="flex flex-col">
                <span className="text-lg font-black tracking-tight text-white leading-tight">
                  {activeSession ? 'Retomar Trajeto' : 'Iniciar Trajeto'}
                </span>
                <span className="text-xs text-blue-100/90 font-medium mt-0.5">
                  Km inicial + destino
                </span>
              </div>
            </div>
            <span className="text-xs font-mono font-bold bg-white/20 px-2 py-1 rounded-lg">1</span>
          </button>

          {/* 2. Registrar Chegada — Laranja */}
          <button
            type="button"
            onClick={() => handleOpenAction('Chegada a Destino')}
            className="w-full min-h-[72px] px-5 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 active:scale-[0.99] transition-all text-white shadow-lg shadow-orange-950/40 border border-amber-300/40 flex items-center justify-between gap-4 text-left"
          >
            <div className="flex items-center gap-4">
              <div className="h-12 w-12 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center shrink-0 shadow-inner">
                <Navigation2 className="h-6 w-6 text-white" />
              </div>
              <div className="flex flex-col">
                <span className="text-lg font-black tracking-tight text-white leading-tight">
                  Registrar Chegada
                </span>
                <span className="text-xs text-amber-100/90 font-medium mt-0.5">
                  Km na chegada + destino
                </span>
              </div>
            </div>
            <span className="text-xs font-mono font-bold bg-white/20 px-2 py-1 rounded-lg">2</span>
          </button>

          {/* 3. Finalizar Trajeto — Verde */}
          <button
            type="button"
            onClick={() => handleOpenAction('Fim de Trajeto')}
            className="w-full min-h-[72px] px-5 py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 active:scale-[0.99] transition-all text-white shadow-lg shadow-emerald-950/40 border border-emerald-400/40 flex items-center justify-between gap-4 text-left"
          >
            <div className="flex items-center gap-4">
              <div className="h-12 w-12 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center shrink-0 shadow-inner">
                <CheckCircle2 className="h-6 w-6 text-white" />
              </div>
              <div className="flex flex-col">
                <span className="text-lg font-black tracking-tight text-white leading-tight">
                  Finalizar Trajeto
                </span>
                <span className="text-xs text-emerald-100/90 font-medium mt-0.5">
                  Devolução do veículo, km final e avarias
                </span>
              </div>
            </div>
            <span className="text-xs font-mono font-bold bg-white/20 px-2 py-1 rounded-lg">3</span>
          </button>

          {/* 4 e 5: Abastecer e Troca de Óleo lado a lado */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* 4. Abastecer — Vermelho / Laranja Avermelhado */}
            <button
              type="button"
              onClick={handleOpenRefuel}
              className="w-full min-h-[72px] px-5 py-3.5 rounded-2xl bg-gradient-to-r from-rose-600 to-orange-700 hover:from-rose-500 hover:to-orange-600 active:scale-[0.99] transition-all text-white shadow-lg shadow-rose-950/40 border border-rose-400/40 flex items-center justify-between gap-4 text-left"
            >
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center shrink-0 shadow-inner">
                  <Fuel className="h-6 w-6 text-white" />
                </div>
                <div className="flex flex-col">
                  <span className="text-lg font-black tracking-tight text-white leading-tight">
                    Abastecer
                  </span>
                  <span className="text-xs text-rose-100/90 font-medium mt-0.5">
                    Km, R$, L e foto
                  </span>
                </div>
              </div>
              <span className="text-xs font-mono font-bold bg-white/20 px-2 py-1 rounded-lg">
                4
              </span>
            </button>

            {/* 5. Troca de Óleo — Âmbar / Dourado */}
            <button
              type="button"
              onClick={() => setOilChangeDialogOpen(true)}
              className="w-full min-h-[72px] px-5 py-3.5 rounded-2xl bg-gradient-to-r from-amber-600 to-yellow-700 hover:from-amber-500 hover:to-yellow-600 active:scale-[0.99] transition-all text-white shadow-lg shadow-amber-950/40 border border-amber-400/40 flex items-center justify-between gap-4 text-left"
            >
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center shrink-0 shadow-inner">
                  <Droplet className="h-6 w-6 text-white" />
                </div>
                <div className="flex flex-col">
                  <span className="text-lg font-black tracking-tight text-white leading-tight">
                    Troca de Óleo
                  </span>
                  <span className="text-xs text-amber-100/90 font-medium mt-0.5">
                    Marca, tipo, km e foto
                  </span>
                </div>
              </div>
              <span className="text-xs font-mono font-bold bg-white/20 px-2 py-1 rounded-lg">
                5
              </span>
            </button>
          </div>

          {/* Lançamento de Despesas NÃO pertence ao Frota/abastecimento: o botão dedicado
              ficou no bloco Operacional do Menu Mobile (MobileMenuPage > operacionalCards). */}
        </div>

        {/* Rodapé ergonômico com atalho para histórico e avarias */}
        <div className="pt-4 border-t border-slate-800 space-y-2">
          <div className="text-[11px] text-slate-400 text-center flex items-center justify-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-teal-400" />
            <span>Fluxos com leitura fresca de GPS, divergência 500m e rodízio SP ativos</span>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate('/frota?tab=diario')}
              className="h-10 text-xs border-slate-700 bg-slate-800/60 hover:bg-slate-800 text-slate-200"
            >
              <Clock className="h-3.5 w-3.5 mr-1 text-teal-400" />
              Histórico de Viagens
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate('/frota?tab=despesas')}
              className="h-10 text-xs border-slate-700 bg-slate-800/60 hover:bg-slate-800 text-slate-200"
            >
              <Fuel className="h-3.5 w-3.5 mr-1 text-amber-400" />
              Despesas &amp; Combustível
            </Button>
          </div>

          {/* Atalho seguro e acessível para registrar sinistro/avaria pelo condutor em viagem */}
          <div className="pt-2">
            <button
              type="button"
              onClick={handleOpenSinistro}
              className="w-full py-2.5 px-3 rounded-xl bg-rose-950/40 hover:bg-rose-950/70 border border-rose-500/30 text-rose-200 flex items-center justify-between text-xs transition-colors"
            >
              <span className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
                Registrar Sinistro ou Avaria da Viagem
              </span>
              <span className="text-[10px] bg-rose-500/20 text-rose-300 border border-rose-500/30 px-2 py-0.5 rounded-full font-mono">
                Câmera / Fotos
              </span>
            </button>
          </div>
        </div>
      </main>

      {/* Diálogo Completo do Apontamento do Veículo (Iniciar, Chegada, Fim) */}
      <VehicleUsageLogDialog
        open={usageDialogOpen}
        onClose={() => setUsageDialogOpen(false)}
        onSuccess={handleLogSuccess}
        defaultType={usageDialogType}
        vehicles={vehicles}
        userId={user?.id || ''}
        selectedVehicleId={activeSession?.vehicle.id}
        activeSession={activeSession}
      />

      {/* Diálogo de Abastecimento (Km, R$, Litros e Foto) */}
      <VehicleRefuelingDialog
        open={refuelDialogOpen}
        onClose={() => setRefuelDialogOpen(false)}
        onSuccess={handleLogSuccess}
        vehicles={vehicles}
        userId={user?.id || ''}
        selectedVehicleId={activeSession?.vehicle.id}
      />

      {/* Diálogo de Troca de Óleo (Marca, Tipo, Km, Intervalo e Foto) */}
      <VehicleOilChangeDialog
        open={oilChangeDialogOpen}
        onClose={() => setOilChangeDialogOpen(false)}
        onSuccess={handleLogSuccess}
        vehicles={vehicles}
        userId={user?.id || ''}
        selectedVehicleId={activeSession?.vehicle.id}
      />

      {/* Modal de Registro de Sinistro / Avaria pelo Condutor / Gestão */}
      {sinistroModalOpen && user?.id && (
        <RegisterSinistroModal
          open={sinistroModalOpen}
          onOpenChange={setSinistroModalOpen}
          vehicles={vehicles}
          currentUser={{
            id: user.id,
            name: user.name || user.email || 'Condutor',
            role: (user as any)?.role || 'Tecnico',
          }}
          preselectedVehicleId={activeSession?.vehicle?.id}
          onSuccess={handleLogSuccess}
        />
      )}

      {/* Modal Sobre o Sistema */}
      <AboutDialog
        open={aboutOpen}
        onOpenChange={setAboutOpen}
        companyLogo={companyLogo}
        companyName={companyName}
      />
    </div>
  )
}
