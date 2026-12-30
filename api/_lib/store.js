// The app's own cloud: a private Vercel Blob store connected to the Vercel project.
// Nothing in it can be read from the internet without going through this server, which checks
// who is asking first. Vercel adds the store's credentials to the project by itself.
import * as vercelBlob from '@vercel/blob';
import { handleUploadPresigned } from '@vercel/blob/client';

let blob = vercelBlob;
/** Tests swap in an in-memory store. */
export const useStore = (impl) => (blob = impl || vercelBlob);

export const storeReady = () => blob !== vercelBlob || Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);

const PRIVATE = { access: 'private' };

/** A JSON file and its version tag, or null if there is none. Always the latest copy. */
export async function readFile(path) {
  try {
    const got = await blob.get(path, { ...PRIVATE, useCache: false });
    if (!got || got.statusCode !== 200) return null;
    const text = await new Response(got.stream).text();
    return { data: JSON.parse(text), etag: got.blob.etag };
  } catch (error) {
    if (error?.name === 'BlobNotFoundError' || /not.?found/i.test(error?.message || '')) return null;
    throw error;
  }
}

/**
 * Writes a JSON file. `etag` makes the write happen only if nobody changed the file since it was
 * read; `create` makes it happen only if the file does not exist yet. Either way a clash throws
 * an error with `clash: true`.
 */
export async function writeFile(path, data, { etag, create } = {}) {
  const options = { ...PRIVATE, contentType: 'application/json', addRandomSuffix: false, cacheControlMaxAge: 60 };
  if (create) options.allowOverwrite = false;
  else {
    options.allowOverwrite = true;
    if (etag) options.ifMatch = etag;
  }
  try {
    return await blob.put(path, JSON.stringify(data), options);
  } catch (error) {
    const clash = error?.name === 'BlobPreconditionFailedError' || /exist|precondition|412/i.test(error?.message || '');
    throw clash ? Object.assign(new Error('Changed meanwhile'), { clash: true }) : error;
  }
}

/** Reads, changes and writes a JSON file, trying again if another request changed it meanwhile. */
export async function updateFile(path, change) {
  for (let i = 0; i < 6; i += 1) {
    const now = await readFile(path);
    const next = change(now ? now.data : null);
    try {
      await writeFile(path, next, now ? { etag: now.etag } : { create: true });
      return next;
    } catch (error) {
      if (!error.clash) throw error;
      await new Promise((r) => setTimeout(r, 40 * (i + 1) + Math.random() * 60));
    }
  }
  throw Object.assign(new Error('Busy. Try again.'), { status: 503, public: true });
}

export const removeFile = (path) => blob.del(path);

/** Total bytes kept under a folder. */
export async function sizeOf(prefix) {
  let total = 0;
  let cursor;
  do {
    const page = await blob.list({ prefix, cursor, limit: 1000 });
    for (const b of page.blobs) total += b.size || 0;
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return total;
}

/** A link that lets the browser read one file directly for `hours` hours. */
export async function readLink(path, hours = 6) {
  const validUntil = Date.now() + hours * 3600e3;
  const token = await blob.issueSignedToken({ pathname: path, operations: ['get'], validUntil });
  const { presignedUrl } = await blob.presignUrl(token, { operation: 'get', pathname: path, access: 'private', validUntil });
  return presignedUrl;
}

/**
 * Answers the browser's "may I upload this file?" request. `allow(pathname)` decides; the
 * browser then sends the file straight to the store, in parts for large videos.
 */
export async function uploadPermission(req, body, allow, maxBytes) {
  if (blob !== vercelBlob) return blob.uploadPermission(body, allow);
  return handleUploadPresigned({
    body,
    request: req,
    // No completion callback is used, so no webhook key is needed; the helper still asks for one.
    webhookPublicKey: process.env.BLOB_WEBHOOK_PUBLIC_KEY || 'not-used',
    getSignedToken: async (pathname) => {
      await allow(pathname);
      const validUntil = Date.now() + 3 * 3600e3;
      const token = await blob.issueSignedToken({ pathname, operations: ['put'], maximumSizeInBytes: maxBytes, validUntil });
      return { token, urlOptions: { validUntil, addRandomSuffix: false, allowOverwrite: true, maximumSizeInBytes: maxBytes } };
    },
  });
}
