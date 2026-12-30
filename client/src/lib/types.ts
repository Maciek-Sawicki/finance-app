export interface User {
  _id: string
  username: string
  email: string
  firstName: string
  lastName: string
  createdAt: string
  country: string
}

export interface UserSettings {
  _id: string
  userId: string
  defaultCurrency: string
  favoriteCurrencies: string[]
  locale: string  
  theme: "light" | "dark" | "system"
  dateFormat: string             
  country: string
  updatedAt: string
}


export interface UserProfileResponse {
  user: User
  settings: UserSettings
}


export interface AuthContextType {
  user: User | null
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  signUp: (data: any) => Promise<any>;
  loading: boolean
}

export interface Account {
  _id: string
  name: string
  type: string
  currency: string
  startingBalance: number,
  balanceAfterRP: number,
  balance: number,
  convertedBalance?: number,
  convertedCurrency?: string,
  icon?: string
  description?: string
  isDefault: boolean
  createdAt: string
  updatedAt: string
}

export interface AccountsContextType {
  accounts: Account[];
  refreshAccounts: () => Promise<void>;
}

export interface AccountSummary {
  _id: string;
  accountName: string;
  type: string;
  currency: string;
  balance: number;
  isDefault: boolean;
}

export interface TotalBalanceResponse {
  totalBalance: number;
  totalAfterRP: number;
  currency: string;
}

export interface Category {
  _id: string;
  name: string;
  type: "income" | "expense" | "exclude" | "transfer";
  icon?: string;
  // color?: string;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Transaction {
  _id: string;
  userId: string;
  categoryId: Category;
  accountId: Account;
  type: "income" | "expense" | "transfer" | "exclude" | string;
  amount: number;
  date: string; 
  settled: boolean;
  exclude: boolean;
  description?: string;
  transferId?: string | null;
  createdAt: string; 
  updatedAt: string; 
  __v: number;
}

export interface Transfer {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  currency: string;
  toCurrency: string;
  date: string;
  description?: string;
}

export interface MonthlyCategory {
  categoryId: string;
  name: string;
  icon: string | null;
  color: string | null;
  total: number;
  percent: number;
}

export interface MonthlyCategories {
  [month: string]: MonthlyCategory[];
}

export interface MonthlyCategoryStats {
  targetCurrency: string;
  type: "expense" | "income";
  monthlyCategories: MonthlyCategories;
}

export interface MonthlySummaryItem {
  totalIncome: number;
  totalExpense: number;
  profit: number;
  e_i_ratio: number | null; 
}

export interface MonthlySummaryData {
  targetCurrency: string;
  monthlySummary: Record<string, MonthlySummaryItem>;
}

export interface AccountSummaryItem {
  id: string;
  name: string;
  type: string;
  currency: string;
  originalSettled: number;
  originalWithRAndP: number;
  convertedSettled: number;
  convertedWithRAndP: number;
  isDefault: boolean;
}

export interface AccountSummaryResponse {
  currency: string;
  accounts: AccountSummaryItem[];
  total: number;
  totalAfterRAndP: number;
}

export interface Budget {
  _id: string;
  userId: string;
  categoryId: {
    _id: string;
    name: string;
    icon: string;
    color: string;
    type: string;
  } | null; // null once the category is deleted
  amount: number;
  /** Unspent money added from the previous period. */
  carriedOver?: number;
  /** amount + carriedOver, in `currency`; convertedAmount is the same in targetCurrency. */
  limit?: number;
  currency: string;
  spent?: number;
  progress?: number;
  convertedAmount?: number;
  targetCurrency?: string;
  type: "fixed" | "recurring";
  recurrencePeriod?: "weekly" | "monthly" | "quarterly" | "yearly" | null;
  carryOver: boolean;
  status: "active" | "completed";
  startDate: string;
  endDate: string;
  createdAt: string;
  updatedAt: string;
}

export type RecurringFrequency =
  | "daily"
  | "weekly"
  | "biweekly"
  | "monthly"
  | "quarterly"
  | "yearly"
  | "custom";

/** The API requires exactly one kind of interval to be set. */
export type CustomInterval = {
  everyXDays?: number;
  everyXWeeks?: number;
  everyXMonths?: number;
  dayOfMonth?: number;
  dayOfWeek?: string;
  weekOfMonth?: string;
};

export interface RecurringTransaction {
  _id: string;
  name: string;
  categoryId: string;
  accountId: string;
  amount: number;
  frequency: RecurringFrequency;
  customInterval?: CustomInterval;
  nextDueDate: string;
  isActive: boolean;
  settled: boolean;
}

export interface ImportRecord {
  _id: string;
  accountId: string;
  fileName: string;
  status: "pending" | "completed";
  rowCount: number;
  importedCount: number;
  skippedCount: number;
  duplicateCount?: number; // absent on imports made before duplicate detection
  uploadDate: string;
}

export interface ImportTransaction {
  _id: string;
  date: string;
  amount: number;
  type: "income" | "expense";
  description: string;
  categoryId: string | null;
}

/** Which column (by index) of an imported file holds what. */
export interface ImportMapping {
  date: number | null;
  amount: number | null;
  /** Money out and in, when the bank splits the amount into two columns. */
  outflow: number | null;
  inflow: number | null;
  description: number[];
  currency: number | null;
  dateOrder: "dmy" | "mdy";
  invert: boolean;
}

export interface ImportPreview {
  columns: { name: string; sample: string }[];
  mapping: ImportMapping;
  rowCount: number;
  newCount: number;
  /** New rows given a category from the user's earlier transactions. */
  categorizedCount: number;
  duplicateCount: number;
  errorCount: number;
  errors: { rowNumber: number; message: string }[];
  /** The first rows that could be read. */
  rows: (Pick<ImportTransaction, "date" | "amount" | "type" | "description" | "categoryId"> & { rowNumber: number; duplicate: boolean })[];
}
