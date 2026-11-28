// route_provider_emit.js — PLACEHOLDER DE RESTAURAÇÃO (NÃO é o hook de emissão fiscal)
// =====================================================================================
// O corpo original (~4.600 linhas: POST /backend/v1/fiscal/emit, integração Focus NFS-e/NF-e,
// validações, retenção de ISS, desdobramento produto/serviço) foi PERDIDO por corrupção do
// working tree (arquivo truncado em 449 linhas, resto de conflito de merge).
//
// POR QUE ESTE PLACEHOLDER EXISTE:
// 1. O arquivo truncado tinha ERRO DE SINTAXE e TRAVAVA O DEPLOY DE TODOS os hooks do
//    backend — inclusive route_nfse_substitutiva.js, que está íntegro e validado.
// 2. O JSVM executava (ou abortava) a emissão em ~4ms SEM resposta textual — falha opaca.
//    Aqui, qualquer tentativa de emissão recebe 503 COM MENSAGEM EXPLÍCITA: nada é enviado
//    ao provedor, nada é gravado, nada é simulado.
//
// PROIBIDO reconstruir o corpo de emissão por inferência (decisão do projeto: divergência
// silenciosa em endpoint fiscal é pior que estado indisponível).
//
// RESTAURAÇÃO REAL (fora do builder, usuário/dev com acesso ao git):
//   git show v0.0.839:pocketbase/hooks/route_provider_emit.js > pocketbase/hooks/route_provider_emit.js
//   (v0.0.839 = última versão com o arquivo íntegro e emissão funcionando em produção)
// Depois: run_qa → deploy_backend → prova de vida do POST /backend/v1/fiscal/emit.
/* eslint-disable */
// @ts-nocheck

routerAdd(
  'POST',
  '/backend/v1/fiscal/emit',
  (e) => {
    console.error(
      '[FISCAL_EMIT][INDISPONIVEL] POST /backend/v1/fiscal/emit recusado: o hook de emissão ' +
        'fiscal está em RESTAURAÇÃO (corpo original perdido por corrupção). Nenhuma nota foi ' +
        'emitida nem enviada ao provedor. Restaurar via git v0.0.839.',
    )
    return e.json(503, {
      ok: false,
      error:
        'Emissão de notas fiscais temporariamente INDISPONÍVEL: o hook fiscal (route_provider_emit) está em restauração. ' +
        'Nenhuma nota foi emitida, enviada ao provedor ou gravada. Acione o suporte — a emissão volta com a restauração do hook (git v0.0.839).',
      codigo: 'HOOK_FISCAL_EM_RESTAURACAO',
    })
  },
  $apis.requireAuth(),
)
