export function cupIdFromUrl(value: string | null | undefined) {
  if (!value) return "";
  try {
    const url = new URL(value);
    const appLink = url.protocol === "playr:" && url.hostname === "cup";
    const webLink = (url.protocol === "https:" || url.protocol === "http:") && url.pathname === "/";
    if (!appLink && !webLink) return "";
    const id = url.searchParams.get("cup") ?? "";
    return /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id) ? id.toLowerCase() : "";
  } catch {
    return "";
  }
}
