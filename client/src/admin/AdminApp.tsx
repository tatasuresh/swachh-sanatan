import { useEffect, useState } from 'react';
import { NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { LogoMark } from '../components/ui';
import { Overview } from './Overview';
import { ComplaintsPage } from './ComplaintsPage';
import { HotspotsPage } from './HotspotsPage';
import { TeamsPage } from './TeamsPage';

function Login({ onOk, demo }: { onOk: () => void; demo: boolean }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  return (
    <form
      className="login"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api('/admin/login', { body: { password: pw } });
          onOk();
        } catch {
          setErr('Wrong password');
        }
      }}
    >
      <div className="row">
        <LogoMark size={44} radius={12} />
        <div>
          <b style={{ fontFamily: 'Space Grotesk', fontSize: 20 }}>Swachh Sanatan</b>
          <div className="muted small">Municipal console</div>
        </div>
      </div>
      <label htmlFor="pw" className="kicker">
        Ward office password
      </label>
      <input id="pw" className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
      {err && <span className="note warn">{err}</span>}
      <button className="btn primary" type="submit">
        Sign in
      </button>
      {demo && <p className="muted small">Pilot demo: the default password is in the README and .env.example. Set ADMIN_PASSWORD for any real deployment.</p>}
    </form>
  );
}

export default function AdminApp() {
  const [me, setMe] = useState<{ admin: boolean; demoPassword: boolean } | null>(null);
  const nav = useNavigate();
  const check = () => api<{ admin: boolean; demoPassword: boolean }>('/admin/me').then(setMe).catch(() => setMe({ admin: false, demoPassword: false }));
  useEffect(() => {
    check();
    document.documentElement.dir = 'ltr';
  }, []);
  if (!me) return <div className="admin-loading">Loading…</div>;
  if (!me.admin) return <Login onOk={check} demo={me.demoPassword} />;

  const links = [
    ['/admin', 'Overview'],
    ['/admin/hotspots', 'Hotspot map'],
    ['/admin/complaints', 'Complaints'],
    ['/admin/teams', 'Field teams'],
  ];
  return (
    <div className="admin">
      <aside className="admin-side">
        <div className="admin-brand">
          <LogoMark size={40} radius={11} />
          <div>
            <b>Swachh Sanatan</b>
            <span className="muted small">Municipal console</span>
          </div>
        </div>
        <nav className="admin-nav" aria-label="Console">
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/admin'} className={({ isActive }) => (isActive ? 'active' : '')}>
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="pilot">
          <b>PILOT MODE</b>
          <br />
          Government integration is simulated. Records marked “sample” are demo data.
        </div>
        <button
          className="btn ghost small"
          onClick={async () => {
            await api('/admin/logout', { body: {} });
            nav('/');
          }}
        >
          Sign out
        </button>
      </aside>
      <main className="admin-main">
        <Routes>
          <Route index element={<Overview />} />
          <Route path="hotspots" element={<HotspotsPage />} />
          <Route path="complaints" element={<ComplaintsPage />} />
          <Route path="teams" element={<TeamsPage />} />
        </Routes>
      </main>
    </div>
  );
}
