# Arquitetura Inicial

## Componentes

### Anagu IDE

Interface baseada no Code - OSS.

Responsabilidades:

- Editor de código
- Explorador de projetos
- Terminal
- Controle de versão
- Depuração
- Extensões
- Interface do agente

### Anagu Agent

Responsável por:

- Entender solicitações
- Criar planos
- Selecionar contexto
- Utilizar ferramentas
- Alterar código
- Executar validações
- Apresentar resultados

### Anagu Contexto

Responsável por:

- Indexar projetos
- Pesquisar arquivos
- Analisar dependências
- Selecionar contexto relevante
- Reduzir o consumo de tokens

### Anagu Model Router

Responsável por selecionar o modelo adequado para cada tarefa.

O sistema deverá suportar:

- Modelos locais
- Modelos remotos gratuitos
- APIs comerciais opcionais
- Modo híbrido

### Anagu Ferramentas

Ferramentas iniciais:

- Leitura de arquivos
- Pesquisa textual
- Criação de arquivos
- Edição de arquivos
- Terminal
- Testes
- Git
- Diff
- Checkpoints
- Reversão

### Anagu Memória

Responsável por armazenar:

- Regras do projeto
- Preferências do desenvolvedor
- Decisões arquiteturais
- Padrões de código
- Histórico útil do agente
