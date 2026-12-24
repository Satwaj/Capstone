import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDown, ArrowUp } from "lucide-react";

// Sample data. Replace it with your own, or ask the AI to connect an API.
const weekly = [
  { week: "W1", orders: 182 }, { week: "W2", orders: 214 }, { week: "W3", orders: 198 }, { week: "W4", orders: 247 },
  { week: "W5", orders: 263 }, { week: "W6", orders: 241 }, { week: "W7", orders: 292 }, { week: "W8", orders: 318 },
];
const products = [
  { name: "Canvas tote", sold: 412, stock: 38 }, { name: "Enamel mug", sold: 356, stock: 121 },
  { name: "Field notebook", sold: 298, stock: 9 }, { name: "Wool socks", sold: 241, stock: 74 },
];

export default function App() {
  const [sort, setSort] = useState({ key: "sold", descending: true });
  const total = weekly.reduce((sum, week) => sum + week.orders, 0);
  const latest = weekly.at(-1).orders;
  const change = Math.round((latest / weekly.at(-2).orders - 1) * 100);

  const rows = useMemo(
    () => products.toSorted((a, b) => {
      const order = typeof a[sort.key] === "string" ? a[sort.key].localeCompare(b[sort.key]) : a[sort.key] - b[sort.key];
      return sort.descending ? -order : order;
    }),
    [sort],
  );

  return (
    <main className="min-h-screen">
      <div className="mx-auto max-w-5xl px-5 py-10">
        <h1 className="text-2xl font-semibold">Shop overview</h1>
        <p className="text-muted">Last eight weeks, sample data</p>

        <dl className="mt-8 grid grid-cols-2 gap-6 border-y border-line py-6 sm:grid-cols-3">
          <div><dt className="text-sm text-muted">Orders</dt><dd className="text-3xl font-semibold tabular-nums">{total.toLocaleString()}</dd></div>
          <div><dt className="text-sm text-muted">This week</dt><dd className="text-3xl font-semibold tabular-nums">{latest}</dd></div>
          <div><dt className="text-sm text-muted">Change on last week</dt><dd className="text-3xl font-semibold tabular-nums">{change > 0 ? "+" : ""}{change}%</dd></div>
        </dl>

        <h2 className="mt-10 font-medium">Orders per week</h2>
        <div className="mt-3 h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={weekly} margin={{ left: -20, right: 8 }}>
              <CartesianGrid vertical={false} stroke="var(--color-line)" />
              <XAxis dataKey="week" tickLine={false} axisLine={false} />
              <YAxis tickLine={false} axisLine={false} />
              <Tooltip />
              <Area dataKey="orders" name="Orders" stroke="var(--color-accent)" strokeWidth={2} fill="var(--color-accent)" fillOpacity={0.12} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <h2 className="mt-10 font-medium">Products</h2>
        <div className="overflow-x-auto">
          <table className="mt-3 w-full text-left">
            <thead>
              <tr className="border-b border-line text-sm text-muted">
                {[["name", "Product"], ["sold", "Sold"], ["stock", "In stock"]].map(([key, label]) => (
                  <th key={key} className="py-2 pr-4 font-normal" aria-sort={sort.key === key ? (sort.descending ? "descending" : "ascending") : "none"}>
                    <button type="button" className="inline-flex items-center gap-1" onClick={() => setSort({ key, descending: sort.key === key ? !sort.descending : true })}>
                      {label}
                      {sort.key === key && (sort.descending ? <ArrowDown className="size-3.5" /> : <ArrowUp className="size-3.5" />)}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.name} className="border-b border-line tabular-nums">
                  <td className="py-3 pr-4">{row.name}</td>
                  <td className="py-3 pr-4">{row.sold}</td>
                  <td className="py-3">{row.stock}{row.stock < 10 && <span className="ml-2 text-sm text-red-700">Low</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
