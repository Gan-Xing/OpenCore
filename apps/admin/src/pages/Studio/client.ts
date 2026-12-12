import { createStudioClient } from '@opencore/sdk';
import {
  getRequiredAdminToken,
  opencoreSdkRequest,
} from '@/services/opencore/client';

export const studio = createStudioClient(opencoreSdkRequest);
export const token = getRequiredAdminToken;
