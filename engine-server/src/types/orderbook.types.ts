
export interface Order {
    price: bigint;      // 4dp
    quantity: bigint;   // 8dp
    orderId: string;
    filled: bigint;     // 8dp
    side: "BUY" | "SELL";
    userId: string;
}

export interface Fill {
    price: bigint;          // 4dp
    qty: bigint;            // 8dp
    quoteAmount: bigint;    // paise, rounded once when the fill is created
    makerRemaining: bigint; // resting order's unfilled quantity before this fill
    tradeId: number;
    otherUserId: string;
    markerOrderId: string;
}
