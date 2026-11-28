import { useNavigate, useParams } from 'react-router-dom';
import { ApplicationForm, fromJson } from '../components/ApplicationForm';
import { ErrorState, Loading, PageHeader } from '../components/ui';
import { useToast } from '../components/Toast';
import { useApplication, useUpdateApplication } from '../hooks/useApplications';

export function EditApplication() {
  const { appId = '' } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const app = useApplication(appId);
  const update = useUpdateApplication(appId);

  if (app.isLoading) return <Loading />;
  if (app.error || !app.data) return <ErrorState error={app.error ?? 'Not found'} onRetry={() => app.refetch()} />;

  return (
    <div className="narrow" style={{ margin: '0 auto' }}>
      <PageHeader
        title={`Edit ${app.data.name}`}
        crumbs={[{ label: 'Applications', to: '/applications' }, { label: app.data.name, to: `/applications/${appId}` }, { label: 'Edit' }]}
      />
      <ApplicationForm
        mode="edit"
        initial={fromJson(app.data)}
        pending={update.isPending}
        error={update.error}
        onCancel={() => nav(`/applications/${appId}`)}
        onSubmit={(v) =>
          update.mutate(v, {
            onSuccess: () => {
              toast('Application updated');
              nav(`/applications/${appId}`);
            },
          })
        }
      />
    </div>
  );
}
