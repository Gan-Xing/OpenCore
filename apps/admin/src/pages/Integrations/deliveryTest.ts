import type { IntegrationProviderSummary } from '@opencore/sdk';

type DeliveryProvider = Pick<
  IntegrationProviderSummary,
  'type' | 'enabled' | 'name' | 'code' | 'config'
>;

export function getDeliveryOptions(
  providers: readonly DeliveryProvider[],
  channel: 'mail' | 'sms',
) {
  const adapter = channel === 'mail' ? 'smtp' : 'http';
  return providers
    .filter(
      (provider) =>
        provider.enabled &&
        provider.type === channel &&
        String(provider.config.adapter ?? '')
          .trim()
          .toLowerCase() === adapter,
    )
    .map((provider) => ({
      label: `${provider.name} (${provider.code})`,
      value: provider.code,
    }));
}
