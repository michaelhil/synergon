import { LOOPBACK } from "../../shared/loopback.ts";
/** This page is served by a local installation: the test hooks and the measuring switches of the address exist only there. */
export const LOCAL = typeof location !== "undefined" && LOOPBACK.includes(location.hostname);
