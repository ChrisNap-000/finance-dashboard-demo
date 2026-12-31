import { describe, expect, it } from "vitest";
import { classifyInvestmentTransaction, normalizeAmount } from "../scripts/lib/investment-flow-class.mjs";

// Plaid's sign: positive = cash leaves the account, negative = cash comes in.
const txn = (type: string, subtype: string, amount: number, name = "") => ({ type, subtype, amount, name });

describe("normalizeAmount", () => {
  it("flips Plaid's sign so + means cash into the account", () => {
    expect(normalizeAmount(-500)).toBe(500);
    expect(normalizeAmount(12.5)).toBe(-12.5);
    expect(normalizeAmount("3")).toBe(-3);
  });
});

describe("classifyInvestmentTransaction", () => {
  it("treats Lakeside's money-market sweep as internal, whatever Plaid calls it", () => {
    expect(classifyInvestmentTransaction(txn("cash", "withdrawal", 2_000, "Sweep in"))).toBe("sweep");
    expect(classifyInvestmentTransaction(txn("cash", "deposit", -2_000, "SWEEP OUT VMFXX"))).toBe("sweep");
    // Only a name that starts with "sweep in/out" counts
    expect(classifyInvestmentTransaction(txn("cash", "deposit", -2_000, "Funds Received"))).toBe("contribution");
  });

  it("lets the sign decide deposits and withdrawals", () => {
    expect(classifyInvestmentTransaction(txn("cash", "deposit", -500))).toBe("contribution");
    // A reversed deposit is money out, not a negative contribution
    expect(classifyInvestmentTransaction(txn("cash", "deposit", 500))).toBe("withdrawal");
    expect(classifyInvestmentTransaction(txn("cash", "withdrawal", 300))).toBe("withdrawal");
    expect(classifyInvestmentTransaction(txn("transfer", "transfer", -100))).toBe("contribution");
    expect(classifyInvestmentTransaction(txn("transfer", "transfer", 0))).toBe("other");
  });

  it("books Northfield's dividend corrections as dividends, not withdrawals", () => {
    expect(classifyInvestmentTransaction(txn("cash", "withdrawal", 4.2, "CASH DIVIDEND ADJ"))).toBe("dividend");
  });

  it("maps income, reinvestment, trades and fees", () => {
    expect(classifyInvestmentTransaction(txn("cash", "qualified dividend", -10))).toBe("dividend");
    expect(classifyInvestmentTransaction(txn("cash", "interest", -1))).toBe("interest");
    expect(classifyInvestmentTransaction(txn("buy", "dividend reinvestment", 10))).toBe("buy");
    expect(classifyInvestmentTransaction(txn("sell", "sell", -1_000))).toBe("sell");
    expect(classifyInvestmentTransaction(txn("fee", "account fee", 25))).toBe("fee");
  });

  it("falls back to the type, then to 'other'", () => {
    expect(classifyInvestmentTransaction(txn("buy", "something new", 10))).toBe("buy");
    expect(classifyInvestmentTransaction(txn("fee", "", 1))).toBe("fee");
    expect(classifyInvestmentTransaction(txn("cash", "", 1))).toBe("other");
  });
});
