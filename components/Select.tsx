"use client";

import { Children, Fragment, isValidElement, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";

// The app's dropdown. It is written like a <select> (option and optgroup
// children, onChange with target.value) but the list is our own, so it looks
// the same everywhere and follows the theme. An option's data-swatch is a
// background painted beside its name.

type Option = { value: string; label: ReactNode; text: string; group?: string; disabled?: boolean; style?: CSSProperties; swatch?: string };

const textOf = (node: ReactNode): string =>
  typeof node === "string" || typeof node === "number" ? String(node) : Array.isArray(node) ? node.map(textOf).join("") : "";

function collect(children: ReactNode, group?: string, out: Option[] = []): Option[] {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const props = child.props as { value?: string; children?: ReactNode; label?: string; disabled?: boolean; style?: CSSProperties; "data-swatch"?: string };
    if (child.type === Fragment) collect(props.children, group, out);
    else if (child.type === "optgroup") collect(props.children, props.label, out);
    else {
      const text = textOf(props.children);
      out.push({ value: String(props.value ?? text), label: props.children, text, group, disabled: props.disabled, style: props.style, swatch: props["data-swatch"] });
    }
  });
  return out;
}

const Swatch = ({ background }: { background: string }) => <span aria-hidden="true" className="h-5 w-8 shrink-0 rounded border border-black/20" style={{ background }} />;

export default function Select({
  value: controlled,
  defaultValue,
  onChange,
  children,
  className = "",
  disabled,
  ...rest
}: {
  value?: string;
  defaultValue?: string;
  onChange: (event: { target: { value: string } }) => void;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  id?: string;
  title?: string;
  "aria-label"?: string;
  "data-size"?: "sm";
}) {
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState(defaultValue);
  const value = controlled ?? own;
  const [place, setPlace] = useState<CSSProperties>({ visibility: "hidden" });
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const options = collect(children);
  const chosen = options.find((option) => option.value === value) ?? options[0];

  const close = (refocus = true) => {
    setOpen(false);
    setPlace({ visibility: "hidden" });
    if (refocus) trigger.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open) return;
    // The top layer keeps the list clear of scrolling and transformed parents.
    list.current?.showPopover?.();
    const update = () => {
      const rect = trigger.current!.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom - 14;
      const above = rect.top - 14;
      const up = below < 240 && above > below;
      const width = Math.min(Math.max(rect.width, 176), window.innerWidth - 16);
      setPlace({
        width,
        left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
        maxHeight: Math.min(320, up ? above : below),
        ...(up ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
      });
    };
    update();
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!list.current?.contains(target) && !trigger.current?.contains(target)) close(false);
    };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open]);

  // Once the list is placed, the keyboard starts at the chosen option.
  const placed = place.visibility !== "hidden";
  useLayoutEffect(() => {
    if (open && placed) list.current?.querySelector<HTMLElement>('[aria-selected="true"], [role="option"]')?.focus();
  }, [open, placed]);

  function onListKey(event: KeyboardEvent) {
    const items = [...(list.current?.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    let next: HTMLButtonElement | undefined;
    if (event.key === "ArrowDown") next = items[Math.min(items.length - 1, at + 1)];
    else if (event.key === "ArrowUp") next = items[Math.max(0, at - 1)];
    else if (event.key === "Home") next = items[0];
    else if (event.key === "End") next = items[items.length - 1];
    else if (event.key === "Tab") return close(false);
    else if (event.key === "Escape") {
      // Only the list closes, not the menu or dialog around it.
      event.preventDefault();
      event.stopPropagation();
      return close();
    } else if (event.key.length === 1 && event.key !== " ") {
      const letter = event.key.toLocaleLowerCase("tr");
      const starts = (item: HTMLButtonElement) => (item.textContent ?? "").trim().toLocaleLowerCase("tr").startsWith(letter);
      next = items.slice(at + 1).find(starts) ?? items.find(starts);
    } else return;
    event.preventDefault();
    next?.focus();
  }

  return (
    <>
      <button
        {...rest}
        ref={trigger}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-controls={open ? listId : undefined}
        aria-expanded={open}
        data-select=""
        value={chosen?.value ?? ""}
        disabled={disabled}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={`${className} inline-flex cursor-pointer items-center gap-2.5 text-left disabled:cursor-default disabled:opacity-50`}
      >
        {chosen?.swatch && <Swatch background={chosen.swatch} />}
        <span className="min-w-0 flex-1 truncate" style={chosen?.style}>
          {chosen?.label}
        </span>
        <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div
          ref={list}
          id={listId}
          popover="manual"
          role="listbox"
          aria-label={rest["aria-label"]}
          onKeyDown={onListKey}
          onClick={(event) => event.preventDefault()}
          className="menu-pop fixed inset-auto z-[80] m-0 overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-1 text-foreground shadow-[0_20px_44px_-20px_rgba(15,25,57,0.45)]"
          style={place}
        >
          {options.map((option, i) => (
            <Fragment key={option.value}>
              {option.group && option.group !== options[i - 1]?.group && (
                <p role="presentation" className="px-2.5 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                  {option.group}
                </p>
              )}
              <button
                type="button"
                role="option"
                tabIndex={-1}
                data-value={option.value}
                aria-selected={option.value === chosen?.value}
                disabled={option.disabled}
                onClick={() => {
                  close();
                  if (option.value === value) return;
                  setOwn(option.value);
                  onChange({ target: { value: option.value } });
                }}
                className="flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm normal-case tracking-normal outline-none hover:bg-accent-soft/50 focus:bg-accent-soft/50 aria-selected:bg-accent-soft aria-selected:font-medium disabled:opacity-50"
              >
                {option.swatch && <Swatch background={option.swatch} />}
                <span className="min-w-0 flex-1" style={option.style}>
                  {option.label}
                </span>
                {option.value === chosen?.value && <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-accent" />}
              </button>
            </Fragment>
          ))}
        </div>
      )}
    </>
  );
}
