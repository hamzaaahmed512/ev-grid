import type { Metadata } from 'next';
import styles from './maintenance.module.css';

export const metadata: Metadata = {
  title: 'Coming back soon | EV Grid',
  robots: { index: false, follow: false },
};

export default async function MaintenancePage({ searchParams }: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <main className={styles.screen}>
      <section className={styles.panel} aria-labelledby="maintenance-heading">
        <h1 id="maintenance-heading">We are coming back soon</h1>
        <details className={styles.access} open={Boolean(error)}>
          <summary>Are you the developer of this site?</summary>
          <form action="/api/maintenance/login" method="post" className={styles.form}>
            <label htmlFor="maintenance-username">Username</label>
            <input id="maintenance-username" name="username" autoComplete="username" autoCapitalize="none" maxLength={256} required />
            <label htmlFor="maintenance-password">Password</label>
            <input id="maintenance-password" name="password" type="password" autoComplete="current-password" maxLength={256} required />
            {error && <p role="alert" className={styles.error}>
              {error === 'unavailable' ? 'Developer access is unavailable.' : 'Incorrect username or password.'}
            </p>}
            <button type="submit">Sign in</button>
          </form>
        </details>
      </section>
    </main>
  );
}
