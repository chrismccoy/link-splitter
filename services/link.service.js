import db from "../config/database.js";
import { nanoid } from "nanoid";

const hydrateLinks = async (links, queryBuilder = db) => {
  if (links.length === 0) return links;
  const details = await queryBuilder("url_details")
    .whereIn(
      "link_id",
      links.map((link) => link.id),
    )
    .orderBy("id");
  const byLink = new Map(links.map((link) => [link.id, []]));
  for (const detail of details) byLink.get(detail.link_id).push(detail);
  for (const link of links) link.full = byLink.get(link.id);
  return links;
};

export const getActiveLinks = async () => {
  const links = await db("links")
    .where({ is_archive: false })
    .orderBy("created_at", "desc");
  return hydrateLinks(links);
};

export const getArchivedLinks = async () => {
  const links = await db("links")
    .where({ is_archive: true })
    .orderBy("updated_at", "desc");
  return hydrateLinks(links);
};

export const findLinkByShortId = async (shortId, queryBuilder = db) => {
  const link = await queryBuilder("links").where({ short: shortId }).first();
  if (!link) return null;
  const [hydrated] = await hydrateLinks([link], queryBuilder);
  return hydrated;
};

export const createLink = (linkData) => {
  return db.transaction(async (trx) => {
    const { name, full } = linkData;
    const shortId = nanoid(8);

    const [linkId] = await trx("links").insert({ name, short: shortId }, "id");

    if (full && full.length > 0) {
      const urlDetails = full.map((detail) => ({
        link_id: linkId.id,
        ...detail,
      }));
      await trx("url_details").insert(urlDetails);
    }
  });
};

export const updateLink = (shortId, updatedData) => {
  return db.transaction(async (trx) => {
    const { name, full } = updatedData;

    const link = await trx("links").where({ short: shortId }).first();
    if (!link) return null;

    await trx("links")
      .where({ id: link.id })
      .update({ name, updated_at: db.fn.now() });

    await trx("url_details").where({ link_id: link.id }).del();

    if (full && full.length > 0) {
      const newUrlDetails = full.map((detail) => ({
        link_id: link.id,
        url: detail.url,
        perc: detail.perc,
        visits: detail.visits,
      }));
      await trx("url_details").insert(newUrlDetails);
    }

    return findLinkByShortId(shortId, trx);
  });
};

export const deleteActiveLink = (shortId) => {
  return db("links").where({ short: shortId, is_archive: false }).del();
};

export const deleteArchivedLink = (shortId) => {
  return db("links").where({ short: shortId, is_archive: true }).del();
};

export const archiveLink = async (shortId) => {
  const updatedCount = await db("links")
    .where({ short: shortId, is_archive: false })
    .update({ is_archive: true, updated_at: db.fn.now() });
  return updatedCount > 0 ? findLinkByShortId(shortId) : null;
};

export const restoreLink = async (shortId) => {
  const updatedCount = await db("links")
    .where({ short: shortId, is_archive: true })
    .update({ is_archive: false, updated_at: db.fn.now() });
  return updatedCount > 0 ? findLinkByShortId(shortId) : null;
};

export const recordClick = (linkId, detailId) => {
  return db.transaction(async (trx) => {
    await trx("links").where({ id: linkId }).increment("clicks", 1);
    if (detailId !== null && detailId !== undefined) {
      await trx("url_details")
        .where({ id: detailId, link_id: linkId })
        .increment("visits", 1);
    }
  });
};
