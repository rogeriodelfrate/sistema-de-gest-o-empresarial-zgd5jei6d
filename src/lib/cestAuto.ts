// src/lib/cestAuto.ts
// Preenchimento automático de CEST + sujeito_a_st — Convênio ICMS 142/2018
// (Anexos II, XIII e XX). Mesmo enquadramento aplicado em base pela migration
// 1765800000004_products_cest_backfill e reforçado no backend por
// pocketbase/hooks/products_cest_auto.pb.js (a fonte de verdade no servidor
// espelha a mesma tabela; aqui é a camada de UX do formulário).
import type { ProductModel } from '@/types/erp'

/** Mapa NCM (8 dígitos, só números) → CEST de 7 dígitos (formato XX.XXX.XX). */
export const CEST_POR_NCM: Readonly<Record<string, string>> = {
  '85381000': '12.005.00', // 8538.10.00 — quadros de comando / caixas de passagem (Anexo XIII)
  '85442000': '12.007.00', // 8544.20.00 — cabo coaxial (Anexo XIII — fios e cabos p/ uso elétrico)
  '85444900': '12.007.00', // 8544.49.00 — cabo UTP / outros condutores c/ peças de conexão (Anexo XIII)
  '85258913': '21.107.00', // 8525.89.13 — câmeras de televisão / segurança (Anexo XX)
  '85311090': '21.114.00', // 8531.10.90 — centrais de alarme p/ proteção contra roubo (Anexo XX)
}

/** Anexo XIII: posição 8536 inteira → CEST 12.004.00. */
export const POSICAO_8536_CEST = '12.004.00'

/** Normaliza NCM: mantém apenas dígitos ("8544.20.00" → "85442000"). */
export function normalizarNcm(valor: string | null | undefined): string {
  return String(valor ?? '')
    .replace(/\D/g, '')
    .trim()
}

/** Resolve o CEST correspondente ao NCM normalizado ('' = fora dos anexos). */
export function resolverCestPorNcm(ncmNormalizado: string | null | undefined): string {
  const digits = normalizarNcm(ncmNormalizado)
  if (digits.length < 7) return ''
  const exato = CEST_POR_NCM[digits]
  if (exato) return exato
  if (digits.length === 8 && digits.startsWith('8536')) return POSICAO_8536_CEST
  return ''
}

export interface CestAutoResult {
  cest: string
  sujeito_a_st: boolean
}

/**
 * Preenchimento automático (strict, sem any): dado o estado do formulário e o
 * CEST original carregado do banco, decide o que gravar.
 * - CEST digitado manualmente (diferente do original) → manual prevalece.
 * - NCM em anexo → CEST automático + sujeito_a_st = true.
 * - NCM fora dos anexos → mantém o que já está (nunca apaga marcação).
 */
export function calcularCestAutomatico(
  formData: Pick<ProductModel, 'ncm' | 'cest' | 'sujeito_a_st'> & { tipo?: string },
  cestOriginal: string,
): CestAutoResult {
  const cestEnviado = String(formData.cest ?? '').trim()
  const manualEditado = Boolean(cestOriginal) && cestEnviado !== String(cestOriginal).trim()
  if (manualEditado) {
    return { cest: cestEnviado, sujeito_a_st: formData.sujeito_a_st ?? false }
  }

  const cestAutomatico = resolverCestPorNcm(formData.ncm)
  if (cestAutomatico) {
    return { cest: cestAutomatico, sujeito_a_st: true }
  }
  // Fora dos anexos: mantém o que já estava (nunca apaga).
  return { cest: cestEnviado, sujeito_a_st: formData.sujeito_a_st ?? false }
}
