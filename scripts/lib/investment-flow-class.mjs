// Maps a Plaid investment transaction (type + subtype) to the flow_class
// stored in fct_investment_transactions.
//
// Only 'contribution' and 'withdrawal' are external cash flows: money you put
// in or took out. Everything else happens inside the account (buys, sells,
// dividends, interest, fees) and is part of the investment return.
//
// Plaid's amount sign: positive = cash leaves the account's cash balance
// (a buy, a withdrawal); negative = cash comes in (a sale, a deposit).
// normalizeAmount flips that so + means cash into the account.

const BY_SUBTYPE = {
  // money in / out
  contribution: "contribution",
  deposit: "contribution",
  withdrawal: "withdrawal",
  distribution: "withdrawal",
  // income paid by holdings
  dividend: "dividend",
  "qualified dividend": "dividend",
  "non-qualified dividend": "dividend",
  "long-term capital gain": "dividend",
  "short-term capital gain": "dividend",
  "unqualified gain": "dividend",
  interest: "interest",
  "interest receivable": "interest",
  // reinvestments are purchases funded by the income above
  "dividend reinvestment": "buy",
  "interest reinvestment": "buy",
  "long-term capital gain reinvestment": "buy",
  "short-term capital gain reinvestment": "buy",
  // trades
  buy: "buy",
  "buy to cover": "buy",
  sell: "sell",
  "sell short": "sell",
  // costs
  "account fee": "fee",
  "fund fee": "fee",
  "legal fee": "fee",
  "management fee": "fee",
  "margin expense": "fee",
  "miscellaneous fee": "fee",
  "transfer fee": "fee",
  "trust fee": "fee",
  tax: "fee",
  "tax withheld": "fee",
  "non-resident tax": "fee",
};

// Subtypes whose direction comes from the sign of the amount.
const DIRECTIONAL = new Set(["transfer", "send", "request"]);

export function normalizeAmount(plaidAmount) {
  return -Number(plaidAmount ?? 0);
}

function byDirection(t) {
  const amt = normalizeAmount(t.amount);
  if (amt > 0) return "contribution";
  if (amt < 0) return "withdrawal";
  return "other";
}

export function classifyInvestmentTransaction(t) {
  const subtype = (t.subtype ?? "").toLowerCase();
  const type = (t.type ?? "").toLowerCase();
  const name = (t.name ?? "").toLowerCase();

  // Lakeside reports cash moving to and from its money-market settlement
  // fund (VMFXX) as "Sweep in" (withdrawal) / "Sweep out" (deposit). That
  // money never leaves the account; the real deposit is "Funds Received".
  if (/^sweep (in|out)\b/.test(name)) return "sweep";

  const mapped = BY_SUBTYPE[subtype];

  // Northfield books a dividend correction as cash/withdrawal named "... DIVIDEND".
  if ((mapped === "contribution" || mapped === "withdrawal") && name.includes("dividend")) {
    return "dividend";
  }

  // Money in or out: the sign decides, so a reversed deposit can't be
  // stored as a negative contribution.
  if (mapped === "contribution" || mapped === "withdrawal") return byDirection(t);
  if (mapped) return mapped;

  if (DIRECTIONAL.has(subtype) || type === "transfer") return byDirection(t);

  if (type === "buy") return "buy";
  if (type === "sell") return "sell";
  if (type === "fee") return "fee";
  return "other";
}
