import { LanguageModelV4FinishReason } from '@ai-sdk/provider';

export function mapFoundryFinishReason({
  finishReason,
  hasToolCalls,
}: {
  finishReason: string | undefined;
  hasToolCalls: boolean;
}): LanguageModelV4FinishReason {
  if (hasToolCalls) {
    return { unified: 'tool-calls', raw: finishReason };
  }

  switch (finishReason) {
    case undefined:
    case 'stop':
    case 'end_turn':
      return { unified: 'stop', raw: finishReason };
    case 'max_output_tokens':
    case 'max_tokens':
    case 'length':
      return { unified: 'length', raw: finishReason };
    case 'content_filter':
      return { unified: 'content-filter', raw: finishReason };
    default:
      return { unified: 'other', raw: finishReason };
  }
}
