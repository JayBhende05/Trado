import { format2, toUnits } from "@/app/utils/money";

export const AskTable = ({ asks }: { asks: [string, string][] }) => {
    let currentTotal = BigInt(0);
    // console.log("DATA ASK" , asks);
    const relevantAsks = asks.slice(0, 15); //Big to small 
    // console.log("ASKS are ", relevantAsks)
   
    relevantAsks.reverse();  //small to big
    // console.log("ASKS are ", relevantAsks)

    let asksWithTotal: [string, string, bigint][] = [];
    for (let i = relevantAsks.length - 1; i>=0; i--)  {
        const [price, quantity] = relevantAsks[i];
        asksWithTotal.push([price, quantity, currentTotal += toUnits(quantity)]);
    }
    const maxTotal = currentTotal;


    asksWithTotal.reverse();


    return <div>
        {asksWithTotal.map(([price, quantity, total]) => <Ask maxTotal={maxTotal} key={price} price={price} quantity={quantity} total={total} />)}
    </div>
}





function Ask({price, quantity, total, maxTotal}: {price: string, quantity: string, total: bigint, maxTotal: bigint}) {

    return <div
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
        background: "rgba(228, 75, 68, 0.325)",
        transition: "width 0.3s ease-in-out",
        }}
    ></div>
    <div className="flex justify-between text-xs w-full">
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
}