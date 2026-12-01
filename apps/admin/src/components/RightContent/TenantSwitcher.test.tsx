import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TenantSwitcher } from './index';

const { useModel, switchTenant } = vi.hoisted(() => ({
  useModel: vi.fn(),
  switchTenant: vi.fn(),
}));

vi.mock('@umijs/max', () => ({
  useModel,
  useIntl: () => ({
    formatMessage: ({ defaultMessage }: { defaultMessage: string }) =>
      defaultMessage,
  }),
}));

vi.mock('@/services/opencore/auth', () => ({
  switchOpenCoreTenant: switchTenant,
}));

const homeTenant = {
  code: 'root',
  name: 'Root Tenant',
  membershipId: 'member-root',
};

describe('TenantSwitcher', () => {
  it('shows the visited tenant and allows returning to the only membership', async () => {
    useModel.mockReturnValue({
      initialState: {
        currentUser: {
          accessMode: 'platform-visit',
          activeTenant: { code: 'client' },
          tenantOptions: [homeTenant],
        },
      },
      setInitialState: vi.fn(),
    });
    switchTenant.mockResolvedValue({ permissionCodes: [] });
    const reload = vi
      .spyOn(window.location, 'reload')
      .mockImplementation(() => undefined);

    try {
      render(<TenantSwitcher />);
      const switcher = screen.getByRole('button', { name: 'Switch tenant' });
      expect(switcher).toHaveTextContent('client');
      fireEvent.mouseEnter(switcher);
      fireEvent.click(await screen.findByText('Root Tenant (root)'));

      await waitFor(() => expect(reload).toHaveBeenCalled());
      expect(switchTenant).toHaveBeenCalledWith({
        membershipId: 'member-root',
      });
    } finally {
      reload.mockRestore();
    }
  });

  it('hides the switcher when the sole membership is already in use', () => {
    useModel.mockReturnValue({
      initialState: {
        currentUser: {
          accessMode: 'tenant',
          activeMembership: { id: homeTenant.membershipId },
          activeTenant: homeTenant,
          tenantOptions: [homeTenant],
        },
      },
    });

    render(<TenantSwitcher />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
