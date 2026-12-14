/** Ready-made profile pictures for people who'd rather not upload a photo. */
export const PRESET_AVATARS = [
  { src: '/avatars/man-1.svg', label: 'Man with short black hair' },
  { src: '/avatars/man-2.svg', label: 'Man with a beard' },
  { src: '/avatars/man-3.svg', label: 'Man with glasses' },
  { src: '/avatars/man-4.svg', label: 'Older man with a moustache' },
  { src: '/avatars/woman-1.svg', label: 'Woman with long black hair' },
  { src: '/avatars/woman-2.svg', label: 'Woman wearing a hijab' },
  { src: '/avatars/woman-3.svg', label: 'Woman with glasses and a bun' },
  { src: '/avatars/woman-4.svg', label: 'Woman with a dupatta' },
] as const;

/** Earlier presets, still recognised so people who picked one keep it until they choose again. */
const RETIRED_AVATARS = ['/avatars/markhor-map.webp', '/avatars/markhor-planner.webp', '/avatars/markhor-heart.webp', '/avatars/markhor-cheer.webp'];

export function isPresetAvatar(url: string | null | undefined) {
  return !!url && (PRESET_AVATARS.some(avatar => avatar.src === url) || RETIRED_AVATARS.includes(url));
}
