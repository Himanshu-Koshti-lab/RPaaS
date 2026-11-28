import { describe, expect, it } from 'vitest';
import { deployStatus } from '../../client/src/components/releaseStatus';

const rfc = (state: string, closeCode = '') => ({ needsRfc: true, requestForChange: 'CHG1', rfc: { state, closeCode }, window: 'upcoming' as const });

describe('deployment status', () => {
  it('is green "Deployed" only when the RFC closed as Successful', () => {
    expect(deployStatus(rfc('3', 'successful'))).toMatchObject({ label: 'Deployed', tone: 'ok' });
    expect(deployStatus(rfc('3', 'successful_issues'))).toMatchObject({ label: 'Deployed with issues', tone: 'warn' });
    expect(deployStatus(rfc('3', 'unsuccessful'))).toMatchObject({ label: 'Not deployed', tone: 'danger' });
  });
  it('follows the RFC before it closes', () => {
    expect(deployStatus(rfc('-3')).label).toBe('Not deployed');
    expect(deployStatus(rfc('-1'))).toMatchObject({ label: 'Deploying', tone: 'info' });
    expect(deployStatus(rfc('0'))).toMatchObject({ label: 'Implemented', tone: 'info' });
    expect(deployStatus(rfc('4'))).toMatchObject({ label: 'Canceled', tone: 'muted' });
  });
  it('never shows a release without an RFC as deployed', () => {
    expect(deployStatus({ needsRfc: false, requestForChange: '', rfc: null, window: 'completed' })).toMatchObject({ label: 'Window passed', tone: 'muted' });
    expect(deployStatus({ needsRfc: true, requestForChange: '', rfc: null, window: 'completed' })).toMatchObject({ label: 'Not deployed', tone: 'muted' });
  });
});
