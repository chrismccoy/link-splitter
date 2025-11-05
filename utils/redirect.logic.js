const getRedirectUrl = (link) => {
  const urlDetails = link.full;
  const totalClicks = link.clicks + 1;
  let redirectUrl = "";

  const newVisits = urlDetails.map((item) => item.visits);

  let maxDeficit = -Infinity;
  let chosenIndex = 0;

  for (let i = 0; i < urlDetails.length; i++) {
    const targetVisits = urlDetails[i].perc * totalClicks;
    const deficit = targetVisits - newVisits[i];

    if (deficit > maxDeficit) {
      maxDeficit = deficit;
      chosenIndex = i;
    }
  }

  if (urlDetails.length > 0) {
    redirectUrl = urlDetails[chosenIndex].url;
    newVisits[chosenIndex] += 1;
  }

  const updatedFull = urlDetails.map((item, i) => ({
    ...item,
    visits: newVisits[i],
  }));

  const updatedLink = {
    ...link,
    clicks: totalClicks,
    full: updatedFull,
  };

  return {
    updatedLink,
    redirectUrl,
    detailId: urlDetails.length > 0 ? urlDetails[chosenIndex].id : null,
  };
};

export default getRedirectUrl;
