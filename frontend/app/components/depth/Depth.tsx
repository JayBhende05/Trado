"use client";

import { useEffect, useState } from "react";
import { getDepth, getKlines, getTicker, getTrades } from "../../utils/clients";
import { BidTable } from "./BidTable";
import { AskTable } from "./AskTable";
import { SignalingManager } from "@/app/utils/SignalingManager";
import { updateOrderBook } from "@/app/utils/updateOrderBook";
import { B24hrTicker, BTrades } from "@/app/utils/types";
import OrderBook from "../OrderBook";
import TradesBook from "../TradesBook";
import { quoteValue } from "@/app/utils/money";

export function Depth({ market }: { market: string }) {
  const [bids, setBids] = useState<[string, string][]>();
  const [asks, setAsks] = useState<[string, string][]>();
  const [price, setPrice] = useState<string | number>();
  const [btnType, setbtnType] = useState("orderbook");
  const [trades, setTrades] = useState<BTrades[] | BTrades>([]);

  useEffect(() => {
    getDepth(market).then((d) => {
      setBids(d.bids.reverse());
      setAsks(d.asks);
    });

    getTicker(market).then((t) => setPrice(t.lastPrice));

    getTrades(market).then((data) => {
      setTrades(data.map(mapWsTradeToBTrade));
      console.log("HTTP Trade Data is ", trades);

    });
    // setPrice(t[0].price);
    // console.log("Trades Price ", trades[0].price)

    const wsMarket = market.includes("_")
      ? market
      : market.replace("USDT", "_USDT").replace("USDC", "_USDC");

    SignalingManager.getInstance().registerCallback(
      "depthUpdate",
      (data: { Bids: [string, string][]; Asks: [string, string][] }) => {
        console.log("depthUpdate callback triggered with data:", data);
        setBids((prev) => {
          const updated = updateOrderBook(prev || [], data.Bids, true);
          console.log("Updated Bids state:", updated);
          return updated;
        });
        setAsks((prev) => {
          const updated = updateOrderBook(prev || [], data.Asks, false);
          console.log("Updated Asks state:", updated);
          return updated;
        });
      },
      `depth@${wsMarket}`
    );

    SignalingManager.getInstance().registerCallback(
      "24hrTicker",
      (data: Partial<B24hrTicker>) =>
        setPrice((prev) => data.lastPrice ?? prev ?? ""),
      `${wsMarket}@ticker`
    );

    SignalingManager.getInstance().registerCallback(
      "trade",
      (data) => {
        console.log("Trade DAta is ", data);
        const trade = mapWsTradeToBTrade(data);
        console.log("Trade Updated DAta is ", trade);

        setTrades((prev) => [trade, ...prev].slice(0, 30));
      },
      `trade@${wsMarket}`
    );

    SignalingManager.getInstance().sendMessage({
      method: "SUBSCRIBE",
      params: [`depth@${wsMarket}`, `trade@${wsMarket}`],
    });

    // getKlines(market, "1h", 1640099200, 1640100800).then(t => setPrice(t[0].close));

    return () => {
      SignalingManager.getInstance().deRegisterCallback(
        "depthUpdate",
        `depth@${wsMarket}`
      );
      SignalingManager.getInstance().deRegisterCallback(
        "24hrTicker",
        `${wsMarket}@ticker`
      );
      SignalingManager.getInstance().deRegisterCallback(
        "trade",
        `trade@${wsMarket}`
      );

      SignalingManager.getInstance().sendMessage({
        method: "UNSUBSCRIBE",
        params: [`depth@${wsMarket}`, `trade@${wsMarket}`],
      });
    };
  }, [market]);

  return (
    <div className="
    overflow-hidden
    rounded-xl
    border
    border-[#1F2937]
    bg-[#0D1117]
  ">

      {/* Tabs */}
      <div className="
      flex
      items-center
      gap-6
      border-b
      border-[#1F2937]
      px-4
    ">

        <OrderBookButton
          type={btnType}
          setType={setbtnType}
        />

        <TradeButton
          type={btnType}
          setType={setbtnType}
        />

      </div>


      {/* Content */}
      <div className="p-4">

        {btnType === "orderbook" ? (
          <section>

            <OrderBookTableHeader />

            <OrderBook
              asks={asks}
              bids={bids}
              price={price}
            />

          </section>
        ) : (
          <section>

            <TradeTableHeader />

            <TradesBook
              trades={trades}
            />

          </section>
        )}

      </div>

    </div>
  );
}

function OrderBookTableHeader() {
  return (
    <div className="
      grid
      grid-cols-3
      pb-3
      text-xs
      uppercase
      tracking-wide
      text-gray-500
    ">
      <div>
        Price
      </div>

      <div className="text-right">
        Size
      </div>

      <div className="text-right">
        Total
      </div>
    </div>
  );
}


function TradeTableHeader() {
  return (
    <div className="
      grid
      grid-cols-3
      pb-3
      text-xs
      uppercase
      tracking-wide
      text-gray-500
    ">
      <div>
        Price
      </div>

      <div className="text-right">
        Quantity
      </div>

      <div className="text-right">
        Time
      </div>
    </div>
  );
}

function OrderBookButton({
  type,
  setType,
}: {
  type: string;
  setType: (type: string) => void;
}) {
  return (
    <button
      onClick={() => setType("orderbook")}
      className={`
        relative
        py-3
        text-sm
        font-medium
        transition
        ${type === "orderbook"
          ? "text-white"
          : "text-gray-500 hover:text-white"
        }
      `}
    >
      Book

      {type === "orderbook" && (
        <span className="
          absolute
          bottom-0
          left-0
          right-0
          h-[2px]
          rounded-full
          bg-[#00D084]
        " />
      )}
    </button>
  );
}
function TradeButton({
  type,
  setType,
}: {
  type: string;
  setType: (type: string) => void;
}) {
  return (
    <button
      onClick={() => setType("trade")}
      className={`
        relative
        py-3
        text-sm
        font-medium
        transition
        ${type === "trade"
          ? "text-white"
          : "text-gray-500 hover:text-white"
        }
      `}
    >
      Trades

      {type === "trade" && (
        <span className="
          absolute
          bottom-0
          left-0
          right-0
          h-[2px]
          rounded-full
          bg-[#00D084]
        " />
      )}
    </button>
  );
}

function mapWsTradeToBTrade(ws: any): BTrades {
  return {
    id: ws.t,
    price: ws.p,
    qty: ws.q,
    quoteQty: quoteValue(ws.p, ws.q),
    time: ws.T,
    isBuyerMaker: ws.m,
    isBestMatch: ws.M,
  };
}
