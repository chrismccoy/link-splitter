import * as linkService from "../services/link.service.js";
import formatLinkData from "./link.formatter.js";
import { AppError } from "./error.handler.js";

const updateLinkData = async (shortId, newAttrs) => {
  const existingLink = await linkService.findLinkByShortId(shortId);
  if (!existingLink) {
    throw new AppError(`Link with ID '${shortId}' not found.`, 404);
  }

  const existingUrlMap = new Map(
    existingLink.full.map((item) => [item.url, item.visits]),
  );

  const formattedData = formatLinkData(newAttrs);

  const updatedFull = formattedData.full.map((newItem) => ({
    ...newItem,
    visits: existingUrlMap.get(newItem.url) || 0,
  }));

  return {
    name: formattedData.name,
    full: updatedFull,
  };
};

export default updateLinkData;
