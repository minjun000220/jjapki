import { useCollection } from '../lib/store.jsx';
import Icon from './Icon.jsx';

export default function Toast() {
  const { toast } = useCollection();
  if (!toast) return null;
  return (
    <div className={`toast toast-${toast.kind}`} key={toast.id} role="status">
      <Icon name={toast.kind === 'error' ? 'x' : 'check'} size={16} stroke={2.4} />
      {toast.msg}
    </div>
  );
}
