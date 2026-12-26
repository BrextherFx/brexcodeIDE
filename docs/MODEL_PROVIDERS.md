# Model Providers & Routing

## Unified Provider Interface (`@brexcode/model-providers`)

All local and cloud LLM backends implement `ModelProvider`:

- `listModels()` — model discovery for dynamic selectors (Ollama `/api/tags`, OpenAI/LM Studio `/v1/models`, static + discovered cloud catalogs).
- `chatStream(request, signal)` — normalized streaming delta, tool-call, and usage chunks with `AbortSignal` cancellation.
- `chatComplete(request, signal)` — single-shot structured/non-streaming completion with retry and backoff.
- `embed?(texts, model, signal)` — vector generation for codebase indexing and retrieval.

## Supported Backends

| Kind | Adapter | Default Endpoint | Auth Reference |
| --- | --- | --- | --- |
| `lmstudio` | OpenAI-compatible | `http://127.0.0.1:1234/v1` | None required locally |
| `ollama` | Native Ollama HTTP | `http://127.0.0.1:11434` | None required locally |
| `openai-compatible` | OpenAI `/v1/chat/completions` | Custom base URL | Optional OS credential / env |
| `openai` | OpenAI Chat + Embeddings | `https://api.openai.com/v1` | OS credential store / env |
| `anthropic` | Anthropic Messages API | `https://api.anthropic.com` | OS credential store / env |
| `gemini` | Google Gemini `generateContent` / `streamGenerateContent` | `https://generativelanguage.googleapis.com` | OS credential store / env |

## Role-Based Routing

`ModelManager` allows independent model assignment per task role:

- `chat` — everyday repository Q&A
- `coding` — inline edits and refactoring
- `agent` — multi-step reasoning and tool calling
- `autocomplete` — low-latency inline suggestions
- `embeddings` — repository indexing & semantic query embedding
- `code_review` — diff analysis and commit assistance

## Local-Only Mode & Credential Security

- Enabling `localOnlyMode` rejects outbound cloud provider calls so BrexCode operates strictly over loopback/local endpoints.
- Credentials live in the OS secure credential store (Windows Credential Manager / Linux `libsecret`) or environment variables referenced by key ID (`credentialRef`), never inside `settings.json` or SQLite plaintext columns.
