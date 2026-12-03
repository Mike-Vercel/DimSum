"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";

/** Country calling codes offered at checkout (Italy first, then the most common for customers). */
export const DIAL_CODES = [
  { iso: "IT", dial: "+39", name: "Italia", flag: "🇮🇹" },
  { iso: "SM", dial: "+378", name: "San Marino", flag: "🇸🇲" },
  { iso: "CH", dial: "+41", name: "Svizzera", flag: "🇨🇭" },
  { iso: "FR", dial: "+33", name: "Francia", flag: "🇫🇷" },
  { iso: "DE", dial: "+49", name: "Germania", flag: "🇩🇪" },
  { iso: "ES", dial: "+34", name: "Spagna", flag: "🇪🇸" },
  { iso: "GB", dial: "+44", name: "Regno Unito", flag: "🇬🇧" },
  { iso: "AT", dial: "+43", name: "Austria", flag: "🇦🇹" },
  { iso: "BE", dial: "+32", name: "Belgio", flag: "🇧🇪" },
  { iso: "NL", dial: "+31", name: "Paesi Bassi", flag: "🇳🇱" },
  { iso: "PT", dial: "+351", name: "Portogallo", flag: "🇵🇹" },
  { iso: "IE", dial: "+353", name: "Irlanda", flag: "🇮🇪" },
  { iso: "GR", dial: "+30", name: "Grecia", flag: "🇬🇷" },
  { iso: "MT", dial: "+356", name: "Malta", flag: "🇲🇹" },
  { iso: "PL", dial: "+48", name: "Polonia", flag: "🇵🇱" },
  { iso: "RO", dial: "+40", name: "Romania", flag: "🇷🇴" },
  { iso: "AL", dial: "+355", name: "Albania", flag: "🇦🇱" },
  { iso: "UA", dial: "+380", name: "Ucraina", flag: "🇺🇦" },
  { iso: "MA", dial: "+212", name: "Marocco", flag: "🇲🇦" },
  { iso: "TN", dial: "+216", name: "Tunisia", flag: "🇹🇳" },
  { iso: "EG", dial: "+20", name: "Egitto", flag: "🇪🇬" },
  { iso: "SN", dial: "+221", name: "Senegal", flag: "🇸🇳" },
  { iso: "NG", dial: "+234", name: "Nigeria", flag: "🇳🇬" },
  { iso: "CN", dial: "+86", name: "Cina", flag: "🇨🇳" },
  { iso: "HK", dial: "+852", name: "Hong Kong", flag: "🇭🇰" },
  { iso: "TW", dial: "+886", name: "Taiwan", flag: "🇹🇼" },
  { iso: "JP", dial: "+81", name: "Giappone", flag: "🇯🇵" },
  { iso: "KR", dial: "+82", name: "Corea del Sud", flag: "🇰🇷" },
  { iso: "IN", dial: "+91", name: "India", flag: "🇮🇳" },
  { iso: "BD", dial: "+880", name: "Bangladesh", flag: "🇧🇩" },
  { iso: "PK", dial: "+92", name: "Pakistan", flag: "🇵🇰" },
  { iso: "LK", dial: "+94", name: "Sri Lanka", flag: "🇱🇰" },
  { iso: "PH", dial: "+63", name: "Filippine", flag: "🇵🇭" },
  { iso: "US", dial: "+1", name: "Stati Uniti / Canada", flag: "🇺🇸" },
  { iso: "BR", dial: "+55", name: "Brasile", flag: "🇧🇷" },
  { iso: "AR", dial: "+54", name: "Argentina", flag: "🇦🇷" },
] as const;

const BY_LENGTH = [...DIAL_CODES].sort((a, b) => b.dial.length - a.dial.length);

/** "+39 333 1234567" → prefix "+39" and the national part; without a prefix, Italy. */
export function splitPhone(value: string): { dial: string; national: string } {
  const compact = value.trim().replace(/^00/, "+");
  if (compact.startsWith("+")) {
    const digits = compact.replace(/[^\d+]/g, "");
    const match = BY_LENGTH.find((c) => digits.startsWith(c.dial));
    if (match)
      return {
        dial: match.dial,
        national: compact.slice(compact.indexOf(match.dial) + match.dial.length).trim(),
      };
  }
  return { dial: "+39", national: value.trim() };
}

/**
 * Phone number with its country prefix (Italy by default). The value is "+39 333 1234567"; empty
 * when no number is typed, so "required" checks still work. A number pasted with "+" or "00" in
 * front moves its prefix into the selector.
 */
export function PhoneInput({
  value,
  onChange,
  className,
  placeholder = "333 123 4567",
  ...field
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  id?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const initial = splitPhone(value);
  // The prefix chosen by hand is kept even while the number is still empty.
  const [chosen, setChosen] = useState(initial.dial);
  const parsed = splitPhone(value);
  const dial = value.trim() ? parsed.dial : chosen;
  const national = value.trim() ? parsed.national : "";
  const emit = (nextDial: string, nextNational: string) =>
    onChange(nextNational.trim() ? `${nextDial} ${nextNational.trim()}` : "");

  return (
    <div
      className={cn(
        "flex h-12 w-full overflow-hidden rounded-md bg-surface ring-1 ring-line transition-[box-shadow] ring-inset focus-within:ring-2 focus-within:ring-ink-900 dark:focus-within:ring-white",
        field["aria-invalid"] && "ring-2 ring-danger",
        className,
      )}
    >
      {/* Compact display (flag and prefix); the native list underneath shows the countries by name. */}
      <div className="relative flex h-full shrink-0 items-center gap-1 border-r border-line pr-2 pl-3 font-semibold text-fg">
        <span aria-hidden>{DIAL_CODES.find((c) => c.dial === dial)?.flag}</span>
        <span aria-hidden className="tabular-nums">
          {dial}
        </span>
        <svg aria-hidden viewBox="0 0 12 12" className="size-3 text-fg-muted">
          <path
            d="M3 4.5 6 7.5 9 4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
        <select
          aria-label="Prefisso"
          value={dial}
          onChange={(e) => {
            setChosen(e.target.value);
            emit(e.target.value, national);
          }}
          className="absolute inset-0 cursor-pointer opacity-0"
        >
          {DIAL_CODES.map((c) => (
            <option key={c.iso} value={c.dial}>
              {c.flag} {c.name} ({c.dial})
            </option>
          ))}
        </select>
      </div>
      <input
        {...field}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        placeholder={placeholder}
        value={national}
        onChange={(e) => {
          const typed = e.target.value;
          // Pasted with its own prefix: move it into the selector.
          if (/^\s*(\+|00)/.test(typed)) {
            const split = splitPhone(typed);
            setChosen(split.dial);
            emit(split.dial, split.national);
            return;
          }
          emit(dial, typed);
        }}
        className="h-full min-w-0 flex-1 bg-transparent px-3 text-body text-fg placeholder:text-fg-subtle focus:outline-none"
      />
    </div>
  );
}
