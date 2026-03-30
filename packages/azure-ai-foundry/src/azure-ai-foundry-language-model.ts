import {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4FinishReason,
  LanguageModelV4GenerateResult,
  LanguageModelV4StreamPart,
  LanguageModelV4StreamResult,
  LanguageModelV4Usage,
  SharedV4Warning,
} from '@ai-sdk/provider';
import { generateId, parseProviderOptions } from '@ai-sdk/provider-utils';
import { convertToFoundryMessages } from './convert-to-foundry-messages';
import { mapFoundryFinishReason } from './map-foundry-finish-reason';
import {
  azureAIFoundryProviderOptionsSchema,
  AzureAIFoundryProviderOptions,
} from './azure-ai-foundry-options';

export interface AzureAIFoundryLanguageModelConfig {
  provider: string;
  agentName: string;
  agentVersion?: string;
  /**
   * Async function that returns the AIProjectClient from @azure/ai-projects.
   * Typed as `any` to avoid a hard compile-time dependency on @azure/ai-projects.
   */
  getProjectClient: () => Promise<any>;
}

const providerOptionsName = 'azure-ai-foundry';

export class AzureAIFoundryLanguageModel implements LanguageModelV4 {
  readonly specificationVersion = 'v4';
  readonly modelId: string;

  readonly supportedUrls: Record<string, RegExp[]> = {};

  private readonly config: AzureAIFoundryLanguageModelConfig;

  constructor(modelId: string, config: AzureAIFoundryLanguageModelConfig) {
    this.modelId = modelId;
    this.config = config;
  }

  get provider(): string {
    return this.config.provider;
  }

  private getAgentReference(providerOptions?: AzureAIFoundryProviderOptions) {
    return {
      name: providerOptions?.agentName ?? this.config.agentName,
      version:
        providerOptions?.agentVersion ?? this.config.agentVersion ?? undefined,
      type: 'agent_reference' as const,
    };
  }

  async doGenerate(
    options: LanguageModelV4CallOptions,
  ): Promise<LanguageModelV4GenerateResult> {
    const providerOptions = await parseProviderOptions({
      provider: providerOptionsName,
      providerOptions: options.providerOptions,
      schema: azureAIFoundryProviderOptionsSchema,
    });

    const warnings: Array<SharedV4Warning> = [];
    const conversationItems = convertToFoundryMessages(options.prompt);

    const projectClient = await this.config.getProjectClient();
    const openAIClient = projectClient.getOpenAIClient();
    const agentRef = this.getAgentReference(providerOptions);

    let conversationId = providerOptions?.conversationId;

    if (conversationId != null) {
      // Append messages to existing conversation
      if (conversationItems.length > 0) {
        await openAIClient.conversations.items.create(conversationId, {
          items: conversationItems,
        });
      }
    } else {
      // Create a new conversation with the messages
      const conversation = await openAIClient.conversations.create({
        items: conversationItems,
      });
      conversationId = conversation.id;
    }

    // Generate response (non-streaming)
    const response = await openAIClient.responses.create(
      { conversation: conversationId },
      { body: { agent: agentRef } },
    );

    // Extract text from the response output
    const textParts: string[] = [];
    if (response.output) {
      for (const item of response.output) {
        if (item.type === 'message' && item.content) {
          for (const contentPart of item.content) {
            if (contentPart.type === 'output_text') {
              textParts.push(contentPart.text);
            }
          }
        }
      }
    }

    const text = textParts.join('');

    const usage: LanguageModelV4Usage = {
      inputTokens: {
        total: response.usage?.input_tokens ?? undefined,
        noCache: undefined,
        cacheRead: undefined,
        cacheWrite: undefined,
      },
      outputTokens: {
        total: response.usage?.output_tokens ?? undefined,
        text: undefined,
        reasoning: undefined,
      },
    };

    const finishReason: LanguageModelV4FinishReason = mapFoundryFinishReason({
      finishReason: response.incomplete_details?.reason,
      hasToolCalls: false,
    });

    return {
      content: [{ type: 'text', text }],
      finishReason,
      usage,
      warnings,
      response: {
        id: response.id,
        timestamp: response.created_at
          ? new Date(response.created_at * 1000)
          : new Date(),
        modelId: this.modelId,
      },
    };
  }

  async doStream(
    options: LanguageModelV4CallOptions,
  ): Promise<LanguageModelV4StreamResult> {
    const providerOptions = await parseProviderOptions({
      provider: providerOptionsName,
      providerOptions: options.providerOptions,
      schema: azureAIFoundryProviderOptionsSchema,
    });

    const warnings: Array<SharedV4Warning> = [];
    const conversationItems = convertToFoundryMessages(options.prompt);

    const projectClient = await this.config.getProjectClient();
    const openAIClient = projectClient.getOpenAIClient();
    const agentRef = this.getAgentReference(providerOptions);

    let conversationId = providerOptions?.conversationId;

    if (conversationId != null) {
      // Append messages to existing conversation
      if (conversationItems.length > 0) {
        await openAIClient.conversations.items.create(conversationId, {
          items: conversationItems,
        });
      }
    } else {
      // Create a new conversation with the messages
      const conversation = await openAIClient.conversations.create({
        items: conversationItems,
      });
      conversationId = conversation.id;
    }

    // Stream response
    const eventStream = openAIClient.responses.stream(
      { conversation: conversationId },
      { body: { agent: agentRef } },
    );

    // State for tracking stream
    let responseId: string | undefined;
    let finishReason: LanguageModelV4FinishReason = {
      unified: 'other',
      raw: undefined,
    };
    let usage: LanguageModelV4Usage = {
      inputTokens: {
        total: undefined,
        noCache: undefined,
        cacheRead: undefined,
        cacheWrite: undefined,
      },
      outputTokens: {
        total: undefined,
        text: undefined,
        reasoning: undefined,
      },
    };
    let activeTextId: string | undefined;
    let streamStarted = false;

    const self = this;

    const stream = new ReadableStream<LanguageModelV4StreamPart>({
      async start(controller) {
        try {
          for await (const event of eventStream) {
            if (options.abortSignal?.aborted) {
              controller.close();
              return;
            }

            // Emit stream-start on first event
            if (!streamStarted) {
              streamStarted = true;
              controller.enqueue({
                type: 'stream-start',
                warnings,
              });
            }

            // Include raw chunks if requested
            if (options.includeRawChunks) {
              controller.enqueue({
                type: 'raw',
                rawValue: event,
              });
            }

            switch (event.type) {
              case 'response.created': {
                responseId = event.response?.id;
                controller.enqueue({
                  type: 'response-metadata',
                  id: responseId,
                  timestamp: event.response?.created_at
                    ? new Date(event.response.created_at * 1000)
                    : new Date(),
                  modelId: self.modelId,
                });
                break;
              }

              case 'response.output_item.added': {
                if (
                  event.item?.type === 'message' ||
                  event.item?.type === undefined
                ) {
                  // Start of a text output block
                  const itemId: string = event.item?.id ?? generateId();
                  activeTextId = itemId;
                  controller.enqueue({
                    type: 'text-start',
                    id: itemId,
                  });
                }
                break;
              }

              case 'response.output_text.delta': {
                const textId = activeTextId ?? generateId();
                if (activeTextId == null) {
                  activeTextId = textId;
                  controller.enqueue({
                    type: 'text-start',
                    id: textId,
                  });
                }
                const delta: string = event.delta ?? '';
                controller.enqueue({
                  type: 'text-delta',
                  id: textId,
                  delta,
                });
                break;
              }

              case 'response.output_text.done': {
                if (activeTextId != null) {
                  controller.enqueue({
                    type: 'text-end',
                    id: activeTextId,
                  });
                  activeTextId = undefined;
                }
                break;
              }

              case 'response.output_item.done': {
                // If text was active, close it
                if (activeTextId != null) {
                  controller.enqueue({
                    type: 'text-end',
                    id: activeTextId,
                  });
                  activeTextId = undefined;
                }
                break;
              }

              case 'response.completed': {
                const response = event.response;
                finishReason = mapFoundryFinishReason({
                  finishReason: response?.incomplete_details?.reason,
                  hasToolCalls: false,
                });

                if (response?.usage) {
                  usage = {
                    inputTokens: {
                      total: response.usage.input_tokens ?? undefined,
                      noCache: undefined,
                      cacheRead: undefined,
                      cacheWrite: undefined,
                    },
                    outputTokens: {
                      total: response.usage.output_tokens ?? undefined,
                      text: undefined,
                      reasoning: undefined,
                    },
                  };
                }
                break;
              }

              case 'response.incomplete': {
                const response = event.response;
                finishReason = mapFoundryFinishReason({
                  finishReason: response?.incomplete_details?.reason,
                  hasToolCalls: false,
                });
                break;
              }

              // Function call events (for agents with function tools)
              case 'response.function_call_arguments.delta': {
                const toolCallId =
                  event.item_id ?? event.call_id ?? generateId();
                controller.enqueue({
                  type: 'tool-input-delta',
                  id: toolCallId,
                  delta: event.delta ?? '',
                });
                break;
              }

              default:
                // Unknown event types are silently ignored
                break;
            }
          }

          // Ensure stream-start was sent
          if (!streamStarted) {
            controller.enqueue({
              type: 'stream-start',
              warnings,
            });
          }

          // Close any open text block
          if (activeTextId != null) {
            controller.enqueue({
              type: 'text-end',
              id: activeTextId,
            });
          }

          // Emit finish
          controller.enqueue({
            type: 'finish',
            finishReason,
            usage,
          });

          controller.close();
        } catch (error) {
          controller.enqueue({
            type: 'error',
            error,
          });
          controller.close();
        }
      },
    });

    return { stream };
  }
}
