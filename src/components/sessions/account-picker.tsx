"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { suggestAccounts } from "@/actions/portal-sessions";

type Account = { name: string; email: string };
type Result = Awaited<ReturnType<typeof suggestAccounts>>;

export function AccountPicker({
  role,
  multiple = false,
}: {
  role: "TEACHER" | "STUDENT";
  multiple?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<Account[]>([]);
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(-1);
  const [result, setResult] = useState<{ query: string; data?: Result }>();
  const query = value.trim().toLowerCase();
  const teacher = role === "TEACHER";
  const title = teacher ? "Coach" : multiple ? "Students" : "Student";
  const ready = result?.query === query;
  const options = ready
    ? (result.data?.items.filter(
        (item) => !selected.some((s) => s.email === item.email),
      ) ?? [])
    : [];

  useEffect(() => {
    const form = input.current?.form;
    function reset() {
      setValue("");
      setSelected([]);
      setOpen(false);
      setIndex(-1);
    }
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, []);

  useEffect(() => {
    if (!open || query.length === 1) return;
    let stale = false;
    const timer = setTimeout(
      async () => {
        try {
          const data = await suggestAccounts(role, query);
          if (!stale) setResult({ query, data });
        } catch {
          if (!stale) setResult({ query });
        }
      },
      query ? 300 : 0,
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [open, query, role]);

  function choose(account: Account) {
    setSelected(multiple ? [...selected, account] : [account]);
    setValue("");
    setIndex(-1);
    setOpen(multiple);
    if (multiple) input.current?.focus();
  }

  return (
    <div
      className="relative min-w-0 self-start"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <label htmlFor={id} className="mb-1.5">
        {title}
      </label>
      <input
        type="hidden"
        name={teacher ? "coach" : "students"}
        value={[...selected.map((s) => s.email), value.trim()]
          .filter(Boolean)
          .join(",")}
      />
      {selected.map((account) => (
        <div
          key={account.email}
          className="mb-1 flex items-center justify-between gap-2 rounded-lg border border-brand-500/40 bg-brand-500/5 px-3 py-1"
        >
          <div className="min-w-0">
            <div className="truncate font-medium">{account.name}</div>
            <div className="truncate text-xs opacity-75">{account.email}</div>
          </div>
          <button
            type="button"
            aria-label={"Remove " + account.name}
            className="p-1"
            onClick={() => {
              setSelected(selected.filter((s) => s.email !== account.email));
              requestAnimationFrame(() => input.current?.focus());
            }}
          >
            <X size={16} />
          </button>
        </div>
      ))}
      <div hidden={!multiple && selected.length > 0} className="relative">
        <input
          id={id}
          ref={input}
          role="combobox"
          aria-autocomplete="list"
          aria-controls={id + "-list"}
          aria-expanded={open}
          aria-activedescendant={
            open && options[index] ? id + "-" + index : undefined
          }
          autoComplete="off"
          className="w-full pr-9"
          value={value}
          required={(teacher || multiple) && !selected.length}
          placeholder={
            selected.length
              ? "Add another student"
              : "Choose or search by name or email"
          }
          onFocus={() => {
            setOpen(true);
            setIndex(-1);
          }}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
            setIndex(-1);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setOpen(true);
              if (!options.length) return;
              const next =
                e.key === "ArrowDown"
                  ? (index + 1) % options.length
                  : index <= 0
                    ? options.length - 1
                    : index - 1;
              setIndex(next);
              document
                .getElementById(id + "-" + next)
                ?.scrollIntoView({ block: "nearest" });
            }
            if (open && e.key === "Enter" && options[index]) {
              e.preventDefault();
              choose(options[index]);
            }
          }}
        />
        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute right-3 top-3 size-4 opacity-60"
        />
      </div>
      {open && (
        <div className="absolute z-30 mt-1 w-full rounded-lg border bg-white shadow-lg dark:bg-slate-900">
          <div
            id={id + "-list"}
            role="listbox"
            aria-label={title}
            className="max-h-60 overflow-y-auto"
          >
            {options.map((account, i) => (
              <div
                key={account.email}
                id={id + "-" + i}
                role="option"
                aria-selected={index === i}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(account)}
                className="cursor-pointer px-3 py-2 hover:bg-brand-500/10 aria-selected:bg-brand-500/15"
              >
                <div className="truncate font-medium">{account.name}</div>
                <div className="truncate text-xs opacity-75">
                  {account.email}
                </div>
              </div>
            ))}
          </div>
          <div role="status" className="px-3 py-2 text-xs opacity-75">
            {query.length === 1
              ? "Type at least 2 characters"
              : !ready
                ? "Searching…"
                : !result.data
                  ? "Search unavailable. Enter the email directly."
                  : !options.length
                    ? "No more matches. Try another name or email."
                    : result.data.more
                      ? "Type more to narrow the results"
                      : "Select a name to fill the email"}
          </div>
        </div>
      )}
    </div>
  );
}
