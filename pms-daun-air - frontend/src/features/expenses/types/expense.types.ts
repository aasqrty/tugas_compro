export interface ExpenseItem {
  id: string;
  propertyId: string;
  category: string;
  expenseDate: string;
  description: string;
  amount: number;
  status: "POSTED";
}