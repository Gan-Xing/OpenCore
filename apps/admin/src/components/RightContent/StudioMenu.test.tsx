import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { ConfigProvider } from 'antd';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StudioMenu } from './StudioMenu';

const mocks = vi.hoisted(() => ({ push: vi.fn(), navigation: vi.fn() }));
vi.mock('@umijs/max', () => ({
  history: { push: mocks.push },
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock('@/services/opencore/client', () => ({
  getRequiredAdminToken: () => 'session',
  opencoreSdkRequest: mocks.navigation,
}));
const menu = (company: string) => (
  <ConfigProvider theme={{ zeroRuntime: true, token: { motion: false } }}>
    <StudioMenu key={company} />
  </ConfigProvider>
);
const open = () => fireEvent.click(screen.getByTestId('studio-quick-menu'));

describe('company business shortcuts', () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(cleanup);
  it('loads on demand and links to the authorized module', async () => {
    mocks.navigation.mockResolvedValue([{ code: 'assets', name: 'Equipment' }]);
    render(menu('a'));
    expect(mocks.navigation).not.toHaveBeenCalled();
    open();
    fireEvent.click(await screen.findByTestId('studio-quick-assets'));
    expect(mocks.navigation).toHaveBeenCalledWith('/tools/studio/navigation', {
      token: 'session',
    });
    expect(mocks.push).toHaveBeenCalledWith('/tools/studio?code=assets');
  });
  it('does not render a delayed response from a previous company', async () => {
    let resolve!: (v: unknown) => void;
    mocks.navigation
      .mockReturnValueOnce(
        new Promise((r) => {
          resolve = r;
        }),
      )
      .mockResolvedValueOnce([]);
    const view = render(menu('a'));
    open();
    await screen.findByTestId('studio-quick-home');
    view.rerender(menu('b'));
    open();
    await screen.findByText('app.header.studioEmpty');
    await act(async () => {
      resolve([{ code: 'assets', name: 'Sensitive' }]);
    });
    expect(screen.queryByText('Sensitive')).toBeNull();
    fireEvent.click(screen.getByTestId('studio-quick-home'));
    expect(mocks.push).toHaveBeenCalledWith('/tools/studio');
  });
  it('retries transient errors without displaying stale shortcuts', async () => {
    mocks.navigation
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([{ code: 'suppliers', name: 'Partners' }]);
    render(menu('a'));
    open();
    fireEvent.click(await screen.findByText('app.error.retry'));
    expect(await screen.findByTestId('studio-quick-suppliers')).toBeDefined();
  });
});
