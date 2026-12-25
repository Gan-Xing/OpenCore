import { Alert, Button } from 'antd';
export { useResource } from '../shared/useResource';
import { useStudioText } from './messages';

export function LoadFailure({ retry }: { retry: () => void }) {
  const t = useStudioText();
  return (
    <Alert
      type="error"
      showIcon
      title={t('loadError')}
      action={<Button onClick={retry}>{t('retry')}</Button>}
    />
  );
}
