import { streamText } from 'ai';
import { createAzureAIFoundry } from '@ai-sdk/azure-ai-foundry';
import { DefaultAzureCredential } from '@azure/identity';

const foundry = createAzureAIFoundry({
  projectEndpoint: process.env.AZURE_AI_FOUNDRY_PROJECT_ENDPOINT!,
  credential: new DefaultAzureCredential(),
  agentName: process.env.AZURE_AI_FOUNDRY_AGENT_NAME ?? 'my-agent',
  agentVersion: process.env.AZURE_AI_FOUNDRY_AGENT_VERSION,
});

async function main() {
  const result = streamText({
    model: foundry(),
    prompt: 'What can you help me with?',
  });

  for await (const textPart of result.textStream) {
    process.stdout.write(textPart);
  }

  console.log();
}

main().catch(console.error);
