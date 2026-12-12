import { Injectable } from '@nestjs/common';
import { getRequestContext } from '@opencore/core';
import { randomUUID } from 'node:crypto';
import type { SystemNoticeInboxRecord } from './system-notice.repository';

export type SystemNoticeRealtimeEventType =
  | 'notice.published'
  | 'notice.read'
  | 'snapshot';

export type SystemNoticeRealtimeEvent = {
  id: string;
  type: SystemNoticeRealtimeEventType;
  userId: string;
  unreadCount: number;
  noticeIds: readonly string[];
  notices: readonly SystemNoticeInboxRecord[];
  generatedAt: string;
};

export type SystemNoticeRealtimeListener = (
  event: SystemNoticeRealtimeEvent,
) => void;

@Injectable()
export class SystemNoticeRealtimeService {
  private readonly subscribers = new Map<
    string,
    Map<string, Set<SystemNoticeRealtimeListener>>
  >();

  subscribe(
    userId: string,
    listener: SystemNoticeRealtimeListener,
  ): () => void {
    const tenantId = getRequestContext()?.tenantId ?? 'tenant_root';
    const users =
      this.subscribers.get(tenantId) ??
      new Map<string, Set<SystemNoticeRealtimeListener>>();
    const listeners =
      users.get(userId) ?? new Set<SystemNoticeRealtimeListener>();
    listeners.add(listener);
    users.set(userId, listeners);
    this.subscribers.set(tenantId, users);

    return () => {
      if (!listeners.delete(listener)) return;
      if (listeners.size === 0) users.delete(userId);
      if (users.size === 0) this.subscribers.delete(tenantId);
    };
  }

  getSubscribedUserIds(): readonly string[] {
    const tenantId = getRequestContext()?.tenantId ?? 'tenant_root';
    return [...(this.subscribers.get(tenantId)?.keys() ?? [])];
  }

  publish(userId: string, event: SystemNoticeRealtimeEvent): void {
    const tenantId = getRequestContext()?.tenantId ?? 'tenant_root';
    for (const listener of this.subscribers.get(tenantId)?.get(userId) ?? []) {
      listener(event);
    }
  }
}

export function createSystemNoticeRealtimeEvent(input: {
  type: SystemNoticeRealtimeEventType;
  userId: string;
  unreadCount: number;
  noticeIds?: readonly string[];
  notices?: readonly SystemNoticeInboxRecord[];
}): SystemNoticeRealtimeEvent {
  return {
    id: randomUUID(),
    type: input.type,
    userId: input.userId,
    unreadCount: input.unreadCount,
    noticeIds: input.noticeIds ?? [],
    notices: input.notices ?? [],
    generatedAt: new Date().toISOString(),
  };
}
