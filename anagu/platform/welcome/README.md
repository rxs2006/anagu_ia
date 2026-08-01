# Anagu Welcome Experience

## Objetivo

Substituir a experiência inicial herdada por uma experiência própria, premium e totalmente em Português do Brasil.

## Princípio

O renderer existente do Code-OSS será reaproveitado inicialmente.

O Anagu IA fornecerá:

- Entradas iniciais próprias
- Walkthrough próprio
- Configuração da Engine
- Status do modelo
- Acesso ao chat
- Acesso à documentação
- Projetos recentes

## Primeira versão

A primeira versão apresentará:

1. Criar novo arquivo
2. Abrir projeto
3. Clonar repositório
4. Configurar Engine Anagu
5. Testar conexão
6. Abrir o Anagu Chat
7. Selecionar tema

## Arquitetura prevista

```text
Getting Started Renderer
        ↓
Anagu Welcome Content
        ↓
Engine Status Service
        ↓
Engine Local ou VPS
```

## Restrições

- Não depender de APIs pagas.
- Não depender de GitHub Copilot.
- Não exigir login.
- Funcionar inicialmente com a Engine Local.
- Permitir configuração futura de uma Engine remota (VPS).
- Todo o conteúdo principal deverá ser apresentado em Português do Brasil.

## Evolução futura

A Welcome será responsável por:

- Detectar se a Engine está configurada.
- Exibir o status do modelo.
- Mostrar projetos recentes.
- Permitir iniciar uma conversa com a IA.
- Guiar o usuário na configuração inicial do ambiente.
- Servir como ponto central do onboarding do Anagu IA.