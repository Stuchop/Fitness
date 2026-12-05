/** Today: first-run welcome, set-up checklist, current plans and a backup reminder. */
import { Link } from 'react-router';
import { useStore } from '../store';
import { ErrorNotice, Loading, useLoad } from '../ui';

const BACKUP_REMINDER_DAYS = 30;

export function Home() {
  const { repo, vault } = useStore();
  const { data, error } = useLoad(async () => {
    const [onboarding, plans, meta] = await Promise.all([repo.onboarding(), repo.listPlans(), vault.getMeta()]);
    return { onboarding, plans: plans.filter((p) => p.status === 'ACTIVE'), meta };
  }, 'Loading Today');

  if (error) return <ErrorNotice error={error} context="Loading Today" />;
  if (!data) return <Loading />;

  const { onboarding: o, plans, meta } = data;
  const steps: [boolean, string, string][] = [
    [o.profile, '/about-you', 'Tell us about you'],
    [o.health, '/health', 'Answer the health questions'],
    [o.goals, '/goals', 'Choose a goal'],
    [o.equipment, '/kit', 'Add the kit you have (or skip if you have none)'],
  ];
  const nothingYet = steps.every(([done]) => !done);
  const ready = o.profile && o.health && o.goals;
  const backupDue =
    plans.length > 0 &&
    (meta.lastBackupAt === null || Date.now() - new Date(meta.lastBackupAt).getTime() > BACKUP_REMINDER_DAYS * 86_400_000);

  return (
    <div className="stack">
      {nothingYet ? (
        <section>
          <h1>Plans that fit you and the kit you own</h1>
          <p>
            Answer a few questions and the app builds a week-by-week plan around your goal, your health and the equipment
            you have. Everything stays on this device. Nothing is sent anywhere.
          </p>
          <p>
            Setting up a new phone? <Link to="/settings#restore">Restore a backup</Link>.
          </p>
        </section>
      ) : (
        <h1>Today</h1>
      )}

      {!(ready && o.equipment) && (
        <section className="panel">
          <h2>Get set up</h2>
          <ol className="steps">
            {steps.map(([done, to, label]) => (
              <li key={to} className={done ? 'done' : undefined}>
                {done ? label : <Link to={to}>{label}</Link>}
                {done && <span className="visually-hidden"> (done)</span>}
              </li>
            ))}
          </ol>
          {ready && (
            <p>
              <Link className="btn" to="/goals">Make a plan</Link>
            </p>
          )}
        </section>
      )}

      {backupDue && (
        <p className="notice safety">
          Your plans only live on this device. <Link to="/settings#backup">Save a backup</Link> so you don&apos;t lose them
          if the phone is lost or the browser is cleared.
        </p>
      )}

      {plans.length > 0 && (
        <section>
          <h2>Your plans</h2>
          <ul className="list">
            {plans.map((p) => (
              <li key={p.id}>
                <Link to={`/plans/${p.id}`}>{p.title}</Link>
                <span className="meta">{p.durationWeeks} weeks</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
