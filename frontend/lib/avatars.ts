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

/** Old markhor presets were removed; anyone who picked one sees their initials until they choose again. */
const isRetiredAvatar = (url: string) => url.startsWith('/avatars/markhor-');

export function isPresetAvatar(url: string | null | undefined) {
  return !!url && (PRESET_AVATARS.some(avatar => avatar.src === url) || isRetiredAvatar(url));
}
