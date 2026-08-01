# Arquitetura da Engine Anagu

## 1. Status

Proposta inicial aprovada para implementação do MVP local.

## 2. Objetivo

A Engine Anagu será o núcleo de inteligência artificial do ecossistema Anagu IA.

Ela será responsável por intermediar a comunicação entre os clientes do ecossistema e uma ou mais LLMs open source.

A IDE não deverá conhecer detalhes específicos do modelo, runtime ou infraestrutura utilizada.

## 3. Princípios arquiteturais

### 3.1 Local First

O primeiro MVP deverá funcionar integralmente na máquina local do desenvolvedor.

### 3.2 Remote Ready

A mesma Engine poderá futuramente ser executada em uma VPS sem exigir alterações estruturais na IDE.

### 3.3 Open Source First

A solução utilizará prioritariamente tecnologias gratuitas e open source.

### 3.4 Provider Agnostic

A Engine não ficará acoplada exclusivamente ao Ollama, llama.cpp, vLLM, LM Studio ou qualquer outro runtime.

### 3.5 Offline First

As funcionalidades principais deverão funcionar sem acesso à Internet quando a Engine e o modelo estiverem locais.

### 3.6 Privacy First

Código-fonte, contexto, memória e arquivos do usuário não deverão ser enviados para serviços externos sem autorização explícita.

### 3.7 Modularidade

Modelos, memória, RAG, ferramentas e agentes deverão ser substituíveis por meio de contratos internos.

### 3.8 Segurança por aprovação

Alterações em arquivos, execução de comandos e operações destrutivas deverão exigir aprovação do usuário no MVP.

## 4. Escopo do MVP local

O primeiro MVP deverá oferecer:

1. Inicialização da Engine local.
2. Endpoint de verificação de saúde.
3. Detecção do runtime de LLM configurado.
4. Listagem dos modelos disponíveis.
5. Chat com streaming.
6. Envio de contexto textual.
7. Leitura controlada de arquivos do projeto.
8. Proposta de alterações em arquivos.
9. Visualização de diff.
10. Aprovação ou rejeição das alterações.
11. Execução controlada de comandos.
12. Registro local das sessões.
13. Logs técnicos para diagnóstico.

## 5. Fora do escopo inicial

Não serão implementados no MVP local:

- Assinaturas.
- Cobrança por tokens.
- Login.
- Múltiplos usuários.
- Gateway comercial.
- Painel administrativo.
- Sincronização em nuvem.
- Telemetria comercial.
- Marketplace pago.
- Controle de cotas.
- Faturamento.
- Alta disponibilidade.
- Escalabilidade horizontal.

Esses itens serão tratados após a validação funcional do produto local.

## 6. Visão geral

```text
┌───────────────────────────────────────────┐
│                Anagu IA IDE               │
│                                           │
│  Welcome | Chat | Diff | Aprovações       │
└─────────────────────┬─────────────────────┘
                      │
                      │ HTTP local com streaming
                      │
┌─────────────────────▼─────────────────────┐
│               Anagu Engine                │
│                                           │
│  API                                      │
│  Sessions                                 │
│  Context                                  │
│  Models                                   │
│  Providers                                │
│  Tools                                    │
│  Agents                                   │
│  Memory                                   │
│  RAG                                      │
│  Policies                                 │
│  Observability                            │
└─────────────────────┬─────────────────────┘
                      │
                      │ Provider interno
                      │
┌─────────────────────▼─────────────────────┐
│        Runtime de modelo open source      │
│                                           │
│  Ollama | llama.cpp | vLLM | LM Studio    │
└───────────────────────────────────────────┘
```

## 7. Topologia de execução

### 7.1 Modo local

```text
Anagu IA IDE
    │
    └── http://127.0.0.1:8765
                │
                └── Engine Anagu local
                            │
                            └── Runtime local da LLM
```

Esse será o modo inicial e padrão do desenvolvimento.

### 7.2 Modo remoto futuro

```text
Anagu IA IDE
    │
    └── HTTPS
          │
          └── Engine Anagu em VPS
                    │
                    └── Runtime remoto da LLM
```

A IDE deverá trocar apenas a URL e as credenciais da Engine.

### 7.3 Modo híbrido futuro

```text
Tarefas leves  → Engine local
Tarefas pesadas → Engine remota
```

O modo híbrido não faz parte do primeiro MVP, mas a arquitetura não deverá impedi-lo.

## 8. Componentes da Engine

### 8.1 API

Responsável por:

- Expor endpoints.
- Validar requisições.
- Produzir respostas padronizadas.
- Gerenciar streaming.
- Aplicar autenticação quando necessária.
- Gerar identificadores de correlação.

A API não deverá conter regras complexas de negócio.

### 8.2 Session Manager

Responsável por:

- Criar sessões.
- Recuperar histórico.
- Registrar mensagens.
- Associar uma sessão a um workspace.
- Controlar cancelamentos.
- Registrar modelo e configuração utilizados.

### 8.3 Context Manager

Responsável por:

- Receber contexto da IDE.
- Selecionar arquivos relevantes.
- Aplicar limites.
- Remover duplicações.
- Organizar o contexto antes do envio à LLM.
- Evitar o envio indiscriminado de todo o projeto.

### 8.4 Model Manager

Responsável por:

- Listar modelos.
- Selecionar o modelo ativo.
- Validar compatibilidade.
- Expor informações de capacidade.
- Registrar limites de contexto.
- Gerenciar configurações de geração.

### 8.5 Provider Manager

Responsável por abstrair o runtime que executa a LLM.

Contrato conceitual:

```text
Provider
├── health()
├── listModels()
├── getModel()
├── chat()
├── chatStream()
└── capabilities()
```

Primeiro provider previsto:

```text
OllamaProvider
```

A implementação não deverá impedir providers futuros.

### 8.6 Prompt Manager

Responsável por:

- Manter instruções de sistema.
- Montar prompts.
- Aplicar templates.
- Inserir contexto.
- Versionar prompts.
- Evitar instruções duplicadas ou conflitantes.

### 8.7 Tool Manager

Responsável por registrar e executar ferramentas autorizadas.

Ferramentas iniciais previstas:

- Listar arquivos.
- Ler arquivo.
- Pesquisar texto.
- Propor alteração.
- Gerar diff.
- Executar comando aprovado.
- Consultar estado do Git.

Nenhuma ferramenta destrutiva deverá executar automaticamente no MVP.

### 8.8 Policy Manager

Responsável por decidir se uma operação:

- Pode executar automaticamente.
- Exige aprovação.
- Está bloqueada.
- Deve ser registrada em auditoria.

Exemplos de operações que exigem aprovação:

- Escrever arquivos.
- Excluir arquivos.
- Renomear arquivos.
- Executar comandos.
- Instalar pacotes.
- Alterar configurações.
- Realizar operações Git que modifiquem o repositório.

### 8.9 Agent Manager

Responsável por:

- Registrar agentes.
- Escolher ferramentas.
- Controlar ciclos de execução.
- Definir limites de passos.
- Cancelar tarefas.
- Consolidar o resultado final.

O primeiro MVP poderá possuir apenas um agente programador.

### 8.10 Memory Manager

Responsável futuramente por:

- Preferências do usuário.
- Decisões arquiteturais.
- Resumos de sessões.
- Conhecimento persistente sobre projetos.

A memória persistente não fará parte do primeiro incremento da Engine.

### 8.11 RAG Manager

Responsável futuramente por:

- Indexar o workspace.
- Gerar embeddings.
- Consultar documentos relevantes.
- Recuperar trechos.
- Atualizar o índice incrementalmente.

O RAG completo será implementado somente depois do chat e da leitura controlada de arquivos.

### 8.12 Observability

Responsável por:

- Logs estruturados.
- Tempo de resposta.
- Uso estimado de tokens.
- Erros de provider.
- Chamadas de ferramentas.
- Identificadores de correlação.
- Diagnóstico local.

No MVP, os logs serão locais.

## 9. Fronteira entre IDE e Engine

### A IDE será responsável por

- Interface.
- Seleção de workspace.
- Envio de contexto autorizado.
- Exibição do streaming.
- Visualização de diff.
- Solicitação de aprovação.
- Aplicação final das alterações.
- Configuração da URL da Engine.
- Exibição de status.

### A Engine será responsável por

- Orquestração da IA.
- Sessões.
- Prompt.
- Contexto.
- Providers.
- Ferramentas.
- Planejamento.
- Regras de aprovação.
- Registro técnico.
- Comunicação com a LLM.

### A LLM será responsável por

- Compreender linguagem natural.
- Gerar respostas.
- Sugerir código.
- Sugerir chamadas de ferramentas.
- Explicar decisões.

A LLM não terá acesso direto e irrestrito ao sistema operacional.

## 10. Contrato HTTP inicial

URL local padrão:

```text
http://127.0.0.1:8765
```

Endpoints iniciais previstos:

```text
GET  /health
GET  /api/v1/engine/status
GET  /api/v1/models
POST /api/v1/chat
POST /api/v1/chat/stream
POST /api/v1/sessions
GET  /api/v1/sessions/{sessionId}
POST /api/v1/tools/approve
POST /api/v1/tools/reject
```

Os contratos detalhados serão definidos em documento próprio.

## 11. Formato de erro

A Engine deverá utilizar respostas de erro padronizadas:

```json
{
  "error": {
    "code": "ENGINE_MODEL_UNAVAILABLE",
    "message": "O modelo configurado não está disponível.",
    "details": {},
    "correlationId": "uuid"
  }
}
```

A propriedade `message` deverá ser segura para exibição ao usuário.

Detalhes técnicos ficarão nos logs.

## 12. Streaming

O chat deverá suportar streaming desde o início.

Primeira opção arquitetural:

```text
HTTP com Server-Sent Events
```

Motivos:

- Simplicidade.
- Compatibilidade com proxy.
- Reconexão previsível.
- Adequado ao fluxo unidirecional de tokens.
- Menor complexidade que WebSocket no MVP.

WebSocket poderá ser avaliado futuramente para sessões altamente interativas.

## 13. Persistência inicial

Para o MVP local:

```text
SQLite
```

Uso previsto:

- Sessões.
- Mensagens.
- Configurações não sensíveis.
- Histórico de ferramentas.
- Aprovações.
- Metadados de modelos.

Segredos não deverão ser armazenados em texto puro no banco.

## 14. Configuração

A Engine deverá aceitar configuração por:

1. Arquivo local.
2. Variáveis de ambiente.
3. Argumentos de inicialização.
4. Interface futura da IDE.

Prioridade sugerida:

```text
Argumentos
    ↓
Variáveis de ambiente
    ↓
Arquivo local
    ↓
Valores padrão
```

Exemplos:

```text
ANAGU_ENGINE_HOST=127.0.0.1
ANAGU_ENGINE_PORT=8765
ANAGU_PROVIDER=ollama
ANAGU_MODEL=
ANAGU_LOG_LEVEL=INFO
```

## 15. Segurança local

Mesmo no modo local:

- A Engine deverá escutar apenas em `127.0.0.1` por padrão.
- Acesso externo deverá exigir configuração explícita.
- CORS deverá ser restritivo.
- Caminhos de arquivos deverão ser validados.
- A Engine só poderá acessar workspaces autorizados.
- Comandos deverão ter timeout.
- Saídas deverão ter limite.
- Operações deverão ser auditáveis.
- Dados sensíveis deverão ser removidos dos logs.

## 16. Segurança remota futura

Quando executada em VPS, a Engine deverá exigir:

- HTTPS.
- Autenticação.
- Autorização.
- Isolamento por usuário.
- Limite de consumo.
- Rate limiting.
- Auditoria.
- Criptografia de segredos.
- Controle de workspace.
- Proteção contra execução arbitrária.

Nada disso será simulado no MVP local.

## 17. Tecnologia inicial prevista

### Engine

```text
Python
FastAPI
Pydantic
Uvicorn
SQLite
```

### Runtime de LLM inicial

```text
Ollama
```

Essa escolha inicial não representa acoplamento permanente.

### IDE

```text
TypeScript
Code-OSS Workbench
HTTP Client
Server-Sent Events
```

## 18. Organização prevista do repositório

```text
anagu/
├── docs/
│   └── engine/
├── platform/
│   └── engine/
├── ferramentas/
└── infra/

engine/
├── app/
│   ├── api/
│   ├── application/
│   ├── domain/
│   ├── infrastructure/
│   ├── providers/
│   ├── tools/
│   └── observability/
├── tests/
├── pyproject.toml
└── README.md
```

A localização definitiva da pasta executável da Engine será registrada antes da implementação.

## 19. Critérios de sucesso do primeiro marco

O primeiro marco técnico estará concluído quando:

1. A Engine iniciar localmente.
2. `GET /health` retornar sucesso.
3. A IDE consultar o status da Engine.
4. A Engine detectar o provider configurado.
5. A Engine listar modelos locais.
6. A IDE exibir se a Engine está conectada.
7. Tudo funcionar sem serviço pago.
8. Nenhum arquivo do projeto for enviado à LLM nesse primeiro marco.

## 20. Evolução posterior

Depois do primeiro marco:

1. Chat simples.
2. Streaming.
3. Seleção de arquivos.
4. Contexto do editor.
5. Leitura do workspace.
6. Ferramentas.
7. Diff.
8. Aprovação.
9. Agente programador.
10. Memória.
11. RAG.
12. Engine remota.
13. Usuários.
14. Assinaturas e consumo.

## 21. Decisões comerciais futuras

O produto poderá futuramente operar com:

- Assinaturas.
- Planos.
- Franquias de tokens.
- Consumo adicional.
- Engine hospedada.
- Modelos diferenciados.

Esses requisitos não deverão adicionar complexidade ao MVP local atual.

## 22. Regra principal

A arquitetura deverá permitir que a mesma IDE utilize:

```text
Engine local
ou
Engine em VPS
```

sem reescrever o Chat, a Welcome ou os componentes principais da interface.
