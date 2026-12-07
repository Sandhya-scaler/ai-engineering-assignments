// ---------------------------------------------------------------------------
// Starter data (all amounts in INR). Frozen so no function can mutate it.
// ---------------------------------------------------------------------------
const expenses = [
  { id: 1, category: "food", amount: 450 },
  { id: 2, category: "travel", amount: 1200 },
  { id: 3, category: "shopping", amount: 2500 },
  { id: 4, category: "food", amount: 800 },
  { id: 5, category: "entertainment", amount: 1500 },
  { id: 6, category: "travel", amount: 600 },
  { id: 7, category: "food", amount: 950 },
  { id: 8, category: "shopping", amount: 3000 },
  { id: 9, category: "utilities", amount: 1800 },
  { id: 10, category: "entertainment", amount: 700 }
];
const monthlyBudget = 20000;

expenses.forEach(Object.freeze);
Object.freeze(expenses);

export const CURRENCY = "INR";
export const KNOWN_CATEGORIES = [...new Set(expenses.map((e) => e.category))];

/** Formats a number as "INR 13,500" (Indian digit grouping). */
export const formatINR = (amount) => `INR ${amount.toLocaleString("en-IN")}`;

const normalizeCategory = (category) => String(category ?? "").trim().replace(/\s+/g, " ").toLowerCase();

// ---------------------------------------------------------------------------
// Pure, deterministic calculations
// ---------------------------------------------------------------------------

/** Total of all recorded expenses. */
export function calculateTotalExpenses() {
  const total = expenses.reduce((sum, expense) => sum + expense.amount, 0);
  return {
    currency: CURRENCY,
    totalExpenses: total,
    totalExpensesFormatted: formatINR(total),
    transactionCount: expenses.length,
  };
}

/** Total spent in one category (case and whitespace insensitive). */
export function calculateCategoryExpenses(category) {
  const normalized = normalizeCategory(category);
  const matches = expenses.filter((expense) => expense.category === normalized);

  if (!normalized || matches.length === 0) {
    return {
      found: false,
      category: normalized || String(category ?? ""),
      currency: CURRENCY,
      message: `No expenses are recorded for the category "${normalized || category}".`,
      availableCategories: KNOWN_CATEGORIES,
    };
  }

  const total = matches.reduce((sum, expense) => sum + expense.amount, 0);
  return {
    found: true,
    category: normalized,
    currency: CURRENCY,
    total,
    totalFormatted: formatINR(total),
    transactionCount: matches.length,
  };
}

/** Spending grouped by category, sorted from highest to lowest. */
export function calculateExpenseBreakdown() {
  const totalsByCategory = expenses.reduce((acc, { category, amount }) => {
    acc[category] = (acc[category] ?? 0) + amount;
    return acc;
  }, {});

  const { totalExpenses } = calculateTotalExpenses();
  const breakdown = Object.entries(totalsByCategory)
    .map(([category, total]) => ({
      category,
      total,
      totalFormatted: formatINR(total),
      shareOfTotalPercent: Math.round((total / totalExpenses) * 1000) / 10,
    }))
    // Highest first; ties broken alphabetically so the order is always the same.
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));

  const highestTotal = breakdown[0].total;
  return {
    currency: CURRENCY,
    totalExpenses,
    totalExpensesFormatted: formatINR(totalExpenses),
    breakdown,
    highestSpendingCategory: breakdown[0],
    // Lists every category tied for the top spot (only one with the starter data).
    highestSpendingCategories: breakdown.filter((b) => b.total === highestTotal).map((b) => b.category),
  };
}

/**
 * Budget position, plus an exact affordability check when a positive proposedAmount is given.
 * All arithmetic happens here so the model never has to calculate.
 */
export function calculateBudgetStatus(proposedAmount) {
  const { totalExpenses: totalSpent } = calculateTotalExpenses();
  const remainingBalance = monthlyBudget - totalSpent;

  const status = {
    currency: CURRENCY,
    monthlyBudget,
    monthlyBudgetFormatted: formatINR(monthlyBudget),
    totalSpent,
    totalSpentFormatted: formatINR(totalSpent),
    remainingBalance,
    remainingBalanceFormatted: formatINR(remainingBalance),
    budgetUsedPercent: Math.round((totalSpent / monthlyBudget) * 1000) / 10,
  };

  if (proposedAmount === undefined || proposedAmount === null) return status;

  if (typeof proposedAmount !== "number" || !Number.isFinite(proposedAmount) || proposedAmount <= 0) {
    return { ...status, proposedAmountError: "proposedAmount must be a positive number." };
  }

  const canAfford = remainingBalance >= proposedAmount;
  const remainingAfterPurchase = canAfford ? remainingBalance - proposedAmount : 0;
  const exceedsBy = canAfford ? 0 : proposedAmount - remainingBalance;

  return {
    ...status,
    proposedAmount,
    proposedAmountFormatted: formatINR(proposedAmount),
    canAfford,
    remainingAfterPurchase,
    remainingAfterPurchaseFormatted: formatINR(remainingAfterPurchase),
    exceedsBy,
    exceedsByFormatted: formatINR(exceedsBy),
  };
}
