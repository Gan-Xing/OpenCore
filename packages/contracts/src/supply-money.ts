import { supplyReviewThreshold, type SupplyPrice } from './supply';

// Work in hundredths for both the browser preview and API. Round each extended
// line half up, and recompute from cumulative quantity after a split delivery.
function hundredths(value: string): bigint {
  if (
    typeof value !== 'string' ||
    !/^(0|[1-9][0-9]{0,15})([.][0-9]{1,2})?$/.test(value)
  ) {
    throw new RangeError('Invalid decimal');
  }
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(2, '0'));
}

function format(raw: bigint) {
  const digits = raw.toString().padStart(3, '0');
  return digits.slice(0, -2) + '.' + digits.slice(-2);
}

export function purchaseAmount(
  lines: readonly Pick<SupplyPrice, 'quantity' | 'unitPrice'>[],
) {
  const cents = lines.reduce(
    (sum, l) =>
      sum + (hundredths(l.quantity) * hundredths(l.unitPrice) + 50n) / 100n,
    0n,
  );
  if (cents > 999999999999999999n)
    throw new RangeError('Amount exceeds storage precision');
  return format(cents);
}
export function requiresFinance(amount: string) {
  return hundredths(amount) >= hundredths(supplyReviewThreshold);
}
