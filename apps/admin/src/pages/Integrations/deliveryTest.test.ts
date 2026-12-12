import { describe, expect, it } from 'vitest';
import { getDeliveryOptions } from './deliveryTest';

describe('interactive delivery tests', () => {
  const providers = [
    {
      type: 'mail',
      code: 'configured.smtp',
      name: 'Mailbox',
      enabled: true,
      config: { adapter: ' SMTP ' },
    },
    {
      type: 'sms',
      code: 'configured.http',
      name: 'Text',
      enabled: true,
      config: { adapter: 'http' },
    },
    {
      type: 'sms',
      code: 'no-adapter',
      name: 'No adapter',
      enabled: true,
      config: {},
    },
    {
      type: 'mail',
      code: 'sandbox.mail',
      name: 'Sandbox',
      enabled: true,
      config: { adapter: 'sandbox' },
    },
    {
      type: 'mail',
      code: 'disabled.mail',
      name: 'Disabled',
      enabled: false,
      config: { adapter: 'smtp' },
    },
  ] as const;

  it('only offers enabled delivery adapters of the requested channel', () => {
    expect(
      getDeliveryOptions(providers, 'mail').map((item) => item.value),
    ).toEqual(['configured.smtp']);
    expect(
      getDeliveryOptions(providers, 'sms').map((item) => item.value),
    ).toEqual(['configured.http']);
  });

  it('has no send target in a sandbox-only installation', () => {
    expect(getDeliveryOptions(providers.slice(2), 'mail')).toEqual([]);
    expect(getDeliveryOptions(providers.slice(2), 'sms')).toEqual([]);
  });
});
