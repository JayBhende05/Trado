import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";

// vi.mock is hoisted above everything, so the mock fn must be hoisted too.
const { sendAndAwaitMock } = vi.hoisted(() => ({ sendAndAwaitMock: vi.fn() }));

// Same file the router imports ("../RedisManger.js" from src/routes).
vi.mock("../src/RedisManger.js", () => ({
    RedisManager: {
        getInstance: () => ({ sendAndAwait: sendAndAwaitMock })
    }
}));


// IMPORTANT: import after vi.mock
const { default: orderRouter } = await import("../src/routes/orderRouter.js");


const app = express();

app.use(express.json());
app.use("/order", orderRouter);



describe("POST /order", () => {

    beforeEach(() => {
        vi.clearAllMocks();
    });


    it("should create an order and return redis response", async () => {

        sendAndAwaitMock.mockResolvedValue({
            Done: "Brother"
        });


        const response = await request(app)
            .post("/order")
            .send({
                userId: "01",
                price: 120,
                quantity: 10,
                side: "BUY",
                market: "BTCUSDT"
            });


        expect(response.status).toBe(200);


        expect(response.body).toEqual({
            response: {
                Done: "Brother"
            }
        });


        expect(sendAndAwaitMock)
            .toHaveBeenCalledWith({
                type: "CREATE_ORDER",
                data: {
                    userId: "01",
                    price: "120",
                    quantity: "10",
                    side: "BUY",
                    market: "BTCUSDT"
                }
            });

    });

    it("rejects amounts with too much precision instead of rounding them", async () => {

        const response = await request(app)
            .post("/order")
            .send({ userId: "1", price: 0.1 + 0.2, quantity: "1", side: "BUY", market: "BTC_USDT" });

        expect(response.status).toBe(400);
        expect(sendAndAwaitMock).not.toHaveBeenCalled();
    });

});