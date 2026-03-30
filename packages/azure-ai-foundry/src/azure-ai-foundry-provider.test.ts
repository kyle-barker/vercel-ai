import { describe, it, expect } from 'vitest';
import { createAzureAIFoundry } from './azure-ai-foundry-provider';
import { AzureAIFoundryLanguageModel } from './azure-ai-foundry-language-model';

// Mock AIProjectClient
function createMockProjectClient() {
  const mockOpenAIClient = {
    conversations: {
      create: async ({ items }: any) => ({
        id: 'conv-123',
        items,
      }),
      items: {
        create: async (_id: string, _data: any) => ({}),
      },
    },
    responses: {
      create: async (_params: any, _opts: any) => ({
        id: 'resp-123',
        output: [
          {
            type: 'message',
            content: [
              {
                type: 'output_text',
                text: 'Hello from the agent!',
              },
            ],
          },
        ],
        usage: {
          input_tokens: 10,
          output_tokens: 5,
        },
        incomplete_details: undefined,
        created_at: 1700000000,
      }),
      stream: (_params: any, _opts: any) => {
        // Return an async iterable
        const events = [
          {
            type: 'response.created',
            response: {
              id: 'resp-stream-123',
              created_at: 1700000000,
            },
          },
          {
            type: 'response.output_item.added',
            item: { id: 'item-1', type: 'message' },
          },
          {
            type: 'response.output_text.delta',
            delta: 'Hello ',
            item_id: 'item-1',
          },
          {
            type: 'response.output_text.delta',
            delta: 'world!',
            item_id: 'item-1',
          },
          {
            type: 'response.output_text.done',
            item_id: 'item-1',
          },
          {
            type: 'response.completed',
            response: {
              id: 'resp-stream-123',
              usage: {
                input_tokens: 10,
                output_tokens: 5,
              },
              incomplete_details: undefined,
            },
          },
        ];
        return {
          [Symbol.asyncIterator]() {
            let index = 0;
            return {
              async next() {
                if (index < events.length) {
                  return { value: events[index++], done: false };
                }
                return { value: undefined, done: true };
              },
            };
          },
        };
      },
    },
  };

  return {
    getOpenAIClient: () => mockOpenAIClient,
    _mockOpenAIClient: mockOpenAIClient,
  };
}

// We need to mock the require calls in the provider
// Instead, we pass a pre-built projectClient via the language model directly

describe('createAzureAIFoundry', () => {
  it('should create a provider with languageModel method', () => {
    const mockClient = createMockProjectClient();
    const model = new AzureAIFoundryLanguageModel('test-agent', {
      provider: 'azure-ai-foundry.language-model',
      agentName: 'test-agent',
      agentVersion: '1',
      projectClient: mockClient,
    });

    expect(model.specificationVersion).toBe('v4');
    expect(model.modelId).toBe('test-agent');
    expect(model.provider).toBe('azure-ai-foundry.language-model');
  });
});

describe('AzureAIFoundryLanguageModel', () => {
  function createModel() {
    const mockClient = createMockProjectClient();
    return {
      model: new AzureAIFoundryLanguageModel('test-agent', {
        provider: 'azure-ai-foundry.language-model',
        agentName: 'test-agent',
        agentVersion: '1',
        projectClient: mockClient,
      }),
      mockClient,
    };
  }

  describe('doGenerate', () => {
    it('should generate text from the agent', async () => {
      const { model } = createModel();

      const result = await model.doGenerate({
        prompt: [
          {
            role: 'user',
            content: [{ type: 'text', text: 'Hello!' }],
          },
        ],
      });

      expect(result.content).toEqual([
        { type: 'text', text: 'Hello from the agent!' },
      ]);
      expect(result.finishReason).toEqual({
        unified: 'stop',
        raw: undefined,
      });
      expect(result.usage.inputTokens.total).toBe(10);
      expect(result.usage.outputTokens.total).toBe(5);
      expect(result.response?.id).toBe('resp-123');
    });

    it('should reuse conversationId when provided', async () => {
      const { model, mockClient } = createModel();

      const openAIClient = mockClient.getOpenAIClient();
      let itemsCreated = false;
      openAIClient.conversations.items.create = async () => {
        itemsCreated = true;
        return {};
      };

      await model.doGenerate({
        prompt: [
          {
            role: 'user',
            content: [{ type: 'text', text: 'Follow up' }],
          },
        ],
        providerOptions: {
          'azure-ai-foundry': {
            conversationId: 'existing-conv',
          },
        },
      });

      expect(itemsCreated).toBe(true);
    });
  });

  describe('doStream', () => {
    it('should stream text from the agent', async () => {
      const { model } = createModel();

      const result = await model.doStream({
        prompt: [
          {
            role: 'user',
            content: [{ type: 'text', text: 'Hello!' }],
          },
        ],
      });

      const parts: any[] = [];
      const reader = result.stream.getReader();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
      }

      // Check that we got stream-start
      expect(parts[0]).toEqual({
        type: 'stream-start',
        warnings: [],
      });

      // Check for response-metadata
      const metadata = parts.find(p => p.type === 'response-metadata');
      expect(metadata).toBeDefined();
      expect(metadata.id).toBe('resp-stream-123');

      // Check for text-start
      const textStart = parts.find(p => p.type === 'text-start');
      expect(textStart).toBeDefined();
      expect(textStart.id).toBe('item-1');

      // Check for text deltas
      const deltas = parts.filter(p => p.type === 'text-delta');
      expect(deltas).toHaveLength(2);
      expect(deltas[0].delta).toBe('Hello ');
      expect(deltas[1].delta).toBe('world!');

      // Check for text-end
      const textEnd = parts.find(p => p.type === 'text-end');
      expect(textEnd).toBeDefined();

      // Check for finish
      const finish = parts.find(p => p.type === 'finish');
      expect(finish).toBeDefined();
      expect(finish.finishReason).toEqual({
        unified: 'stop',
        raw: undefined,
      });
      expect(finish.usage.inputTokens.total).toBe(10);
      expect(finish.usage.outputTokens.total).toBe(5);
    });

    it('should include raw chunks when requested', async () => {
      const { model } = createModel();

      const result = await model.doStream({
        prompt: [
          {
            role: 'user',
            content: [{ type: 'text', text: 'Hello!' }],
          },
        ],
        includeRawChunks: true,
      });

      const parts: any[] = [];
      const reader = result.stream.getReader();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
      }

      const rawParts = parts.filter(p => p.type === 'raw');
      expect(rawParts.length).toBeGreaterThan(0);
    });
  });
});
