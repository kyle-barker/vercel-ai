import { LanguageModelV4Prompt } from '@ai-sdk/provider';

/**
 * A conversation item that can be sent to the Foundry conversations API.
 */
export type FoundryConversationItem = {
  type: 'message';
  role: 'user' | 'assistant' | 'system';
  content: string;
};

/**
 * Convert a LanguageModelV4Prompt to an array of Foundry conversation items.
 *
 * Foundry conversations accept simple message items with role and content.
 * Complex content parts (images, files, tool calls) are simplified to text
 * representations since the Foundry agent handles tool orchestration internally.
 */
export function convertToFoundryMessages(
  prompt: LanguageModelV4Prompt,
): FoundryConversationItem[] {
  const items: FoundryConversationItem[] = [];

  for (const message of prompt) {
    switch (message.role) {
      case 'system': {
        items.push({
          type: 'message',
          role: 'system',
          content: message.content,
        });
        break;
      }

      case 'user': {
        const textParts: string[] = [];
        for (const part of message.content) {
          switch (part.type) {
            case 'text':
              textParts.push(part.text);
              break;
            case 'file':
              // File content is not directly supported in conversation items.
              // Include a placeholder describing the file.
              textParts.push(`[File: ${part.mediaType}]`);
              break;
          }
        }
        if (textParts.length > 0) {
          items.push({
            type: 'message',
            role: 'user',
            content: textParts.join('\n'),
          });
        }
        break;
      }

      case 'assistant': {
        const textParts: string[] = [];
        for (const part of message.content) {
          switch (part.type) {
            case 'text':
              textParts.push(part.text);
              break;
            case 'tool-call':
              // Tool calls are managed by the agent internally.
              // Include as context for the conversation history.
              textParts.push(`[Tool call: ${part.toolName}(${part.args})]`);
              break;
            case 'reasoning':
              textParts.push(part.text);
              break;
          }
        }
        if (textParts.length > 0) {
          items.push({
            type: 'message',
            role: 'assistant',
            content: textParts.join('\n'),
          });
        }
        break;
      }

      case 'tool': {
        // Tool results are included as user messages since
        // Foundry agents manage their own tool execution.
        const textParts: string[] = [];
        for (const part of message.content) {
          if (part.type === 'tool-result') {
            const resultText =
              typeof part.result === 'string'
                ? part.result
                : JSON.stringify(part.result);
            textParts.push(
              `[Tool result for ${part.toolCallId}: ${resultText}]`,
            );
          }
        }
        if (textParts.length > 0) {
          items.push({
            type: 'message',
            role: 'user',
            content: textParts.join('\n'),
          });
        }
        break;
      }
    }
  }

  return items;
}
