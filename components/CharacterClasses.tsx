"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Check, ChevronDown, Shield, Trash2 } from "lucide-react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import ProjectIcon from "@/components/ProjectIcon";
import Select from "@/components/Select";
import { Shell } from "@/components/ProjectStyleDialog";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { COLOR_INFO, ICON_COMPONENTS, PROJECT_COLORS, PROJECT_ICONS, colorHex } from "@/lib/projectStyle";
import { buttonPrimary } from "@/lib/ui";

export type CharacterClass = { _id: Id<"characterClasses">; name: string; color: string; icon: string };
type Member = FunctionReturnType<typeof api.entities.listMine>[number];

// A class's icon on a disc of its colour.
export function ClassMark({ value, className = "h-5 w-5" }: { value: CharacterClass; className?: string }) {
  const hex = colorHex(value.color) ?? undefined;
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full ${className}`} style={{ backgroundColor: hex && `${hex}26`, color: hex }}>
      <ProjectIcon icon={value.icon} color={value.color} fallback={Shield} className="h-[60%] w-[60%]" />
    </span>
  );
}

export function ClassBadge({ value }: { value: CharacterClass }) {
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-border bg-surface py-0.5 pl-0.5 pr-2.5 text-xs">
      <ClassMark value={value} />
      <span className="truncate">{value.name}</span>
    </span>
  );
}

// On a character's page: which class it is in, and the way to the list.
export function ClassPicker({ entityId, value }: { entityId: Id<"entities">; value: CharacterClass | null }) {
  const { t } = useI18n();
  const classes = useQuery(api.characterClasses.list, {});
  const assign = useMutation(api.characterClasses.assign);
  const showToast = useToast();
  const [managing, setManaging] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {value && <ClassMark value={value} className="h-8 w-8" />}
      <Select
        aria-label={t("Karakter sınıfı")}
        value={value?._id ?? ""}
        onChange={(event) => {
          const classId = (event.target.value || null) as Id<"characterClasses"> | null;
          void assign({ entityId, classId }).catch((err) => showToast(toastErrorMessage(err)));
        }}
        className="min-w-44"
      >
        <option value="">{t("Sınıfsız")}</option>
        {(classes ?? []).map((row) => (
          <option key={row._id} value={row._id}>
            {row.name}
          </option>
        ))}
      </Select>
      <button type="button" onClick={() => setManaging(true)} className="link-draw text-sm text-muted transition-colors hover:text-foreground">
        {t("Sınıfları düzenle")}
      </button>
      {managing && <ClassDialog onClose={() => setManaging(false)} />}
    </div>
  );
}

// Every class: its name, colour, icon and who is in it.
export function ClassDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const classes = useQuery(api.characterClasses.list, {});
  const characters = useQuery(api.entities.listMine, { kind: "character" });
  const create = useMutation(api.characterClasses.create);
  const showToast = useToast();
  const [name, setName] = useState("");
  const [open, setOpen] = useState<Id<"characterClasses"> | null>(null);

  async function add() {
    if (!name.trim()) return;
    // Each new class starts with a colour of its own; both can be changed.
    const color = PROJECT_COLORS[(classes?.length ?? 0) % PROJECT_COLORS.length];
    try {
      setOpen(await create({ name, color, icon: "shield" }));
      setName("");
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  return (
    <Shell title={t("Karakter sınıfları")} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
        className="flex gap-2"
      >
        <input
          value={name}
          maxLength={40}
          onChange={(event) => setName(event.target.value)}
          placeholder={t("Yeni sınıf (ör. Altın Birlik)")}
          aria-label={t("Sınıfın adı")}
          className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm outline-none transition-colors focus:border-accent"
        />
        <button type="submit" disabled={!name.trim()} className={buttonPrimary}>
          {t("Sınıf ekle")}
        </button>
      </form>
      {classes?.length === 0 && <p className="mt-4 text-sm text-muted">{t("Henüz sınıf yok. Bir ad yazıp ekle, sonra rengini, simgesini ve karakterlerini seç.")}</p>}
      <ul className="mt-4 flex flex-col gap-2">
        {(classes ?? []).map((row) => (
          <ClassRow
            key={row._id}
            value={row}
            characters={characters ?? []}
            open={open === row._id}
            onToggle={() => setOpen(open === row._id ? null : row._id)}
          />
        ))}
      </ul>
    </Shell>
  );
}

const label = "text-xs font-semibold uppercase tracking-[0.12em] text-muted";

function ClassRow({ value, characters, open, onToggle }: { value: CharacterClass; characters: Member[]; open: boolean; onToggle: () => void }) {
  const { t, num } = useI18n();
  const update = useMutation(api.characterClasses.update);
  const remove = useMutation(api.characterClasses.remove);
  const assign = useMutation(api.characterClasses.assign);
  const showToast = useToast();
  const [name, setName] = useState(value.name);
  const [sure, setSure] = useState(false);
  const run = (action: Promise<unknown>) => void action.catch((err) => showToast(toastErrorMessage(err)));
  const count = characters.filter((c) => c.class?._id === value._id).length;

  return (
    <li className="rounded-xl border border-border">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex h-12 w-full items-center gap-2.5 px-3 text-left">
        <ClassMark value={value} className="h-8 w-8" />
        <span className="min-w-0 flex-1 truncate font-medium">{value.name}</span>
        <span className="shrink-0 text-xs tabular-nums text-muted">{num(count)}</span>
        <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="flex flex-col gap-4 border-t border-border p-3">
          <input
            value={name}
            maxLength={40}
            aria-label={t("Sınıfın adı")}
            onChange={(event) => setName(event.target.value)}
            onBlur={() => {
              if (!name.trim()) setName(value.name);
              else if (name !== value.name) run(update({ classId: value._id, name }));
            }}
            onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
            className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-accent"
          />
          <section>
            <h3 className={label}>{t("Renk")}</h3>
            <ul className="mt-2 flex flex-wrap gap-2">
              {PROJECT_COLORS.map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    aria-label={t(COLOR_INFO[id].label)}
                    title={t(COLOR_INFO[id].label)}
                    aria-pressed={value.color === id}
                    onClick={() => run(update({ classId: value._id, color: id }))}
                    style={{ backgroundColor: COLOR_INFO[id].hex }}
                    className={`flex h-8 w-8 items-center justify-center rounded-full text-white transition-transform hover:scale-110 ${value.color === id ? "ring-2 ring-foreground/50 ring-offset-2 ring-offset-surface" : ""}`}
                  >
                    {value.color === id && <Check aria-hidden="true" className="h-4 w-4" />}
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3 className={label}>{t("Simge")}</h3>
            <ul className="mt-2 grid grid-cols-8 gap-1.5">
              {PROJECT_ICONS.map((id) => {
                const Icon = ICON_COMPONENTS[id];
                return (
                  <li key={id}>
                    <button
                      type="button"
                      aria-label={id}
                      aria-pressed={value.icon === id}
                      onClick={() => run(update({ classId: value._id, icon: id }))}
                      className={`flex h-9 w-full items-center justify-center rounded-lg border ${value.icon === id ? "border-accent bg-accent-soft/60" : "border-border hover:border-border-hover"}`}
                    >
                      <Icon aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
          <section>
            <h3 className={label}>{t("Bu sınıftakiler")}</h3>
            {characters.length === 0 ? (
              <p className="mt-2 text-sm text-muted">{t("Henüz karakterin yok.")}</p>
            ) : (
              <ul className="mt-2 flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
                {characters.map((character) => {
                  const inside = character.class?._id === value._id;
                  return (
                    <li key={character._id} className="max-w-full">
                      <button
                        type="button"
                        aria-pressed={inside}
                        onClick={() => run(assign({ entityId: character._id, classId: inside ? null : value._id }))}
                        className={`inline-flex h-8 max-w-full items-center gap-1.5 rounded-lg border px-2.5 text-sm transition-colors ${inside ? "border-accent bg-accent-soft/60" : "border-border hover:border-border-hover"}`}
                      >
                        {inside && <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />}
                        <span className="truncate">{character.name}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <button
            type="button"
            onClick={() => (sure ? run(remove({ classId: value._id })) : setSure(true))}
            onBlur={() => setSure(false)}
            className="inline-flex items-center gap-1.5 self-start text-sm text-muted transition-colors hover:text-red-700"
          >
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
            {sure ? t("Silmek için bir daha tıkla; karakterler silinmez") : t("Sınıfı sil")}
          </button>
        </div>
      )}
    </li>
  );
}
