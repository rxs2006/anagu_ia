# Engine Anagu

A Engine Anagu é o processo independente usado pelo Agente Anagu. O mesmo servidor é executado localmente pelo editor ou implantado na VPS; somente os endereços e variáveis de ambiente mudam.

## Execução direta

```powershell
$env:ANAGU_MODEL='qwen3-coder:30b'
node .\server.mjs
```

Variáveis disponíveis:

- `ANAGU_HOST`: interface de rede, padrão `127.0.0.1`.
- `ANAGU_PORT`: porta HTTP, padrão `8765`.
- `ANAGU_OLLAMA_URL`: endereço do Ollama, padrão `http://127.0.0.1:11434`.
- `ANAGU_MODEL`: modelo padrão.
- `ANAGU_COMPLETIONS_MODEL`: modelo padrão para o IntelliSense Anagu.
- `ANAGU_API_TOKEN`: token Bearer opcional para implantação remota.
- `ANAGU_CONTEXT_WINDOW`: janela de contexto enviada ao backend, padrão `32768`.
- `ANAGU_TEMPERATURE`: temperatura de geração, padrão `0.2`.

Rotas do protocolo versão 1:

- `GET /v1/health`
- `GET /v1/models`
- `POST /v1/chat`
- `POST /v1/completions`
