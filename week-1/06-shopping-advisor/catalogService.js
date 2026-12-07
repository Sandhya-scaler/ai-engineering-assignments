// ---------------------------------------------------------------------------
// Starter catalogue (all prices in INR). Frozen so no function can mutate it.
// ---------------------------------------------------------------------------
const products = [
  { id: 1, name: "Lenovo IdeaPad", category: "laptop", price: 45000, stock: 8, ram: "8GB" },
  { id: 2, name: "ASUS Vivobook", category: "laptop", price: 55000, stock: 5, ram: "16GB" },
  { id: 3, name: "MacBook Air", category: "laptop", price: 90000, stock: 3, ram: "16GB" },
  { id: 4, name: "Dell Inspiron", category: "laptop", price: 60000, stock: 0, ram: "16GB" },
  { id: 5, name: "Logitech Mouse", category: "accessories", price: 1500, stock: 20 },
  { id: 6, name: "Mechanical Keyboard", category: "accessories", price: 3500, stock: 12 }
];

products.forEach(Object.freeze);
Object.freeze(products);

export const CURRENCY = "INR";
export const CATEGORIES = [...new Set(products.map((p) => p.category))];

/** Formats a number as "INR 55,000" (Indian digit grouping). */
export const formatINR = (amount) => `INR ${amount.toLocaleString("en-IN")}`;

/** Lowercases, trims and collapses internal whitespace. */
const normalize = (text) => String(text ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/** "16GB" -> 16, "8 gb" -> 8; anything else (including a missing ram field) -> null. */
export function parseRamGB(ram) {
  const match = /(\d+(?:\.\d+)?)\s*gb/i.exec(String(ram ?? ""));
  return match ? Number(match[1]) : null;
}

/** Public view of a product: a fresh object (never the frozen original) with derived fields. */
function toView(product) {
  return {
    id: product.id,
    name: product.name,
    category: product.category,
    price: product.price,
    priceFormatted: formatINR(product.price),
    ...(product.ram !== undefined && { ram: product.ram, ramGB: parseRamGB(product.ram) }),
    stock: product.stock,
    inStock: product.stock > 0,
  };
}

/**
 * Finds products by name: an exact (normalized) match wins; otherwise a substring
 * match in either direction ("macbook" -> "MacBook Air", "Dell Inspiron laptop" -> "Dell Inspiron").
 */
function findProducts(productName) {
  const query = normalize(productName);
  if (!query) return [];
  const exact = products.filter((p) => normalize(p.name) === query);
  if (exact.length) return exact;
  return products.filter((p) => {
    const name = normalize(p.name);
    return name.includes(query) || query.includes(name);
  });
}

const notFound = (productName) => ({
  found: false,
  query: String(productName ?? ""),
  message: `No product matching "${String(productName ?? "").trim()}" exists in the store catalogue.`,
  availableProducts: products.map((p) => p.name),
});

// ---------------------------------------------------------------------------
// Pure, deterministic catalogue functions
// ---------------------------------------------------------------------------

/** Product details for a name (exact or substring match). */
export function searchProductByName(productName) {
  const matches = findProducts(productName);
  if (!matches.length) return notFound(productName);
  return { found: true, query: String(productName), currency: CURRENCY, matchCount: matches.length, products: matches.map(toView) };
}

// Accept common plural/singular forms of the category names.
const CATEGORY_ALIASES = { laptops: "laptop", notebook: "laptop", notebooks: "laptop", accessory: "accessories" };

/**
 * Filters one category by optional inclusive maxPrice and optional minRamGB.
 * Returns every match, including out-of-stock items, each flagged with inStock.
 */
export function filterProducts({ category, maxPrice, minRamGB } = {}) {
  const raw = normalize(category);
  const resolvedCategory = CATEGORIES.includes(raw) ? raw : CATEGORY_ALIASES[raw];
  if (!resolvedCategory) {
    return {
      found: false,
      category: raw,
      message: `The store has no category "${raw}".`,
      availableCategories: CATEGORIES,
    };
  }

  const criteria = { category: resolvedCategory };
  if (maxPrice !== undefined && maxPrice !== null) criteria.maxPrice = maxPrice;
  if (minRamGB !== undefined && minRamGB !== null) criteria.minRamGB = minRamGB;

  const matches = products
    .filter((p) => p.category === resolvedCategory)
    .filter((p) => criteria.maxPrice === undefined || p.price <= criteria.maxPrice)
    .filter((p) => {
      if (criteria.minRamGB === undefined) return true;
      const ramGB = parseRamGB(p.ram); // products without a ram field never satisfy a RAM requirement
      return ramGB !== null && ramGB >= criteria.minRamGB;
    })
    .sort((a, b) => a.price - b.price || a.name.localeCompare(b.name))
    .map(toView);

  return {
    found: true,
    currency: CURRENCY,
    criteria: {
      ...criteria,
      ...(criteria.maxPrice !== undefined && { maxPriceFormatted: formatINR(criteria.maxPrice) }),
    },
    matchCount: matches.length,
    inStockCount: matches.filter((m) => m.inStock).length,
    outOfStockCount: matches.filter((m) => !m.inStock).length,
    products: matches,
  };
}

/** Stock count and availability for a product name. */
export function checkProductStock(productName) {
  const matches = findProducts(productName);
  if (!matches.length) return notFound(productName);
  return {
    found: true,
    query: String(productName),
    products: matches.map((p) => ({ name: p.name, stock: p.stock, inStock: p.stock > 0 })),
  };
}

/**
 * Bonus: exact price of a bundle, with per-item stock checks and an optional budget comparison.
 * Every product name must resolve to exactly one catalogue item.
 */
export function calculateBundlePrice({ items, maxBudget } = {}) {
  if (!Array.isArray(items) || items.length === 0) {
    return { valid: false, errors: ["items must be a non-empty array."] };
  }

  const errors = [];
  const lines = [];
  items.forEach((item, index) => {
    const quantity = item?.quantity ?? 1;
    if (!Number.isInteger(quantity) || quantity <= 0) {
      errors.push(`Item ${index + 1} ("${item?.productName}"): quantity must be a positive integer.`);
      return;
    }
    const matches = findProducts(item?.productName);
    if (matches.length === 0) {
      errors.push(`Item ${index + 1}: no product matching "${item?.productName}" exists in the store catalogue.`);
      return;
    }
    if (matches.length > 1) {
      errors.push(`Item ${index + 1}: "${item?.productName}" is ambiguous (matches ${matches.map((m) => m.name).join(", ")}).`);
      return;
    }
    const product = matches[0];
    const lineTotal = product.price * quantity;
    lines.push({
      name: product.name,
      unitPrice: product.price,
      unitPriceFormatted: formatINR(product.price),
      quantity,
      lineTotal,
      lineTotalFormatted: formatINR(lineTotal),
      stock: product.stock,
      enoughStock: product.stock >= quantity,
    });
  });

  if (maxBudget !== undefined && maxBudget !== null && (typeof maxBudget !== "number" || !Number.isFinite(maxBudget) || maxBudget < 0)) {
    errors.push("maxBudget must be a non-negative number.");
  }
  if (errors.length) return { valid: false, errors };

  const total = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const unavailableItems = lines.filter((line) => !line.enoughStock).map((line) => line.name);
  const result = {
    valid: true,
    currency: CURRENCY,
    items: lines,
    total,
    totalFormatted: formatINR(total),
    allItemsAvailable: unavailableItems.length === 0,
    unavailableItems,
  };

  if (maxBudget !== undefined && maxBudget !== null) {
    const withinBudget = total <= maxBudget;
    Object.assign(result, {
      maxBudget,
      maxBudgetFormatted: formatINR(maxBudget),
      withinBudget,
      remainingBudget: withinBudget ? maxBudget - total : 0,
      remainingBudgetFormatted: formatINR(withinBudget ? maxBudget - total : 0),
      overBudgetBy: withinBudget ? 0 : total - maxBudget,
      overBudgetByFormatted: formatINR(withinBudget ? 0 : total - maxBudget),
    });
  }
  return result;
}
