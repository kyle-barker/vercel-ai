import { LanguageModelV4, NoSuchModelError } from '@ai-sdk/provider';
import {
  AzureAIFoundryLanguageModel,
  AzureAIFoundryLanguageModelConfig,
} from './azure-ai-foundry-language-model';

export interface AzureAIFoundryProvider {
  /**
   * Creates an Azure AI Foundry language model backed by a Foundry agent.
   *
   * The `modelId` parameter is used as the agent name for the request.
   * The agent configured via `agentName` in the provider settings is used
   * as the default; passing a `modelId` here overrides it.
   *
   * @param modelId - The agent name to use (defaults to the provider's agentName).
   * @returns A LanguageModelV4 instance.
   */
  (modelId?: string): LanguageModelV4;

  /**
   * Creates an Azure AI Foundry language model backed by a Foundry agent.
   */
  languageModel(modelId?: string): LanguageModelV4;

  /**
   * Alias for `languageModel`.
   */
  chat(modelId?: string): LanguageModelV4;
}

export interface AzureAIFoundryProviderSettings {
  /**
   * The Azure AI Foundry project endpoint URL.
   *
   * @example 'https://your-project.services.ai.azure.com/api/projects/your-project'
   */
  projectEndpoint: string;

  /**
   * A TokenCredential from `@azure/identity` for authenticating requests.
   * If not provided, `DefaultAzureCredential` will be used.
   */
  credential?: any;

  /**
   * The name of the Foundry agent to use.
   */
  agentName: string;

  /**
   * The version of the Foundry agent to use.
   */
  agentVersion?: string;
}

/**
 * Create an Azure AI Foundry provider instance.
 */
export function createAzureAIFoundry(
  options: AzureAIFoundryProviderSettings,
): AzureAIFoundryProvider {
  // Lazy-initialize the AIProjectClient to defer the import
  // of @azure/ai-projects and @azure/identity to runtime.
  let projectClient: any;

  const getProjectClient = () => {
    if (projectClient != null) {
      return projectClient;
    }

    // Dynamic require is avoided; we expect the caller to have
    // @azure/ai-projects and @azure/identity installed as peer deps.
    // The client is constructed from the credential passed in settings.
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { AIProjectClient } = require('@azure/ai-projects');
      const credential = options.credential ?? getDefaultCredential();
      projectClient = new AIProjectClient(options.projectEndpoint, credential);
      return projectClient;
    } catch (error) {
      throw new Error(
        'Failed to create AIProjectClient. Ensure @azure/ai-projects and ' +
          '@azure/identity are installed as dependencies. ' +
          `Original error: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };

  const getDefaultCredential = () => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { DefaultAzureCredential } = require('@azure/identity');
      return new DefaultAzureCredential();
    } catch (error) {
      throw new Error(
        'Failed to create DefaultAzureCredential. Ensure @azure/identity is ' +
          'installed, or provide a credential via the `credential` option. ' +
          `Original error: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };

  const createLanguageModel = (modelId?: string) => {
    const agentName = modelId ?? options.agentName;
    if (!agentName) {
      throw new NoSuchModelError({
        modelId: modelId ?? '',
        modelType: 'languageModel',
      });
    }

    const config: AzureAIFoundryLanguageModelConfig = {
      provider: 'azure-ai-foundry.language-model',
      agentName,
      agentVersion: options.agentVersion,
      projectClient: getProjectClient(),
    };

    return new AzureAIFoundryLanguageModel(agentName, config);
  };

  const provider = function (modelId?: string) {
    if (new.target) {
      throw new Error(
        'The Azure AI Foundry model function cannot be called with the new keyword.',
      );
    }
    return createLanguageModel(modelId);
  };

  provider.languageModel = createLanguageModel;
  provider.chat = createLanguageModel;

  return provider as AzureAIFoundryProvider;
}
