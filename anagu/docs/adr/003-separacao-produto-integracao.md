# ADR-003 — Separação entre Produto e Integração com o Code-OSS

## Status

Aprovada.

## Data

2026-08-01

## Contexto

O Anagu IA utiliza o Code-OSS como plataforma de edição, mas precisa manter suas funcionalidades próprias isoladas para reduzir conflitos durante atualizações do repositório upstream.

O código localizado fora da árvore `src` não participa automaticamente do pipeline principal de compilação do Code-OSS.

## Decisão

A arquitetura utilizará duas áreas distintas:

### Área de produto

Localização:

`anagu/`

Responsabilidades:

- Documentação
- Especificações
- Branding
- Ferramentas de build
- Decisões arquiteturais
- Contratos
- Assets
- Roadmap

### Área de integração executável

Localização:

`src/vs/workbench/contrib/anagu*/`

Responsabilidades:

- Contribuições para o Workbench
- Serviços integrados à IDE
- Comandos
- Views
- Editores
- Onboarding
- Integração com a Engine Anagu

## Regra

Toda funcionalidade própria integrada ao Workbench deverá utilizar o prefixo `anagu`.

Exemplos:

- `anaguWelcome`
- `anaguEngine`
- `anaguChat`
- `anaguAgents`
- `anaguMemory`

## Consequências

- O código Anagu permanece identificável.
- O build do Code-OSS continua funcionando normalmente.
- Atualizações do upstream terão menos conflitos.
- Não serão criados módulos TypeScript executáveis fora da árvore `src`.
