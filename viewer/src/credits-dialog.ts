// Everything third-party in the people, with its author and licence (assets/manikin/CREDITS.md), as a dialog of the scene page.
// Loaded when it is opened.
import { h } from "./dom.ts";
import { clothingCredit } from "./room-credits.ts";
import { creditBlocks } from "./credits-read.ts" with { type: "macro" };

const BLOCKS = creditBlocks();
export function showCredits() {
  const box = h("dialog", "dlg rw-credits"), title = h("h2", null, "Credits"), close = h("button", "primary", "Close");
  title.id = "credits-title"; box.setAttribute("aria-labelledby", title.id); close.type = "button"; close.onclick = () => box.close();
  box.addEventListener("close", () => box.remove());
  const body = h("div", "rw-credits-body");
  for (const b of BLOCKS) {
    if (b.kind === "table") {
      const [head, ...rows] = b.rows!, table = h("table", null, h("thead", null, h("tr", null, ...head!.map(c => h("th", null, c)))));
      table.append(h("tbody", null, ...rows.map(r => h("tr", null, ...r.map(c => h("td", null, c))))));
      body.append(h("div", "rw-credits-table", table));
    } else body.append(h(b.kind === "h2" ? "h3" : "p", null, b.text));
  }
  box.append(title, clothingCredit(), body, h("div", "dlg-acts", close));
  document.body.append(box); box.showModal(); close.focus({ preventScroll: true }); box.scrollTop = 0;
}
