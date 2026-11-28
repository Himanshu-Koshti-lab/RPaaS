import { useNavigate } from 'react-router-dom';
import { ApplicationForm, emptyApplication } from '../components/ApplicationForm';
import { PageHeader } from '../components/ui';
import { useToast } from '../components/Toast';
import { useRegisterApplication } from '../hooks/useApplications';

export function RegisterApplication() {
  const nav = useNavigate();
  const toast = useToast();
  const register = useRegisterApplication();
  return (
    <div className="narrow" style={{ margin: '0 auto' }}>
      <PageHeader
        title="Register application"
        subtitle="Add an application once; then create releases for it from its page."
        crumbs={[{ label: 'Applications', to: '/applications' }, { label: 'Register' }]}
      />
      <ApplicationForm
        mode="register"
        initial={emptyApplication()}
        pending={register.isPending}
        error={register.error}
        onCancel={() => nav('/applications')}
        onSubmit={(app) =>
          register.mutate(app, {
            onSuccess: ({ id }) => {
              toast(`${app.name} registered. Create its first release next.`);
              nav(`/applications/${id}`);
            },
          })
        }
      />
    </div>
  );
}
