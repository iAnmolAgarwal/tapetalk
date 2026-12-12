// Cloth photos of a card: up to three small JPEGs the tailor takes on the wrap-up screen.
//
// The phone shrinks each photo (at most 1280 px) and keeps it with the card; the card
// itself carries only the photo ids. This file keeps a copy of each photo on the server so
// another phone of the shop (or the same phone after signing in again) can show it.
// - Files live under DATA_DIR/photos/<shopId>/<cardId>/<photoId>, AES-256-GCM encrypted
//   with the vault and bound to "photo:shopId:cardId:photoId": a file copied to another
//   card or shop will not open.
// - Shop-scoped: the shop id only ever comes from the session; the card must be this
//   shop's. A card has at most three photos.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { HttpError } from './validate.js';

export const MAX_PHOTOS = 3;
export const MAX_PHOTO_CHARS = 2_800_000; // a data URL; a 1280 px JPEG is far smaller
const PHOTO_ID = /^[A-Za-z0-9_-]{6,40}$/;
const DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

export const photoId = (raw) => (typeof raw === 'string' && PHOTO_ID.test(raw) ? raw : null);

export function createPhotos({ dataDir, vault }) {
  const root = join(dataDir, 'photos');
  // Shop and card ids are UUIDs checked by the routes; the photo id by PHOTO_ID.
  const dirOf = (shopId, cardId) => join(root, String(shopId), String(cardId));
  const aad = (shopId, cardId, id) => `photo:${shopId}:${cardId}:${id}`;

  return {
    /** Store (or replace) one photo. image: a data:image/...;base64 URL. */
    put(shopId, cardId, id, image) {
      if (!photoId(id)) throw new HttpError(400, 'Bad photo id');
      if (typeof image !== 'string' || image.length > MAX_PHOTO_CHARS || !DATA_URL.test(image)) {
        throw new HttpError(400, 'image must be a JPEG, PNG or WebP data URL');
      }
      const dir = dirOf(shopId, cardId);
      const file = join(dir, id);
      if (!existsSync(file) && this.list(shopId, cardId).length >= MAX_PHOTOS) {
        throw new HttpError(409, `A card keeps at most ${MAX_PHOTOS} photos`);
      }
      mkdirSync(dir, { recursive: true });
      const tmp = `${file}.tmp`;
      writeFileSync(tmp, vault.encrypt(image, aad(shopId, cardId, id)));
      renameSync(tmp, file);
      return { id };
    },
    /** The data URL of one photo, or null. */
    get(shopId, cardId, id) {
      if (!photoId(id)) return null;
      const file = join(dirOf(shopId, cardId), id);
      if (!existsSync(file)) return null;
      try {
        return vault.decrypt(readFileSync(file, 'utf8'), aad(shopId, cardId, id));
      } catch {
        return null;
      }
    },
    list(shopId, cardId) {
      const dir = dirOf(shopId, cardId);
      if (!existsSync(dir)) return [];
      return readdirSync(dir).filter((f) => PHOTO_ID.test(f));
    },
    remove(shopId, cardId, id) {
      if (!photoId(id)) return;
      rmSync(join(dirOf(shopId, cardId), id), { force: true });
    },
    /** Every photo of a card (the card was deleted). */
    removeCard(shopId, cardId) {
      rmSync(dirOf(shopId, cardId), { recursive: true, force: true });
    },
  };
}
