import ConsoleLayout from '../../components/ConsoleLayout';
import RecoveryPanel from './RecoveryPanel';
import usePageTitle from '../../hooks/usePageTitle';

export default function SuperadminPage() {
  usePageTitle('Superadmin');
  return (
    <ConsoleLayout
      consoleId="superadmin"
      title="Admin Recovery"
      sections={[{ id: 'recovery', label: 'Recovery', render: () => <RecoveryPanel /> }]}
    />
  );
}
