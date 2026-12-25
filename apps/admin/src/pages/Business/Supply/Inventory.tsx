import { PageContainer } from '@ant-design/pro-components';
import { useState } from 'react';
import { Directory } from './Directory';
import { Orders } from './Orders';
import { useSupply } from './presentation';
import { Balances, MovementBook } from './Stock';
import styles from './supply.less';
export default function Inventory() {
  const { t } = useSupply();
  const [tab, set] = useState('stocks');
  return (
    <PageContainer
      title={t('仓库库存', 'Inventory')}
      tabActiveKey={tab}
      onTabChange={set}
      tabList={[
        { key: 'stocks', tab: t('库存余额', 'On hand') },
        { key: 'tasks', tab: t('收发任务', 'Receipts & shipments') },
        { key: 'ledger', tab: t('库存流水', 'Movements') },
        { key: 'warehouses', tab: t('仓库设置', 'Warehouses') },
      ]}
    >
      <div className={styles.screen}>
        {tab === 'stocks' && <Balances />}
        {tab === 'tasks' && <Orders area="inventory" />}
        {tab === 'ledger' && <MovementBook />}
        {tab === 'warehouses' && <Directory area="inventory" />}
      </div>
    </PageContainer>
  );
}
