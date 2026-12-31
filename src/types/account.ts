export interface Account {
  id: number;
  account_name: string;
  account_type: string;
}

export type AccountBalances = Record<string, number>;
export type AccountNameMap = Record<string, number>;
