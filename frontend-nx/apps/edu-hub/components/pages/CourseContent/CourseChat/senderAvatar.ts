/** Up to two letters for a sender's avatar: first and last word of the display name. */
export const initials = (name: string): string => {
  const words = name
    .replace(/^@/, '')
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (words.length === 0) return '?';
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : '';
  return (first + last).toUpperCase();
};

// Muted tones that keep white initials readable on the dark chat panel.
const AVATAR_COLORS = ['bg-[#2F7D6E]', 'bg-[#4B5A8C]', 'bg-[#8C5A3C]', 'bg-[#7A4B7E]', 'bg-[#3C6E8C]', 'bg-[#6E6A2F]'];

/** The same sender always gets the same colour, derived from the Matrix user id. */
export const avatarColorClass = (userId: string): string => {
  let hash = 0;
  for (let i = 0; i < userId.length; i += 1) hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
};
