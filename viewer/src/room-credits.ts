// Who made the people's clothes. Both garments are under CC BY 4.0, which asks for the credit wherever the dressed people are
// shown: the scene page (Settings › Credits) and the homepage, whose pictures show them. Until 2026-12-02 only the retired single
// station's viewer gave it. The names come from assets/manikin/CREDITS.md when the page is built (credits-read.ts).
import { h, link } from "./dom.ts";
import { attributions } from "./credits-read.ts" with { type: "macro" };

const CLOTHES = attributions();
const out = (label: string, href: string) => { const a = link(label, href); a.target = "_blank"; a.rel = "noopener"; return a; };
/** The credit as one sentence with its two links. */
export function clothingCredit(tag: "p" | "span" = "p", cls?: string) {
  const line = h(tag, cls, "The people’s clothes: ");
  CLOTHES.forEach((c, i) => line.append(i ? (i === CLOTHES.length - 1 ? " and " : ", ") : "", `“${c.title}” by ${c.author}`));
  line.append(", from the ", out("MakeHuman community", "http://www.makehumancommunity.org"), ", ", out("CC BY 4.0", "https://creativecommons.org/licenses/by/4.0/"), ", adapted.");
  return line;
}
