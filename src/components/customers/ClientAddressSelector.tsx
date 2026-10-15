import React, { useEffect, useState } from 'react'
import { ClientAddressModel } from '@/types/erp'
import { listClientAddresses, formatAddressDisplay } from '@/services/clientAddressService'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { MapPin, Loader2, Building } from 'lucide-react'

export interface ClientAddressSelectorProps {
  clienteId?: string | null
  value?: string | null
  onChange: (addressId: string, addressObj?: ClientAddressModel | null) => void
  label?: string
  required?: boolean
  disabled?: boolean
  className?: string
  showDetailCard?: boolean
  autoSelectPrincipalWhenMultiple?: boolean
  helperText?: string
}

export function ClientAddressSelector({
  clienteId,
  value,
  onChange,
  label = 'Unidade / Endereço do Cliente',
  required = false,
  disabled = false,
  className = '',
  showDetailCard = true,
  autoSelectPrincipalWhenMultiple = true,
  helperText = 'Indique a unidade específica deste atendimento para constar no documento.',
}: ClientAddressSelectorProps) {
  const [addresses, setAddresses] = useState<ClientAddressModel[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let isMounted = true
    if (!clienteId) {
      setAddresses([])
      onChange('', null)
      return
    }

    setLoading(true)
    listClientAddresses(clienteId)
      .then((data) => {
        if (!isMounted) return
        setAddresses(data)

        // Se tem mais de 1 endereço e ainda não há seleção (ou seleção atual não pertence ao cliente)
        if (data.length > 1) {
          const exists = data.find((a) => a.id === value)
          if (!exists && autoSelectPrincipalWhenMultiple) {
            const principal = data.find((a) => a.e_principal) || data[0]
            if (principal) {
              onChange(principal.id, principal)
            }
          } else if (exists) {
            onChange(exists.id, exists)
          }
        } else if (data.length === 1) {
          // Quando tem 1 só endereço, define como selecionado no background para gravação e relatórios
          const single = data[0]
          if (value !== single.id) {
            onChange(single.id, single)
          }
        } else {
          // Nenhum endereço cadastrado
          if (value) {
            onChange('', null)
          }
        }
      })
      .catch((err) => {
        console.warn('Erro ao carregar endereços do cliente:', err)
        if (isMounted) setAddresses([])
      })
      .finally(() => {
        if (isMounted) setLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [clienteId])

  // Se o cliente não foi selecionado ou tem no máximo 1 endereço, não exibe o seletor visual
  if (!clienteId || addresses.length <= 1) {
    return null
  }

  const selectedAddr = addresses.find((a) => a.id === value) || null

  return (
    <div
      className={`p-3 rounded-lg border border-teal-200 bg-teal-50/40 space-y-2 animate-in fade-in ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
        <Label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
          <Building className="h-3.5 w-3.5 text-teal-700" />
          <span>{label}</span>
          {required && <span className="text-rose-500 font-bold">*</span>}
          <Badge className="bg-teal-700 text-white text-[10px] px-1.5 py-0 font-semibold ml-1">
            {addresses.length} Unidades
          </Badge>
        </Label>
        {helperText && <span className="text-[11px] text-slate-500">{helperText}</span>}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-slate-500 py-1">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-600" />
          Carregando unidades do cliente...
        </div>
      ) : (
        <div className="space-y-1.5">
          <Select
            value={value || ''}
            disabled={disabled}
            onValueChange={(val) => {
              const matched = addresses.find((a) => a.id === val) || null
              onChange(val, matched)
            }}
          >
            <SelectTrigger className="h-9 text-xs bg-white font-medium border-teal-300 focus:border-teal-500">
              <SelectValue placeholder="Selecione a unidade / endereço correspondente..." />
            </SelectTrigger>
            <SelectContent>
              {addresses.map((addr) => (
                <SelectItem key={addr.id} value={addr.id} className="text-xs">
                  <span className="font-semibold text-slate-900">{addr.nome_unidade}</span>
                  {addr.e_principal && (
                    <span className="ml-1.5 text-[10px] bg-teal-100 text-teal-800 font-bold px-1.5 py-0.5 rounded">
                      Principal / Sede
                    </span>
                  )}
                  {addr.cidade && (
                    <span className="text-slate-500 ml-1.5">
                      — {addr.cidade}
                      {addr.uf ? `/${addr.uf}` : ''} ({addr.bairro || addr.logradouro || 'Endereço'}
                      )
                    </span>
                  )}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {showDetailCard && selectedAddr && (
            <div className="text-[11px] text-slate-600 bg-white p-2 rounded border border-slate-200 flex flex-wrap items-center justify-between gap-1 shadow-2xs">
              <div className="flex-1 min-w-[200px]">
                <span className="font-semibold text-slate-800">{selectedAddr.nome_unidade}: </span>
                <span>{formatAddressDisplay(selectedAddr) || 'Sem logradouro detalhado'}</span>
                {selectedAddr.contato_nome && (
                  <span className="text-blue-700 block font-medium mt-0.5">
                    Contato Local: {selectedAddr.contato_nome}{' '}
                    {selectedAddr.contato_telefone ? `(${selectedAddr.contato_telefone})` : ''}
                  </span>
                )}
              </div>
              {selectedAddr.latitude != null &&
                selectedAddr.longitude != null &&
                (selectedAddr.latitude !== 0 || selectedAddr.longitude !== 0) && (
                  <span className="text-teal-700 font-mono text-[10px] bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200 shrink-0 flex items-center gap-1">
                    <MapPin className="h-3 w-3" />
                    GPS: {selectedAddr.latitude.toFixed(5)}, {selectedAddr.longitude.toFixed(5)}
                  </span>
                )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
export default ClientAddressSelector
