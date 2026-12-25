import { PageContainer } from '@ant-design/pro-components';
import { Orders } from './Orders';
import { useSupply } from './presentation';
import styles from './supply.less';
export default function Payables() {
  const { t } = useSupply();
  return (
    <PageContainer title={t('应付对账', 'Payables')}>
      <div className={styles.screen}>
        <Orders area="payables" />
      </div>
    </PageContainer>
  );
}
