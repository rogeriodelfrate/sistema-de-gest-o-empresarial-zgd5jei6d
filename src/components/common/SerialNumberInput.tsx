import React, { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { QrCode, ScanLine } from 'lucide-react'
import { BarcodeScannerModal } from './BarcodeScannerModal'

export interface SerialNumberInputProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  required?: boolean
  id?: string
  name?: string
  className?: string
  autoFocus?: boolean
  title?: string
  onBlur?: () => void
}

/**
 * Campo de Número de Série com suporte híbrido:
 * - Digitação manual direta via teclado
 * - Botão de escaneamento de QR Code / Código de barras via câmera do celular
 * - Tratamento de permissão de câmera negada com fallback manual
 * - Alvo de toque grande e ergonômico no mobile (Agenda Boa)
 */
export const SerialNumberInput: React.FC<SerialNumberInputProps> = ({
  value,
  onChange,
  placeholder = 'Ex: SN-CAM-9842 ou RDE-2025-000001',
  disabled = false,
  required = false,
  id,
  name,
  className = '',
  autoFocus = false,
  title = 'Número de Série',
  onBlur,
}) => {
  const [scannerOpen, setScannerOpen] = useState(false)

  const handleScanSuccess = (code: string) => {
    // Código escaneado preenche o campo (em maiúsculas para uniformidade)
    onChange(code.toUpperCase())
  }

  return (
    <>
      <div className="relative flex items-center gap-1.5 w-full">
        <Input
          id={id}
          name={name}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          autoFocus={autoFocus}
          className={`h-9 sm:h-9 min-h-[38px] text-xs font-mono font-bold pr-11 bg-white ${className}`}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={disabled}
          onClick={() => setScannerOpen(true)}
          title="Ler QR Code ou Código de Barras com a câmera"
          className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7 text-teal-700 hover:text-teal-900 hover:bg-teal-50 border-teal-300"
        >
          <ScanLine className="h-4 w-4" />
        </Button>
      </div>

      {scannerOpen && (
        <BarcodeScannerModal
          open={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onScan={handleScanSuccess}
          title={`Escanear ${title}`}
          description="Aponte a câmera para o QR Code ou código de barras da etiqueta/caixa do equipamento"
          placeholderManual="Ou digite o número de série manualmente..."
        />
      )}
    </>
  )
}

export default SerialNumberInput
