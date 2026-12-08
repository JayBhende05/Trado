// Exact decimal helpers for the UI. No floating point on money or quantities.
const SCALE = 8;
const pow10 = (n: number) => BigInt("1" + "0".repeat(n));

// "0.1" -> 10000000n (8 decimals). Returns 0n for empty or malformed input.
export function toUnits(value: string): bigint {
  const match = /^(\d+)(?:\.(\d{0,8}))?$/.exec(value);
  if (!match) return BigInt(0);
  return BigInt(match[1] + (match[2] ?? "").padEnd(SCALE, "0"));
}

// Formats a non-negative integer with `scale` decimals to 2 places, banker's rounding.
export function format2(units: bigint, scale: number = SCALE): string {
  const divisor = pow10(scale - 2);
  let rounded = units / divisor;
  const twiceRemainder = (units % divisor) * BigInt(2);
  if (twiceRemainder > divisor || (twiceRemainder === divisor && rounded % BigInt(2) === BigInt(1))) {
    rounded += BigInt(1);
  }
  const digits = rounded.toString().padStart(3, "0");
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

// price x quantity, shown to 2 decimals.
export function quoteValue(price: string, quantity: string): string {
  return format2(toUnits(price) * toUnits(quantity), SCALE * 2);
}
