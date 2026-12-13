/** Ready-made profile pictures for people who'd rather not upload a photo. */
export const PRESET_AVATARS = [
  { src: '/avatars/markhor-map.webp', label: 'Markhor with a map' },
  { src: '/avatars/markhor-planner.webp', label: 'Markhor with a calendar' },
  { src: '/avatars/markhor-heart.webp', label: 'Markhor with a heart' },
  { src: '/avatars/markhor-cheer.webp', label: 'Cheering markhor' },
] as const;

export function isPresetAvatar(url: string | null | undefined) {
  return !!url && PRESET_AVATARS.some(avatar => avatar.src === url);
}
