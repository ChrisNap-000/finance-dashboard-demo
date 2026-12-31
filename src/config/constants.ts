export const BALANCE_ACCOUNTS = [
  "Main Checking",
  "Main Savings",
  "Main CD",
  "Northfield",
  "Lakeside",
  "Retirement",
] as const;

export const BANK_ACCOUNTS = ["Main Checking", "Main Savings", "Main CD"] as const;

export const INVESTMENT_ACCOUNTS = [
  "Northfield",
  "Lakeside",
  "Retirement",
] as const;

export const INVESTMENT_ACCOUNT_IDS = [5, 6, 7] as const;

// Investment accounts Plaid can't see deposits for. Their contributions come
// from a recurring schedule entered on the Investments page.
export const MANUAL_CONTRIBUTION_ACCOUNTS = ["Retirement"] as const;

// Retirement is funded only through Acme payroll: one contribution per
// Acme paycheck (a paycheck split across checking and savings counts
// once). Side Job Payroll has no retirement deduction. Matches the normalized
// vendor name from sql/01_core_tables.sql.
export const RETIREMENT_PAYROLL_VENDOR = "Acme Payroll";

export const ACCOUNT_DROPDOWN_ORDER = [
  "Rewards Card",
  "Main Checking",
  "Main Savings",
  "Main CD",
  "Retirement",
  "Northfield",
  "Lakeside",
] as const;

export const TRANSACTION_TYPES = [
  "Expense",
  "Income",
  "Transfer",
  "Deposit",
  "Withdrawal",
  "Interest",
  "CC Payment",
] as const;

export const CATEGORIES = [
  "Eating Out/Drinks",
  "Subscriptions",
  "GROCERIES",
  "Entertainment",
  "Health/Medical",
  "Utilities",
  "RENT_AND_UTILITIES",
  "Transportation",
  "Miscellaneous",
] as const;

export const VENDOR_RENAMES: Record<string, string> = {
  "acme corp payroll": "Acme Payroll",
  "corner cafe": "Corner Cafe",
};

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;
