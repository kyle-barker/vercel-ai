# AI SDK - Azure AI Foundry Provider

The **Azure AI Foundry provider** for the [AI SDK](https://ai-sdk.dev/docs) contains language model support for Azure AI Foundry Agents via the `@azure/ai-projects` SDK.

## Setup

The Azure AI Foundry provider is available in the `@ai-sdk/azure-ai-foundry` module. You can install it with:

```bash
npm i @ai-sdk/azure-ai-foundry @azure/ai-projects @azure/identity
```

## Provider Instance

You can import the default provider instance `azureAIFoundry` from `@ai-sdk/azure-ai-foundry`:

```ts
import { azureAIFoundry } from '@ai-sdk/azure-ai-foundry';
```

Or create a custom instance with `createAzureAIFoundry`:

```ts
import { createAzureAIFoundry } from '@ai-sdk/azure-ai-foundry';
import { DefaultAzureCredential } from '@azure/identity';

const foundry = createAzureAIFoundry({
  projectEndpoint: 'https://your-project.services.ai.azure.com/api/projects/your-project',
  credential: new DefaultAzureCredential(),
  agentName: 'your-agent-name',
  agentVersion: '1',
});
```

## Language Model

You can create an Azure AI Foundry language model using the provider instance.
The model ID corresponds to the agent name configured in your Foundry project:

```ts
const model = foundry.languageModel('your-agent-name');
```

Or use the shorthand:

```ts
const model = foundry('your-agent-name');
```

## Examples

### Generate Text

```ts
import { generateText } from 'ai';
import { createAzureAIFoundry } from '@ai-sdk/azure-ai-foundry';
import { DefaultAzureCredential } from '@azure/identity';

const foundry = createAzureAIFoundry({
  projectEndpoint: process.env.AZURE_AI_FOUNDRY_PROJECT_ENDPOINT!,
  credential: new DefaultAzureCredential(),
  agentName: 'my-agent',
});

const { text } = await generateText({
  model: foundry('my-agent'),
  prompt: 'What can you help me with?',
});

console.log(text);
```

### Stream Text

```ts
import { streamText } from 'ai';
import { createAzureAIFoundry } from '@ai-sdk/azure-ai-foundry';
import { DefaultAzureCredential } from '@azure/identity';

const foundry = createAzureAIFoundry({
  projectEndpoint: process.env.AZURE_AI_FOUNDRY_PROJECT_ENDPOINT!,
  credential: new DefaultAzureCredential(),
  agentName: 'my-agent',
});

const result = streamText({
  model: foundry('my-agent'),
  prompt: 'What products are available?',
});

for await (const textPart of result.textStream) {
  process.stdout.write(textPart);
}
```

## Skill for Coding Agents

If you use coding agents such as Claude Code or Cursor, we highly recommend adding the AI SDK skill to your repository:

```shell
npx skills add vercel/ai
```
