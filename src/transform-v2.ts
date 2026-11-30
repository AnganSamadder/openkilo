import { Model, type Provider } from '@opencode/plugin';
import type { KiloGatewayModel } from './registry.js';

type Modality = 'text' | 'audio' | 'image' | 'video' | 'pdf';

function toModality(value: string): Modality {
  if (
    value === 'text' ||
    value === 'audio' ||
    value === 'image' ||
    value === 'video' ||
    value === 'pdf'
  ) {
    return value;
  }
  return 'text';
}

export function transformToOpenCodeModelsV2(
  models: KiloGatewayModel[],
  providerID: Provider.Info['id']
): Model.Info[] {
  return models.map((model) => {
    const id = Model.ID.make(model.id);

    return {
      id,
      modelID: id,
      providerID,
      name: model.name,
      capabilities: {
        tools: true,
        input: (model.architecture?.input_modalities || ['text']).map(toModality),
        output: (model.architecture?.output_modalities || ['text']).map(toModality),
      },
      variants: [],
      time: { released: 0 },
      cost: [],
      status: 'active',
      enabled: true,
      limit: {
        context: model.context_length || model.top_provider?.context_length || 128000,
        output: model.top_provider?.max_completion_tokens || 8192,
      },
    };
  });
}
