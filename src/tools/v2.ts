import {
  clearAuth,
  isAuthenticated,
  isTokenExpired,
  loadAuth,
  loginWithApiKey,
  loginWithOAuth,
} from '../auth/index.js';
import { getAllModels, getFreeModels, getModels } from '../registry.js';

const emptyInput = {
  type: 'object' as const,
  properties: {},
  additionalProperties: false as const,
};

const loginInput = {
  type: 'object' as const,
  properties: {
    method: {
      type: 'string' as const,
      enum: ['oauth', 'api-key'] as const,
      description: 'Authentication method: "oauth" (browser) or "api-key"',
    },
    apiKey: {
      type: 'string' as const,
      description: 'API key (required if method is "api-key")',
    },
  },
  additionalProperties: false as const,
};

const modelsInput = {
  type: 'object' as const,
  properties: {
    filter: {
      type: 'string' as const,
      enum: ['free', 'all'] as const,
      description: 'Show "free" models or "all" models (requires authentication)',
    },
  },
  additionalProperties: false as const,
};

export function createV2Tools(onProviderRefresh: () => Promise<void>) {
  return [
    {
      name: 'kilo_login',
      description:
        'Authenticate with Kilo to access paid models. Supports API key or OAuth browser flow. Free models work without authentication.',
      input: loginInput,
      async execute(input: unknown) {
        const args = input as { method?: 'oauth' | 'api-key'; apiKey?: string };

        if (args.method === 'api-key') {
          if (!args.apiKey) {
            return {
              content:
                'Error: API key is required when using api-key method. Usage: kilo_login --method api-key --api-key YOUR_KEY',
            };
          }

          const result = await loginWithApiKey(args.apiKey);
          if (!result.success) return { content: `✗ ${result.message}` };

          await onProviderRefresh();
          return {
            content: `✓ ${result.message}\n\nYou now have access to all Kilo models including paid ones.`,
          };
        }

        const result = await loginWithOAuth();
        if (!result.success) return { content: `✗ ${result.message}` };

        await onProviderRefresh();
        return {
          content: `✓ ${result.message}\n\nYou now have access to all Kilo models including paid ones.`,
        };
      },
    },
    {
      name: 'kilo_logout',
      description:
        'Clear stored Kilo authentication credentials. You will still have access to free models.',
      input: emptyInput,
      async execute() {
        const wasAuthenticated = await isAuthenticated();
        await clearAuth();
        await onProviderRefresh();

        return {
          content: wasAuthenticated
            ? '✓ Logged out successfully. Free models will still be available.'
            : 'No authentication was stored. Free models are available without login.',
        };
      },
    },
    {
      name: 'kilo_status',
      description: 'Check Kilo authentication status and available models.',
      input: emptyInput,
      async execute() {
        const auth = await loadAuth();

        if (auth.type === 'api-key') {
          return {
            content: '✓ Authenticated with API key\n\nAll Kilo models (free + paid) are available.',
          };
        }

        if (auth.type === 'oauth') {
          const expired = isTokenExpired(auth.expiresAt);
          const status = expired ? ' (token expired, will refresh on use)' : '';
          return {
            content: `✓ Authenticated with OAuth${status}\n\nAll Kilo models (free + paid) are available.`,
          };
        }

        return {
          content:
            '✗ Not authenticated\n\nFree models are available without login. Use kilo_login to access paid models.',
        };
      },
    },
    {
      name: 'kilo_refresh',
      description: 'Force refresh the Kilo model registry from Kilo Gateway',
      input: emptyInput,
      async execute() {
        try {
          const models = await getModels(true);
          await onProviderRefresh();
          const freeModels = getFreeModels(models);

          return {
            content: `✓ Model registry refreshed\n\nFound ${freeModels.length} free models available without authentication.`,
          };
        } catch (error) {
          return {
            content: `✗ Failed to refresh models: ${error instanceof Error ? error.message : String(error)}`,
          };
        }
      },
    },
    {
      name: 'kilo_models',
      description: 'List available Kilo models (free models only if not authenticated)',
      input: modelsInput,
      async execute(input: unknown) {
        const args = input as { filter?: 'free' | 'all' };

        try {
          const models = await getModels(false);
          const filtered = args.filter === 'all' ? getAllModels(models) : getFreeModels(models);

          if (filtered.length === 0) {
            return { content: 'No models found.' };
          }

          const lines = filtered.slice(0, 50).map((model) => `  ${model.id}: ${model.name}`);
          const remaining = filtered.length > 50 ? `\n  ... and ${filtered.length - 50} more` : '';

          return {
            content: `Available models (${filtered.length}):\n${lines.join('\n')}${remaining}`,
          };
        } catch (error) {
          return {
            content: `✗ Failed to list models: ${error instanceof Error ? error.message : String(error)}`,
          };
        }
      },
    },
  ];
}
