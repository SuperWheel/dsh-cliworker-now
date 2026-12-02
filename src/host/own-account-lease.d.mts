export const OWN_ACCOUNT_BUSY: string
export function ownAccountBusy(error: unknown): boolean
export function busyLeaseMatches(error: unknown, directory?: string): boolean
export function stillHoldsAccountLease(error: unknown): Promise<boolean>
export function assertOwnAccountLeaseIdle(root: string): Promise<void>
export function acquireOwnAccountLease(root: string, nonce: string): Promise<void>
export function ownsOwnAccountLease(root: string, nonce: string): Promise<boolean>
export function releaseOwnAccountLease(root: string, nonce: string): Promise<void>
