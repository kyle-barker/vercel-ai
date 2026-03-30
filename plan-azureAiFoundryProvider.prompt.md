## Plan: Add Azure AI Foundry Agent Provider

Create a new `@ai-sdk/azure-ai-foundry` provider package that wraps the Azure AI Foundry Agent Conversations API to implement `LanguageModelV4`, enabling `generateText()` and `streamText()` with Foundry agents. The provider uses `@azure/ai-projects` SDK for auth and API calls, mapping Foundry's conversation-based streaming (which speaks OpenAI Responses protocol events) to AI SDK stream parts.

---

### AI SDK Provider Interfaces — Available vs. Used

| Interface | Used | Reason |
|---|---|---|
| `LanguageModelV4` | **Yes** | Text generation via agent — primary interface |
| `ProviderV4` | **Yes** | Provider factory interface |
| `EmbeddingModelV4` | No | Not exposed through Foundry agent API |
| `ImageModelV4` | No | Agents invoke image tools internally, not as standalone model |
| `TranscriptionModelV4` | No | Not exposed through agent API |
| `SpeechModelV4` | No | Not exposed through agent API |
| `VideoModelV4` | No | Not exposed through agent API |
| `RerankingModelV4` | No | Not exposed through agent API |

### Azure AI Foundry SDK Interfaces — Available vs. Used

| Interface/API | Used | Reason |
|---|---|---|
| `AIProjectClient` | **Yes** | Main client — project endpoint + credential |
| `getOpenAIClient()` | **Yes** | Returns authenticated OpenAI client |
| `conversations.create()` | **Yes** | Create conversation thread with messages |
| `conversations.items.create()` | **Yes** | Add messages to existing conversation |
| `responses.stream()` | **Yes** | Streaming agent response (for `doStream`) |
| `responses.create()` | **Yes** | Non-streaming agent response (for `doGenerate`) |
| `agents.*` | No | Agent management — out of scope |
| `deployments.*`, `connections.*`, `datasets.*`, `indexes.*` | No | Resource management — out of scope |
| `beta.memoryStores.*`, `beta.redTeams.*` | No | Preview features — out of scope |

### Streaming Event Mapping

| Foundry Event | Maps To |
|---|---|
| `response.output_item.added` | `text-start` / `tool-input-start` |
| `response.output_text.delta` | `text-delta` |
| `response.output_text.done` | `text-end` |
| `response.function_call_arguments.delta` | `tool-input-delta` |
| `response.output_item.done` | `tool-input-end` + `tool-call` |
| `response.created` | `response-metadata` |
| `response.completed` | `finish` (with usage) |

---

### Steps

**Phase 1: Package Setup**

1. Create `packages/azure-ai-foundry/` with standard structure: `src/index.ts`, `version.ts`, provider/model/options/conversion files, `package.json` (version `0.0.0`), `tsconfig.json`, `tsup.config.ts`, `turbo.json`, vitest configs, `README.md`
2. Dependencies: `@ai-sdk/provider`, `@ai-sdk/provider-utils` (workspace:\*). Peer deps: `@azure/ai-projects`, `@azure/identity`, `zod`

**Phase 2: Provider Implementation** (*depends on Phase 1*)

3. Implement `createAzureAIFoundry()` factory — accepts `projectEndpoint`, `credential?` (defaults to `DefaultAzureCredential`), `agentName`, `agentVersion?`. Returns `ProviderV4` with `languageModel(agentName)` and `chat()` alias
4. Implement `AzureAIFoundryLanguageModel` (implements `LanguageModelV4`) — the agent name is the `modelId`
5. Implement `doGenerate()` — convert prompt → conversation items → create conversation → call `responses.create()` → map result
6. Implement `doStream()` — convert prompt → conversation items → create conversation → call `responses.stream()` → transform async iterator to `ReadableStream<LanguageModelV4StreamPart>` using patterns from openai-responses-language-model.ts
7. Implement prompt conversion — map `system`/`user`/`assistant`/`tool` messages to Foundry conversation items

**Phase 3: Provider Options** (*parallel with Phase 2*)

8. Define provider options: `conversationId?` (reuse existing conversation for multi-turn), `agentName?`/`agentVersion?` overrides per-call

**Phase 4: Tests** (*depends on Phase 2*)

9. Unit tests with mocked `@azure/ai-projects` SDK: provider factory, model implementation, message conversion

**Phase 5: Examples & Finalization** (*depends on Phase 2*)

10. Add examples: `examples/ai-functions/src/stream-text/azure-ai-foundry/basic.ts`, `generate-text/azure-ai-foundry/basic.ts`
11. Create changeset (major for new 0.0.0 package), run `pnpm update-references`

---

### Relevant Files

- `packages/azure/src/azure-openai-provider.ts` — Reference for Azure provider wrapping pattern
- `packages/openai/src/responses/openai-responses-language-model.ts` — Reference for Responses API streaming event mapping (the events are identical)
- `packages/openai/src/responses/convert-to-openai-responses-input.ts` — Reference for prompt conversion
- `packages/provider/src/language-model/v4/language-model-v4.ts` — `LanguageModelV4` interface to implement
- `FoundryTest.mjs` — Working reference client

### Verification

1. `pnpm build` from `packages/azure-ai-foundry/` — builds without errors
2. `pnpm test` from `packages/azure-ai-foundry/` — all unit tests pass
3. `pnpm type-check:full` from workspace root — no type errors
4. Manual run: `cd examples/ai-functions && pnpm tsx src/stream-text/azure-ai-foundry/basic.ts`
5. `pnpm check` — no lint/format issues

### Decisions

- **Separate package** (`@ai-sdk/azure-ai-foundry`) — Foundry agents are a distinct API with different auth and conversation semantics from Azure OpenAI
- **`@azure/ai-projects` as peer dependency** — handles complex Entra ID auth; avoids reimplementing Azure auth
- **Stateless by default** — new conversation per call; optional `conversationId` provider option for multi-turn
- **Agent name = modelId** — `foundry('Flagstone-AI-Assistant')` feels natural; version via provider options
- **Only `LanguageModelV4`** — other model types not applicable to agent conversations

### Further Considerations

1. **Tool calling**: Foundry agents have built-in tools (code interpreter, web search, etc.) that fire stream events. Recommendation: map `function_call` events to tool calls for transparency; internal tools surface as provider metadata.
2. **Conversation cleanup**: Should we expose conversation deletion? Recommendation: not in v1 — users manage via `@azure/ai-projects` directly.
3. **Agent name as modelId**: Agent name could alternatively be a provider-level-only setting. Recommendation: use as modelId for consistency with other providers where `provider(modelId)` is the standard pattern.
