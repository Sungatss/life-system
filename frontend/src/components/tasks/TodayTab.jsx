import { Sun } from 'lucide-react';
import { todaySections } from '../../utils/items';
import ItemRow from './ItemRow';
import { Section } from './parts';

export default function TodayTab({ items, rowProps }) {
  const { today, week, done } = todaySections(items, rowProps.today);
  return (
    <div className="items-tab">
      {today.length > 3 && (
        <p className="soft-hint">Pick your 3: {today.length} things are on today. Move the rest to “This week” so the day stays doable.</p>
      )}
      {today.length ? (
        <ul className="item-list">{today.map((item) => <ItemRow key={item.id} item={item} {...rowProps} />)}</ul>
      ) : (
        <div className="items-empty"><Sun size={22} aria-hidden="true" /><p>Nothing planned for today.</p><small>Start a line with “!” to add a task for today.</small></div>
      )}
      {week.length > 0 && (
        <Section title="This week" count={week.length} defaultOpen={false}>
          <ul className="item-list">{week.map((item) => <ItemRow key={item.id} item={item} {...rowProps} />)}</ul>
        </Section>
      )}
      {done.length > 0 && (
        <Section title="Done today" count={done.length} defaultOpen={false}>
          <ul className="item-list">{done.map((item) => <ItemRow key={item.id} item={item} {...rowProps} />)}</ul>
        </Section>
      )}
    </div>
  );
}
