import { addDays, toDateString } from '../../shared/calc';
import { humanDate } from '../format';
import { Icon } from './Icon';

interface DatePickerProps {
  date: string;
  onChange: (date: string) => void;
}

export function DatePicker({ date, onChange }: DatePickerProps) {
  const today = toDateString(new Date());
  const tomorrow = addDays(today, 1);

  return (
    <div className="date-bar">
      <button
        type="button"
        className="btn btn-icon btn-secondary"
        onClick={() => onChange(addDays(date, -1))}
        aria-label="Предыдущий день"
        title="Предыдущий день"
      >
        <Icon name="chevron-left" />
      </button>

      <div className="date-display">
        <span className="date-icon">
          <Icon name="calendar" size={20} />
        </span>
        <div className="date-text">
          <span className="date-human">{humanDate(date)}</span>
          <span className="date-raw">{date}</span>
        </div>
      </div>

      <button
        type="button"
        className="btn btn-icon btn-secondary"
        onClick={() => onChange(addDays(date, 1))}
        aria-label="Следующий день"
        title="Следующий день"
      >
        <Icon name="chevron-right" />
      </button>

      <div className="date-spacer" />

      <div className="date-quick">
        <button
          type="button"
          className={`chip-button ${date === today ? 'is-active' : ''}`}
          onClick={() => onChange(today)}
        >
          Сегодня
        </button>
        <button
          type="button"
          className={`chip-button ${date === tomorrow ? 'is-active' : ''}`}
          onClick={() => onChange(tomorrow)}
        >
          Завтра
        </button>
      </div>

      <input
        type="date"
        className="date-input"
        value={date}
        onChange={(event) => {
          if (event.target.value) onChange(event.target.value);
        }}
        aria-label="Выбрать дату"
      />
    </div>
  );
}
