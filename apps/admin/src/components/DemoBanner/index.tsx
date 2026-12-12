import { ArrowRightOutlined, ExperimentOutlined } from '@ant-design/icons';
import { Link, useIntl } from '@umijs/max';
import { useId, useState } from 'react';
import styles from './index.less';

type DemoBannerProps = { permissions?: readonly string[] };

export function DemoBanner(props: DemoBannerProps) {
  return process.env.OPENCORE_DISTRIBUTION_PROFILE === 'demo' ? (
    <DemoGuide {...props} />
  ) : null;
}

function DemoGuide({ permissions }: DemoBannerProps) {
  const { formatMessage } = useIntl();
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const warning = (
    <span className={styles.notice}>
      <ExperimentOutlined aria-hidden />
      <span>{formatMessage({ id: 'component.demo.warning' })}</span>
    </span>
  );

  if (!permissions) {
    return (
      <div className={styles.login} data-testid="demo-login">
        {warning}
      </div>
    );
  }

  const canReadTickets = permissions.includes('collaboration:ticket:read');
  const destinations = [
    {
      id: 'tickets',
      path: '/collaboration/tickets',
      visible: canReadTickets,
      label: formatMessage({ id: 'component.demo.tickets' }),
      hint: formatMessage({ id: 'component.demo.tickets.hint' }),
    },
    {
      id: 'reports',
      path: '/optional/reports',
      visible: permissions.includes('optional:report:read'),
      label: formatMessage({ id: 'component.demo.reports' }),
      hint: canReadTickets
        ? formatMessage({ id: 'component.demo.reports.tickets' })
        : formatMessage({ id: 'component.demo.reports.definitions' }),
    },
    {
      id: 'customers',
      path: '/business/accounts',
      // The workspace loads both customer rows and the sales summary.
      visible:
        permissions.includes('business:core:read') &&
        permissions.includes('business:sales:read'),
      label: formatMessage({ id: 'component.demo.customers' }),
      hint: formatMessage({ id: 'component.demo.customers.hint' }),
    },
  ].filter(({ visible }) => visible);
  const guideLabel = formatMessage({ id: 'component.demo.guide' });

  return (
    <div className={styles.banner} data-testid="demo-banner">
      <div className={styles.row}>
        {warning}
        {destinations.length > 0 && (
          <button
            type="button"
            aria-controls={expanded ? panelId : undefined}
            aria-expanded={expanded}
            className={styles.toggle}
            data-testid="demo-guide-toggle"
            onClick={() => setExpanded((open) => !open)}
          >
            {expanded
              ? formatMessage({ id: 'component.demo.close' })
              : guideLabel}
          </button>
        )}
      </div>
      {expanded && destinations.length > 0 && (
        <nav className={styles.guide} aria-label={guideLabel} id={panelId}>
          {destinations.map(({ id, path, label, hint }) => (
            <Link
              key={id}
              data-testid={`demo-guide-${id}`}
              className={styles.destination}
              to={path}
              onClick={() => setExpanded(false)}
            >
              <span>
                <strong>{label}</strong>
                <span className={styles.hint}>{hint}</span>
              </span>
              <ArrowRightOutlined aria-hidden />
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
