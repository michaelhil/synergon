// The scene page asks for its data before its scripts have loaded (the inline script in viewer/room.html starts these
// GETs at once). Each answer is taken once, by the first request for exactly that address; later requests fetch anew.
type Early = Map<string, Promise<Response>>;
export function earlyFetch(url: string, init?: RequestInit): Promise<Response> {
  const early = (globalThis as { __synergonEarly?: Early }).__synergonEarly;
  const answer = !init?.method || init.method === "GET" ? early?.get(url) : undefined;
  if (!answer) return fetch(url, init);
  early!.delete(url);
  // a failed early request is asked again, so the page reports only its own request's failure
  return answer.catch(() => fetch(url, init));
}
