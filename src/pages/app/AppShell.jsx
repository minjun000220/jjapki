import { NavLink, Outlet, Link } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { useCollection } from '../../lib/store.jsx';
import { isNative } from '../../lib/native.js';

const NAV = [
  { to: '/app', end: true, icon: 'home', label: '홈' },
  { to: '/app/add', icon: 'plus', label: '추가' },
  { to: '/app/browse', icon: 'search', label: '단어장' },
  { to: '/app/notes', icon: 'book', label: '노트' },
  { to: '/app/stats', icon: 'chart', label: '통계' },
  { to: '/app/settings', icon: 'settings', label: '설정' },
];

export default function AppShell() {
  const { ready, profiles, profileId, account } = useCollection();
  const me = profiles.find((p) => p.id === profileId);
  return (
    <div className="shell">
      <aside className="rail">
        <Link to={isNative ? '/app' : '/'} className="brand">
          <img src="/logo.svg" alt="" width="30" height="30" />
          <span>jjapki</span>
        </Link>
        <nav className="rail-nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="rail-link">
              <Icon name={n.icon} />
              <span>{n.label}</span>
            </NavLink>
          ))}
        </nav>
        <NavLink to={account?.token ? '/app/settings' : '/app/login'} className="rail-profile">
          <span className="avatar">{(me?.name || '?').slice(0, 1)}</span>
          <span className="rail-profile-name">
            {me?.name}
            <small>{account?.token ? `@${account.user.username}` : '로그인하기'}</small>
          </span>
        </NavLink>
      </aside>
      <main className="shell-main">
        {ready ? <Outlet /> : <div className="loading"><span className="spinner" />불러오는 중…</div>}
      </main>
      <nav className="tabbar">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className="tab">
            <Icon name={n.icon} size={22} />
            <span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
