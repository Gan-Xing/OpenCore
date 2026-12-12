import {
  deliverOutboxMessage,
  evaluateProviderDeliveryHealth,
} from './integration.delivery-adapter';
import {
  seedIntegrationOutbox,
  seedIntegrationProviders,
} from './integration.seed';

describe('runtime delivery adapter', () => {
  it.each(['mail', 'sms'] as const)(
    'never reports a sandbox or missing %s adapter as delivered',
    async (channel) => {
      const template = seedIntegrationProviders.find(
        (provider) => provider.type === channel,
      );
      const message = seedIntegrationOutbox.find(
        (row) => row.channel === channel,
      );
      if (!template || !message) throw new Error('Missing seed channel');
      for (const config of [
        { adapter: 'sandbox' },
        { adapter: ' SANDBOX ' },
        {},
        { adapter: '' },
      ]) {
        const provider = { ...template, config, enabled: true };
        const error = expect.stringContaining('Sandbox or missing adapter');
        await expect(
          evaluateProviderDeliveryHealth(provider),
        ).resolves.toMatchObject({ status: 'degraded', error });
        await expect(
          deliverOutboxMessage({ channel, provider, message }),
        ).resolves.toMatchObject({ status: 'failed', error });
      }
    },
  );
});
