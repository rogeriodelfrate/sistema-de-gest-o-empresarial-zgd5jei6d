import { pb } from '@/lib/pocketbase/client'
import type { EmployeeAtestadoModel } from '@/types/erp'

export interface MedicalCertificateModel {
  id: string
  funcionario: string
  data: string
  dias: number
  arquivo?: string
  observacao?: string
  cid?: string
  medico_crm?: string
  registrado_por?: string
  data_registro?: string
  visto: boolean
  visto_por?: string
  visto_em?: string
  created?: string
  updated?: string
  expand?: {
    funcionario?: {
      id: string
      name?: string
      nome_completo?: string
      cargo?: string
      cpf?: string
    }
    registrado_por?: {
      id: string
      name?: string
      email?: string
    }
  }
}

export async function createMedicalCertificate(data: {
  funcionarioId: string
  data: string
  dias: number
  arquivo?: File | null
  observacao?: string
  cid?: string
  medicoCrm?: string
  registradoPorId?: string
}): Promise<MedicalCertificateModel> {
  const fd = new FormData()
  fd.append('funcionario', data.funcionarioId)
  fd.append('data', data.data)
  fd.append('dias', String(data.dias || 1))
  if (data.observacao) fd.append('observacao', data.observacao.trim())
  if (data.cid) fd.append('cid', data.cid.trim().toUpperCase())
  if (data.medicoCrm) fd.append('medico_crm', data.medicoCrm.trim())
  if (data.registradoPorId) fd.append('registrado_por', data.registradoPorId)
  fd.append('data_registro', new Date().toISOString())
  fd.append('visto', 'false')

  if (data.arquivo) {
    fd.append('arquivo', data.arquivo)
  }

  // Cria na coleção medical_certificates
  const created = await pb.collection('medical_certificates').create<MedicalCertificateModel>(fd)

  // Espelha também em employee_atestados para manter compatibilidade com registros históricos legados
  try {
    const fdAtestado = new FormData()
    fdAtestado.append('funcionario', data.funcionarioId)
    fdAtestado.append('data_inicio', data.data)
    fdAtestado.append('dias_afastamento', String(data.dias || 1))
    fdAtestado.append('cid', data.cid ? data.cid.trim().toUpperCase() : '')
    fdAtestado.append('medico_crm', data.medicoCrm ? data.medicoCrm.trim() : '')
    fdAtestado.append('observacoes', data.observacao ? data.observacao.trim() : '')
    fdAtestado.append('status', 'Pendente')
    fdAtestado.append('visto', 'false')
    if (data.arquivo) {
      fdAtestado.append('arquivo_comprovante', data.arquivo)
    }
    await pb.collection('employee_atestados').create<EmployeeAtestadoModel>(fdAtestado)
  } catch (err) {
    console.warn('Falha informativa ao espelhar em employee_atestados:', err)
  }

  return created
}

export async function listPendingMedicalCertificates(): Promise<MedicalCertificateModel[]> {
  try {
    return await pb.collection('medical_certificates').getFullList<MedicalCertificateModel>({
      filter: 'visto = false',
      sort: '-created',
      expand: 'funcionario,registrado_por',
    })
  } catch (err) {
    console.warn('Erro ao buscar atestados pendentes de ciência:', err)
    return []
  }
}

export async function listAllMedicalCertificates(options?: {
  funcionarioId?: string
}): Promise<MedicalCertificateModel[]> {
  try {
    const filters: string[] = []
    if (options?.funcionarioId) {
      filters.push(`funcionario = "${options.funcionarioId}"`)
    }
    return await pb.collection('medical_certificates').getFullList<MedicalCertificateModel>({
      filter: filters.length > 0 ? filters.join(' && ') : undefined,
      sort: '-data,-created',
      expand: 'funcionario,registrado_por',
    })
  } catch (err) {
    console.warn('Erro ao listar atestados médicos:', err)
    return []
  }
}

export async function acknowledgeMedicalCertificate(
  id: string,
  gestorNome: string,
): Promise<MedicalCertificateModel> {
  const nowIso = new Date().toISOString()
  const updated = await pb.collection('medical_certificates').update<MedicalCertificateModel>(id, {
    visto: true,
    visto_por: gestorNome,
    visto_em: nowIso,
  })

  // Se houver registro correspondente em employee_atestados, marca ciência também
  try {
    const list = await pb.collection('employee_atestados').getList(1, 5, {
      filter: `funcionario = "${updated.funcionario}" && visto = false`,
      sort: '-created',
    })
    for (const item of list.items) {
      await pb.collection('employee_atestados').update(item.id, {
        visto: true,
        visto_por: gestorNome,
        visto_em: nowIso,
      })
    }
  } catch (err) {
    console.warn('Erro ao atualizar ciência em employee_atestados:', err)
  }

  return updated
}

export function getMedicalCertificateFileUrl(cert: MedicalCertificateModel): string | null {
  if (!cert.arquivo) return null
  return pb.files.getUrl(cert, cert.arquivo)
}
