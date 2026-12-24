import { useState } from "react";
import { Check, Plus } from "lucide-react";

const plans = [
  { name: "Home", price: "£9", detail: "One kitchen, two shelves", items: ["12 seasonal herbs", "Refill reminders", "Email support"] },
  { name: "Café", price: "£39", detail: "Up to six stations", items: ["40 herbs and greens", "Weekly delivery", "Usage reports", "Phone support"] },
];

const questions = [
  ["How much light do the shelves need?", "None. Each shelf has its own lamp, which uses about as much power as a phone charger."],
  ["Can I pause my refills?", "Yes, from your account page, for as long as you like."],
  ["What happens if a plant dies?", "Send us a photo and we post a replacement the same week."],
];

export default function App() {
  const [open, setOpen] = useState(0);

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-6">
        <a href="#top" className="font-display text-xl">Windowsill</a>
        <a href="#plans" className="text-sm underline underline-offset-4">See plans</a>
      </header>

      <main id="top" className="mx-auto max-w-5xl px-6">
        <section className="border-t border-line py-20 sm:py-28">
          <h1 className="max-w-3xl font-display text-5xl leading-[1.05] sm:text-7xl">Fresh herbs, grown where you cook.</h1>
          <p className="mt-6 max-w-xl text-lg text-muted">
            A small lit shelf that fits under a cupboard. We send the plants, you cut what you need.
          </p>
          <a href="#plans" className="mt-8 inline-block rounded-full bg-accent px-6 py-3 text-on-accent hover:opacity-85">
            Choose a shelf
          </a>
        </section>

        <section id="plans" className="border-t border-line py-16">
          <h2 className="font-display text-3xl">Plans</h2>
          <div className="mt-8 grid gap-10 sm:grid-cols-2">
            {plans.map((plan) => (
              <article key={plan.name}>
                <h3 className="text-lg font-medium">{plan.name}</h3>
                <p className="mt-1 font-display text-4xl">{plan.price}<span className="text-base"> a month</span></p>
                <p className="mt-1 text-muted">{plan.detail}</p>
                <ul className="mt-5 space-y-2">
                  {plan.items.map((item) => (
                    <li key={item} className="flex items-center gap-2"><Check className="size-4" aria-hidden="true" />{item}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <section className="border-t border-line py-16">
          <h2 className="font-display text-3xl">Questions</h2>
          <div className="mt-6 divide-y divide-line">
            {questions.map(([question, answer], index) => (
              <div key={question}>
                <button
                  type="button"
                  aria-expanded={open === index}
                  onClick={() => setOpen(open === index ? -1 : index)}
                  className="flex w-full items-center justify-between gap-4 py-4 text-left"
                >
                  {question}
                  <Plus className={`size-4 shrink-0 transition-transform ${open === index ? "rotate-45" : ""}`} aria-hidden="true" />
                </button>
                {open === index && <p className="max-w-2xl pb-5 text-muted">{answer}</p>}
              </div>
            ))}
          </div>
        </section>
      </main>
      <footer className="mx-auto max-w-5xl px-6 py-10 text-sm text-muted">Windowsill is a sample business. Ask the AI to make it yours.</footer>
    </div>
  );
}
