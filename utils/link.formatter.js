const formatLinkData = ({ name, url: urlInput, perc: percInput }) => {
  const urls = Array.isArray(urlInput) ? urlInput : [urlInput];
  const percentages = Array.isArray(percInput) ? percInput : [percInput];

  const full = urls.map((url, i) => {
    const percentage = parseFloat(percentages[i]) || 0;
    return {
      url,
      perc: percentage / 100,
    };
  });

  return {
    name,
    full,
  };
};

export default formatLinkData;
