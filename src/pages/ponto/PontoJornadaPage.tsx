import React, { useState } from 'react'
import {
  Clock,
  CalendarCheck,
  ShieldCheck,
  Smartphone,
  FileSpreadsheet,
  AlertCircle,
  HelpCircle,
  CheckCircle2,
  Lock,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/AuthContext'
import { MobilePunchView } from './MobilePunchView'
import { ManagerTimeMirrorView } from './ManagerTimeMirrorView'
import { TimeBankView } from './TimeBankView'

export default function PontoJornadaPage() {
  const { user, canManagePonto, isFuncionarioOnly } = useAuth()
  // Se for gestor/admin inicia no espelho ou na marcação
  const [activeTab, setActiveTab] = useState<string>('marcacao')

  return (
    <div className="space-y-6">
      {/* CABEÇALHO DO MÓDULO PONTO & JORNADA (MTE 671/2021) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
              <Clock className="w-6 h-6 text-teal-600 dark:text-teal-400" />
              Ponto &amp; Jornada
            </h1>
            <Badge className="bg-teal-500/20 text-teal-700 dark:text-teal-300 border border-teal-500/30 text-[10px] font-bold">
              Portaria MTE 671/2021
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Controle de horário móvel (PWA), identificação por selfie, geolocalização e espelho
            imutável.
          </p>
        </div>

        {/* INDICADOR DE CONFORMIDADE NORMATIVA */}
        <div className="flex items-center gap-2">
          <div className="hidden md:flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-300">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Encadeamento Criptográfico SHA-256</span>
          </div>
        </div>
      </div>

      {/* NAVEGAÇÃO POR ABAS: MARCAÇÃO PELO CELULAR vs. ESPELHO DE PONTO vs. BANCO DE HORAS */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <TabsList className="grid grid-cols-3 w-full max-w-lg h-10 p-1 bg-slate-100 dark:bg-slate-800">
            <TabsTrigger
              value="marcacao"
              className="text-xs font-bold gap-1.5 data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-teal-600 data-[state=active]:shadow-xs"
            >
              <Smartphone className="w-4 h-4" />
              <span className="truncate">Bater Ponto</span>
            </TabsTrigger>
            <TabsTrigger
              value="espelho"
              className="text-xs font-bold gap-1.5 data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-teal-600 data-[state=active]:shadow-xs"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span className="truncate">Espelho MTE</span>
            </TabsTrigger>
            <TabsTrigger
              value="banco"
              className="text-xs font-bold gap-1.5 data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-teal-600 data-[state=active]:shadow-xs"
            >
              <Clock className="w-4 h-4" />
              <span className="truncate">Banco de Horas</span>
            </TabsTrigger>
          </TabsList>

          {canManagePonto && (
            <Badge
              variant="outline"
              className="hidden sm:inline-flex text-[11px] text-slate-500 border-slate-300"
            >
              {activeTab === 'banco'
                ? 'Gestão de Banco de Horas'
                : activeTab === 'espelho'
                  ? 'Modo Gestor / RH Ativo'
                  : 'Ponto Eletrônico Ativo'}
            </Badge>
          )}
        </div>

        {/* ABA 1: MARCAÇÃO PELO CELULAR */}
        <TabsContent value="marcacao" className="mt-0 focus-visible:outline-hidden">
          <MobilePunchView />
        </TabsContent>

        {/* ABA 2: ESPELHO DE PONTO (GESTOR / VISUALIZAÇÃO MENSAL) */}
        <TabsContent value="espelho" className="mt-0 focus-visible:outline-hidden">
          <ManagerTimeMirrorView />
        </TabsContent>

        {/* ABA 3: BANCO DE HORAS (SALDOS, COMPENSAÇÕES, AUDITORIA E PRAZOS) */}
        <TabsContent value="banco" className="mt-0 focus-visible:outline-hidden">
          <TimeBankView />
        </TabsContent>
      </Tabs>
    </div>
  )
}
