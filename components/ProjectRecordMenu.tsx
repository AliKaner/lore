"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Clock, Plus, UserRoundPlus, X } from "lucide-react";
import { SheetPicker } from "@/components/entity/CharacterSheet";
import { KindGlyph } from "@/components/entity/shared";
import { useRecordInfo } from "@/components/ProjectIcon";
import { isSheetSystem, type SheetSystem } from "@/convex/characterSheets";
import type { ProjectRecord } from "@/convex/projectStyle";
import { useT } from "@/lib/i18n";
import { usePopupPosition } from "@/lib/popupPosition";
import { RECORD_KINDS } from "@/lib/projectStyle";
import { buttonPrimary, inputBase } from "@/lib/ui";

// A record's mark: the world's tinted glyph for a named thing, a clock for an event.
export function RecordGlyph({ record }: { record: ProjectRecord }) {
  if (record !== "event") return <KindGlyph kind={record} />;
  return (
    <span aria-hidden="true" className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
      <Clock className="h-3 w-3" />
    </span>
  );
}

// "New entry": pick what to write down (a character, a place, an event…).
// `compact` is the small icon in a folder row's actions, adding into that folder.
export function RecordMenu({ onPick, compact }: { onPick: (record: ProjectRecord) => void; compact?: boolean }) {
  const t = useT();
  const info = useRecordInfo();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const popupPosition = usePopupPosition(boxRef, open, 288);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!boxRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={boxRef} className="relative">
      {compact ? (
        <button
          type="button"
          aria-haspopup="true"
          aria-expanded={open}
          title={t("Buraya kayıt ekle")}
          aria-label={t("Buraya kayıt ekle")}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-accent-soft hover:text-foreground"
        >
          <UserRoundPlus aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      ) : (
        <button type="button" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((value) => !value)} className={`${buttonPrimary} !h-8 w-full !px-3 text-xs`}>
          <Plus aria-hidden="true" /> {t("Yeni kayıt")} <ChevronDown aria-hidden="true" />
        </button>
      )}
      {open && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={t("Yeni kayıt")}
          className="menu-pop fixed z-[60] max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl border border-border bg-surface p-1.5 shadow-[0_24px_50px_-24px_rgba(15,25,57,0.45)]"
          style={{ ...popupPosition, transformOrigin: "100% 0" }}
        >
          <p className="px-2.5 pb-1.5 pt-1.5 text-xs leading-snug text-muted">
            {t("Gerçek bir kayıt oluşur: evrenine eklenir, metindeki adı vurgulanır, ilişki haritasında görünür.")}
          </p>
          {RECORD_KINDS.map((record) => (
            <button
              key={record}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onPick(record);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent-soft/60"
            >
              <RecordGlyph record={record} />
              {info(record).label}
            </button>
          ))}
        </div>,
        // On the page itself: a row's hover bar (transformed) or a scrolling panel can't move or clip it.
        document.body,
      )}
    </div>
  );
}

// Asks only for a name, then makes the record for real. A character can also
// start with a game sheet, picked from the quiet hexagon beside the name.
export function RecordNameForm({
  record,
  indent,
  onSubmit,
  onCancel,
}: {
  record: ProjectRecord;
  indent: string;
  onSubmit: (name: string, sheet?: SheetSystem) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useT();
  const { label, placeholder } = useRecordInfo()(record);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<SheetSystem | undefined>();
  return (
    <form
      style={{ paddingLeft: indent }}
      aria-label={label}
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim() || busy) return;
        setBusy(true);
        onSubmit(name, sheet).finally(() => setBusy(false));
      }}
      className="my-1 flex items-center gap-1.5 pr-1"
    >
      <RecordGlyph record={record} />
      <input
        autoFocus
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && onCancel()}
        maxLength={120}
        aria-label={t("Adı")}
        placeholder={placeholder}
        className={`${inputBase} !h-8 min-w-0 flex-1 !px-2.5 !py-0`}
      />
      {record === "character" && (
        <SheetPicker compact values={{ sheet }} onChange={(fields) => setSheet(isSheetSystem(fields.sheet) ? fields.sheet : undefined)} />
      )}
      <button type="submit" disabled={!name.trim() || busy} className={`${buttonPrimary} !h-8 !px-3 text-xs`}>
        {t("Ekle")}
      </button>
      <button type="button" onClick={onCancel} aria-label={t("Vazgeç")} title={t("Vazgeç")} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-accent-soft hover:text-foreground">
        <X aria-hidden="true" className="h-3.5 w-3.5" />
      </button>
    </form>
  );
}
