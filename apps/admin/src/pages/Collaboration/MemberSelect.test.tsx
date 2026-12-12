import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CurrentPageExportButton } from '../shared/CurrentPageExportButton';
import { MemberSelect } from './MemberSelect';

const mocks = vi.hoisted(() => ({
  members: vi.fn(),
  protocol: vi.fn(),
  access: { canReadExportTools: false },
}));
vi.mock('@umijs/max', () => ({
  useAccess: () => mocks.access,
  useIntl: () => ({
    formatMessage: ({ defaultMessage }: { defaultMessage: string }) =>
      defaultMessage,
  }),
}));
vi.mock('@/services/opencore/platform', () => ({
  listOpenCoreUserOptions: mocks.members,
  getOpenCoreExportProtocol: mocks.protocol,
}));

describe('collaboration access', () => {
  afterEach(cleanup);

  it('looks up enabled members for the chosen username', async () => {
    mocks.members.mockResolvedValue([
      { username: 'operator', displayName: 'Sam' },
    ]);
    render(<MemberSelect value="operator" />);
    await screen.findByText('Sam (operator)');
    expect(mocks.members).toHaveBeenCalledWith({ enabled: true });
  });

  it('never requests the export protocol for a read-only user without export permission', async () => {
    mocks.protocol.mockResolvedValue({ status: 'active' });
    const button = (
      <CurrentPageExportButton
        resource="messages"
        columns={[{ title: 'Title', dataIndex: 'title' }]}
        rows={[{ title: 'Example' }]}
      />
    );
    const { rerender } = render(button);
    expect(screen.queryByRole('button')).toBeNull();
    expect(mocks.protocol).not.toHaveBeenCalled();
    mocks.access.canReadExportTools = true;
    rerender(
      <CurrentPageExportButton resource="messages" columns={[]} rows={[]} />,
    );
    await waitFor(() => expect(mocks.protocol).toHaveBeenCalledTimes(1));
  });
});
