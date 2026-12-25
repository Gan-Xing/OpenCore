import { PageContainer } from '@ant-design/pro-components';
import { useState } from 'react';
import { Directory } from './Directory';
import { Orders } from './Orders';
import { useSupply } from './presentation';
import styles from './supply.less';
export default function Procurement() {
  const { t } = useSupply();
  const [tab, set] = useState('orders');
  return (
    <PageContainer
      title={t('采购管理', 'Procurement')}
      tabActiveKey={tab}
      onTabChange={set}
      tabList={[
        { key: 'orders', tab: t('采购单', 'Purchases') },
        { key: 'suppliers', tab: t('供应商', 'Suppliers') },
      ]}
    >
      <div className={styles.screen}>
        {tab === 'orders' ? (
          <Orders area="procurement" />
        ) : (
          <Directory area="procurement" />
        )}
      </div>
    </PageContainer>
  );
}
