import { describe, it, expect, vi, beforeEach } from "vitest";

const { sendToApi, sendToQueue, publishMessage } = vi.hoisted(() => ({
    // JSON.stringify like the real client does, so a stray BigInt fails the test.
    sendToApi: vi.fn((_id: string, message: unknown) => { JSON.stringify(message); }),
    sendToQueue: vi.fn((message: unknown) => { JSON.stringify(message); }),
    publishMessage: vi.fn((_channel: string, message: unknown) => { JSON.stringify(message); }),
}));

// Same file Engine.ts imports ("../RedisManager" from src/trade).
vi.mock("../src/RedisManager", () => ({
    RedisManager: { getInstance: () => ({ sendToApi, sendToQueue, publishMessage }) }
}));

import { Engine } from "../src/trade/Engine";

const MARKET = "BTC_USDT";
const BUYER = "1";
const SELLER = "2";

let engine: Engine;

const balances = (userId: string) => structuredClone((engine as any).balances.get(userId));
const order = (userId: string, side: "BUY" | "SELL", price: string, quantity: string) =>
    engine.createOrder(MARKET, price, quantity, side, userId);

beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => { });
    engine = new Engine();
});

describe("exact sums", () => {

    it("spends exactly 0.30 on buys of 0.10 and 0.20", () => {
        const before = balances(BUYER);

        order(SELLER, "SELL", "0.1", "1");
        order(BUYER, "BUY", "0.1", "1");
        order(SELLER, "SELL", "0.2", "1");
        order(BUYER, "BUY", "0.2", "1");

        expect(before.USDT.available - balances(BUYER).USDT.available).toBe(30n);
    });

    it("receives exactly 0.3 BTC from buys of 0.1 and 0.2", () => {
        const before = balances(BUYER);

        order(SELLER, "SELL", "100", "0.3");
        order(BUYER, "BUY", "100", "0.1");
        order(BUYER, "BUY", "100", "0.2");

        expect(balances(BUYER).BTC.available - before.BTC.available).toBe(30_000_000n);
        expect((engine as any).orderbooks[0].asks).toHaveLength(0);
    });
});

describe("buy then sell at the same price", () => {

    it.each([
        ["120", "10"],
        ["0.1", "3"],
        ["60000.1234", "0.12345678"],
        ["1.005", "1"],
    ])("leaves the balance unchanged (%s x %s)", (price, quantity) => {
        const before = balances(BUYER);

        order(SELLER, "SELL", price, quantity);
        order(BUYER, "BUY", price, quantity);
        order(SELLER, "BUY", price, quantity);
        order(BUYER, "SELL", price, quantity);

        expect(balances(BUYER)).toEqual(before);
    });
});

describe("insufficient funds", () => {

    it("rejects a buy that costs 0.01 more than the balance and changes nothing", () => {
        const before = balances(BUYER);

        expect(() => order(BUYER, "BUY", "10000000.01", "1")).toThrow("Insufficient funds");

        expect(balances(BUYER)).toEqual(before);
        expect((engine as any).orderbooks[0].bids).toHaveLength(0);
        expect(sendToQueue).not.toHaveBeenCalled();
    });

    it("accepts a buy that costs exactly the balance", () => {
        order(BUYER, "BUY", "10000000", "1");

        expect(balances(BUYER).USDT).toEqual({ available: 0n, locked: 1_000_000_000n });
    });

    it("replies once with ORDER_FAILED", () => {
        engine.process({
            clientId: "c1",
            message: { type: "CREATE_ORDER", data: { userId: BUYER, side: "BUY", market: MARKET, price: "10000000.01", quantity: "1" } }
        });

        expect(sendToApi).toHaveBeenCalledTimes(1);
        expect(sendToApi.mock.calls[0]?.[1]).toMatchObject({ type: "ORDER_FAILED" });
    });

    it("rejects an order worth less than 0.01 (it would be free)", () => {
        expect(() => order(BUYER, "BUY", "60000", "0.00000008")).toThrow("below 0.01");
    });
});

describe("settlement", () => {

    it("returns the price difference to a buyer who matched a cheaper ask", () => {
        const before = balances(BUYER);

        order(SELLER, "SELL", "100", "1");
        order(BUYER, "BUY", "120", "1");

        expect(balances(BUYER).USDT).toEqual({ available: before.USDT.available - 10_000n, locked: 0n });
    });

    it("leaves nothing locked when a resting buy is filled in pieces", () => {
        const buyer = balances(BUYER);
        const seller = balances(SELLER);

        order(BUYER, "BUY", "1.005", "3"); // locks 3.02 (3.015, half to even)
        order(SELLER, "SELL", "1.005", "1"); // each piece is 1.00
        order(SELLER, "SELL", "1.005", "1");
        order(SELLER, "SELL", "1.005", "1");

        const paid = buyer.USDT.available - balances(BUYER).USDT.available;
        const received = balances(SELLER).USDT.available - seller.USDT.available;
        expect(balances(BUYER).USDT.locked).toBe(0n);
        expect(paid).toBe(302n);
        expect(received).toBe(300n);
        expect((engine as any).roundingBalance).toBe(paid - received);
    });

    it("sends integer units to the database queue and decimals to the API", () => {
        order(SELLER, "SELL", "60000.5", "0.001");
        engine.process({
            clientId: "c1",
            message: { type: "CREATE_ORDER", data: { userId: BUYER, side: "BUY", market: MARKET, price: "60000.5", quantity: "0.001" } }
        });

        expect(sendToQueue.mock.calls[0]?.[0]).toMatchObject({
            data: { priceE4: "600005000", quantityE8: "100000", quoteQuantityE2: "6000" }
        });
        expect(sendToApi.mock.calls[0]?.[1]).toMatchObject({
            payload: { executedQty: "0.001", fills: [{ price: "60000.5", qty: "0.001" }] }
        });
    });
});
