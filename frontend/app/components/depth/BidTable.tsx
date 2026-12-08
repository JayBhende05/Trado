
import { format2, toUnits } from "@/app/utils/money";

export const BidTable = ({ bids }: {bids: [string, string][]}) => {
    let currentTotal = BigInt(0);
    const relevantBids = bids.slice(0, 15);
    // console.log(relevantBids)
    const bidsWithTotal: [string, string, bigint][] = relevantBids.map(([price, quantity]) => [price, quantity, currentTotal += toUnits(quantity)]);
    const maxTotal = currentTotal;

    return <div>
        {bidsWithTotal?.map(([price, quantity, total]) => <Bid maxTotal={maxTotal} total={total} key={price} price={price} quantity={quantity} />)}
    </div>
}

function Bid({ price, quantity, total, maxTotal }: { price: string, quantity: string, total: bigint, maxTotal: bigint }) {
    return (
        <div
            style={{
                display: "flex",
                position: "relative",
                width: "100%",
                backgroundColor: "transparent",
                overflow: "hidden",
            }}
        >
        <div
            style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: `${maxTotal ? Number((total * BigInt(10000)) / maxTotal) / 100 : 0}%`,
            height: "100%",
            background: "rgba(1, 167, 129, 0.325)",
            transition: "width 0.3s ease-in-out",
            }}
        ></div>
            <div className={`flex justify-between text-xs w-full`}>
                <div>
                    {price}
                </div>
                <div>
                    {quantity}
                </div>
                <div>
                    {format2(total)}
                </div>
            </div>
        </div>
    );
}
