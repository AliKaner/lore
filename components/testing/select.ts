import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

// Our dropdown (components/Select): open it, then read or click its options.
// The list is a popover, which jsdom never shows, hence `hidden`.
export async function openList(user: UserEvent, name: string) {
  const trigger = screen.getByRole("combobox", { name });
  await user.click(trigger);
  return document.getElementById(trigger.getAttribute("aria-controls")!)!;
}

export const optionsOf = (list: HTMLElement) => within(list).getAllByRole("option", { hidden: true });

export async function pick(user: UserEvent, name: string, value: string) {
  const option = optionsOf(await openList(user, name)).find((o) => o.getAttribute("data-value") === value);
  if (!option) throw new Error(`no option "${value}" in "${name}"`);
  await user.click(option);
}
