import { Order } from "./orderbook.types";

export type proccessMessage = {
    clientId: string,
    message: {
        type: "CREATE_ORDER",
        data: {
            userId: string,
            price: string,     // decimal string, e.g. "60000.50"
            quantity: string,  // decimal string, e.g. "0.001"
            side: "BUY" | "SELL",
            market: string
        }
    }
}
    |
{
    clientId: string,
    message: {
        type: "GET_DEPTH",
        data: {
            market: string
        }
    }
}

export interface UserBalance {
    [key: string]: {
        available: bigint; // USDT: paise (2dp), BTC: 8dp
        locked: bigint;
    }
}

export type SendMessageToAPI = {
    type: string;
    status: "SUCCESS" | "FAILED";
    payload: {
        orderId: string;
        executedQty: string;
        fills: {
            price: string;
            qty: string;
            tradeId: number;
        }[];
    }
}
    |
{
    type: string;
    payload: {
        bids: [],
        asks: []
    }
}
    |
{
    type: string;
    payload: {
        bids: [string, string][],
        asks: [string, string][]
    }
}