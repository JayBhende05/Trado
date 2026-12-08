import { describe, it, expect } from "vitest";
import { divRoundHalfEven, formatUnits, notional, parseUnits } from "../src/money";

describe("money", () => {

    it("adds 0.1 + 0.2 to exactly 0.3", () => {
        const sum = parseUnits("0.1", 2) + parseUnits("0.2", 2);

        expect(sum).toBe(parseUnits("0.3", 2));
        expect(formatUnits(sum, 2)).toBe("0.3");
    });

    it("rounds halves to the even neighbour", () => {
        expect(divRoundHalfEven(5n, 10n)).toBe(0n);
        expect(divRoundHalfEven(15n, 10n)).toBe(2n);
        expect(divRoundHalfEven(25n, 10n)).toBe(2n);
        expect(divRoundHalfEven(26n, 10n)).toBe(3n);
    });

    it("converts price x quantity to paise", () => {
        // 60000.5 x 0.001 = 60.0005 -> 60.00
        expect(notional(parseUnits("60000.5", 4), parseUnits("0.001", 8))).toBe(6000n);
    });

    it("refuses input it would have to round", () => {
        expect(() => parseUnits("0.30000000000000004", 8)).toThrow();
        expect(() => parseUnits("-1", 2)).toThrow();
        expect(() => parseUnits("1e3", 2)).toThrow();
    });
});
