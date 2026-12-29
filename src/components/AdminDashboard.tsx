import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bug,
  CheckCircle2,
  Copy,
  RefreshCw,
  Smartphone,
  Swords,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  deleteBugReport,
  deleteCrashLog,
  fetchAdminDashboardData,
  reportCrash,
  updateBugReportStatus,
  type AdminDashboardData,
  type BugReportDoc,
  type BugStatus,
  type CrashLogDoc,
} from '../firebase';

interface AdminDashboardProps {
  onClose: () => void;
  isAr: boolean;
}

type AdminTab = 'overview' | 'players' | 'matches' | 'crashes' | 'bugs';

function formatAgo(iso?: string): string {
  if (!iso) return '—';
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 'now';
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  return `${days}d ago`;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onClose, isAr }) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedCrashId, setExpandedCrashId] = useState<string | null>(null);
  const [testingCrash, setTestingCrash] = useState<boolean>(false);
  const [bugFilter, setBugFilter] = useState<'all' | BugStatus>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminDashboardData();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const timer = window.setInterval(loadData, 20000);
    return () => window.clearInterval(timer);
  }, [loadData]);

  const metrics = useMemo(() => {
    if (!data) {
      return {
        totalPlayers: 0,
        newLast24h: 0,
        activeLast5m: 0,
        totalRuns: 0,
        winRate: 0,
        totalKills: 0,
        iosCount: 0,
        androidCount: 0,
        desktopCount: 0,
        crashCount: 0,
      };
    }
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const fiveMinMs = 5 * 60 * 1000;

    let newLast24h = 0;
    let activeLast5m = 0;
    let totalKills = 0;
    let iosCount = 0;
    let androidCount = 0;
    let desktopCount = 0;

    for (const p of data.players) {
      totalKills += p.totalKills || 0;
      const created = new Date(p.createdAt || p.updatedAt).getTime();
      if (Number.isFinite(created) && now - created <= dayMs) newLast24h++;
      const active = new Date(p.lastActiveAt || p.updatedAt).getTime();
      if (Number.isFinite(active) && now - active <= fiveMinMs) activeLast5m++;
      if (p.platform === 'ios') iosCount++;
      else if (p.platform === 'android') androidCount++;
      else desktopCount++;
    }

    const wins = data.runs.filter((r) => r.victory).length;
    const winRate = data.runs.length > 0 ? Math.round((wins / data.runs.length) * 100) : 0;

    return {
      totalPlayers: data.players.length,
      newLast24h,
      activeLast5m,
      totalRuns: data.runs.length,
      winRate,
      totalKills,
      iosCount,
      androidCount,
      desktopCount,
      crashCount: data.crashes.length,
    };
  }, [data]);

  const groupedCrashes = useMemo(() => {
    const list = data?.crashes || [];
    const map = new Map<string, { latest: CrashLogDoc; count: number; ids: string[] }>();
    for (const c of list) {
      const key = `${c.context}::${c.message.slice(0, 120)}`;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        if (c.source === 'firestore' && c.id) existing.ids.push(c.id);
      } else {
        map.set(key, { latest: c, count: 1, ids: c.source === 'firestore' && c.id ? [c.id] : [] });
      }
    }
    return Array.from(map.values());
  }, [data?.crashes]);

  const openBugsCount = useMemo(
    () => (data?.bugs || []).filter((b) => b.status !== 'resolved').length,
    [data?.bugs]
  );

  const handleBugStatus = async (bug: BugReportDoc, nextStatus: BugStatus) => {
    if (!bug.id || bug.source !== 'firestore') return;
    try {
      await updateBugReportStatus(bug.id, nextStatus);
      setData((prev) =>
        prev
          ? {
              ...prev,
              bugs: prev.bugs.map((b) => (b.id === bug.id ? { ...b, status: nextStatus } : b)),
            }
          : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteBug = async (bug: BugReportDoc) => {
    if (!bug.id || bug.source !== 'firestore') return;
    try {
      await deleteBugReport(bug.id);
      setData((prev) => (prev ? { ...prev, bugs: prev.bugs.filter((b) => b.id !== bug.id) } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCopyDiag = (id: string, obj: unknown) => {
    try {
      navigator.clipboard?.writeText(JSON.stringify(obj, null, 2));
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    } catch {
      /* ignore */
    }
  };

  const handleDeleteCrash = async (crash: CrashLogDoc) => {
    if (!crash.id || crash.source !== 'firestore') return;
    try {
      await deleteCrashLog(crash.id);
      setData((prev) =>
        prev ? { ...prev, crashes: prev.crashes.filter((c) => c.id !== crash.id) } : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSendTestCrash = async () => {
    setTestingCrash(true);
    try {
      await reportCrash({
        message: 'Admin Test Crash Event (Verification)',
        stack: 'Error: Test crash triggered manually from Admin Dashboard\n    at AdminDashboard.tsx',
        context: 'admin.test',
        stage: 0,
        force: true,
      });
      await loadData();
      setActiveTab('crashes');
    } finally {
      setTestingCrash(false);
    }
  };

  return (
    <div className="modal-backdrop interactive" style={{ zIndex: 40, padding: 10 }}>
      <div className="admin-modal">
        <div className="admin-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Activity size={18} color="#38bdf8" />
            <span style={{ fontWeight: 900, fontSize: 15 }}>
              {isAr ? 'لوحة متابعة اللعبة (Admin)' : 'Live Analytics & Crashes'}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="icon-btn"
              onClick={loadData}
              disabled={loading}
              aria-label="Refresh"
              style={{ width: 32, height: 32 }}
            >
              <RefreshCw size={14} className={loading ? 'spin-icon' : ''} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              aria-label="Close"
              style={{ width: 32, height: 32 }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="chapter-tabs" style={{ marginBottom: 10 }}>
          <button
            type="button"
            className={`chip ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => setActiveTab('overview')}
          >
            {isAr ? 'نظرة عامة' : 'Overview'}
          </button>
          <button
            type="button"
            className={`chip ${activeTab === 'players' ? 'active' : ''}`}
            onClick={() => setActiveTab('players')}
          >
            {isAr ? `اللاعبون (${metrics.totalPlayers})` : `Players (${metrics.totalPlayers})`}
          </button>
          <button
            type="button"
            className={`chip ${activeTab === 'matches' ? 'active' : ''}`}
            onClick={() => setActiveTab('matches')}
          >
            {isAr ? 'المعارك' : 'Matches'}
          </button>
          <button
            type="button"
            className={`chip ${activeTab === 'crashes' ? 'active' : ''}`}
            onClick={() => setActiveTab('crashes')}
            style={
              metrics.crashCount > 0 && activeTab !== 'crashes'
                ? { borderColor: '#f87171', color: '#fecaca' }
                : undefined
            }
          >
            {isAr ? `كراش (${metrics.crashCount})` : `Crashes (${metrics.crashCount})`}
          </button>
          <button
            type="button"
            className={`chip ${activeTab === 'bugs' ? 'active' : ''}`}
            onClick={() => setActiveTab('bugs')}
            style={
              openBugsCount > 0 && activeTab !== 'bugs'
                ? { borderColor: '#fbbf24', color: '#fde047' }
                : undefined
            }
          >
            {isAr ? `بلاغات (${openBugsCount})` : `Bugs (${openBugsCount})`}
          </button>
        </div>

        {error && (
          <div className="alert-banner" style={{ margin: '0 0 8px' }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{error}</span>
          </div>
        )}

        <div className="admin-scroll">
          {loading && !data ? (
            <div style={{ padding: 28, textAlign: 'center', color: '#bae6fd', fontSize: 13 }}>
              {isAr ? 'جاري تحميل الإحصائيات المباشرة...' : 'Loading live analytics...'}
            </div>
          ) : data && activeTab === 'overview' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="admin-kpi-grid">
                <div className="admin-kpi live">
                  <div className="admin-kpi-label">
                    <span className="online-dot" />
                    <span>{isAr ? 'أونلاين الآن' : 'Live Now'}</span>
                  </div>
                  <div className="admin-kpi-val">{data.live.liveNow}</div>
                  <div className="admin-kpi-sub">
                    {isAr
                      ? `${data.live.liveInCombat} في قتال • ${data.live.liveGuests} زائر`
                      : `${data.live.liveInCombat} in combat • ${data.live.liveGuests} guests`}
                  </div>
                </div>

                <div className="admin-kpi">
                  <div className="admin-kpi-label">
                    <Users size={13} color="#38bdf8" />
                    <span>{isAr ? 'المسجلون' : 'Registered'}</span>
                  </div>
                  <div className="admin-kpi-val">{metrics.totalPlayers}</div>
                  <div className="admin-kpi-sub">
                    {isAr
                      ? `+${metrics.newLast24h} آخر 24 ساعة`
                      : `+${metrics.newLast24h} in last 24h`}
                  </div>
                </div>

                <div className="admin-kpi">
                  <div className="admin-kpi-label">
                    <Swords size={13} color="#fbbf24" />
                    <span>{isAr ? 'آخر المعارك' : 'Recent Runs'}</span>
                  </div>
                  <div className="admin-kpi-val">{metrics.totalRuns}</div>
                  <div className="admin-kpi-sub">
                    {isAr
                      ? `فوز ${metrics.winRate}% • 💀 ${metrics.totalKills.toLocaleString()}`
                      : `${metrics.winRate}% win • 💀 ${metrics.totalKills.toLocaleString()}`}
                  </div>
                </div>

                <div className={`admin-kpi ${metrics.crashCount > 0 ? 'danger' : 'healthy'}`}>
                  <div className="admin-kpi-label">
                    {metrics.crashCount > 0 ? (
                      <AlertTriangle size={13} color="#f87171" />
                    ) : (
                      <CheckCircle2 size={13} color="#34d399" />
                    )}
                    <span>{isAr ? 'الأعطال (Crash)' : 'Crash Reports'}</span>
                  </div>
                  <div className="admin-kpi-val">{metrics.crashCount}</div>
                  <div className="admin-kpi-sub">
                    {metrics.crashCount === 0
                      ? isAr
                        ? 'مستقر تماماً'
                        : 'All systems healthy'
                      : isAr
                        ? 'اضغط تبويب كراش للتفاصيل'
                        : 'Open Crashes tab to inspect'}
                  </div>
                </div>
              </div>

              <div className="admin-card" style={{ padding: '10px 12px' }}>
                <div style={{ fontWeight: 900, fontSize: 12, color: '#bae6fd', marginBottom: 8 }}>
                  {isAr ? '🎮 إحصائيات الألعاب (حفظ + أونلاين الآن)' : '🎮 Per-Game Breakdown (Saved + Live Now)'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
                  {[
                    { id: 'platform', label: isAr ? 'المنصة (AdGames)' : 'Platform (Hub)', saved: data.gamePlayerCounts?.platform ?? 0 },
                    { id: 'last-stand', label: 'Last Stand', saved: data.gamePlayerCounts?.lastStand ?? metrics.totalPlayers },
                    { id: 'crownfall', label: 'Crownfall', saved: data.gamePlayerCounts?.crownfall ?? 0 },
                    { id: 'hero-tower-math', label: 'Hero Tower Math', saved: data.gamePlayerCounts?.heroTower ?? 0 },
                    { id: 'crowd-clash', label: 'Crowd Clash', saved: data.gamePlayerCounts?.crowdClash ?? 0 },
                    { id: 'pull-the-pin', label: 'Pull The Pin', saved: data.gamePlayerCounts?.pullThePin ?? 0 },
                    { id: 'bridge-sniper', label: 'Bridge Sniper', saved: data.gamePlayerCounts?.bridgeSniper ?? 0 },
                  ].map((g) => (
                    <div
                      key={g.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        background: 'rgba(15, 23, 42, 0.55)',
                        border: '1px solid rgba(148, 163, 184, 0.2)',
                        borderRadius: 10,
                        padding: '6px 9px',
                        fontSize: 11.5,
                      }}
                    >
                      <span style={{ fontWeight: 700 }}>{g.label}</span>
                      <span style={{ color: '#fde047', fontWeight: 900 }}>
                        {g.saved} {data.live.liveByGame?.[g.id] ? `• 🟢${data.live.liveByGame[g.id]}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="tactical-card" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                <div className="card-title" style={{ marginBottom: 6 }}>
                  <Smartphone size={14} color="#38bdf8" />
                  <span>{isAr ? 'توزيع الأجهزة (أونلاين / المسجلون)' : 'Devices (Live / Registered)'}</span>
                </div>
                <div className="stat-row" style={{ marginTop: 0 }}>
                  <span className="stat-badge">
                    🍎 iOS: {data.live.platforms.ios} / {metrics.iosCount}
                  </span>
                  <span className="stat-badge">
                    🤖 Android: {data.live.platforms.android} / {metrics.androidCount}
                  </span>
                  <span className="stat-badge">
                    💻 Web: {data.live.platforms.desktop} / {metrics.desktopCount}
                  </span>
                </div>
              </div>

              {data.live.gameplay && data.live.gameplay.length > 0 && (
                <div className="tactical-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                  <div className="card-title">
                    <span>{isAr ? '🎯 الميزان والأداء لكل مدينة' : '🎯 Balance & FPS by City'}</span>
                  </div>
                  <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>
                    {isAr
                      ? 'أرقام إرشادية: بتتصفّر مع كل cold start ومش بتتجمع بين النسخ'
                      : 'Indicative only: resets on a cold start and does not aggregate across instances'}
                    {typeof data.live.gameplayDropped === 'number' && data.live.gameplayDropped > 0
                      ? isAr
                        ? ` · تم رفض ${data.live.gameplayDropped} بعثة بسبب الحد`
                        : ` · ${data.live.gameplayDropped} beacons dropped by the volume limit`
                      : ''}
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                      <thead>
                        <tr style={{ color: '#94a3b8' }}>
                          <th style={{ textAlign: 'start', padding: '4px 6px' }}>{isAr ? 'المدينة' : 'City'}</th>
                          <th style={{ padding: '4px 6px' }}>{isAr ? 'محاولات' : 'Tries'}</th>
                          <th style={{ padding: '4px 6px' }}>{isAr ? 'نسبة الفوز' : 'Clear %'}</th>
                          <th style={{ padding: '4px 6px' }}>{isAr ? 'تقدم عند الموت' : 'Death %'}</th>
                          <th style={{ padding: '4px 6px' }}>p50</th>
                          <th style={{ padding: '4px 6px' }}>p10</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.live.gameplay.map((row) => (
                          <tr key={row.cityId} style={{ borderTop: '1px solid rgba(148,163,184,0.18)' }}>
                            <td style={{ padding: '4px 6px', fontWeight: 700 }}>{row.cityId}</td>
                            <td style={{ padding: '4px 6px', textAlign: 'center' }}>{row.attempts}</td>
                            <td style={{ padding: '4px 6px', textAlign: 'center' }}>{row.clearRatePct}%</td>
                            <td style={{ padding: '4px 6px', textAlign: 'center' }}>{row.avgDeathProgressPct}%</td>
                            <td style={{ padding: '4px 6px', textAlign: 'center' }}>{row.p50Fps}</td>
                            <td style={{ padding: '4px 6px', textAlign: 'center' }}>{row.p10Fps}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="tactical-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                <div className="card-title">
                  <span>{isAr ? '📊 تقدم اللاعبين ونسبة الفوز بالمراحل' : '📊 Stage Drop-off & Win-Rate Funnel'}</span>
                </div>
                {(() => {
                  const totalP = Math.max(1, data.players.length);
                  const stagesToShow = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15];
                  return stagesToShow.map((stg) => {
                    const reached = data.players.filter((p) => (p.highestStage || 1) >= stg).length;
                    const pct = Math.round((reached / totalP) * 100);
                    const stgRuns = data.runs.filter((r) => r.mode === 'campaign' && r.stageNumber === stg);
                    const winPct =
                      stgRuns.length > 0
                        ? Math.round((stgRuns.filter((r) => r.victory).length / stgRuns.length) * 100)
                        : null;
                    return (
                      <div key={stg} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 }}>
                        <span style={{ width: 42, fontWeight: 800, color: '#e2e8f0' }}>Stg {stg}</span>
                        <div style={{ flex: 1, height: 7, borderRadius: 99, background: 'rgba(15,23,42,0.75)', overflow: 'hidden' }}>
                          <div
                            style={{
                              width: `${pct}%`,
                              height: '100%',
                              background: pct > 50 ? '#34d399' : pct > 20 ? '#fbbf24' : '#f87171',
                            }}
                          />
                        </div>
                        <span style={{ width: 68, textAlign: 'end', color: '#bae6fd' }}>
                          {reached} ({pct}%)
                        </span>
                        <span style={{ width: 52, textAlign: 'end', color: winPct !== null && winPct < 45 ? '#f87171' : '#fde047' }}>
                          {winPct !== null ? `${winPct}% W` : '—'}
                        </span>
                      </div>
                    );
                  });
                })()}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, color: '#bae6fd' }}>
                <span>
                  {isAr ? 'آخر تحديث:' : 'Updated:'} {new Date(data.fetchedAt).toLocaleTimeString()}
                </span>
                <button
                  type="button"
                  className="mini-btn"
                  disabled={testingCrash}
                  onClick={handleSendTestCrash}
                >
                  <Bug size={11} style={{ marginInlineEnd: 4, verticalAlign: 'middle' }} />
                  {isAr ? 'اختبار تسجيل كراش' : 'Test Crash Log'}
                </button>
              </div>
            </div>
          ) : data && activeTab === 'players' ? (
            <div className="item-grid">
              {data.players.length === 0 ? (
                <div style={{ padding: 20, textAlign: 'center', fontSize: 12, color: '#bae6fd' }}>
                  {isAr ? 'لا يوجد لاعبون مسجلون بعد.' : 'No registered players yet.'}
                </div>
              ) : (
                data.players.map((p) => {
                  const lastTs = new Date(p.lastActiveAt || p.updatedAt).getTime();
                  const isOnline = Number.isFinite(lastTs) && Date.now() - lastTs <= 5 * 60 * 1000;
                  return (
                    <div key={p.ownerId} className="tactical-card">
                      <div className="card-meta">
                        <div className="card-title">
                          {isOnline && <span className="online-dot" />}
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {p.displayName}
                          </span>
                          <span className="stat-badge" style={{ fontSize: 9.5 }}>
                            {p.platform === 'ios' ? '🍎 iOS' : p.platform === 'android' ? '🤖 And' : '💻 Web'}
                          </span>
                        </div>
                        <div className="stat-row">
                          <span className="stat-badge">Stg {p.highestStage}</span>
                          <span className="stat-badge">💀 {p.totalKills}</span>
                          <span className="stat-badge" style={{ color: '#fde047' }}>
                            {p.gold}G
                          </span>
                          <span className="stat-badge">⭐ {p.totalStars}</span>
                        </div>
                      </div>
                      <div style={{ fontSize: 10.5, color: '#bae6fd', textAlign: 'end', whiteSpace: 'nowrap' }}>
                        {formatAgo(p.lastActiveAt || p.updatedAt)}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : data && activeTab === 'matches' ? (
            <div className="item-grid">
              {data.runs.length === 0 ? (
                <div style={{ padding: 20, textAlign: 'center', fontSize: 12, color: '#bae6fd' }}>
                  {isAr ? 'لم تُسجّل معارك بعد.' : 'No recorded matches yet.'}
                </div>
              ) : (
                data.runs.map((r) => (
                  <div key={r.id || r.createdAt} className="tactical-card">
                    <div className="card-meta">
                      <div className="card-title">
                        <span>
                          {r.mode === 'endless' ? `Endless W${r.stageNumber}` : `Stage ${r.stageNumber}`}
                        </span>
                        <span
                          className="stat-badge"
                          style={{ color: r.victory ? '#34d399' : '#fca5a5' }}
                        >
                          {r.victory ? 'WIN' : 'FAIL'}
                        </span>
                      </div>
                      <div className="card-sub">
                        {r.heroId} • {r.weaponId} • 💀 {r.kills} • +{r.goldEarned}G
                      </div>
                    </div>
                    <div style={{ fontSize: 10.5, color: '#bae6fd', whiteSpace: 'nowrap' }}>
                      {formatAgo(r.createdAt)}
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : data && activeTab === 'crashes' ? (
            <div className="item-grid">
              {groupedCrashes.length === 0 ? (
                <div style={{ padding: 22, textAlign: 'center', fontSize: 12.5, color: '#a7f3d0' }}>
                  <CheckCircle2 size={24} style={{ marginBottom: 6 }} />
                  <div>
                    {isAr ? 'ممتاز! لم يتم تسجيل أي كراش حتى الآن.' : 'Zero crashes recorded!'}
                  </div>
                </div>
              ) : (
                groupedCrashes.map(({ latest: c, count }) => {
                  const id = c.id || c.createdAt;
                  const open = expandedCrashId === id;
                  return (
                    <div
                      key={id}
                      className="tactical-card"
                      style={{
                        flexDirection: 'column',
                        alignItems: 'stretch',
                        borderColor: 'rgba(248, 113, 113, 0.55)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 900,
                              color: '#fecaca',
                              wordBreak: 'break-word',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              flexWrap: 'wrap',
                            }}
                          >
                            {count > 1 && (
                              <span className="stat-badge" style={{ background: 'rgba(239,68,68,0.35)', color: '#fff' }}>
                                ×{count}
                              </span>
                            )}
                            <span>{c.message}</span>
                          </div>
                          <div className="stat-row">
                            <span className="stat-badge">{c.context}</span>
                            <span className="stat-badge">{c.platform}</span>
                            <span className="stat-badge">
                              {c.source === 'guest' ? 'Guest' : c.displayName}
                            </span>
                            {c.stage > 0 && <span className="stat-badge">Stg {c.stage}</span>}
                            <span className="stat-badge">{formatAgo(c.createdAt)}</span>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="icon-btn"
                            title="Copy Diagnostics JSON"
                            onClick={() => handleCopyDiag(id, c)}
                            style={{ width: 30, height: 30 }}
                          >
                            <Copy size={12} color={copiedId === id ? '#34d399' : '#bae6fd'} />
                          </button>
                          {c.source === 'firestore' && c.id && (
                            <button
                              type="button"
                              className="icon-btn"
                              title="Resolve & Delete"
                              onClick={() => handleDeleteCrash(c)}
                              style={{ width: 30, height: 30 }}
                            >
                              <Trash2 size={13} color="#fca5a5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {(c.stack || c.breadcrumbs) && (
                        <div style={{ marginTop: 6 }}>
                          <button
                            type="button"
                            className="mini-btn"
                            style={{ fontSize: 10, padding: '3px 8px' }}
                            onClick={() => setExpandedCrashId(open ? null : id)}
                          >
                            {open ? (isAr ? 'إخفاء التفاصيل' : 'Hide Details') : isAr ? 'عرض الـ Stack والخطوات' : 'Show Stack & Crumbs'}
                          </button>
                          {open && (
                            <>
                              {c.breadcrumbs && (
                                <pre className="admin-stack" style={{ color: '#bae6fd', marginTop: 5 }}>
                                  {`Breadcrumbs:
${c.breadcrumbs}`}
                                </pre>
                              )}
                              {c.stack && <pre className="admin-stack">{c.stack}</pre>}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          ) : data && activeTab === 'bugs' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {(['all', 'open', 'in_progress', 'resolved'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`chip ${bugFilter === st ? 'active' : ''}`}
                    style={{ fontSize: 10.5, padding: '4px 8px' }}
                    onClick={() => setBugFilter(st)}
                  >
                    {st === 'all' ? (isAr ? 'الكل' : 'All') : st === 'in_progress' ? 'In Progress' : st}
                  </button>
                ))}
              </div>
              <div className="item-grid">
                {(data.bugs || []).filter((b) => bugFilter === 'all' || b.status === bugFilter).length === 0 ? (
                  <div style={{ padding: 20, textAlign: 'center', fontSize: 12.5, color: '#bae6fd' }}>
                    {isAr ? 'لا توجد بلاغات في هذا القسم.' : 'No bug reports in this filter.'}
                  </div>
                ) : (
                  (data.bugs || [])
                    .filter((b) => bugFilter === 'all' || b.status === bugFilter)
                    .map((b) => {
                      const id = b.id || b.createdAt;
                      const sevColor = b.severity === 'high' ? '#f87171' : b.severity === 'medium' ? '#fbbf24' : '#38bdf8';
                      return (
                        <div
                          key={id}
                          className="tactical-card"
                          style={{
                            flexDirection: 'column',
                            alignItems: 'stretch',
                            borderColor: b.status === 'resolved' ? 'rgba(52,211,153,0.45)' : `${sevColor}88`,
                            opacity: b.status === 'resolved' ? 0.72 : 1,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div className="stat-row" style={{ marginTop: 0, marginBottom: 4 }}>
                                <span className="stat-badge" style={{ color: sevColor }}>{b.severity.toUpperCase()}</span>
                                <span className="stat-badge">{b.category}</span>
                                <span className="stat-badge">{b.status}</span>
                                <span className="stat-badge">{formatAgo(b.createdAt)}</span>
                              </div>
                              <div style={{ fontSize: 12.5, fontWeight: 700, color: '#fff', wordBreak: 'break-word' }}>
                                {b.description}
                              </div>
                              <div className="stat-row">
                                <span className="stat-badge">{b.source === 'guest' ? 'Guest' : b.displayName}</span>
                                <span className="stat-badge">{b.platform}</span>
                                {b.viewport && <span className="stat-badge">{b.viewport}</span>}
                                <span className="stat-badge">Stg {b.stage} • {b.heroId}</span>
                              </div>
                            </div>
                            {b.source === 'firestore' && b.id && (
                              <button
                                type="button"
                                className="icon-btn"
                                title="Delete Bug"
                                onClick={() => handleDeleteBug(b)}
                                style={{ width: 30, height: 30, flexShrink: 0 }}
                              >
                                <Trash2 size={13} color="#fca5a5" />
                              </button>
                            )}
                          </div>
                          {b.breadcrumbs && (
                            <pre className="admin-stack" style={{ color: '#bae6fd', marginTop: 6, maxHeight: 80 }}>
                              {b.breadcrumbs}
                            </pre>
                          )}
                          {b.source === 'firestore' && b.id && (
                            <div style={{ display: 'flex', gap: 6, marginTop: 7 }}>
                              {(['open', 'in_progress', 'resolved'] as BugStatus[]).map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  className={`mini-btn ${b.status === st ? 'green' : ''}`}
                                  style={{ fontSize: 10, padding: '3px 8px' }}
                                  disabled={b.status === st}
                                  onClick={() => handleBugStatus(b, st)}
                                >
                                  {st === 'in_progress' ? 'In Progress' : st}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
