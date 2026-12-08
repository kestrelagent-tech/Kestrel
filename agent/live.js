// Live trading for Kestrel: swaps USDG <-> stock tokens on Uniswap v3 (SwapRouter02) on Robinhood Chain.
// Only loaded when LIVE=1. Requires `npm install` (viem).
import { createPublicClient, createWalletClient, http, parseUnits, formatUnits, defineChain } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { CHAIN, ADDR } from "./lib/core.js";

const robinhood = defineChain({
  id: CHAIN.id,
  name: CHAIN.name,
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [CHAIN.rpc] } },
  blockExplorers: { default: { name: "Blockscout", url: CHAIN.explorer } },
});

const erc20 = [
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ type: "address" }, { type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [{ type: "bool" }] },
];

const quoterV2 = [{
  type: "function", name: "quoteExactInputSingle", stateMutability: "nonpayable",
  inputs: [{ type: "tuple", components: [
    { name: "tokenIn", type: "address" }, { name: "tokenOut", type: "address" },
    { name: "amountIn", type: "uint256" }, { name: "fee", type: "uint24" },
    { name: "sqrtPriceLimitX96", type: "uint160" }] }],
  outputs: [{ name: "amountOut", type: "uint256" }, { name: "sqrtPriceX96After", type: "uint160" },
    { name: "initializedTicksCrossed", type: "uint32" }, { name: "gasEstimate", type: "uint256" }],
}];

const router02 = [{
  type: "function", name: "exactInputSingle", stateMutability: "payable",
  inputs: [{ type: "tuple", components: [
    { name: "tokenIn", type: "address" }, { name: "tokenOut", type: "address" },
    { name: "fee", type: "uint24" }, { name: "recipient", type: "address" },
    { name: "amountIn", type: "uint256" }, { name: "amountOutMinimum", type: "uint256" },
    { name: "sqrtPriceLimitX96", type: "uint160" }] }],
  outputs: [{ name: "amountOut", type: "uint256" }],
}];

export async function init() {
  // accept the key with or without 0x, and ignore stray spaces or newlines from pasting
  let pk = (process.env.PRIVATE_KEY || "").trim();
  if (/^[0-9a-fA-F]{64}$/.test(pk)) pk = "0x" + pk;
  if (!/^0x[0-9a-fA-F]{64}$/.test(pk)) throw new Error("PRIVATE_KEY missing or malformed (64 hex characters, 0x optional)");
  const account = privateKeyToAccount(pk);
  const pub = createPublicClient({ chain: robinhood, transport: http(CHAIN.rpc) });
  const wallet = createWalletClient({ account, chain: robinhood, transport: http(CHAIN.rpc) });

  const usdgDec = await pub.readContract({ address: ADDR.USDG, abi: erc20, functionName: "decimals" });
  const usdgBal = await pub.readContract({ address: ADDR.USDG, abi: erc20, functionName: "balanceOf", args: [account.address] });
  console.log(`USDG balance: ${formatUnits(usdgBal, usdgDec)}`);

  // approve only what this swap spends, never an unlimited allowance
  async function ensureAllowance(token, amount) {
    const cur = await pub.readContract({ address: token, abi: erc20, functionName: "allowance", args: [account.address, ADDR.SWAP_ROUTER02] });
    if (cur >= amount) return;
    const hash = await wallet.writeContract({ address: token, abi: erc20, functionName: "approve", args: [ADDR.SWAP_ROUTER02, amount] });
    const r = await pub.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`approve reverted ${hash}`);
  }

  async function quote(tokenIn, tokenOut, fee, amountIn) {
    const { result } = await pub.simulateContract({
      address: ADDR.QUOTER_V2, abi: quoterV2, functionName: "quoteExactInputSingle",
      args: [{ tokenIn, tokenOut, amountIn, fee, sqrtPriceLimitX96: 0n }], account: account.address,
    });
    return result[0];
  }

  async function swap(tokenIn, tokenOut, fee, amountIn, slippage) {
    await ensureAllowance(tokenIn, amountIn);
    const quoted = await quote(tokenIn, tokenOut, fee, amountIn);
    const minOut = (quoted * BigInt(Math.floor((1 - slippage) * 10000))) / 10000n;
    const before = await pub.readContract({ address: tokenOut, abi: erc20, functionName: "balanceOf", args: [account.address] });
    // simulate first: a swap that would revert is never sent, so it costs no gas
    const { request } = await pub.simulateContract({
      address: ADDR.SWAP_ROUTER02, abi: router02, functionName: "exactInputSingle",
      args: [{ tokenIn, tokenOut, fee, recipient: account.address, amountIn, amountOutMinimum: minOut, sqrtPriceLimitX96: 0n }],
      account,
    });
    const hash = await wallet.writeContract(request);
    const rcpt = await pub.waitForTransactionReceipt({ hash });
    if (rcpt.status !== "success") throw new Error(`swap reverted ${hash}`);
    const after = await pub.readContract({ address: tokenOut, abi: erc20, functionName: "balanceOf", args: [account.address] });
    return { out: after - before, tx: hash };
  }

  return {
    address: account.address,
    // what sizeUsdg would buy right now, after pool fee and price impact
    async quoteBuy(token, fee, sizeUsdg) {
      const tokDec = await pub.readContract({ address: token, abi: erc20, functionName: "decimals" });
      const out = await quote(ADDR.USDG, token, fee, parseUnits(String(sizeUsdg), usdgDec));
      return { qty: Number(formatUnits(out, tokDec)) };
    },
    async buy(token, fee, sizeUsdg, slippage) {
      const tokDec = await pub.readContract({ address: token, abi: erc20, functionName: "decimals" });
      const r = await swap(ADDR.USDG, token, fee, parseUnits(String(sizeUsdg), usdgDec), slippage);
      return { qtyRaw: r.out, qty: Number(formatUnits(r.out, tokDec)), tx: r.tx };
    },
    async sell(token, fee, qtyRaw, slippage) {
      const r = await swap(token, ADDR.USDG, fee, BigInt(qtyRaw), slippage);
      return { usdg: Number(formatUnits(r.out, usdgDec)), tx: r.tx };
    },
  };
}
