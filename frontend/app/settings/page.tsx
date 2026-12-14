import { redirect } from 'next/navigation';
// Settings now live at the bottom of Profile & settings.
export default function SettingsPage() { redirect('/profile#account'); }
