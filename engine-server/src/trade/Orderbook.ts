

import { Order, Fill } from "../types/orderbook.types"
import { formatUnits, notional, PRICE_DECIMALS, QTY_DECIMALS } from "../money"

export class Orderbook {
    bids: Order[];
    asks: Order[];
    baseAsset: string;
    quoteAsset: string;
    lastTradeId: number;
    currentPrice: bigint;

    constructor(baseAsset: string, bids: Order[], asks: Order[], lastTradeId: number, currentPrice: bigint) {
        this.bids = bids;
        this.asks = asks;
        this.baseAsset = baseAsset;
        this.quoteAsset = "USDT"
        this.lastTradeId = lastTradeId || 0;
        this.currentPrice = currentPrice;
    }

    ticker() {
        return `${this.baseAsset}_${this.quoteAsset}`;
    }


    addOrder(order: Order): {
        executedQty: bigint,
        fills: Fill[]
    } {

        if (order.side === "BUY") {
            const { executedQty, fills } = this.matchAsks(order);
            order.filled = executedQty;
            console.log("Fills Created")
            if (executedQty === order.quantity) {
                return {
                    executedQty,
                    fills
                };
            }
            this.bids.push(order);
            return {
                executedQty,
                fills
            };
        } else {
            const { executedQty, fills } = this.matchBids(order);
            order.filled = executedQty;
            if (executedQty === order.quantity) {
                return {
                    executedQty,
                    fills
                }
            }
            this.asks.push(order);
            return {
                executedQty,
                fills
            }
        }
    }

    matchAsks(order: Order): { fills: Fill[]; executedQty: bigint } {
        const fills: Fill[] = [];
        let executedQty = 0n;
        console.log("Matching of Asks Started")

        for (let i = 0; i < this.asks.length; i++) {
            const ask = this.asks[i];
            if (!ask) continue;

            const remainingAskQty = ask.quantity - ask.filled;
            if (ask.price <= order.price && executedQty < order.quantity && remainingAskQty > 0n) {
                const wanted = order.quantity - executedQty;
                const filledQty = wanted < remainingAskQty ? wanted : remainingAskQty;
                executedQty += filledQty;
                ask.filled += filledQty;
                fills.push({
                    price: ask.price,
                    qty: filledQty,
                    quoteAmount: notional(ask.price, filledQty),
                    makerRemaining: remainingAskQty,
                    tradeId: this.lastTradeId++,
                    otherUserId: ask.userId,
                    markerOrderId: ask.orderId
                });
            }
        }

        for (let i = 0; i < this.asks.length; i++) {
            const ask = this.asks[i];
            if (ask && ask.filled === ask.quantity) {
                this.asks.splice(i, 1);
                i--;
            }
        }

        return {
            fills,
            executedQty
        };
    }

    matchBids(order: Order): { fills: Fill[], executedQty: bigint } {
        const fills: Fill[] = [];
        let executedQty = 0n;
        console.log("Matching of Bids Started")

        for (let i = 0; i < this.bids.length; i++) {
            const bid = this.bids[i];
            if (!bid) {
                throw new Error("Invalid bid");
            }

            const remainingBidQty = bid.quantity - bid.filled;
            if (bid.price >= order.price && executedQty < order.quantity && remainingBidQty > 0n) {
                const wanted = order.quantity - executedQty;
                const amountRemaining = wanted < remainingBidQty ? wanted : remainingBidQty;
                executedQty += amountRemaining;
                bid.filled += amountRemaining;
                fills.push({
                    price: bid.price,
                    qty: amountRemaining,
                    quoteAmount: notional(bid.price, amountRemaining),
                    makerRemaining: remainingBidQty,
                    tradeId: this.lastTradeId++,
                    otherUserId: bid.userId,
                    markerOrderId: bid.orderId
                });
            }
        }
        for (let i = 0; i < this.bids.length; i++) {
            const bid = this.bids[i];
            if (!bid) {
                throw new Error("Invalid bid");
            }
            if (bid.filled === bid.quantity) {
                this.bids.splice(i, 1);
                i--;
            }
        }
        return {
            fills,
            executedQty
        };
    }

    getDepth() {
        // Remaining quantity per price level, formatted for the API edge.
        const levels = (orders: Order[]): [string, string][] => {
            const totals = new Map<bigint, bigint>();
            for (const order of orders) {
                totals.set(order.price, (totals.get(order.price) ?? 0n) + order.quantity - order.filled);
            }
            return [...totals]
                .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
                .map(([price, quantity]) => [formatUnits(price, PRICE_DECIMALS), formatUnits(quantity, QTY_DECIMALS)]);
        };

        return {
            bids: levels(this.bids),
            asks: levels(this.asks)
        };
    }



}
