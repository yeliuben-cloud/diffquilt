// A synthetic patch for the built-in tour. Run "node demo.js" to print it.
(function (root) {
  "use strict";
  function edit(path, before, after, moveFrom) {
    const old = before === "" ? [] : before.split("\n");
    const next = after === "" ? [] : after.split("\n");
    const prev = moveFrom || path;
    const rows = ["diff --git a/" + prev + " b/" + path];
    if (!old.length) rows.push("new file mode 100644");
    if (!next.length) rows.push("deleted file mode 100644");
    if (moveFrom) rows.push("rename from " + prev, "rename to " + path);
    rows.push("--- " + (old.length ? "a/" + prev : "/dev/null"),
      "+++ " + (next.length ? "b/" + path : "/dev/null"),
      "@@ -" + (+!!old.length) + "," + old.length + " +" + (+!!next.length) + "," + next.length + " @@",
      ...old.map(s => "-" + s), ...next.map(s => "+" + s));
    return rows.join("\n");
  }

  const patch = [
    edit("web/checkout/CartPanel.tsx",
      'export function CartPanel({ cart }) {\n  return (\n    <section>\n      <h2>Items</h2>\n      {cart.map(item => <p key={item.id}>{item.name}</p>)}\n      <a href="/pay">Checkout</a>\n    </section>\n  );\n}',
      'import { useCart } from "./useCart";\nimport { money } from "../format";\n\nexport function CartPanel() {\n  const { items, total, remove } = useCart();\n  if (!items.length) return <p>Your cart is empty.</p>;\n  return (\n    <aside className="cart" aria-label="Cart">\n      <h2>Order summary</h2>\n      <ul>\n        {items.map(item => (\n          <li key={item.id}>\n            {item.name} × {item.quantity}\n            <button onClick={() => remove(item.id)}>Remove</button>\n          </li>\n        ))}\n      </ul>\n      <output>{money(total)}</output>\n      <a href="/pay">Continue to payment</a>\n    </aside>\n  );\n}'),
    edit("web/checkout/useCart.ts", "",
      'import { useContext } from "react";\nimport { CartContext } from "./state";\nimport { sum } from "./sum";\n\nexport function useCart() {\n  const { items, update } = useContext(CartContext);\n  return {\n    items,\n    total: sum(items),\n    remove(id: string) {\n      update(items.filter(item => item.id !== id));\n    }\n  };\n}'),
    edit("web/styles/cart.css", ".cart {\n  display: block;\n  padding: 12px;\n}\n.cart p { margin: 8px; }",
      ".cart {\n  display: grid;\n  gap: 1rem;\n  padding: 1.25rem;\n  border-radius: 12px;\n}\n.cart ul { list-style: none; padding: 0; }\n.cart li { display: flex; gap: .5rem; }\n.cart output { font-weight: 700; }"),
    edit("api/routes/orders.ts",
      'export const createOrder = (cart) => {\n  return db.save({\n    items: cart.items,\n    total: cart.total,\n  });\n};',
      'import { price } from "../price";\n\nexport async function createOrder(cart) {\n  if (!cart.items.length) throw Error("Empty cart");\n  const items = await loadProducts(cart.items);\n  const { subtotal, tax, total } = price(items);\n  return db.save({\n    items,\n    subtotal,\n    tax,\n    total,\n    currency: "USD"\n  });\n}'),
    edit("api/price.ts", "export function price(items) {\n  return items.map(i => i.value);\n}",
      "export function price(items) {\n  const subtotal = items.reduce(\n    (s, i) => s + i.cents * i.quantity, 0\n  );\n  const tax = Math.round(subtotal / 10);\n  return { subtotal, tax, total: subtotal + tax };\n}"),
    edit("api/legacy.ts", 'export function oldCart(user) {\n  if (!user) return [];\n  return cache.get(user.id);\n}', ""),
    edit("tests/checkout.test.ts", "",
      'import { createOrder } from "../api/routes/orders";\n\ntest("uses catalog prices", async () => {\n  const order = await createOrder({\n    items: [{ id: "demo", quantity: 2 }],\n    total: 0\n  });\n  expect(order.total).toBe(2200);\n});\n\ntest("rejects empty orders", async () => {\n  const empty = createOrder({ items: [] });\n  await expect(empty).rejects.toThrow("Empty cart");\n});'),
    edit("tests/price.test.ts", 'test("legacy", () => {\n  expect(price([])).toEqual([]);\n});',
      'test("rounding", () => {\n  const result = price([{ cents: 125, quantity: 1 }]);\n  expect(result.tax).toBe(13);\n  expect(result.total).toBe(138);\n});\ntest("empty", () => {\n  expect(price([]).total).toBe(0);\n});', "tests/sum.test.ts"),
    edit("docs/checkout.md", "# Cart\n\nClick checkout.",
      "# Checkout\n\n1. Check quantities in the summary.\n2. Remove any unwanted items.\n3. Continue to payment.\n\nPrices refresh before the order is placed."),
    "diff --git a/docs/cart.png b/docs/cart.png\nBinary files a/docs/cart.png and b/docs/cart.png differ",
    edit("theme/tokens.json", '{\n  "gap": 8,\n  "radius": 4\n}', '{\n  "gap": 16,\n  "radius": 12,\n  "padding": 20\n}')
  ].join("\n") + "\n";

  if (typeof module === "object" && module.exports) {
    module.exports = patch;
    if (require.main === module) process.stdout.write(patch);
  } else root.quiltDemo = patch;
})(this);
