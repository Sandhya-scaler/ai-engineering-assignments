import { AsyncLocalStorage } from "node:async_hooks";

// Carries a short per-request id through the agent run, so every console line
// (including tool executions) can be tied to the HTTP request that caused it.
export const requestContext = new AsyncLocalStorage();

export const log = (...args) => console.log(`[${requestContext.getStore()?.requestId ?? "-"}]`, ...args);
