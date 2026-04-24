import { useLocalSearchParams } from 'expo-router';
import { CheckForm } from '../../components/CheckForm';

export default function CheckTextScreen() {
  const { prefill } = useLocalSearchParams<{ prefill?: string }>();
  return (
    <CheckForm
      type="text"
      title="Check a Text"
      placeholder="Paste the text message here..."
      senderField
      subjectField={false}
      initialContent={prefill || ''}
    />
  );
}
