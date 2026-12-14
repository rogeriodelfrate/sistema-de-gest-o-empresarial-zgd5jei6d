/// <reference path="../pb_data/types.d.ts" />

/**
 * Hook de proteção do vínculo MATRIZ / FILIAL de clientes (customers).
 *
 * Regras (cadeia de UM nível — matriz -> filiais, sem hierarquia profunda):
 * 1. Um cliente não pode ser filial de si mesmo (cliente_matriz = próprio id).
 * 2. Um cliente que JÁ é filial de outro não pode se tornar matriz de um
 *    terceiro (a matriz de um cliente é sempre um cliente sem matriz própria).
 * 3. Ao desvincular (cliente_matriz vazio), nada é bloqueado.
 *
 * Frontend valida igual; este hook é a rede server-side contra API direta.
 * Handlers JSVM não veem globais de outros arquivos — lógica 100% inline.
 */

onRecordCreate((e) => {
  var matrizId = e.record.get('cliente_matriz')
  if (!matrizId) {
    e.next()
    return
  }
  matrizId = String(matrizId)

  if (matrizId === e.record.id) {
    throw new BadRequestError(
      'Um cliente não pode ser filial de si mesmo. Selecione outro cliente como matriz.',
    )
  }

  try {
    var matriz = e.app.findRecordById('customers', matrizId)
    var matrizDaMatriz = matriz.get('cliente_matriz')
    if (matrizDaMatriz && String(matrizDaMatriz).trim() !== '') {
      throw new BadRequestError(
        'O cliente selecionado como matriz já é filial de outro cliente. A estrutura permite apenas um nível: matriz -> filiais.',
      )
    }
  } catch (err) {
    // BadRequestError nossa deve propagar; erro de busca (id inexistente) deixa o PocketBase recusar a relation
    if (err && err.message && String(err.message).indexOf('filial de outro cliente') !== -1) {
      throw err
    }
  }

  e.next()
}, 'customers')

onRecordUpdate((e) => {
  var matrizId = e.record.get('cliente_matriz')
  if (!matrizId) {
    e.next()
    return
  }
  matrizId = String(matrizId)

  if (matrizId === e.record.id) {
    throw new BadRequestError(
      'Um cliente não pode ser filial de si mesmo. Selecione outro cliente como matriz.',
    )
  }

  try {
    var matriz = e.app.findRecordById('customers', matrizId)
    var matrizDaMatriz = matriz.get('cliente_matriz')
    if (matrizDaMatriz && String(matrizDaMatriz).trim() !== '') {
      throw new BadRequestError(
        'O cliente selecionado como matriz já é filial de outro cliente. A estrutura permite apenas um nível: matriz -> filiais.',
      )
    }
  } catch (err) {
    if (err && err.message && String(err.message).indexOf('filial de outro cliente') !== -1) {
      throw err
    }
  }

  e.next()
}, 'customers')

onRecordDelete((e) => {
  // Excluir uma matriz com filiais vinculadas quebraria o vínculo silenciosamente
  // (relation com cascadeDelete=false vira campo vazio). Bloqueia para forçar a
  // desvinculação consciente das filiais primeiro.
  var filiais = null
  try {
    filiais = e.app.findRecordsByFilter('customers', 'cliente_matriz = {:id}', '', 1, 0, {
      id: e.record.id,
    })
  } catch (_err) {
    filiais = null
  }
  if (filiais && filiais.length > 0) {
    throw new BadRequestError(
      'Este cliente é matriz de ' +
        filiais.length +
        ' ou mais filiais. Desvincule as filiais antes de excluir (ou exclua-as primeiro).',
    )
  }
  e.next()
}, 'customers')
