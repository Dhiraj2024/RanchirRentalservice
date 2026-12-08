/**
 * Injects Cloudinary responsive delivery transforms (`f_auto,q_auto,c_limit,w_<maxWidth>`)
 * without cropping or altering original portrait/landscape aspect ratios.
 */
export const optimizeImageUrl = (url, maxWidth = 800) => {
  if (!url || typeof url !== 'string') return url;
  const marker = '/image/upload/';
  if (!url.includes('res.cloudinary.com') || !url.includes(marker)) {
    return url;
  }
  const [prefix, rest] = url.split(marker);
  if (!rest) return url;
  // Avoid duplicating transforms if already transformed
  if (/^(f_auto|q_auto|c_limit|w_\d+)/.test(rest)) {
    return url;
  }
  return `${prefix}${marker}f_auto,q_auto,c_limit,w_${maxWidth}/${rest}`;
};
