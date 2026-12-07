import { tool } from "langchain";
import * as z from "zod";
import { searchProductByName, filterProducts, checkProductStock, calculateBundlePrice, CATEGORIES } from "./catalogService.js";
import { log } from "./requestContext.js";

/** Logs the call, then hands the model the exact computed result as JSON. */
function respond(name, args, result, summary) {
  log(`TOOL EXECUTED -> ${name} | args: ${JSON.stringify(args ?? {})} | result: ${summary}`);
  return JSON.stringify(result);
}

const stockLabel = (p) => (p.inStock ? `${p.stock} in stock` : "OUT OF STOCK");

export const searchProductTool = tool(
  async (args) => {
    const result = searchProductByName(args.productName);
    const summary = result.found
      ? result.products.map((p) => `${p.name} ${p.priceFormatted} (${stockLabel(p)})`).join("; ")
      : "NOT FOUND";
    return respond("search_product", args, result, summary);
  },
  {
    name: "search_product",
    description:
      "Looks up a product in OUR STORE's catalogue by name (exact or partial match, case-insensitive). " +
      "Returns the store price in INR, category, RAM (laptops), stock count and inStock flag, or found: false.",
    schema: z.object({
      productName: z.string().min(1).describe('Product name or part of it, e.g. "MacBook Air" or "vivobook".'),
    }),
  }
);

export const filterProductsTool = tool(
  async (args) => {
    const result = filterProducts(args);
    const summary = result.found
      ? `${result.matchCount} match(es)` +
        (result.matchCount ? `: ${result.products.map((p) => `${p.name} ${p.priceFormatted} (${stockLabel(p)})`).join("; ")}` : "")
      : `UNKNOWN CATEGORY "${result.category}"`;
    return respond("filter_products", args, result, summary);
  },
  {
    name: "filter_products",
    description:
      `Lists OUR STORE's products in one category (${CATEGORIES.join(", ")}), optionally with price at or below maxPrice ` +
      "and at least minRamGB of RAM. Returns ALL matches, including out-of-stock ones, each with stock and inStock.",
    schema: z.object({
      category: z.string().min(1).describe(`Product category: one of ${CATEGORIES.join(", ")}.`),
      maxPrice: z.number().nonnegative().optional().describe("Optional maximum price in INR (inclusive)."),
      minRamGB: z.number().positive().optional().describe("Optional minimum RAM in GB, e.g. 16."),
    }),
  }
);

export const checkStockTool = tool(
  async (args) => {
    const result = checkProductStock(args.productName);
    const summary = result.found ? result.products.map((p) => `${p.name}: ${stockLabel(p)}`).join("; ") : "NOT FOUND";
    return respond("check_stock", args, result, summary);
  },
  {
    name: "check_stock",
    description: "Checks OUR STORE's current stock for a product by name. Returns the units in stock and inStock (true/false), or found: false.",
    schema: z.object({
      productName: z.string().min(1).describe("Product name or part of it."),
    }),
  }
);

export const calculateBundlePriceTool = tool(
  async (args) => {
    const result = calculateBundlePrice(args);
    let summary;
    if (!result.valid) summary = `INVALID: ${result.errors.join(" ")}`;
    else {
      summary =
        result.items.map((i) => `${i.quantity} x ${i.name}`).join(" + ") +
        ` = ${result.totalFormatted}` +
        (result.maxBudget !== undefined
          ? result.withinBudget
            ? ` | within ${result.maxBudgetFormatted} (left: ${result.remainingBudgetFormatted})`
            : ` | OVER ${result.maxBudgetFormatted} by ${result.overBudgetByFormatted}`
          : "") +
        (result.allItemsAvailable ? " | all available" : ` | NOT AVAILABLE: ${result.unavailableItems.join(", ")}`);
    }
    return respond("calculate_bundle_price", args, result, summary);
  },
  {
    name: "calculate_bundle_price",
    description:
      "Calculates the exact total price in INR of a set of OUR STORE's products with quantities, checks that each is in " +
      "stock in the requested quantity, and compares the total with an optional maxBudget. Use it for any combined price.",
    schema: z.object({
      items: z
        .array(
          z.object({
            productName: z.string().min(1).describe("Exact product name from the catalogue."),
            quantity: z.number().int().positive().default(1).describe("Number of units (default 1)."),
          })
        )
        .min(1),
      maxBudget: z.number().nonnegative().optional().describe("Optional total budget in INR to compare against."),
    }),
  }
);

export const storeTools = [searchProductTool, filterProductsTool, checkStockTool, calculateBundlePriceTool];
