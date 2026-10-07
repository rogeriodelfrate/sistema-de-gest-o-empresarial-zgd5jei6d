import React, { useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react'
import { rdLogoUrl } from '@/assets/logo'

export default function ConfirmEmailChange() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''
  const [loading, setLoading] = useState(true)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const confirm = async () => {
      if (!token) {
        setError('Token de alteração de e-mail ausente.')
        setLoading(false)
        return
      }

      try {
        await pb.collection('users').confirmEmailChange(token, '')
        setSuccess(true)
      } catch (err: any) {
        setError(err?.message || 'Falha ao confirmar a alteração do e-mail.')
      } finally {
        setLoading(false)
      }
    }
    confirm()
  }, [token])

  return (
    <div className="flex min-h-screen bg-slate-50 items-center justify-center p-6">
      <Card className="w-full max-w-md border-slate-200 shadow-xl bg-white text-center">
        <CardHeader className="space-y-1 pb-4">
          <div className="flex justify-center mb-2">
            <div className="h-12 w-12 rounded-xl bg-white p-1 flex items-center justify-center border border-slate-200 shadow-xs overflow-hidden">
              <img
                src={rdLogoUrl}
                alt="Logo RD Engenharia & Segurança"
                className="max-h-full max-w-full object-contain"
              />
            </div>
          </div>
          <CardTitle className="text-xl font-bold tracking-tight text-slate-900">
            Confirmação de Novo E-mail
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-4 py-4">
          {loading && (
            <div className="flex flex-col items-center gap-2 py-4">
              <Loader2 className="h-8 w-8 animate-spin text-teal-700" />
              <span className="text-xs text-slate-500">Confirmando novo endereço de e-mail...</span>
            </div>
          )}

          {!loading && success && (
            <div className="flex flex-col items-center gap-3">
              <CheckCircle2 className="h-10 w-10 text-emerald-600" />
              <p className="text-sm text-slate-700 font-medium">
                Seu e-mail foi atualizado com sucesso! Por favor, faça login novamente com as novas
                credenciais.
              </p>
              <Link to="/login" className="w-full mt-2">
                <Button className="w-full bg-teal-700 hover:bg-teal-800 text-white">
                  Ir para o Login
                </Button>
              </Link>
            </div>
          )}

          {!loading && error && (
            <div className="flex flex-col items-center gap-3">
              <AlertCircle className="h-10 w-10 text-rose-600" />
              <p className="text-xs text-rose-700">{error}</p>
              <Link to="/login" className="w-full mt-2">
                <Button variant="outline" className="w-full">
                  Voltar ao Login
                </Button>
              </Link>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
