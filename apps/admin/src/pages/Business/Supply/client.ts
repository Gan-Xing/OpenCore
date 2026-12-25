import { createSupplyClient } from '@opencore/sdk';
import {
  getRequiredAdminToken,
  opencoreSdkRequest,
} from '@/services/opencore/client';

export const api = createSupplyClient(opencoreSdkRequest);
export const token = getRequiredAdminToken;
