import { PageContainer } from '@ant-design/pro-components';
import { Orders } from './Orders';
import { useSupply } from './presentation';
import styles from './supply.less';
export default function Fulfillment() {
  const { t } = useSupply();
  return (
    <PageContainer title={t('销售履约', 'Sales fulfillment')}>
      <div className={styles.screen}>
        <Orders area="fulfillment" />
      </div>
    </PageContainer>
  );
}
