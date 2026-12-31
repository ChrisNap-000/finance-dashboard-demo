export interface FilterState {
  years: number[];
  months: string[];
  transactionTypes: string[];
}

// One year and one month, narrowed to some of its days.
export interface Period {
  year: number;
  month: number;
  // null means every day of the month
  days: number[] | null;
}

// Period with any number of months (empty means every month). The days
// apply to each of them.
export interface MultiMonthPeriod {
  year: number;
  months: number[];
  days: number[] | null;
}
