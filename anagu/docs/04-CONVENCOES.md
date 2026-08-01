# Convenções do Projeto

## Idioma

- Código: inglês quando exigido pelo ecossistema ou pela base Code - OSS
- Interface: Português do Brasil
- Documentação: Português do Brasil
- Commits: português ou inglês padronizado, sem misturar idiomas no mesmo commit

## Branches

- main: versões estáveis
- develop: integração do desenvolvimento
- feature/*: novas funcionalidades
- fix/*: correções
- release/*: preparação de versões
- hotfix/*: correções urgentes

## Commits

Formato recomendado:

tipo: descrição

Exemplos:

- feat: adiciona painel inicial do Anagu IA
- fix: corrige carregamento do modelo local
- docs: documenta arquitetura do agente
- chore: configura identidade inicial
- refactor: reorganiza ferramentas do agente
- test: adiciona testes do roteador de modelos

## Regras

- Não alterar arquivos sem compreender sua função.
- Evitar mudanças desnecessárias na base Code - OSS.
- Separar funcionalidades próprias em módulos identificáveis.
- Preservar a possibilidade de atualização pelo upstream.
- Toda mudança relevante deve possuir uma justificativa.
- A branch main deve permanecer compilável.
