import { CheckCircle2 } from 'lucide-react';
import { SHOW_GOALS } from '../../utils/items';
import ItemRow from './ItemRow';

export default function InboxTab({ items, rowProps, onConvert, onDelete }) {
  const inbox = items.filter((item) => item.kind === 'inbox');
  if (!inbox.length) {
    return <div className="items-empty inbox-zero"><CheckCircle2 size={26} aria-hidden="true" /><p>Inbox zero ✓</p></div>;
  }
  return (
    <div className="items-tab">
      <p className="tab-intro">Sort each thought: make it a task, project{SHOW_GOALS ? ', goal' : ''} or something to buy, or delete it.</p>
      <ul className="item-list">
        {inbox.map((item) => <ItemRow key={item.id} item={item} {...rowProps} onConvert={onConvert} onDelete={onDelete} />)}
      </ul>
    </div>
  );
}
