import { useState } from 'react';
import { ShoppingBasket } from 'lucide-react';
import ItemRow from './ItemRow';
import { Section } from './parts';

export default function BuyTab({ items, rowProps, onClear }) {
  const [confirm, setConfirm] = useState(false);
  const toBuy = items.filter((item) => item.kind === 'buy' && !item.bought);
  const bought = items.filter((item) => item.kind === 'buy' && item.bought);
  const total = toBuy.reduce((sum, item) => sum + (item.price || 0), 0);

  return (
    <div className="items-tab">
      {toBuy.length ? (
        <>
          {total > 0 && <p className="tab-intro">About {total.toLocaleString()} ₸ in total.</p>}
          <ul className="item-list">{toBuy.map((item) => <ItemRow key={item.id} item={item} {...rowProps} />)}</ul>
        </>
      ) : (
        <div className="items-empty"><ShoppingBasket size={22} aria-hidden="true" /><p>Nothing to buy.</p><small>Type “buy milk” to add something.</small></div>
      )}
      {bought.length > 0 && (
        <Section title="Bought" count={bought.length} defaultOpen={false} action={confirm ? (
          <span className="clear-confirm">
            <button type="button" className="inbox-action-btn danger" onClick={() => { setConfirm(false); onClear(bought); }}>Delete {bought.length}</button>
            <button type="button" className="inbox-action-btn" onClick={() => setConfirm(false)}>Cancel</button>
          </span>
        ) : <button type="button" className="inbox-action-btn" onClick={() => setConfirm(true)}>Clear</button>}>
          <ul className="item-list">{bought.map((item) => <ItemRow key={item.id} item={item} {...rowProps} />)}</ul>
        </Section>
      )}
    </div>
  );
}
