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
import { CLASS_HUES, CLASS_METALS, classColor, shadeId } from "@/convex/classColors";
import { ICON_COMPONENTS, PROJECT_ICONS } from "@/lib/projectStyle";
import { buttonPrimary } from "@/lib/ui";

export type CharacterClass = { _id: Id<"characterClasses">; name: string; color: string; icon: string };
type Member = FunctionReturnType<typeof api.entities.listMine>[number];

function Swatch({ name, background, on, metal, onPick }: { name: string; background: string; on: boolean; metal?: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      aria-pressed={on}
      onClick={onPick}
      style={{ background }}
      className={`flex h-8 w-8 items-center justify-center rounded-full transition-transform hover:scale-110 ${metal ? "text-ink shadow-[inset_0_1px_2px_rgba(255,255,255,0.7),0_1px_3px_rgba(0,0,0,0.25)]" : "text-white"} ${on ? "ring-2 ring-foreground/50 ring-offset-2 ring-offset-surface" : ""}`}
    >
      {on && <Check aria-hidden="true" className="h-4 w-4" />}
    </button>
  );
}

// A class's icon on a disc of its colour; a metal fills the disc and shines.
// A disc on its own; `square` for the end of a card, which clips it itself.
export function ClassMark({ value, className = "h-5 w-5", square }: { value: CharacterClass; className?: string; square?: boolean }) {
  const color = classColor(value.color);
  const style = color?.shine
    ? { background: color.shine, color: "#1d1a17", boxShadow: "inset 0 1px 2px rgba(255,255,255,0.7), 0 1px 2px rgba(0,0,0,0.25)" }
    : { backgroundColor: color ? `${color.hex}26` : undefined, color: color?.hex };
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${square ? "" : "rounded-full"} ${className}`} style={style}>
      <ProjectIcon icon={value.icon} color={null} fallback={Shield} className="h-[60%] w-[60%]" />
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
    const color = CLASS_HUES[(classes?.length ?? 0) % CLASS_HUES.length].id;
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
            {/* One column a hue: light, middle, dark. */}
            <ul className="mt-2 flex flex-wrap gap-1">
              {CLASS_HUES.map((hue) => (
                <li key={hue.id} className="flex flex-col gap-1.5">
                  {hue.shades.map((hex, shade) => {
                    const id = shadeId(hue.id, shade);
                    const name = shade === 1 ? t(hue.label) : [t(hue.label), t(shade === 0 ? "açık ton" : "koyu ton")].join(" · ");
                    return <Swatch key={id} name={name} background={hex} on={value.color === id} onPick={() => run(update({ classId: value._id, color: id }))} />;
                  })}
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3 className={label}>{t("Parlak")}</h3>
            <ul className="mt-2 flex flex-wrap gap-2">
              {CLASS_METALS.map((metal) => (
                <li key={metal.id}>
                  <Swatch name={t(metal.label)} background={classColor(metal.id)!.shine!} on={value.color === metal.id} metal onPick={() => run(update({ classId: value._id, color: metal.id }))} />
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
