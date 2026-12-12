import { useIntl } from '@umijs/max';
import { Button, Select, type SelectProps } from 'antd';
import { useEffect, useState } from 'react';
import { listOpenCoreUserOptions } from '@/services/opencore/platform';

export function MemberSelect(props: SelectProps) {
  const intl = useIntl();
  const [revision, setRevision] = useState(0);
  const [options, setOptions] = useState<SelectProps['options']>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setFailed(false);
    listOpenCoreUserOptions({ enabled: true })
      .then((members) => {
        if (active)
          setOptions(
            members.map(({ username, displayName }) => ({
              value: username,
              label:
                username === displayName
                  ? username
                  : `${displayName} (${username})`,
            })),
          );
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [revision]);
  if (failed)
    return (
      <Button onClick={() => setRevision((n) => n + 1)}>
        {intl.formatMessage({
          id: 'pages.collaboration.retryMembers',
          defaultMessage: 'Retry loading members',
        })}
      </Button>
    );
  return (
    <Select
      {...props}
      style={{ minWidth: 220, width: '100%' }}
      loading={!options}
      options={options}
      showSearch
      optionFilterProp="label"
    />
  );
}
