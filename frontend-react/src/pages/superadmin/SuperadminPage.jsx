import ConsoleLayout from '../../components/ConsoleLayout';
import RecoveryPanel from './RecoveryPanel';

export default function SuperadminPage() {
  return (
    <ConsoleLayout
      consoleId="superadmin"
      title="Admin Recovery"
      sections={[{ id: 'recovery', label: 'Recovery', render: () => <RecoveryPanel /> }]}
    />
  );
}
