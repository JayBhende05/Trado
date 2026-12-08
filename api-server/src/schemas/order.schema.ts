import { z } from "zod";

// Accepts a string or JSON number and passes it on as an exact decimal string.
// Extra precision is rejected, never silently rounded.
const decimal = (maxDecimals: number) =>
    z.union([z.string(), z.number()])
        .transform(String)
        .refine(
            value => /^\d{1,10}(\.\d+)?$/.test(value)
                && (value.split(".")[1]?.length ?? 0) <= maxDecimals
                && /[1-9]/.test(value),
            { message: `Must be a positive decimal with at most ${maxDecimals} decimals` }
        );

export const orderSchema = z.object({
    userId: z.string(),
    price: decimal(4),
    quantity: decimal(8),
    side: z.enum(["BUY", "SELL"]),
    market: z.string()
});


export type Order = z.infer<typeof orderSchema>;
