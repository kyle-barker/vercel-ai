import { describe, it, expect } from 'vitest';
import { convertToFoundryMessages } from './convert-to-foundry-messages';
import { LanguageModelV4Prompt } from '@ai-sdk/provider';

describe('convertToFoundryMessages', () => {
  it('should convert a system message', () => {
    const prompt: LanguageModelV4Prompt = [
      { role: 'system', content: 'You are a helpful assistant.' },
    ];

    const result = convertToFoundryMessages(prompt);

    expect(result).toEqual([
      {
        type: 'message',
        role: 'system',
        content: 'You are a helpful assistant.',
      },
    ]);
  });

  it('should convert a user text message', () => {
    const prompt: LanguageModelV4Prompt = [
      {
        role: 'user',
        content: [{ type: 'text', text: 'Hello!' }],
      },
    ];

    const result = convertToFoundryMessages(prompt);

    expect(result).toEqual([
      {
        type: 'message',
        role: 'user',
        content: 'Hello!',
      },
    ]);
  });

  it('should combine multiple user text parts', () => {
    const prompt: LanguageModelV4Prompt = [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Hello!' },
          { type: 'text', text: 'How are you?' },
        ],
      },
    ];

    const result = convertToFoundryMessages(prompt);

    expect(result).toEqual([
      {
        type: 'message',
        role: 'user',
        content: 'Hello!\nHow are you?',
      },
    ]);
  });

  it('should handle file parts as placeholders', () => {
    const prompt: LanguageModelV4Prompt = [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Look at this:' },
          {
            type: 'file',
            data: new Uint8Array([1, 2, 3]),
            mediaType: 'image/png',
          },
        ],
      },
    ];

    const result = convertToFoundryMessages(prompt);

    expect(result).toEqual([
      {
        type: 'message',
        role: 'user',
        content: 'Look at this:\n[File: image/png]',
      },
    ]);
  });

  it('should convert assistant messages with text', () => {
    const prompt: LanguageModelV4Prompt = [
      {
        role: 'assistant',
        content: [{ type: 'text', text: 'I can help you.' }],
      },
    ];

    const result = convertToFoundryMessages(prompt);

    expect(result).toEqual([
      {
        type: 'message',
        role: 'assistant',
        content: 'I can help you.',
      },
    ]);
  });

  it('should convert assistant messages with tool calls', () => {
    const prompt: LanguageModelV4Prompt = [
      {
        role: 'assistant',
        content: [
          {
            type: 'tool-call',
            toolCallId: 'tc1',
            toolName: 'search',
            args: '{"query":"test"}',
          },
        ],
      },
    ];

    const result = convertToFoundryMessages(prompt);

    expect(result).toEqual([
      {
        type: 'message',
        role: 'assistant',
        content: '[Tool call: search({"query":"test"})]',
      },
    ]);
  });

  it('should convert tool result messages as user messages', () => {
    const prompt: LanguageModelV4Prompt = [
      {
        role: 'tool',
        content: [
          {
            type: 'tool-result',
            toolCallId: 'tc1',
            toolName: 'search',
            result: { results: ['item1'] },
          },
        ],
      },
    ];

    const result = convertToFoundryMessages(prompt);

    expect(result).toEqual([
      {
        type: 'message',
        role: 'user',
        content: '[Tool result for tc1: {"results":["item1"]}]',
      },
    ]);
  });

  it('should handle a multi-turn conversation', () => {
    const prompt: LanguageModelV4Prompt = [
      { role: 'system', content: 'Be helpful.' },
      {
        role: 'user',
        content: [{ type: 'text', text: 'What can you do?' }],
      },
      {
        role: 'assistant',
        content: [{ type: 'text', text: 'I can help with many things.' }],
      },
      {
        role: 'user',
        content: [{ type: 'text', text: 'Tell me more.' }],
      },
    ];

    const result = convertToFoundryMessages(prompt);

    expect(result).toHaveLength(4);
    expect(result[0]).toEqual({
      type: 'message',
      role: 'system',
      content: 'Be helpful.',
    });
    expect(result[1]).toEqual({
      type: 'message',
      role: 'user',
      content: 'What can you do?',
    });
    expect(result[2]).toEqual({
      type: 'message',
      role: 'assistant',
      content: 'I can help with many things.',
    });
    expect(result[3]).toEqual({
      type: 'message',
      role: 'user',
      content: 'Tell me more.',
    });
  });

  it('should return empty array for empty prompt', () => {
    const result = convertToFoundryMessages([]);
    expect(result).toEqual([]);
  });
});
