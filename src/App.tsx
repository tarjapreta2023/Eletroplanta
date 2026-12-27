import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  Box,
  Calculator,
  Cloud,
  CloudOff,
  FileSpreadsheet,
  FileText,
  GitFork,
  LayoutDashboard,
  LogOut,
  Menu,
  Server,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { BudgetMaterialsTab } from './components/BudgetMaterialsTab';
import { CircuitsTab } from './components/CircuitsTab';
import { Electrical3DViewer } from './components/Electrical3DViewer';
import { LoadSimulatorTab } from './components/LoadSimulatorTab';
import { OverviewTab } from './components/OverviewTab';
import { PanelBuilderTab } from './components/PanelBuilderTab';
import { ReportPdfTab } from './components/ReportPdfTab';
import { SingleLineDiagram } from './components/SingleLineDiagram';
import { autoBalancePhases, calculateProject } from './engine/nbr5410';
import { createBlankProject, SEED_PROJECTS } from './engine/seedProjects';
import {
  AppTab,
  BudgetLineOverride,
  Circuit,
  ElectricalProject,
  Room,
  SupplyType,
} from './engine/types';
import { auth, signInWithGoogle, signOutUser } from './lib/firebase';
import {
  createCloudProject,
  deleteCloudProject,
  listUserProjects,
  updateCloudProject,
} from './lib/projectService';

const LOCAL_STORAGE_KEY = 'eletroplanta_projects_v1';

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Visão Geral', icon: LayoutDashboard },
  { id: 'circuits', label: 'Circuitos e Cargas', icon: Calculator },
  { id: 'diagram', label: 'Diagrama Unifilar', icon: GitFork },
  { id: 'panel', label: 'Quadro de Força', icon: Server },
  { id: 'view3d', label: 'Modelo 3D', icon: Box },
  { id: 'simulator', label: 'Simulador de Carga', icon: Zap },
  { id: 'budget', label: 'Materiais e Orçamento', icon: Wallet },
  { id: 'report', label: 'Relatório PDF', icon: FileText },
];

function loadLocalProjects(): ElectricalProject[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ElectricalProject[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return SEED_PROJECTS;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [projects, setProjects] = useState<ElectricalProject[]>(loadLocalProjects);
  const [activeId, setActiveId] = useState<string>(() => loadLocalProjects()[0]?.id ?? SEED_PROJECTS[0].id);
  const [activeTab, setActiveTab] = useState<AppTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [syncState, setSyncState] = useState<'local' | 'saving' | 'synced' | 'error'>('local');
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  // Real-time load simulator state (ratio 0..1 per circuit)
  const [activeLoads, setActiveLoads] = useState<Record<string, number>>({});

  const saveTimerRef = useRef<number | null>(null);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeId) ?? projects[0] ?? SEED_PROJECTS[0],
    [projects, activeId]
  );

  // Initialize simulator loads whenever active project switches
  useEffect(() => {
    setActiveLoads((prev) => {
      const next: Record<string, number> = {};
      for (const c of activeProject.circuits) {
        if (prev[c.id] !== undefined) {
          next[c.id] = prev[c.id];
        } else {
          next[c.id] =
            c.type === 'ILUMINACAO'
              ? 0.8
              : c.type === 'TUG'
                ? 0.5
                : c.type === 'COZINHA'
                  ? 0.65
                  : c.type === 'AR_CONDICIONADO'
                    ? 0.75
                    : 0.45;
        }
      }
      return next;
    });
  }, [activeProject.id, activeProject.circuits]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser) {
        setSyncState('saving');
        try {
          const cloudProjects = await listUserProjects(currentUser.uid);
          if (cloudProjects.length > 0) {
            setProjects(cloudProjects);
            setActiveId(cloudProjects[0].id);
            setSyncState('synced');
            setSyncMessage(`${cloudProjects.length} projeto(s) carregado(s) da nuvem.`);
          } else {
            // Leave local demos visible and offer cloud import
            setSyncState('synced');
            setSyncMessage('Nuvem conectada. Salve ou crie projetos para sincronizar.');
          }
        } catch (err) {
          console.error(err);
          setSyncState('error');
          setSyncMessage('Erro ao sincronizar com o Firestore.');
        }
      } else {
        setSyncState('local');
        setSyncMessage(null);
      }
    });
    return () => unsub();
  }, []);

  // Persist local cache whenever projects change (guest mode or offline backup)
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(projects));
    } catch {
      // ignore quota errors
    }
  }, [projects]);

  // Debounced Firestore save when signed in
  const scheduleCloudSave = useCallback(
    (project: ElectricalProject) => {
      if (!user) return;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      setSyncState('saving');
      saveTimerRef.current = window.setTimeout(async () => {
        try {
          if (project.ownerId === user.uid) {
            await updateCloudProject(project);
          } else {
            const newId = await createCloudProject({ ...project, ownerId: user.uid });
            setProjects((prev) =>
              prev.map((p) => (p.id === project.id ? { ...p, id: newId, ownerId: user.uid } : p))
            );
            setActiveId((curr) => (curr === project.id ? newId : curr));
          }
          setSyncState('synced');
        } catch (err) {
          console.error(err);
          setSyncState('error');
        }
      }, 1200);
    },
    [user]
  );

  const mutateActiveProject = useCallback(
    (updater: (proj: ElectricalProject) => ElectricalProject) => {
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== activeProject.id) return p;
          const next = { ...updater(p), updatedAt: new Date().toISOString() };
          scheduleCloudSave(next);
          return next;
        })
      );
    },
    [activeProject.id, scheduleCloudSave]
  );

  const handleCreateProject = async (name: string, supplyType: SupplyType) => {
    const newProj = createBlankProject(user?.uid ?? 'local-demo', name, supplyType);
    setProjects((prev) => [newProj, ...prev]);
    setActiveId(newProj.id);
    if (user) {
      setSyncState('saving');
      try {
        await createCloudProject(newProj);
        setSyncState('synced');
      } catch (err) {
        console.error(err);
        setSyncState('error');
      }
    }
  };

  const handleDeleteProject = async (id: string) => {
    const target = projects.find((p) => p.id === id);
    const remaining = projects.filter((p) => p.id !== id);
    if (remaining.length === 0) return;
    setProjects(remaining);
    if (activeId === id) setActiveId(remaining[0].id);
    if (user && target && target.ownerId === user.uid) {
      try {
        await deleteCloudProject(id);
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handleImportJson = async (proj: ElectricalProject) => {
    const enriched = { ...proj, ownerId: user?.uid ?? 'local-demo' };
    setProjects((prev) => [enriched, ...prev]);
    setActiveId(enriched.id);
    if (user) {
      setSyncState('saving');
      try {
        await createCloudProject(enriched);
        setSyncState('synced');
      } catch (err) {
        console.error(err);
        setSyncState('error');
      }
    }
  };

  const handleSyncToCloudNow = async () => {
    if (!user) return;
    setSyncState('saving');
    try {
      for (const proj of projects) {
        if (proj.ownerId === user.uid) {
          await updateCloudProject(proj);
        } else {
          await createCloudProject({ ...proj, ownerId: user.uid });
        }
      }
      const reloaded = await listUserProjects(user.uid);
      if (reloaded.length > 0) {
        setProjects(reloaded);
        setActiveId(reloaded[0].id);
      }
      setSyncState('synced');
      setSyncMessage('Todos os projetos sincronizados na nuvem.');
    } catch (err) {
      console.error(err);
      setSyncState('error');
      setSyncMessage('Falha ao salvar na nuvem.');
    }
  };

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Auth error:', err);
      setSyncMessage('Login cancelado ou bloqueado pelo navegador.');
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setProjects(loadLocalProjects());
    setSyncState('local');
  };

  const summary = useMemo(() => calculateProject(activeProject), [activeProject]);

  const handleAutoBalance = () => {
    mutateActiveProject((p) => ({ ...p, circuits: autoBalancePhases(p) }));
  };

  const handleUpdateCircuits = (circuits: Circuit[]) => {
    mutateActiveProject((p) => ({ ...p, circuits }));
  };

  const handleUpdateRooms = (rooms: Room[]) => {
    mutateActiveProject((p) => ({ ...p, rooms }));
  };

  const handleUpdateBudget = (patch: Partial<ElectricalProject['budget']>) => {
    mutateActiveProject((p) => ({ ...p, budget: { ...p.budget, ...patch } }));
  };

  const handleUpdateOverride = (itemId: string, override: BudgetLineOverride) => {
    mutateActiveProject((p) => ({
      ...p,
      budget: {
        ...p.budget,
        overrides: {
          ...p.budget.overrides,
          [itemId]: override,
        },
      },
    }));
  };

  return (
    <div className="min-h-screen flex bg-canvas text-ink">
      {/* Desktop Sidebar Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 bg-slate-950 text-slate-100 shrink-0 no-print">
        <div className="h-16 px-5 flex items-center border-b border-slate-800/80">
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            EletroPlanta
          </span>
        </div>

        {/* Active project selector */}
        <div className="px-4 py-4 border-b border-slate-800/80">
          <label className="block text-[11px] text-slate-400 mb-1.5">Projeto ativo</label>
          <select
            value={activeProject.id}
            onChange={(e) => setActiveId(e.target.value)}
            className="w-full px-2.5 py-2 text-xs font-medium bg-slate-900 text-slate-100 border border-slate-700 rounded-lg focus:outline-none focus:border-blue-500"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-blueprint text-white'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Cloud / Auth Footer */}
        <div className="p-4 border-t border-slate-800/80 space-y-2.5 text-xs">
          {authReady && user ? (
            <>
              <div className="min-w-0">
                <p className="font-medium text-white truncate">{user.displayName || user.email}</p>
                <p className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                  <Cloud className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  {syncState === 'saving'
                    ? 'Salvando na nuvem...'
                    : syncState === 'error'
                      ? 'Erro ao sincronizar'
                      : 'Nuvem conectada'}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleSyncToCloudNow}
                  className="flex-1 px-2.5 py-1.5 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  Sincronizar
                </button>
                <button
                  onClick={handleSignOut}
                  className="p-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-md"
                  title="Sair"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                <CloudOff className="w-3.5 h-3.5 shrink-0" />
                Modo local (navegador)
              </p>
              <button
                onClick={handleSignIn}
                className="w-full px-3 py-2 text-xs font-medium bg-white text-slate-950 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                Conectar Nuvem Google
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-slate-950 text-slate-100 flex flex-col p-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <span className="font-display text-lg font-bold text-white">EletroPlanta</span>
              <button onClick={() => setMobileMenuOpen(false)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="mt-4 space-y-1 flex-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      activeTab === item.id ? 'bg-blueprint text-white' : 'text-slate-300 hover:bg-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            {user ? (
              <button onClick={handleSignOut} className="mt-4 px-3 py-2 text-xs bg-slate-800 rounded-lg text-white">
                Sair ({user.displayName || 'Conta'})
              </button>
            ) : (
              <button onClick={handleSignIn} className="mt-4 px-3 py-2 text-xs font-medium bg-white text-slate-950 rounded-lg">
                Conectar Nuvem Google
              </button>
            )}
          </div>
          <div className="flex-1 bg-slate-900/50" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean 3-Zone Top Bar */}
        <header className="h-16 bg-surface border-b border-line px-4 lg:px-8 flex items-center justify-between gap-4 no-print sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-ink-secondary hover:text-ink"
              aria-label="Abrir menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-ink-muted truncate hidden sm:inline">{activeProject.name}</span>
              <span className="text-ink-muted hidden sm:inline">/</span>
              <span className="font-semibold text-ink whitespace-nowrap shrink-0">
                {NAV_ITEMS.find((i) => i.id === activeTab)?.label}
              </span>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-4 text-xs text-ink-muted font-mono tabular-nums whitespace-nowrap shrink-0">
            <span>{summary.circuits.length} circ.</span>
            <span>·</span>
            <span>{summary.mainPoles}P {summary.mainBreakerA}A</span>
            <span>·</span>
            <span className={summary.criticalAlerts > 0 ? 'text-status-err font-semibold' : 'text-status-ok'}>
              {summary.criticalAlerts > 0 ? `${summary.criticalAlerts} crítico(s)` : 'NBR 5410 OK'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeTab !== 'report' ? (
              <button
                onClick={() => setActiveTab('report')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-ink rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Exportar PDF
              </button>
            ) : (
              <button
                onClick={() => setActiveTab('view3d')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blueprint rounded-lg hover:bg-blueprint-dark transition-colors whitespace-nowrap shrink-0"
              >
                <Box className="w-3.5 h-3.5" />
                Ver 3D
              </button>
            )}
          </div>
        </header>

        {syncMessage && (
          <div className="px-4 lg:px-8 py-2 bg-blue-50 border-b border-blue-200 text-xs text-blue-900 flex items-center justify-between no-print">
            <span>{syncMessage}</span>
            <button onClick={() => setSyncMessage(null)} className="text-blue-700 hover:underline">
              Fechar
            </button>
          </div>
        )}

        {/* Active Workspace Viewport */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewTab
              projects={projects}
              activeProject={activeProject}
              summary={summary}
              onSelectProject={setActiveId}
              onCreateProject={handleCreateProject}
              onDeleteProject={handleDeleteProject}
              onUpdateProjectMeta={(patch) => mutateActiveProject((p) => ({ ...p, ...patch }))}
              onNavigateTab={setActiveTab}
              onAutoBalance={handleAutoBalance}
            />
          )}

          {activeTab === 'circuits' && (
            <CircuitsTab
              project={activeProject}
              summary={summary}
              onUpdateCircuits={handleUpdateCircuits}
              onUpdateRooms={handleUpdateRooms}
              onAutoBalance={handleAutoBalance}
            />
          )}

          {activeTab === 'diagram' && (
            <SingleLineDiagram project={activeProject} summary={summary} />
          )}

          {activeTab === 'panel' && (
            <PanelBuilderTab project={activeProject} summary={summary} />
          )}

          {activeTab === 'view3d' && (
            <Electrical3DViewer
              project={activeProject}
              summary={summary}
              activeLoads={activeLoads}
            />
          )}

          {activeTab === 'simulator' && (
            <LoadSimulatorTab
              project={activeProject}
              summary={summary}
              activeLoads={activeLoads}
              onChangeLoad={(circuitId, ratio) =>
                setActiveLoads((prev) => ({ ...prev, [circuitId]: ratio }))
              }
              onApplyScenario={(loads) => setActiveLoads(loads)}
              onUpdateTariff={(energyTariffBRL) => handleUpdateBudget({ energyTariffBRL })}
            />
          )}

          {activeTab === 'budget' && (
            <BudgetMaterialsTab
              project={activeProject}
              summary={summary}
              onUpdateBudget={handleUpdateBudget}
              onUpdateOverride={handleUpdateOverride}
            />
          )}

          {activeTab === 'report' && (
            <ReportPdfTab
              project={activeProject}
              summary={summary}
              onImportProjectJson={handleImportJson}
            />
          )}
        </main>
      </div>
    </div>
  );
}
