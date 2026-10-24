import React, { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Loader2, MapPin, CheckCircle2, AlertCircle } from 'lucide-react'
import { formatCEP } from '@/lib/formatters'
import { lookupCepAndCoordinates, CepAddressResult } from '@/services/cepService'
import { toast } from '@/hooks/use-toast'

export interface CepSmartInputProps {
  value: string
  onChange: (val: string) => void
  onAddressResolved?: (res: CepAddressResult) => void
  currentAddress?: {
    logradouro?: string
    numero?: string
    bairro?: string
    cidade?: string
    uf?: string
  }
  label?: string
  required?: boolean
  disabled?: boolean
  className?: string
  inputClassName?: string
  buttonClassName?: string
  autoTriggerOnComplete?: boolean
  showStatusBanner?: boolean
}

export const CepSmartInput: React.FC<CepSmartInputProps> = ({
  value,
  onChange,
  onAddressResolved,
  currentAddress,
  label = 'CEP',
  required = false,
  disabled = false,
  className = '',
  inputClassName = '',
  buttonClassName = '',
  autoTriggerOnComplete = true,
  showStatusBanner = true,
}) => {
  const [isSearching, setIsSearching] = useState(false)
  const [searchStatus, setSearchStatus] = useState<
    'idle' | 'success_geo' | 'success_address' | 'not_found' | 'error'
  >('idle')
  const [lastSearchedCep, setLastSearchedCep] = useState('')

  const handleSearch = async (cepToSearch: string) => {
    const clean = cepToSearch.replace(/\D/g, '')
    if (clean.length !== 8) {
      if (clean.length > 0) {
        toast({
          title: 'CEP incompleto',
          description: 'Informe os 8 dígitos numéricos do CEP.',
          variant: 'destructive',
        })
      }
      return
    }

    if (isSearching) return
    setIsSearching(true)
    setSearchStatus('idle')

    try {
      const result = await lookupCepAndCoordinates(clean, {
        logradouroAtual: currentAddress?.logradouro,
        numeroAtual: currentAddress?.numero,
        bairroAtual: currentAddress?.bairro,
        cidadeAtual: currentAddress?.cidade,
        ufAtual: currentAddress?.uf,
      })

      setLastSearchedCep(clean)

      if (result.sucessoEndereco) {
        if (result.sucessoCoordenadas) {
          setSearchStatus('success_geo')
          toast({
            title: 'Endereço e Coordenadas Encontrados',
            description: `${result.logradouro ? `${result.logradouro}, ` : ''}${result.cidade} - ${result.uf} (Lat: ${result.latitude?.toFixed(4)}, Lon: ${result.longitude?.toFixed(4)})`,
          })
        } else {
          setSearchStatus('success_address')
          toast({
            title: 'Endereço Localizado',
            description: `${result.logradouro ? `${result.logradouro}, ` : ''}${result.cidade} - ${result.uf}`,
          })
        }

        if (onAddressResolved) {
          onAddressResolved(result)
        }
      } else {
        setSearchStatus('not_found')
        toast({
          title: 'CEP não encontrado',
          description:
            'Não localizamos o endereço automaticamente. Preencha os campos manualmente.',
        })
      }
    } catch (err) {
      console.error('Erro na busca de CEP:', err)
      setSearchStatus('error')
    } finally {
      setIsSearching(false)
    }
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatCEP(e.target.value)
    onChange(formatted)

    const clean = formatted.replace(/\D/g, '')
    if (autoTriggerOnComplete && clean.length === 8 && clean !== lastSearchedCep) {
      handleSearch(clean)
    }
  }

  const handleBlur = () => {
    const clean = value.replace(/\D/g, '')
    if (clean.length === 8 && clean !== lastSearchedCep) {
      handleSearch(clean)
    }
  }

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex items-center justify-between">
        <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
          <span>{label}</span>
          {required && <span className="text-rose-500">*</span>}
        </Label>
        {isSearching && (
          <span className="text-[10px] text-teal-700 flex items-center gap-1">
            <Loader2 className="h-3 w-3 animate-spin text-teal-600" />
            Buscando rua e coordenadas...
          </span>
        )}
      </div>

      <div className="relative flex items-center gap-1.5">
        <div className="relative flex-1">
          <Input
            value={value}
            onChange={handleChange}
            onBlur={handleBlur}
            placeholder="00000-000"
            disabled={disabled}
            className={`h-9 text-xs font-mono pr-8 ${inputClassName}`}
            maxLength={9}
          />
          <div className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400">
            {isSearching ? (
              <span title="Buscando endereço e coordenadas...">
                <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
              </span>
            ) : searchStatus === 'success_geo' ? (
              <span title="Endereço e coordenadas obtidos">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </span>
            ) : searchStatus === 'success_address' ? (
              <span title="Endereço obtido">
                <CheckCircle2 className="h-4 w-4 text-teal-600" />
              </span>
            ) : searchStatus === 'not_found' ? (
              <span title="CEP não encontrado na base">
                <AlertCircle className="h-4 w-4 text-amber-500" />
              </span>
            ) : (
              <MapPin className="h-3.5 w-3.5 text-slate-400" />
            )}
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || isSearching || value.replace(/\D/g, '').length !== 8}
          onClick={() => handleSearch(value)}
          className={`h-9 px-2.5 text-xs text-slate-700 hover:text-teal-700 ${buttonClassName}`}
          title="Buscar endereço e coordenadas para este CEP"
        >
          {isSearching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Buscar'}
        </Button>
      </div>

      {showStatusBanner && searchStatus === 'success_geo' && (
        <p className="text-[10px] text-emerald-700 flex items-center gap-1">
          <CheckCircle2 className="h-3 w-3 inline shrink-0" />
          Endereço e coordenadas (latitude/longitude) preenchidos automaticamente.
        </p>
      )}

      {showStatusBanner && searchStatus === 'success_address' && (
        <p className="text-[10px] text-teal-700 flex items-center gap-1">
          <CheckCircle2 className="h-3 w-3 inline shrink-0" />
          Endereço preenchido automaticamente (coordenadas pendentes de geocodificação ou ajuste
          manual).
        </p>
      )}

      {showStatusBanner && searchStatus === 'not_found' && (
        <p className="text-[10px] text-amber-700 flex items-center gap-1">
          <AlertCircle className="h-3 w-3 inline shrink-0" />
          CEP não localizado automaticamente. Preencha os dados do endereço manualmente.
        </p>
      )}
    </div>
  )
}
