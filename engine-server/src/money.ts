// All money, prices and quantities are BigInt integers at a fixed scale.
export const PRICE_DECIMALS = 4; // 1 unit = 0.0001 USDT
export const QTY_DECIMALS = 8;   // 1 unit = 0.00000001 BTC
export const QUOTE_DECIMALS = 2; // 1 unit = 0.01 USDT ("paise")

const NOTIONAL_DIVISOR = 10n ** BigInt(PRICE_DECIMALS + QTY_DECIMALS - QUOTE_DECIMALS);

// "12.5" -> 125000n at 4 decimals. Rejects anything that would need rounding.
export function parseUnits(value: string, decimals: number): bigint {
    const match = typeof value === "string" ? /^(\d{1,10})(?:\.(\d+))?$/.exec(value) : null;
    const fraction = match?.[2] ?? "";
    if (!match || fraction.length > decimals) {
        throw new Error(`Invalid amount: ${value} (max ${decimals} decimals)`);
    }
    return BigInt(match[1] + fraction.padEnd(decimals, "0"));
}

// 125000n at 4 decimals -> "12.5"
export function formatUnits(units: bigint, decimals: number): string {
    const sign = units < 0n ? "-" : "";
    const digits = (units < 0n ? -units : units).toString().padStart(decimals + 1, "0");
    const whole = digits.slice(0, digits.length - decimals);
    const fraction = digits.slice(digits.length - decimals).replace(/0+$/, "");
    return sign + whole + (fraction ? `.${fraction}` : "");
}

// Banker's rounding (half to even) for non-negative integers.
export function divRoundHalfEven(numerator: bigint, denominator: bigint): bigint {
    const quotient = numerator / denominator;
    const twiceRemainder = (numerator % denominator) * 2n;
    const roundUp = twiceRemainder > denominator || (twiceRemainder === denominator && quotient % 2n === 1n);
    return roundUp ? quotient + 1n : quotient;
}

// price x quantity in quote units. The only place money is rounded.
export function notional(price: bigint, quantity: bigint): bigint {
    return divRoundHalfEven(price * quantity, NOTIONAL_DIVISOR);
}
