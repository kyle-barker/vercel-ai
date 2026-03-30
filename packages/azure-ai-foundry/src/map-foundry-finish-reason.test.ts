import { describe, it, expect } from 'vitest';
import { mapFoundryFinishReason } from './map-foundry-finish-reason';

describe('mapFoundryFinishReason', () => {
  it('should map undefined to stop', () => {
    expect(
      mapFoundryFinishReason({ finishReason: undefined, hasToolCalls: false }),
    ).toEqual({ unified: 'stop', raw: undefined });
  });

  it('should map "stop" to stop', () => {
    expect(
      mapFoundryFinishReason({ finishReason: 'stop', hasToolCalls: false }),
    ).toEqual({ unified: 'stop', raw: 'stop' });
  });

  it('should map "end_turn" to stop', () => {
    expect(
      mapFoundryFinishReason({ finishReason: 'end_turn', hasToolCalls: false }),
    ).toEqual({ unified: 'stop', raw: 'end_turn' });
  });

  it('should map "max_output_tokens" to length', () => {
    expect(
      mapFoundryFinishReason({
        finishReason: 'max_output_tokens',
        hasToolCalls: false,
      }),
    ).toEqual({ unified: 'length', raw: 'max_output_tokens' });
  });

  it('should map "length" to length', () => {
    expect(
      mapFoundryFinishReason({ finishReason: 'length', hasToolCalls: false }),
    ).toEqual({ unified: 'length', raw: 'length' });
  });

  it('should map "content_filter" to content-filter', () => {
    expect(
      mapFoundryFinishReason({
        finishReason: 'content_filter',
        hasToolCalls: false,
      }),
    ).toEqual({ unified: 'content-filter', raw: 'content_filter' });
  });

  it('should return tool-calls when hasToolCalls is true', () => {
    expect(
      mapFoundryFinishReason({ finishReason: 'stop', hasToolCalls: true }),
    ).toEqual({ unified: 'tool-calls', raw: 'stop' });
  });

  it('should map unknown reasons to other', () => {
    expect(
      mapFoundryFinishReason({
        finishReason: 'some_unknown',
        hasToolCalls: false,
      }),
    ).toEqual({ unified: 'other', raw: 'some_unknown' });
  });
});
