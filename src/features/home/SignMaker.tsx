"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import corgi from "@/assets/home/corgi-peek.webp";
import { BRAND_DRAFT_KEY } from "@/features/rentals/format";

/** Sign/awning colour + door light pairs. Tenants set both freely later (Seller → Shop). */
const LOOKS = [
  { name: "Red and gold", board: "#c2281d", light: "#f7c416" },
  { name: "Green and mint", board: "#0f6b4c", light: "#2dff8c" },
  { name: "Blue and cyan", board: "#1f55c4", light: "#21d4fd" },
  { name: "Pink and violet", board: "#d42a72", light: "#b04dff" },
  { name: "Black and gold", board: "#191c1b", light: "#f7c416" },
] as const;

/**
 * "See your name on the door": the visitor types a brand and picks a look, and the shop front below changes live.
 * A drawing in the style of the 3D store's fronts (wing/ShopSign), not a render of it. The name is kept for this tab
 * only and fills in the booking form.
 */
export function SignMaker({ open, cta, intro, children }: { open: boolean; cta: string; intro: ReactNode; children?: ReactNode }) {
  const router = useRouter();
  const [brand, setBrand] = useState("");
  const [look, setLook] = useState<(typeof LOOKS)[number]>(LOOKS[0]);
  const name = brand.trim() || "Your brand";

  return (
    <div className="grid gap-x-14 gap-y-9 lg:grid-cols-[1fr_1.08fr] lg:grid-rows-[auto_1fr]">
      <div className="lg:self-end">{intro}</div>
      <div className="max-lg:order-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            try {
              if (brand.trim()) sessionStorage.setItem(BRAND_DRAFT_KEY, brand.trim());
            } catch { /* storage blocked: the booking form just starts empty */ }
            router.push("/rent-a-shop#book");
          }}
        >
          <label htmlFor="sign-brand" className="block font-display text-2xl leading-tight">Type your brand name</label>
          <input
            id="sign-brand"
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            maxLength={22}
            autoComplete="off"
            placeholder="Your brand"
            className="mt-3 h-16 w-full rounded-2xl bg-white px-5 font-display text-2xl font-bold text-ink outline-none ring-4 ring-transparent transition placeholder:text-ink-soft/60 focus:ring-amber"
          />
          <fieldset className="mt-5">
            <legend className="text-sm font-semibold text-white/85">Pick a look</legend>
            <div className="mt-2.5 flex flex-wrap gap-3">
              {LOOKS.map((l) => (
                <label key={l.name} className="cursor-pointer" title={l.name}>
                  <input type="radio" name="look" checked={look === l} onChange={() => setLook(l)} className="peer sr-only" />
                  <span
                    className="block h-12 w-12 rounded-full ring-2 ring-white/40 ring-offset-4 ring-offset-brand-deep transition hover:scale-105 peer-checked:ring-4 peer-checked:ring-amber peer-focus-visible:ring-4 peer-focus-visible:ring-white"
                    style={{ background: `linear-gradient(135deg, ${l.board} 52%, ${l.light} 52%)` }}
                  />
                  <span className="sr-only">{l.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <button className="btn-yellow mt-7 min-h-14 w-full px-8 text-lg sm:w-auto">{cta}</button>
        </form>
        {children}
      </div>

      <figure className="max-lg:order-2 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center">
        <div className="relative mx-auto max-w-xl pt-[20.5%] lg:max-w-none">
          <div aria-hidden className="absolute inset-x-[6%] bottom-0 top-[30%] rounded-full opacity-45 blur-3xl transition-colors duration-500" style={{ backgroundColor: look.light }} />
          <Image src={corgi} alt="" sizes="(min-width: 1024px) 250px, 42vw" className="absolute left-[29%] top-0 z-10 w-[42%]" />
          <ShopFront name={name} look={look} open={open} />
        </div>
        <figcaption className="sr-only" aria-live="polite">{`Preview of a shop front with the sign “${name}”`}</figcaption>
      </figure>
    </div>
  );
}

function ShopFront({ name, look, open }: { name: string; look: { board: string; light: string }; open: boolean }) {
  // Bold condensed caps are about 0.66 em wide; shrink long names so they always fit the board.
  const size = Math.min(66, 470 / (0.66 * Math.max(name.length, 4)));
  return (
    <svg viewBox="0 0 640 560" aria-hidden className="relative block w-full overflow-visible">
      <defs>
        <linearGradient id="sm-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.5" stopColor="#fff3cf" />
          <stop offset="1" stopColor="#f7c416" />
        </linearGradient>
        <linearGradient id="sm-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={look.light} stopOpacity="0.75" />
          <stop offset="1" stopColor={look.light} stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sm-room" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff6dd" />
          <stop offset="1" stopColor="#e9c98e" />
        </linearGradient>
      </defs>

      {/* door: lit frame, warm room with stocked shelves, glass */}
      <path d="M70 528h500l44 32H26z" fill="url(#sm-floor)" />
      <rect x="84" y="196" width="472" height="336" rx="10" fill={look.light} className="transition-[fill] duration-500" />
      <rect x="96" y="208" width="448" height="324" rx="4" fill="#14110d" />
      <rect x="108" y="220" width="424" height="312" fill="url(#sm-room)" />
      <rect x="108" y="470" width="424" height="62" fill="#b98a4e" />
      {[0, 1, 2].map((row) => (
        <g key={row}>
          <rect x="126" y={318 + row * 54} width="128" height="6" rx="2" fill="#7a5a34" />
          <rect x="386" y={318 + row * 54} width="128" height="6" rx="2" fill="#7a5a34" />
          {SHELF.map((s, i) => (
            <g key={i}>
              <rect x={130 + i * 25} y={318 + row * 54 - s.h[row]!} width="20" height={s.h[row]} rx="4" fill={s.c[row]} />
              <rect x={390 + i * 25} y={318 + row * 54 - s.h[(row + 1) % 3]!} width="20" height={s.h[(row + 1) % 3]} rx="4" fill={s.c[(row + 2) % 3]} />
            </g>
          ))}
        </g>
      ))}
      <rect x="276" y="300" width="88" height="232" fill="#fffaf0" opacity="0.5" />
      <path d="M316 220h8v312h-8zM108 276h424v7H108z" fill="#14110d" />
      <rect x="296" y="380" width="7" height="60" rx="3.5" fill="#f7c416" />
      <rect x="337" y="380" width="7" height="60" rx="3.5" fill="#f7c416" />
      <path d="M150 532 262 220h44L194 532zM408 532l112-312h12v60L440 532z" fill="#fff" opacity="0.16" />
      <g transform="rotate(-4 420 428)">
        <rect x="372" y="406" width="112" height="44" rx="8" fill="#fff" stroke="#14110d" strokeWidth="4" />
        <text x="428" y="436" textAnchor="middle" fontSize="23" fontWeight="800" fill="#14110d" className="font-display">{open ? "Open" : "Taken"}</text>
      </g>

      {/* sign board */}
      <g>
        <rect x="31" y="42" width="586" height="126" rx="58" fill="#0a0c0b" opacity="0.55" />
        <rect x="22" y="30" width="596" height="126" rx="60" fill="#fff3d1" />
        <rect x="32" y="40" width="576" height="106" rx="50" fill={look.board} className="transition-[fill] duration-500" />
        <rect x="56" y="46" width="528" height="26" rx="13" fill="#fff" opacity="0.16" />
        {BULBS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5" fill="#fff4c2" className="vsw-bulb" style={{ animationDelay: `${(i % 4) * 0.3}s` }} />)}
        <text x="320" y={94 + size * 0.35} textAnchor="middle" fontSize={size} fontWeight="800" fill="url(#sm-gold)" stroke="#14110d" strokeWidth={Math.max(6, size * 0.17)} strokeLinejoin="round" paintOrder="stroke" className="font-display">
          {name.toUpperCase()}
        </text>
      </g>

      {/* awning */}
      <rect x="54" y="152" width="532" height="14" rx="7" fill="#d9c9a0" />
      {Array.from({ length: 9 }, (_, i) => (
        <path key={i} d={`M${60 + i * 57.8} 164h57.8v28a28.9 28.9 0 0 1-57.8 0z`} fill={i % 2 ? "#fff3d1" : look.board} className="transition-[fill] duration-500" />
      ))}
    </svg>
  );
}

const SHELF = [
  { h: [30, 24, 34], c: ["#f2553d", "#f7c416", "#3d8bf2"] },
  { h: [38, 30, 26], c: ["#f7c416", "#1e8f63", "#ff8fb8"] },
  { h: [26, 36, 30], c: ["#3d8bf2", "#f2553d", "#f7c416"] },
  { h: [34, 28, 38], c: ["#1e8f63", "#ff8fb8", "#f2553d"] },
  { h: [28, 34, 24], c: ["#ff8fb8", "#3d8bf2", "#1e8f63"] },
];

/** Marquee bulbs along the top and bottom edge of the board. */
const BULBS: [number, number][] = [
  ...Array.from({ length: 15 }, (_, i): [number, number] => [82 + i * 34, 38]),
  ...Array.from({ length: 15 }, (_, i): [number, number] => [82 + i * 34, 148]),
];
