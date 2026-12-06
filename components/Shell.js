'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Icon from './Icon';
import Logo from './Logo';

const NAV = [
  ['/dashboard', 'Dashboard', 'home'], ['/tutor', 'AI Tutor', 'chat'], ['/documents', 'My Documents', 'doc'],
  ['/notes', 'Notes', 'notes'], ['/quizzes', 'Quizzes', 'quiz'], ['/history', 'History', 'clock'], ['/planner', 'Study Planner', 'cal'],
];

export default function Shell({ children }) {
  const path = usePathname();
  const on = (h) => (path === h ? 'on' : '');
  return (
    <div className="shell">
      <aside className="side">
        <Logo />
        {NAV.map(([h, label, ic]) => (
          <Link key={h} href={h} className={on(h)} aria-current={path === h ? 'page' : undefined}><Icon n={ic} />{label}</Link>
        ))}
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
