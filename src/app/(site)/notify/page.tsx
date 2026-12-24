import type { Metadata } from "next";
import Link from "@/components/SmartLink";

export const metadata: Metadata = { title: "Ordering-opens email", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const DONE: Record<string, { title: string; body: string }> = {
  confirmed: { title: "Confirmed, thank you.", body: "We'll send you one email when online ordering opens. Every email has an unsubscribe link." },
  unsubscribed: { title: "You're unsubscribed.", body: "We won't email you about ordering opening. You can still shop and browse any time." },
  invalid: { title: "This link has expired or was already used.", body: "If you still want the email, sign up again from any product page." },
  limited: { title: "Too many attempts.", body: "Please try again in a few minutes." },
  error: { title: "Something went wrong.", body: "Please try again in a minute." },
};

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** Confirm / unsubscribe for "Notify me when ordering opens". The action needs a button press (POST), not just a visit. */
export default async function NotifyPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const done = q.done && DONE[q.done];
  const action = q.confirm && TOKEN.test(q.confirm) ? "confirm" : q.unsubscribe && TOKEN.test(q.unsubscribe) ? "unsubscribe" : null;
  const token = action === "confirm" ? q.confirm : q.unsubscribe;
  return (
    <div className="mx-auto w-full max-w-xl px-5 py-16">
      <p className="eyebrow text-brand">Ordering-opens email</p>
      {done ? (
        <>
          <h1 className="mt-2 font-display text-4xl leading-tight">{done.title}</h1>
          <p className="mt-4 text-ink-soft">{done.body}</p>
        </>
      ) : action ? (
        <>
          <h1 className="mt-2 font-display text-4xl leading-tight">{action === "confirm" ? "Confirm your email" : "Unsubscribe"}</h1>
          <p className="mt-4 text-ink-soft">
            {action === "confirm" ? "Press the button to get one email from WEGO SHIIIP when online ordering opens." : "Press the button and we won't email you about ordering opening."}
          </p>
          <form method="post" action="/api/notify/confirm" className="mt-6">
            <input type="hidden" name="action" value={action} />
            <input type="hidden" name="token" value={token} />
            <button className="btn-yellow px-6 py-3">{action === "confirm" ? "Yes, email me" : "Unsubscribe"}</button>
          </form>
        </>
      ) : (
        <>
          <h1 className="mt-2 font-display text-4xl leading-tight">Nothing to do here.</h1>
          <p className="mt-4 text-ink-soft">Use the link from your email.</p>
        </>
      )}
      <p className="mt-10 text-sm"><Link href="/catalog" className="underline">Browse pet products</Link></p>
    </div>
  );
}
