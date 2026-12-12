import { UnauthorizedException } from '@nestjs/common';
import { createApiErrorBody } from '@opencore/common';
import { getRequestContext } from '@opencore/core';

/** HTTP actions must always be attributed to the principal resolved by the guard. */
export function requireRequestActor(): string {
  const username = getRequestContext()?.actorUsername;
  if (!username) {
    throw new UnauthorizedException(
      createApiErrorBody({
        code: 'AUTH_USER_MISSING',
        message: 'Missing authenticated user',
      }),
    );
  }
  return username;
}
