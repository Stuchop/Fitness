/** All plans, current and archived. */
import { Link } from 'react-router';
import { useStore } from '../store';
import { ErrorNotice, Loading, useLoad } from '../ui';

export function Plans() {
  const { repo } = useStore();
  const { data, error } = useLoad(() => repo.listPlans(), 'Loading plans');
  if (error) return <ErrorNotice error={error} context="Loading plans" />;
  if (!data) return <Loading />;

  const groups: [string, typeof data][] = [
    ['Current', data.filter((p) => p.status === 'ACTIVE')],
    ['Archived', data.filter((p) => p.status === 'ARCHIVED')],
  ];

  return (
    <div className="stack">
      <h1>Plans</h1>
      {data.length === 0 && (
        <p>
          No plans yet. <Link to="/goals">Choose a goal</Link> and make one.
        </p>
      )}
      {groups.map(([label, plans]) =>
        plans.length === 0 ? null : (
          <section key={label}>
            <h2>{label}</h2>
            <ul className="list">
              {plans.map((p) => (
                <li key={p.id}>
                  <Link to={`/plans/${p.id}`}>{p.title}</Link>
                  <span className="meta">
                    {p.durationWeeks} weeks, made {p.createdAt.slice(0, 10)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ),
      )}
    </div>
  );
}
