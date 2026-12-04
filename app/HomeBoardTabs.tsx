import type { KeyboardEvent } from 'react';
import styles from './HomeBoardTabs.module.css';

const homeBoardTabs = [
  { id: 'home', label: 'ホーム' },
  { id: 'recommend', label: 'おすすめ案件' },
  { id: 'recommend-members', label: 'おすすめ会員' },
  { id: 'history', label: '閲覧履歴' },
] as const;

export type HomeBoardTab = (typeof homeBoardTabs)[number]['id'];

export function isHomeBoardTab(tab: string): tab is HomeBoardTab {
  return homeBoardTabs.some(({ id }) => id === tab);
}

export function panelProps(tab: HomeBoardTab) {
  return { id: `home-top-panel-${tab}`, 'aria-labelledby': `home-top-tab-${tab}`, role: 'tabpanel', tabIndex: 0 };
}

export function HomeBoardTabs({ active, onSelect }: { active: HomeBoardTab; onSelect: (tab: HomeBoardTab) => void }) {
  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = homeBoardTabs.length - 1;
    let next: number;
    switch (event.key) {
      case 'ArrowLeft': next = index === 0 ? last : index - 1; break;
      case 'ArrowRight': next = index === last ? 0 : index + 1; break;
      case 'Home': next = 0; break;
      case 'End': next = last; break;
      default: return;
    }
    event.preventDefault();
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
    onSelect(homeBoardTabs[next]!.id);
  }
  return <>
    <div className={styles.tabs} role="tablist" aria-label="ホームの表示">
      {homeBoardTabs.map(({ id, label }, index) => <button
        key={id} id={`home-top-tab-${id}`} type="button" role="tab"
        aria-selected={active === id} aria-controls={`home-top-panel-${id}`} tabIndex={active === id ? 0 : -1}
        onClick={() => onSelect(id)} onKeyDown={(event) => move(event, index)}>{label}</button>)}
    </div>
    {homeBoardTabs.filter(({ id }) => id !== active).map(({ id }) => <div key={id} {...panelProps(id)} hidden />)}
  </>;
}
