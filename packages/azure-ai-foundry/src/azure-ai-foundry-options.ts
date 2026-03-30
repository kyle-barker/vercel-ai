import * as z4 from 'zod/v4';

export const azureAIFoundryProviderOptionsSchema = z4.object({
  /**
   * An existing conversation ID to continue. When provided, messages are
   * appended to this conversation instead of creating a new one.
   */
  conversationId: z4.string().optional(),

  /**
   * Override the agent name for this specific call.
   */
  agentName: z4.string().optional(),

  /**
   * Override the agent version for this specific call.
   */
  agentVersion: z4.string().optional(),
});

export type AzureAIFoundryProviderOptions = z4.infer<
  typeof azureAIFoundryProviderOptionsSchema
>;
