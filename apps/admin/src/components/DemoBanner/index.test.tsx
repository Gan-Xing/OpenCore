import { readFileSync } from 'node:fs';
import { fireEvent, render, screen } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '@/locales/en-US/component';
import zh from '@/locales/zh-CN/component';
import { DemoBanner } from './index';

let messages: Record<string, string> = zh;
vi.mock('@umijs/max', () => ({
  Link: ({ children, to, ...props }: PropsWithChildren<{ to: string }>) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useIntl: () => ({
    formatMessage: ({ id }: { id: string }) => messages[id],
  }),
}));

const fullAccess = [
  'business:core:read',
  'business:sales:read',
  'collaboration:ticket:read',
  'optional:report:read',
];

describe('distribution demo banner', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    messages = zh;
  });

  it('keys build output by profile to keep demo assets out of customer installs', () => {
    const project = JSON.parse(readFileSync('project.json', 'utf8'));
    expect(project.targets.build.inputs).toContainEqual({
      env: 'OPENCORE_DISTRIBUTION_PROFILE',
    });
  });

  it.each([undefined, 'delivery', 'DEMO', 'demo-test'])(
    'leaves the regular shell and login unchanged for %s',
    (profile) => {
      vi.stubEnv('OPENCORE_DISTRIBUTION_PROFILE', profile);
      const { container } = render(
        <>
          <DemoBanner />
          <DemoBanner permissions={fullAccess} />
        </>,
      );
      expect(container).toBeEmptyDOMElement();
    },
  );

  it('shows the warning before authentication without links or actions', () => {
    vi.stubEnv('OPENCORE_DISTRIBUTION_PROFILE', 'demo');
    render(<DemoBanner />);
    expect(screen.getByTestId('demo-login')).toHaveTextContent(
      '演示环境 · 请勿录入真实数据',
    );
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('can reopen the real local destinations after closing the guide or navigating', () => {
    vi.stubEnv('OPENCORE_DISTRIBUTION_PROFILE', 'demo');
    render(<DemoBanner permissions={fullAccess} />);
    const toggle = screen.getByRole('button', { name: '操作导览' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link')).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('demo-guide-tickets')).toHaveAttribute(
      'href',
      '/collaboration/tickets',
    );
    expect(screen.getByTestId('demo-guide-reports')).toHaveAttribute(
      'href',
      '/optional/reports',
    );
    expect(screen.getByTestId('demo-guide-customers')).toHaveAttribute(
      'href',
      '/business/accounts',
    );
    fireEvent.click(screen.getByRole('button', { name: '收起导览' }));
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByTestId('demo-banner')).toHaveTextContent(
      '演示环境 · 请勿录入真实数据',
    );
    fireEvent.click(toggle);
    expect(screen.getAllByRole('link')).toHaveLength(3);
    fireEvent.click(screen.getByTestId('demo-guide-tickets'));
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('drops links when grants change and distinguishes ticket reports from definitions', () => {
    vi.stubEnv('OPENCORE_DISTRIBUTION_PROFILE', 'demo');
    const { rerender } = render(<DemoBanner permissions={fullAccess} />);
    fireEvent.click(screen.getByTestId('demo-guide-toggle'));
    expect(screen.getByTestId('demo-guide-reports')).toHaveTextContent('工单');
    rerender(
      <DemoBanner
        permissions={['optional:report:read', 'business:core:read']}
      />,
    );
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.getByTestId('demo-guide-customers')).toBeVisible();
    expect(screen.getByTestId('demo-guide-reports')).toHaveTextContent(
      '报表定义',
    );
    rerender(
      <DemoBanner
        permissions={['collaboration:ticket:read', 'business:sales:read']}
      />,
    );
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByTestId('demo-guide-tickets')).toBeVisible();
    rerender(<DemoBanner permissions={['business:lifecycle:read']} />);
    expect(screen.getByTestId('demo-banner')).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('localizes the full demo flow', () => {
    vi.stubEnv('OPENCORE_DISTRIBUTION_PROFILE', 'demo');
    messages = en;
    render(<DemoBanner permissions={fullAccess} />);
    expect(screen.getByTestId('demo-banner')).toHaveTextContent(
      'Do not enter real data',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Explore the demo' }));
    expect(screen.getByRole('button', { name: 'Close guide' })).toBeVisible();
    expect(screen.getByRole('link', { name: /Customers/ })).toBeVisible();
    expect(screen.getByRole('link', { name: /Tickets/ })).toBeVisible();
    expect(screen.getByRole('link', { name: /Reports/ })).toBeVisible();
  });
});
