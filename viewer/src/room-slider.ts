import { h } from "./dom.ts";
import { fieldNumber, readNumber } from "./room-controls.ts";

export interface Drag {
  update(): void;
  commit(): void;
  cancel(): void;
}

export interface SliderSpec {
  key: string;
  label: string;
  unit: string;
  value: number;
  step: number;
  /** The track can cover a useful interval even when exact entry is unbounded. */
  low: number;
  high: number;
  min?: number;
  max?: number;
}

export type BeginSlider = (read: () => number, reset: () => void) => Drag;

export function sliderRow(
  spec: SliderSpec,
  save: (value: number) => Promise<boolean>,
  begin: BeginSlider,
  focusKey: string,
) {
  const label = h("span", "rm-adjust-name", spec.label);
  const range = h("input");
  range.type = "range";
  range.min = String(Math.min(spec.low, spec.value));
  range.max = String(Math.max(spec.high, spec.value));
  range.step = String(spec.step);
  range.setAttribute("aria-label", spec.label);
  range.dataset.focus = focusKey + "/slider";

  // a text field, not a number field: a number field writes "3,9" in a browser set to a language with a decimal comma, beside
  // texts that say "3.90 m" (one formatter for both, fieldNumber); a typed comma still reads as a point (readNumber)
  const exact = h("input", "rm-number");
  exact.type = "text";
  exact.inputMode = "decimal";
  exact.autocomplete = "off";
  exact.spellcheck = false;
  exact.name = spec.key;
  if (spec.min !== undefined) exact.min = String(spec.min);
  if (spec.max !== undefined) exact.max = String(spec.max);
  exact.setAttribute("aria-label", spec.label + " (" + spec.unit + ")");
  exact.dataset.focus = focusKey + "/value";
  exact.title = "Type an exact value";

  // a degree sign stands against its number ("75°"); other units after a space ("2.55 m")
  const tight = spec.unit === "°", unitText = (tight ? "" : " ") + spec.unit;
  const valueLabel = h("label", tight ? "rm-adjust-value rm-unit-tight" : "rm-adjust-value", exact, h("span", null, spec.unit));
  const row = h("div", "rm-adjust-row", label, range, valueLabel);
  let saved = spec.value;
  const text = (n: number) => fieldNumber(n, spec.unit, spec.step);
  /** The typed value, or null (and the field says why) when it is no number or out of the field's range. */
  function typed(): number | null {
    const n = readNumber(exact.value), low = spec.min, high = spec.max;
    const why = n === null ? "Type a number" : low !== undefined && n < low - 1e-9 ? "At least " + text(low) + unitText
      : high !== undefined && n > high + 1e-9 ? "At most " + text(high) + unitText : "";
    exact.setCustomValidity(why);
    return why ? null : n;
  }

  function show(value: number) {
    range.value = String(value);
    exact.value = text(value);
    exact.setCustomValidity("");
    range.setAttribute("aria-valuetext", exact.value + unitText);
  }
  function reset() { show(saved); }

  async function commit(value: number) {
    if (value === saved) return reset();
    const previous = saved;
    saved = value;
    show(value);
    if (!await save(value) && saved === value) {
      saved = previous;
      reset();
    }
  }
  function finish(accept: boolean) {
    if (!row.hasAttribute("data-typing")) return;
    delete row.dataset.typing;
    const n = accept ? typed() : null;
    if (n !== null) void commit(n);
    else reset();
    row.dispatchEvent(new Event("room-edit-end", {bubbles:true}));
  }
  exact.onfocus = () => {
    exact.value = text(saved);
    exact.select();
  };
  exact.oninput = () => { row.dataset.typing = ""; exact.setCustomValidity(""); };
  exact.onblur = () => { finish(true); reset(); };
  exact.onkeydown = event => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (typed() !== null) finish(true);
      else exact.reportValidity();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      finish(false);
    }
  };

  const drag = wireDrag(range, cancel => begin(() => range.valueAsNumber, cancel), reset);
  range.oninput = () => {
    exact.value = text(range.valueAsNumber);
    range.setAttribute("aria-valuetext", exact.value + unitText);
    drag.input();
  };
  range.onchange = () => { if (!drag.handlesChange()) void commit(range.valueAsNumber); };
  show(saved);
  return { row, range, exact };
}

// Native ranges supply input events. A pad supplies its position from pointer events.
// Both hold one local gesture until release, including when the pointer leaves the card.
export function wireDrag(control:HTMLElement, begin:(reset:()=>void)=>Drag, reset:()=>void, track?:(event:PointerEvent)=>void) {
  let pointer:number|null=null,gesture:Drag|undefined;
  let changed=false,ignoreChange=false;
  function input() {
    if (gesture) {changed=true;gesture.update();}
    else if (ignoreChange) reset();
  }
  function stopListening() {
    window.removeEventListener("keydown",escape,true);
    window.removeEventListener("blur",abort);
  }
  function abort() {gesture?.cancel();}
  function escape(e:KeyboardEvent) {
    if (e.key!=="Escape") return;
    e.preventDefault();e.stopPropagation();abort();
  }
  function finish(event:PointerEvent,commit:boolean) {
    if (event.pointerId!==pointer) return;
    if (commit && track && gesture) {track(event);input();}
    const active=gesture;
    gesture=undefined;pointer=null;stopListening();
    if (commit && changed) active?.commit(); else active?.cancel();
    if (control.hasPointerCapture(event.pointerId)) control.releasePointerCapture(event.pointerId);
    // A native range can emit change as its default action after pointerup.
    setTimeout(()=>{if(pointer===null)ignoreChange=false;},0);
  }
  control.addEventListener("pointerdown",e=>{
    if (!e.isPrimary || e.button!==0 || gesture) return;
    pointer=e.pointerId;changed=false;ignoreChange=true;
    gesture=begin(()=>{gesture=undefined;stopListening();reset();});
    control.setPointerCapture(e.pointerId);
    window.addEventListener("keydown",escape,true);window.addEventListener("blur",abort);
    if (track) {track(e);input();}
  });
  control.addEventListener("pointermove",e=>{if (track && gesture && e.pointerId===pointer) {track(e);input();}});
  control.addEventListener("pointerup",e=>finish(e,true));
  control.addEventListener("pointercancel",e=>finish(e,false));
  control.addEventListener("lostpointercapture",e=>finish(e,false));
  return {input,handlesChange:()=>ignoreChange};
}
