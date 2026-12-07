import { tool } from "langchain";
import * as z from "zod";
import {
  calculateTotalExpenses,
  calculateCategoryExpenses,
  calculateExpenseBreakdown,
  calculateBudgetStatus,
  KNOWN_CATEGORIES,
} from "./expenseService.js";
import { log } from "./requestContext.js";

/** Logs the call, then hands the model the exact computed result as JSON. */
function respond(name, args, result, summary) {
  log(`TOOL EXECUTED -> ${name} | args: ${JSON.stringify(args ?? {})} | result: ${summary}`);
  return JSON.stringify(result);
}

export const getTotalExpensesTool = tool(
  async (args) => {
    const result = calculateTotalExpenses();
    return respond("get_total_expenses", args, result, `${result.totalExpensesFormatted} across ${result.transactionCount} expenses`);
  },
  {
    name: "get_total_expenses",
    description: "Returns the exact total of all recorded expenses in INR, and how many expenses were recorded.",
    schema: z.object({}),
  }
);

export const getCategoryExpensesTool = tool(
  async (args) => {
    const result = calculateCategoryExpenses(args.category);
    const summary = result.found
      ? `${result.category} = ${result.totalFormatted} (${result.transactionCount} expenses)`
      : `NOT FOUND "${result.category}"`;
    return respond("get_category_expenses", args, result, summary);
  },
  {
    name: "get_category_expenses",
    description:
      "Returns the exact amount spent in INR in ONE expense category. " +
      `Recorded categories: ${KNOWN_CATEGORIES.join(", ")}. ` +
      "For any other category it returns found: false, meaning nothing is recorded for it.",
    schema: z.object({
      category: z
        .string()
        .min(1)
        .describe(`The expense category to total, e.g. one of: ${KNOWN_CATEGORIES.join(", ")}. Case-insensitive.`),
    }),
  }
);

export const getExpenseBreakdownTool = tool(
  async (args) => {
    const result = calculateExpenseBreakdown();
    const summary =
      result.breakdown.map((b) => `${b.category} ${b.totalFormatted}`).join(", ") +
      ` | highest: ${result.highestSpendingCategory.category}`;
    return respond("get_expense_breakdown", args, result, summary);
  },
  {
    name: "get_expense_breakdown",
    description:
      "Returns spending grouped by category in INR, sorted from highest to lowest, with each category's share of " +
      "total spending, and the highest-spending category.",
    schema: z.object({}),
  }
);

export const getBudgetStatusTool = tool(
  async (args) => {
    const result = calculateBudgetStatus(args.proposedAmount);
    let summary = `budget ${result.monthlyBudgetFormatted}, spent ${result.totalSpentFormatted}, remaining ${result.remainingBalanceFormatted}`;
    if (result.canAfford !== undefined) {
      summary += result.canAfford
        ? ` | ${result.proposedAmountFormatted}: affordable, ${result.remainingAfterPurchaseFormatted} left after`
        : ` | ${result.proposedAmountFormatted}: NOT affordable, exceeds by ${result.exceedsByFormatted}`;
    }
    return respond("get_budget_status", args, result, summary);
  },
  {
    name: "get_budget_status",
    description:
      "Returns the monthly budget, total spent and remaining balance in INR. If proposedAmount is given, also returns " +
      "an exact affordability check: canAfford, remainingAfterPurchase and exceedsBy.",
    schema: z.object({
      proposedAmount: z
        .number()
        .positive()
        .optional()
        .describe("Optional proposed purchase amount in INR to check affordability"),
    }),
  }
);

export const expenseTools = [getTotalExpensesTool, getCategoryExpensesTool, getExpenseBreakdownTool, getBudgetStatusTool];
