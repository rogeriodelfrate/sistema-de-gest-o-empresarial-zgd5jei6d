# Plano: Reestruturação Fiscal — módulo Fiscal como hub de notas (3 seções)

> Registro de necessidade futura (usuário). Regra registrada no painel Combinados
> (categoria Fiscal, ordem 45): "Módulo de emissão de notas pertence à área Fiscal, não ao Financeiro".
> Este documento é o plano de execução pronto — nada muda no comportamento atual até que
> cada fase seja executada em rodada própria. A regra do Combinados NÃO é alterada neste plano.

## Ponto de restauração

- **Ponto de restauração = v0.0.743** — retrato completo do sistema atual, com QA 100% verde.
- Como os dados NÃO migram (reorganização de interface, banco único), reverter o código para
  esse commit devolve o sistema exatamente como está hoje.
- As provas não re-executam no rollback (rodam só no apply da migration), então o rollback
  não tem efeito colateral sobre os dados.
- **Regra: cada fase commita a própria versão ANTES da próxima fase começar.** Isso cria
  pontos intermediários de volta fase a fase — ex.: se a Fase 2 der errado, volta-se à
  versão pós-Fase 1, não ao início.

## Regra de gate

- **Nenhuma fase entra sem QA verde e commit da fase anterior.** Isso garante que existe
  sempre um degrau estável de restauração: se a fase atual der errado, o rollback é para a
  versão commitada da fase anterior, nunca para um estado não commitado.

## Princípios (regras permanentes do projeto)

- Toda correção é estrutural e vale para todo o sistema, nunca restrita a um caso.
- Extensão por novos módulos; não alterar funções validadas; entrega modular (uma peça por rodada, nunca encerrar com build quebrado).
- Prova obrigatória: simulação com dados reais respondendo valido=true no backend implantado antes de dizer pronto.
- Dados NÃO migram: a coleção invoices e todo o backend (hooks, cron, route_provider_emit) ficam intocados — a mudança é de NAVEGAÇÃO/ORIGEM DE TELA apenas. Isso elimina risco de travar o processo fiscal.
- Fluxos provados (cron LC 116, locação CFOP 5658, duplicatas_json, reajuste, "à vista" só em OS/propostas) não podem regredir — as provas deles rodam de novo em cada fase.
- Uma fase por rodada; nunca encerrar rodada com build quebrado.

## Fase 1 — Módulo Fiscal como hub de 3 seções (1 rodada)

Estrutura aprovada pelo usuário, replicando a organização do aplicativo mobile. O item
"Fiscal" no menu lateral (entre "Ordens de Serviço" e "Estoque") passa a ser o HUB do módulo,
com 3 seções:

1. **Notas Emitidas** — a central de emissão que hoje está no Financeiro, movida para o
   Fiscal: emissão de nota, lista de notas emitidas/em autorização, histórico, cancelamento,
   DANFE/visualização de XML e as configurações fiscais (provedor Nuvem Fiscal/Focus NFe/eNotas,
   credenciais, NCM, CFOP, códigos de serviço LC 116).
2. **Notas Recebidas (DF-e)** — a tela completa que já existe em /notas-recebidas
   (sincronização, manifestação, XML, PDF, 3 automações) ganha um lar claro como seção do
   módulo, sem ser reescrita.
3. **Rastreio de Notas** — consulta de situação na Focus + histórico de protocolo, hoje
   espalhado, reunido em uma seção própria.

Aproveitar o que já existe (reatribuindo rotas, sem reescrever componentes):

- `FiscalModule.tsx` em `/fiscal` (hoje central de configuração do provedor + rascunhos) vira
  a base do hub.
- A tela de notas recebidas completa (sincronização, manifestação, XML, PDF, 3 automações)
  é mantida como está e passada a seção 2.
- O menu passa a ter o módulo Fiscal como hub; o Financeiro fica para a Fase 2.

Prova da fase: navegação funciona, emissão de teste em ambiente de simulação responde
valido=true, nenhuma rota quebrada.

## Fase 2 — Financeiro fica só com o financeiro (1 rodada)

- A aba Financeiro mantém: contas a receber (duplicatas/recebíveis), contas a pagar/despesas, fluxo de caixa, conciliação.
- As faturas-mãe (invoices) permanecem visíveis no Financeiro APENAS na perspectiva financeira (valores, vencimentos, recebimentos — incluindo duplicatas_json), sem botões de emissão fiscal.
- Todo botão/ação de emissão, reemitir, cancelar nota migra para o módulo Fiscal.

## Fase 3 — Atalhos cruzados (1 rodada, opcional)

- No recebível do Financeiro, link "ver nota fiscal" que abre o documento no módulo Fiscal; no documento do Fiscal, link "ver recebíveis" que abre no Financeiro.

## Cuidados críticos (checar em cada fase)

- Cron de contratos (emissão automática na virada) não depende de rota de frontend — confirmar que nada nele referencia telas movidas.
- Fluxos provados que NÃO podem regredir: agrupamento LC 116 (proposta/OS e cron), locação como NF-e com CFOP 5658/6558, ICMS interestadual 7%/12%, contratos vencendo pelo dia_vencimento, duplicatas_json gravado como array direto, "à vista = 7 dias" só em OS/propostas.
- As provas desses fluxos rodam de novo em cada fase (no apply da migration, nunca re-executam em rollback).
- Emitir a cada fase QA verde + prova no banco real; nunca commitar com QA vermelho.
- A cada fase, commit da própria versão antes da próxima começar (ponto de restauração intermediário).

## Pendências que a reestruturação NÃO resolve

- Envio real do aviso de reajuste e busca da alíquota oficial: ficam para quando o envio automático for ativado.
