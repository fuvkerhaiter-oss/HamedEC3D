/**
 * Downloads a product photo from an address in a renter's file or store (server only). Such an address must never reach our own network: https on
 * the normal port only, and the connection itself refuses private, local and reserved addresses (checked on the very
 * address it connects to, at every redirect). Size and time are limited.
 */
import { lookup } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

export class DownloadError extends Error {
  override name = "DownloadError";
}

export interface RemoteFile {
  status: number;
  /** Address after redirects. */
  url: string;
  type: string;
  body: Buffer;
}
export type Download = (url: string, limits: { maxBytes: number; timeoutMs: number }) => Promise<RemoteFile>;

const MAX_REDIRECTS = 4;

const closed4 = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) closed4.addSubnet(net, bits, "ipv4");
/** IPv6: only the public range, without the parts that wrap another address (Teredo, 6to4) or are for examples. */
const open6 = new BlockList();
open6.addSubnet("2000::", 3, "ipv6");
const closed6 = new BlockList();
for (const [net, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) closed6.addSubnet(net, bits, "ipv6");

export function isPublicAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) return !closed4.check(ip, "ipv4");
  return v === 6 && open6.check(ip, "ipv6") && !closed6.check(ip, "ipv6");
}

/** https, normal port, a real domain name (no IP address), no user name or password. */
export function isSafeUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.port && !u.username && !u.password && u.hostname.includes(".") && !isIP(u.hostname.replace(/^\[|\]$/g, ""));
  } catch {
    return false;
  }
}

const publicLookup: LookupFunction = (hostname, options, done) => {
  lookup(hostname, { ...options, all: true }, (err, found) => {
    if (err) return done(err, "", 0);
    const usable = found.filter((a) => isPublicAddress(a.address));
    const first = usable[0];
    // One private answer is enough to refuse: a public site has none.
    if (!first || usable.length !== found.length) return done(Object.assign(new Error("address not allowed"), { code: "ENOTPUBLIC" }), "", 0);
    if (options.all) return done(null, usable);
    done(null, first.address, first.family);
  });
};

function once(url: string, maxBytes: number, signal: AbortSignal): Promise<RemoteFile & { location: string | undefined }> {
  return new Promise((resolve, reject) => {
    const req = request(url, { lookup: publicLookup, signal, agent: false, headers: { "User-Agent": "WEGO-SHIIIP-PhotoImport/1.0", Accept: "image/webp, image/jpeg, image/png, image/avif" } }, (res) => {
      const status = res.statusCode ?? 0;
      const done = (body: Buffer) => resolve({ status, url, type: res.headers["content-type"] ?? "", body, location: res.headers.location });
      if (status !== 200) {
        res.destroy(); // the page of an error or redirect is never needed
        return done(Buffer.alloc(0));
      }
      const parts: Buffer[] = [];
      let size = 0;
      const fail = (e: Error) => {
        res.destroy();
        reject(e);
      };
      res.on("error", fail);
      res.on("data", (d: Buffer) => {
        size += d.length;
        if (size > maxBytes) return fail(new DownloadError("The photo is too large (10 MB at most)."));
        parts.push(d);
      });
      res.on("end", () => done(Buffer.concat(parts)));
    });
    req.on("error", reject);
    req.end();
  });
}

/** GET with redirects. Throws DownloadError with a message for the renter. */
export const download: Download = async (url, { maxBytes, timeoutMs }) => {
  const signal = AbortSignal.timeout(timeoutMs);
  let at = url;
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!isSafeUrl(at)) throw new DownloadError("The photo's address can't be used.");
      const { location, ...file } = await once(at, maxBytes, signal);
      if (file.status < 300 || file.status > 399 || !location) return file;
      at = new URL(location, at).href.replace(/^http:/, "https:");
    }
  } catch (e) {
    if (e instanceof DownloadError) throw e;
    throw new DownloadError(signal.aborted ? "The photo took too long to load." : "We couldn't reach the photo's address.");
  }
  throw new DownloadError("The photo's address keeps sending us somewhere else.");
};
