import type { Plugin as PluginV1 } from '@opencode-ai/plugin';
import { Plugin, Provider } from '@opencode/plugin';
import type { Model } from '@opencode/plugin';
import { isAuthenticated, loadAuth, refreshAccessTokenIfNeeded } from './auth/index.js';
import { getAllModels, getFreeModels, getModels } from './registry.js';
import {
  kiloLoginTool,
  kiloLogoutTool,
  kiloModelsTool,
  kiloRefreshTool,
  kiloStatusTool,
} from './tools/index.js';
import { createV2Tools } from './tools/v2.js';
import { transformToOpenCodeModels } from './transform.js';
import { transformToOpenCodeModelsV2 } from './transform-v2.js';

export const openkilo: PluginV1 = async () => {
  return {
    tool: {
      kilo_login: kiloLoginTool,
      kilo_logout: kiloLogoutTool,
      kilo_status: kiloStatusTool,
      kilo_refresh: kiloRefreshTool,
      kilo_models: kiloModelsTool,
    },

    async config(config) {
      config.provider = config.provider ?? {};

      try {
        const models = await getModels(false);
        const authenticated = await isAuthenticated();

        const filteredModels = authenticated ? getAllModels(models) : getFreeModels(models);
        const openCodeModels = transformToOpenCodeModels(filteredModels);

        config.provider.openkilo = {
          name: 'OpenKilo',
          npm: '@openrouter/ai-sdk-provider',
          options: { 
            baseURL: 'https://api.kilo.ai/api/openrouter/',
            apiKey: 'anonymous',
          },
          models: openCodeModels,
        };
      } catch (error) {
        console.error('[OpenKilo] Failed to load models:', error);
      }
    },
  };
};

const PROVIDER_ID = Provider.ID.make('openkilo');
const PROVIDER_NAME = 'OpenKilo';
const PROVIDER_PACKAGE = '@opencode/ai/providers/openrouter';
const BASE_URL = 'https://api.kilo.ai/api/openrouter/';
const ANONYMOUS_KEY = 'anonymous';

type ProviderSource = {
  info: Provider.Info;
  models: readonly Model.Info[];
};

async function v2Credential(): Promise<string> {
  const auth = await loadAuth();

  if (auth.type === 'api-key') {
    return auth.apiKey;
  }

  if (auth.type === 'oauth') {
    const token = await refreshAccessTokenIfNeeded();
    if (token) return token;
  }

  return ANONYMOUS_KEY;
}

async function loadV2Source(): Promise<ProviderSource> {
  const models = await getModels(false);
  const authenticated = await isAuthenticated();
  const filteredModels = authenticated ? getAllModels(models) : getFreeModels(models);

  return {
    info: {
      id: PROVIDER_ID,
      name: PROVIDER_NAME,
      activation: 'enabled',
      package: PROVIDER_PACKAGE,
      settings: {
        baseURL: BASE_URL,
        apiKey: await v2Credential(),
      },
    },
    models: transformToOpenCodeModelsV2(filteredModels, PROVIDER_ID),
  };
}

// V2 loads the default export as a definition with `setup`; V1 calls `server`.
// Keeping both avoids breaking existing V1 installations while fixing V2.
export default {
  ...Plugin.define({
    id: 'openkilo',
    async setup(ctx) {
      let source: ProviderSource | undefined;

      const refreshSource = async () => {
        try {
          source = await loadV2Source();
        } catch (error) {
          console.error('[OpenKilo] Failed to load models:', error);
        }
      };

      const syncProvider = async () => {
        await refreshSource();
        await ctx.provider.reload();
      };

      await refreshSource();

      await ctx.provider.transform((editor) => {
        if (source) editor.add(source);
      });

      await ctx.tool.transform((editor) => {
        for (const tool of createV2Tools(syncProvider)) {
          editor.add(tool);
        }
      });
    },
  }),
  server: openkilo,
};
