# ADR-004 — Engine Anagu como processo separado

## Status

Aprovada.

## Data

2026-08-01

## Contexto

O Anagu IA precisa utilizar uma LLM open source que poderá executar tanto na máquina local quanto em uma VPS.

Acoplar a execução da IA diretamente ao processo Electron dificultaria:

- Atualização da Engine
- Troca de runtime
- Execução remota
- Reutilização por outros clientes
- Isolamento de falhas
- Observabilidade
- Escalabilidade futura

## Decisão

A Engine Anagu será desenvolvida como um processo e serviço independente da IDE.

A comunicação inicial será realizada por HTTP local.

O chat utilizará streaming por Server-Sent Events.

A URL local padrão será:

`http://127.0.0.1:8765`

A IDE deverá permitir a configuração futura de uma URL remota.

## Consequências positivas

- Independência entre IDE e Engine
- Possibilidade de execução local ou remota
- Reutilização por CLI, web e outros produtos
- Troca de LLM sem reescrever a interface
- Maior facilidade de testes
- Maior isolamento de falhas

## Consequências negativas

- Necessidade de gerenciar outro processo
- Necessidade de protocolo entre IDE e Engine
- Necessidade de monitorar disponibilidade
- Maior complexidade de instalação

## Mitigação

A IDE deverá futuramente oferecer:

- Inicialização automática da Engine local
- Verificação de saúde
- Diagnóstico
- Reinicialização
- Configuração de endpoint
- Visualização de logs
