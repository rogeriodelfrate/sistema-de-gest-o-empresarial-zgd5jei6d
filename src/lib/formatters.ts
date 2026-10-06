// Utilitários de formatação e máscaras padrão pt-BR para o mini-ERP

export function formatCurrency(value: number | string | null | undefined): string {
  const num = typeof value === 'string' ? parseFloat(value) : (value ?? 0)
  if (isNaN(num)) return 'R$ 0,00'
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num)
}

export function formatPercent(value: number | string | null | undefined): string {
  const num = typeof value === 'string' ? parseFloat(value) : (value ?? 0)
  if (isNaN(num)) return '0,00%'
  return `${num.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}%`
}

export function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return '-'
  try {
    const d = new Date(dateString)
    if (isNaN(d.getTime())) return '-'
    return d.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
  } catch {
    return '-'
  }
}

export function formatDateTime(dateString: string | null | undefined): string {
  if (!dateString) return '-'
  try {
    const d = new Date(dateString)
    if (isNaN(d.getTime())) return '-'
    return d.toLocaleString('pt-BR')
  } catch {
    return '-'
  }
}

export function formatCPFCNPJ(value: string | null | undefined): string {
  if (!value) return ''
  const clean = value.replace(/\D/g, '')
  if (clean.length <= 11) {
    return clean
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2')
      .slice(0, 14)
  }
  return clean
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2')
    .slice(0, 18)
}

export function formatCEP(value: string | null | undefined): string {
  if (!value) return ''
  const clean = value.replace(/\D/g, '')
  return clean.replace(/^(\d{5})(\d)/, '$1-$2').slice(0, 9)
}

export function formatPhone(value: string | null | undefined): string {
  if (!value) return ''
  const clean = value.replace(/\D/g, '')
  if (clean.length <= 10) {
    return clean.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3').slice(0, 14)
  }
  return clean.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3').slice(0, 15)
}

export function formatNCM(value: string | null | undefined): string {
  if (!value) return ''
  const clean = value.replace(/\D/g, '')
  return clean.replace(/^(\d{4})(\d{2})(\d{2})/, '$1.$2.$3').slice(0, 10)
}

export function formatCNAE(value: string | null | undefined): string {
  if (!value) return ''
  const clean = value.replace(/\D/g, '')
  if (clean.length <= 4) return clean
  if (clean.length <= 5) return clean.replace(/^(\d{4})(\d)/, '$1-$2')
  return clean.replace(/^(\d{4})(\d)(\d{0,2})/, '$1-$2/$3').slice(0, 9)
}
