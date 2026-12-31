import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Testing Library only unmounts by itself when Vitest globals are on, and they are off here.
afterEach(cleanup);

// jsdom has <dialog> but not its methods. This stand-in covers what the
// components use: open and close, the "close" and "cancel" events, and Esc.
if (
  typeof HTMLDialogElement !== "undefined" &&
  typeof HTMLDialogElement.prototype.showModal !== "function"
) {
  const modals = new Set<HTMLDialogElement>();

  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
    modals.add(this);
  };

  HTMLDialogElement.prototype.close = function close(returnValue?: string) {
    if (!this.hasAttribute("open")) return;
    if (returnValue !== undefined) this.returnValue = returnValue;
    this.removeAttribute("open");
    modals.delete(this);
    this.dispatchEvent(new Event("close"));
  };

  document.addEventListener("keydown", (event) => {
    const top = [...modals].at(-1);
    if (event.key !== "Escape" || top === undefined) return;
    const cancel = new Event("cancel", { cancelable: true });
    if (top.dispatchEvent(cancel)) top.close();
  });
}

// Browsers drop focus to <body> when the focused control becomes disabled
// (the HTML "focus fixup" rule); jsdom keeps it. This stand-in does the same,
// so tests see where focus really ends up.
if (
  typeof MutationObserver !== "undefined" &&
  typeof document !== "undefined"
) {
  new MutationObserver((records) => {
    for (const { target } of records) {
      if (
        target instanceof HTMLElement &&
        target === document.activeElement &&
        target.matches(":disabled")
      ) {
        target.blur();
      }
    }
  }).observe(document, {
    attributes: true,
    attributeFilter: ["disabled"],
    subtree: true,
  });
}
