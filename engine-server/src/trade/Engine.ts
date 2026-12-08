import { RedisManager } from "../RedisManager";
import { proccessMessage, UserBalance } from "../types/engine.types";
import { Fill, Order } from "../types/orderbook.types";
import { Orderbook } from "./Orderbook";
import { formatUnits, notional, parseUnits, PRICE_DECIMALS, QTY_DECIMALS, QUOTE_DECIMALS } from "../money";

export const BASE_CURRENCY = "USDT";

export class Engine {
    private orderbooks: Orderbook[] = [];
    private balances: Map<string, UserBalance> = new Map();
    // Paise left over (or owed) when a locked buy order is filled in several pieces.
    private roundingBalance = 0n;

    constructor() {
        this.orderbooks = [new Orderbook(`BTC`, [], [], 0, 0n)];
        this.setBaseBalances();
        console.log("Initial orderbook is", this.orderbooks)
        console.log("Initial balances are", this.balances)
    }

    public process({ clientId, message }: proccessMessage) {
        switch (message.type) {
            case 'CREATE_ORDER':
                try {
                    const { executedQty, fills, orderId } = this.createOrder(message.data.market, message.data.price, message.data.quantity, message.data.side, message.data.userId);

                    console.log("order placed successfully", {
                        clientId,
                        executedQty,
                        fills,
                        orderId
                    })
                    console.log("Updated balance is", this.balances)
                    console.log("Updated Orderbook is", this.orderbooks)
                    console.log("Response published to Id", clientId);
                    RedisManager.getInstance().sendToApi(clientId, {
                        type: "ORDER_PLACED",
                        status: "SUCCESS",
                        payload: {
                            executedQty: formatUnits(executedQty, QTY_DECIMALS),
                            fills: fills.map(fill => ({
                                price: formatUnits(fill.price, PRICE_DECIMALS),
                                qty: formatUnits(fill.qty, QTY_DECIMALS),
                                tradeId: fill.tradeId,
                                otherUserId: fill.otherUserId,
                                markerOrderId: fill.markerOrderId
                            })),
                            orderId
                        },
                    })

                    console.log("--------------END-----------------")

                    break;
                } catch (error) {
                    console.log("Failed to place order", {
                        clientId,
                        error
                    })
                    RedisManager.getInstance().sendToApi(clientId, {
                        type: "ORDER_FAILED",
                        status: "FAILED",
                        payload: {
                            executedQty: "0",
                            fills: [],
                            orderId: ""
                        },
                    })
                }
                break;

            case 'GET_DEPTH':
                try {
                    const market = message.data.market;
                    const orderbook = this.orderbooks.find(o => o.ticker() === market);
                    if (!orderbook) {
                        throw new Error("No orderbook found");
                    }
                    RedisManager.getInstance().sendToApi(clientId, {
                        type: "DEPTH",
                        payload: orderbook.getDepth()
                    });
                } catch (e) {
                    console.log(e);
                    RedisManager.getInstance().sendToApi(clientId, {
                        type: "DEPTH",
                        payload: {
                            bids: [],
                            asks: []
                        }
                    });
                }
                break;

        }


    }


    createOrder(market: string, priceInput: string, quantityInput: string, side: "BUY" | "SELL", userId: string) {

        const orderbook = this.orderbooks.find(o => o.ticker() === market)
        const baseAsset = market.split("_")[0];
        const quoteAsset = market.split("_")[1];

        if (!orderbook) {
            throw new Error("No orderbook found");
        }
        if (!baseAsset || !quoteAsset) {
            throw new Error("Missing asset");
        }

        const price = parseUnits(priceInput, PRICE_DECIMALS);
        const quantity = parseUnits(quantityInput, QTY_DECIMALS);
        if (notional(price, quantity) <= 0n) {
            throw new Error("Order value is below 0.01");
        }

        this.checkAndLockFunds(baseAsset, quoteAsset, side, userId, price, quantity);

        const order: Order = {
            price,
            quantity,
            orderId: Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15),
            filled: 0n,
            side,
            userId
        }

        const { fills, executedQty } = orderbook.addOrder(order);
        this.updateBalance(userId, baseAsset, quoteAsset, side, price, quantity, fills);
        this.createDbTrades(fills, market, side, quoteAsset);
        console.log("Balance of Buyers and Seller Updated");
        this.publisWsDepthUpdates(fills, price, side, market);
        this.publishWsTrades(fills, userId, market);
        return { executedQty, fills, orderId: order.orderId };
    }

    setBaseBalances() {
        for (const userId of ["1", "2", "5"]) {
            this.balances.set(userId, {
                [BASE_CURRENCY]: {
                    available: parseUnits("10000000", QUOTE_DECIMALS),
                    locked: 0n
                },
                "BTC": {
                    available: parseUnits("10000000", QTY_DECIMALS),
                    locked: 0n
                }
            });
        }
    }

    private balanceOf(userId: string, asset: string) {
        const balance = this.balances.get(userId)?.[asset];
        if (!balance) {
            throw new Error("Insufficient funds");
        }
        return balance;
    }

    checkAndLockFunds(baseAsset: string, quoteAsset: string, side: "BUY" | "SELL", userId: string, price: bigint, quantity: bigint) {
        const balance = this.balanceOf(userId, side === "BUY" ? quoteAsset : baseAsset);
        const amount = side === "BUY" ? notional(price, quantity) : quantity;
        if (balance.available < amount) {
            throw new Error("Insufficient funds");
        }
        balance.available -= amount;
        balance.locked += amount;
        console.log("Checked and Locked Funds")
    }

    updateBalance(userId: string, baseAsset: string, quoteAsset: string, side: "BUY" | "SELL", price: bigint, quantity: bigint, fills: Fill[]) {
        let takerRemaining = quantity;

        for (const fill of fills) {
            const buyerId = side === "BUY" ? userId : fill.otherUserId;
            const sellerId = side === "BUY" ? fill.otherUserId : userId;

            // The buy order's limit price and unfilled quantity before this fill.
            const buyLimit = side === "BUY" ? price : fill.price;
            const buyRemaining = side === "BUY" ? takerRemaining : fill.makerRemaining;

            // Keep locked == notional(limit, unfilled) so nothing is left stuck.
            const released = notional(buyLimit, buyRemaining) - notional(buyLimit, buyRemaining - fill.qty);
            const atLimit = notional(buyLimit, fill.qty);

            const buyerQuote = this.balanceOf(buyerId, quoteAsset);
            buyerQuote.locked -= released;
            buyerQuote.available += atLimit - fill.quoteAmount; // price improvement
            this.balanceOf(sellerId, quoteAsset).available += fill.quoteAmount;
            this.roundingBalance += released - atLimit;

            this.balanceOf(sellerId, baseAsset).locked -= fill.qty;
            this.balanceOf(buyerId, baseAsset).available += fill.qty;

            takerRemaining -= fill.qty;
        }
    }


    createDbTrades(fills: Fill[], market: string, side: "BUY" | "SELL", currency_code: string) {
        console.log("Inside create DB Trades")
        fills.forEach(fill => {
            RedisManager.getInstance().sendToQueue({
                type: "TRADE_ADDED",
                data: {
                    market,
                    id: fill.tradeId.toString(),
                    side,
                    isBuyerMaker: side === "SELL",
                    priceE4: fill.price.toString(),
                    quantityE8: fill.qty.toString(),
                    quoteQuantityE2: fill.quoteAmount.toString(),
                    timestamp: Date.now(),
                    currency_code,
                }
            });
        });
    }


    publishWsTrades(fills: Fill[], userId: string, market: string) {
        fills.forEach(fill => {
            RedisManager.getInstance().publishMessage(`trade@${market}`, {
                stream: `trade@${market}`,
                data: {
                    e: "trade",
                    t: fill.tradeId,
                    m: fill.otherUserId === userId,
                    p: formatUnits(fill.price, PRICE_DECIMALS),
                    q: formatUnits(fill.qty, QTY_DECIMALS),
                    s: market,
                }
            });
        });
    }

    publisWsDepthUpdates(fills: Fill[], price: bigint, side: "BUY" | "SELL", market: string) {
        const orderbook = this.orderbooks.find(o => o.ticker() === market);
        if (!orderbook) {
            return;
        }
        const depth = orderbook.getDepth();
        const filledPrices = fills.map(f => formatUnits(f.price, PRICE_DECIMALS));
        const orderPrice = formatUnits(price, PRICE_DECIMALS);
        if (side === "BUY") {
            const updatedAsks = depth.asks.filter(x => filledPrices.includes(x[0]));
            filledPrices.forEach(p => {
                if (!updatedAsks.some(x => x[0] === p)) {
                    updatedAsks.push([p, "0"]);
                }
            });
            const updatedBid = depth?.bids.find(x => x[0] === orderPrice);
            console.log("publish ws depth updates")
            RedisManager.getInstance().publishMessage(`depth@${market}`, {
                stream: `depth@${market}`,
                data: {
                    a: updatedAsks,
                    b: updatedBid ? [updatedBid] : [],
                    e: "depth"
                }
            });
        }
        if (side === "SELL") {
            const updatedBids = depth.bids.filter(x => filledPrices.includes(x[0]));
            filledPrices.forEach(p => {
                if (!updatedBids.some(x => x[0] === p)) {
                    updatedBids.push([p, "0"]);
                }
            });
            const updatedAsk = depth.asks.find(x => x[0] === orderPrice);
            console.log("publish ws depth updates")
            RedisManager.getInstance().publishMessage(`depth@${market}`, {
                stream: `depth@${market}`,
                data: {
                    a: updatedAsk ? [updatedAsk] : [],
                    b: updatedBids,
                    e: "depth"
                }
            });
        }
    }



}