import React, { useState } from 'react'
import { FileText, AlertCircle, Clock, Sparkles, Lock, Calendar, Layers } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

export function DpContratosPlaceholder() {
  return (
    <div className="max-w-3xl mx-auto py-8 space-y-6">
      <Card className="border-amber-200/80 bg-amber-50/40 shadow-xs">
        <CardHeader className="text-center pb-3">
          <div className="mx-auto h-12 w-12 rounded-full bg-amber-100 flex items-center justify-center text-amber-700 mb-2 border border-amber-300">
            <Clock className="h-6 w-6" />
          </div>
          <Badge className="w-fit mx-auto bg-amber-600 text-white font-bold text-xs">
            Em Definição
          </Badge>
          <CardTitle className="text-lg font-bold text-slate-900 mt-2">
            Contratos de Trabalho
          </CardTitle>
          <CardDescription className="text-xs text-slate-600 max-w-md mx-auto">
            Conforme alinhamento com a diretoria, este módulo encontra-se em fase de estruturação e
            revisão jurídica dos modelos padrão de contratação da RD Engenharia.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-xs text-slate-700 max-w-lg mx-auto">
          <div className="p-4 rounded-xl bg-white border border-amber-200/80 space-y-2">
            <h5 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
              <FileText className="h-4 w-4 text-amber-600" />
              Escopo Futuro do Módulo:
            </h5>
            <ul className="list-disc pl-5 space-y-1 text-slate-600">
              <li>Modelos de contrato CLT (experiência, prazo indeterminado, teletrabalho).</li>
              <li>Contratos de Prestação de Serviços (PJ / Terceirizados).</li>
              <li>Termo de Estágio e Acordos de Prorrogação.</li>
              <li>Assinatura digital via link público direto aos colaboradores.</li>
            </ul>
          </div>

          <div className="text-center text-[11px] text-slate-400">
            Nenhuma funcionalidade provisória foi gerada para evitar inconsistências jurídicas. O
            espaço já está reservado no menu DP / RH.
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
