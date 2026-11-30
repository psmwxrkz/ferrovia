import React, { useState, useEffect, useRef } from 'react';
import {
  Video,
  Train,
  Truck,
  ArrowUpRight,
  Plus,
  Edit2,
  Trash2,
  X,
  Lock,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';
import { EmblemaCamerasFA } from './EmblemasModulosFA';
import { saveCamerasConfigToDb, subscribeToCamerasConfig } from '../utils/firebaseDatabase';

export interface CameraLink {
  id: string;
  name: string;
  category: 'ferroviaria';
  url: string;
}

export interface ScaleGroup {
  id: string;
  name: string;
  category: 'rodoviaria';
  links: {
    label: string; // 'Lado Terra' | 'Lado Mar'
    url: string;
  }[];
}

const STORAGE_KEY_RAILWAY = 'baltech_cameras_railway_v2';
const STORAGE_KEY_ROAD = 'baltech_cameras_road_v2';

const DEFAULT_RAILWAY_CAMERAS: CameraLink[] = [
  {
    id: 'ferro-01',
    name: 'Balança 01',
    category: 'ferroviaria',
    url: 'http://172.28.43.108/',
  },
  {
    id: 'ferro-02',
    name: 'Balança 02',
    category: 'ferroviaria',
    url: 'http://172.28.43.220/',
  },
  {
    id: 'ferro-90',
    name: 'Balança 90',
    category: 'ferroviaria',
    url: 'http://172.28.43.209/',
  },
  {
    id: 'ferro-100',
    name: 'Balança 100',
    category: 'ferroviaria',
    url: 'http://172.28.43.146/',
  },
  {
    id: 'ferro-05',
    name: 'Balança 05',
    category: 'ferroviaria',
    url: 'http://172.28.43.227/',
  },
  {
    id: 'ferro-dinamica',
    name: 'Balança Dinâmica',
    category: 'ferroviaria',
    url: 'http://172.28.43.179/',
  },
];

const DEFAULT_ROAD_SCALE_GROUPS: ScaleGroup[] = [
  {
    id: 'rodo-07',
    name: 'Balança 07',
    category: 'rodoviaria',
    links: [
      {
        label: 'Lado Terra',
        url: 'http://172.28.43.232/',
      },
      {
        label: 'Lado Mar',
        url: 'http://172.28.43.233/',
      },
    ],
  },
  {
    id: 'rodo-30c',
    name: 'Balança 30C',
    category: 'rodoviaria',
    links: [
      {
        label: 'Lado Mar',
        url: 'http://172.28.43.35/',
      },
      {
        label: 'Lado Terra',
        url: 'http://172.28.43.176/',
      },
    ],
  },
  {
    id: 'rodo-40d',
    name: 'Balança 40D',
    category: 'rodoviaria',
    links: [
      {
        label: 'Lado Terra',
        url: 'http://172.28.43.124/',
      },
      {
        label: 'Lado Mar',
        url: 'http://172.28.43.101/',
      },
    ],
  },
];

const extractIpOrHost = (url: string): string => {
  try {
    const clean = (url || '').trim();
    if (!clean) return '';
    const withoutProto = clean.replace(/^https?:\/\//i, '');
    const host = withoutProto.split('/')[0].split(':')[0];
    return host || clean;
  } catch {
    return url;
  }
};

const formatLinkUrl = (url: string): string => {
  const clean = (url || '').trim();
  if (!clean) return '#';
  if (/^https?:\/\//i.test(clean)) return clean;
  return `http://${clean}`;
};

export const CamerasBalancasView: React.FC = () => {
  const [railwayCameras, setRailwayCameras] = useState<CameraLink[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_RAILWAY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return DEFAULT_RAILWAY_CAMERAS;
  });

  const [roadScaleGroups, setRoadScaleGroups] = useState<ScaleGroup[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_ROAD);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return DEFAULT_ROAD_SCALE_GROUPS;
  });

  const [filterCategory, setFilterCategory] = useState<'TODAS' | 'FERROVIARIA' | 'RODOVIARIA'>('TODAS');

  // Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<
    | { type: 'ferroviaria'; data: CameraLink }
    | { type: 'rodoviaria'; data: ScaleGroup }
    | null
  >(null);

  const [deletingItem, setDeletingItem] = useState<
    | { type: 'ferroviaria'; data: CameraLink }
    | { type: 'rodoviaria'; data: ScaleGroup }
    | null
  >(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');

  // Password authorization for Edit
  const [authEditItem, setAuthEditItem] = useState<
    | { type: 'ferroviaria'; data: CameraLink }
    | { type: 'rodoviaria'; data: ScaleGroup }
    | null
  >(null);
  const [editPassword, setEditPassword] = useState('');
  const [editPasswordError, setEditPasswordError] = useState('');

  // Form states for Add/Edit
  const [formType, setFormType] = useState<'ferroviaria' | 'rodoviaria'>('ferroviaria');
  const [formName, setFormName] = useState('');
  const [formRailwayUrl, setFormRailwayUrl] = useState('');
  const [formRoadTerraUrl, setFormRoadTerraUrl] = useState('');
  const [formRoadMarUrl, setFormRoadMarUrl] = useState('');
  const [formError, setFormError] = useState('');

  const hasHydratedCamerasRef = useRef(false);
  const isApplyingRemoteCamerasRef = useRef(false);

  // Sincronização em tempo real das câmeras via Firebase Realtime Database
  useEffect(() => {
    const unsub = subscribeToCamerasConfig((remote) => {
      isApplyingRemoteCamerasRef.current = true;
      if (remote.ferroviarias && remote.ferroviarias.length > 0) {
        setRailwayCameras(remote.ferroviarias as CameraLink[]);
      }
      if (remote.rodoviarias && remote.rodoviarias.length > 0) {
        setRoadScaleGroups(remote.rodoviarias as ScaleGroup[]);
      }
      hasHydratedCamerasRef.current = true;
      setTimeout(() => {
        isApplyingRemoteCamerasRef.current = false;
      }, 0);
    });
    const fallbackTimer = setTimeout(() => {
      hasHydratedCamerasRef.current = true;
    }, 1200);
    return () => {
      clearTimeout(fallbackTimer);
      unsub();
    };
  }, []);

  // Save to localStorage & Firebase Realtime Database whenever state changes
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_RAILWAY, JSON.stringify(railwayCameras));
    } catch {
      // ignore
    }
    if (hasHydratedCamerasRef.current && !isApplyingRemoteCamerasRef.current) {
      void saveCamerasConfigToDb(railwayCameras, roadScaleGroups).catch((err) =>
        console.warn('Falha ao salvar câmeras no Realtime Database:', err)
      );
    }
  }, [railwayCameras, roadScaleGroups]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_ROAD, JSON.stringify(roadScaleGroups));
    } catch {
      // ignore
    }
  }, [roadScaleGroups]);

  const handleOpenAdd = () => {
    setFormType(filterCategory === 'RODOVIARIA' ? 'rodoviaria' : 'ferroviaria');
    setFormName('');
    setFormRailwayUrl('http://172.28.43.');
    setFormRoadTerraUrl('http://172.28.43.');
    setFormRoadMarUrl('http://172.28.43.');
    setFormError('');
    setIsAddModalOpen(true);
  };

  const handleOpenEditRailway = (cam: CameraLink) => {
    setEditingItem({ type: 'ferroviaria', data: cam });
    setFormType('ferroviaria');
    setFormName(cam.name);
    setFormRailwayUrl(cam.url);
    setFormError('');
  };

  const handleOpenEditRoad = (grp: ScaleGroup) => {
    setEditingItem({ type: 'rodoviaria', data: grp });
    setFormType('rodoviaria');
    setFormName(grp.name);
    const terra = grp.links.find((l) => l.label.toLowerCase().includes('terra'))?.url || grp.links[0]?.url || '';
    const mar = grp.links.find((l) => l.label.toLowerCase().includes('mar'))?.url || grp.links[1]?.url || '';
    setFormRoadTerraUrl(terra);
    setFormRoadMarUrl(mar);
    setFormError('');
  };

  const handleRequestEditRailway = (cam: CameraLink) => {
    setAuthEditItem({ type: 'ferroviaria', data: cam });
    setEditPassword('');
    setEditPasswordError('');
  };

  const handleRequestEditRoad = (grp: ScaleGroup) => {
    setAuthEditItem({ type: 'rodoviaria', data: grp });
    setEditPassword('');
    setEditPasswordError('');
  };

  const handleConfirmEditPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (editPassword.trim() !== '0000') {
      setEditPasswordError('Senha incorreta! Digite 0000 para autorizar a edição.');
      return;
    }

    if (authEditItem) {
      if (authEditItem.type === 'ferroviaria') {
        handleOpenEditRailway(authEditItem.data);
      } else {
        handleOpenEditRoad(authEditItem.data);
      }
    }
    setAuthEditItem(null);
    setEditPassword('');
    setEditPasswordError('');
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      setFormError('Por favor, informe o nome da balança.');
      return;
    }

    if (formType === 'ferroviaria') {
      if (!formRailwayUrl.trim()) {
        setFormError('Por favor, informe o link da câmera.');
        return;
      }

      if (editingItem && editingItem.type === 'ferroviaria') {
        // Edit existing
        setRailwayCameras((prev) =>
          prev.map((c) =>
            c.id === editingItem.data.id
              ? { ...c, name: formName.trim(), url: formatLinkUrl(formRailwayUrl) }
              : c
          )
        );
        setEditingItem(null);
      } else {
        // Add new
        const newCam: CameraLink = {
          id: `ferro-${Date.now()}`,
          name: formName.trim(),
          category: 'ferroviaria',
          url: formatLinkUrl(formRailwayUrl),
        };
        setRailwayCameras((prev) => [...prev, newCam]);
        setIsAddModalOpen(false);
      }
    } else {
      // Rodoviária: dois lados obrigatórios (Lado Terra e Lado Mar)
      if (!formRoadTerraUrl.trim() || !formRoadMarUrl.trim()) {
        setFormError('Balanças rodoviárias requerem links para o Lado Terra e Lado Mar.');
        return;
      }

      if (editingItem && editingItem.type === 'rodoviaria') {
        // Edit existing
        setRoadScaleGroups((prev) =>
          prev.map((g) =>
            g.id === editingItem.data.id
              ? {
                  ...g,
                  name: formName.trim(),
                  links: [
                    { label: 'Lado Terra', url: formatLinkUrl(formRoadTerraUrl) },
                    { label: 'Lado Mar', url: formatLinkUrl(formRoadMarUrl) },
                  ],
                }
              : g
          )
        );
        setEditingItem(null);
      } else {
        // Add new
        const newGroup: ScaleGroup = {
          id: `rodo-${Date.now()}`,
          name: formName.trim(),
          category: 'rodoviaria',
          links: [
            { label: 'Lado Terra', url: formatLinkUrl(formRoadTerraUrl) },
            { label: 'Lado Mar', url: formatLinkUrl(formRoadMarUrl) },
          ],
        };
        setRoadScaleGroups((prev) => [...prev, newGroup]);
        setIsAddModalOpen(false);
      }
    }
  };

  const handleOpenDeleteRailway = (cam: CameraLink) => {
    setDeletingItem({ type: 'ferroviaria', data: cam });
    setDeletePassword('');
    setDeleteError('');
  };

  const handleOpenDeleteRoad = (grp: ScaleGroup) => {
    setDeletingItem({ type: 'rodoviaria', data: grp });
    setDeletePassword('');
    setDeleteError('');
  };

  const handleConfirmDelete = (e: React.FormEvent) => {
    e.preventDefault();
    if (deletePassword.trim() !== '0000') {
      setDeleteError('Senha incorreta! Digite 0000 para confirmar a exclusão.');
      return;
    }

    if (deletingItem?.type === 'ferroviaria') {
      setRailwayCameras((prev) => prev.filter((c) => c.id !== deletingItem.data.id));
    } else if (deletingItem?.type === 'rodoviaria') {
      setRoadScaleGroups((prev) => prev.filter((g) => g.id !== deletingItem.data.id));
    }

    setDeletingItem(null);
    setDeletePassword('');
    setDeleteError('');
  };

  const handleResetDefaults = () => {
    if (window.confirm('Deseja restaurar todas as câmeras para a configuração padrão original?')) {
      setRailwayCameras(DEFAULT_RAILWAY_CAMERAS);
      setRoadScaleGroups(DEFAULT_ROAD_SCALE_GROUPS);
      localStorage.removeItem(STORAGE_KEY_RAILWAY);
      localStorage.removeItem(STORAGE_KEY_ROAD);
    }
  };

  const filteredRailway = railwayCameras.filter(() => {
    if (filterCategory === 'RODOVIARIA') return false;
    return true;
  });

  const filteredRoadGroups = roadScaleGroups.filter(() => {
    if (filterCategory === 'FERROVIARIA') return false;
    return true;
  });

  return (
    <div className="space-y-5 pb-12">
      {/* Top Header Padronizado */}
      <div className="bg-gradient-to-r from-[#06182B] via-[#092645] to-[#071F38] border border-cyan-900/40 rounded-xl p-4 text-white flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-12 h-12 bg-white rounded-xl shadow-md border border-slate-200/90 flex items-center justify-center shrink-0">
            <EmblemaCamerasFA className="w-7 h-7" idSuffix="cam-top" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-white font-mono tracking-tight uppercase">
                MONITORAMENTO OCR
              </h2>
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              Acesso das câmeras das balanças rodoviárias e ferroviárias.
            </p>
          </div>
        </div>

        {/* Quick Action in Header */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleOpenAdd}
            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-black text-xs rounded-lg flex items-center gap-1.5 transition-all cursor-pointer shadow-sm font-mono uppercase tracking-wider active:scale-95 border border-blue-400/40"
          >
            <Plus className="w-3.5 h-3.5 stroke-[3]" />
            <span>ADICIONAR CÂMERA</span>
          </button>
        </div>
      </div>

      {/* Toolbar & Category Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-2.5 shadow-2xs">
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs font-mono font-bold">
          <button
            type="button"
            onClick={() => setFilterCategory('TODAS')}
            className={`px-3 py-1.5 rounded-md transition-all cursor-pointer ${
              filterCategory === 'TODAS'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Todas ({railwayCameras.length + roadScaleGroups.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterCategory('FERROVIARIA')}
            className={`px-3 py-1.5 rounded-md transition-all cursor-pointer flex items-center gap-1.5 ${
              filterCategory === 'FERROVIARIA'
                ? 'bg-blue-700 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Train className="w-3.5 h-3.5" />
            <span>Ferroviárias ({railwayCameras.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterCategory('RODOVIARIA')}
            className={`px-3 py-1.5 rounded-md transition-all cursor-pointer flex items-center gap-1.5 ${
              filterCategory === 'RODOVIARIA'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>Rodoviárias ({roadScaleGroups.length})</span>
          </button>
        </div>
      </div>

      {/* SEÇÃO 1: BALANÇAS FERROVIÁRIAS */}
      {(filterCategory === 'TODAS' || filterCategory === 'FERROVIARIA') && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 border-b border-slate-300 pb-2">
            <div className="p-1.5 bg-blue-700 text-white rounded-lg">
              <Train className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-black text-slate-900 tracking-tight font-mono uppercase">
              Balanças Ferroviárias
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredRailway.map((cam) => (
              <div
                key={cam.id}
                className="group relative bg-white hover:bg-blue-50/40 rounded-xl border border-slate-300 hover:border-blue-600 p-4 shadow-xs hover:shadow-md transition-all flex items-center justify-between"
              >
                <a
                  href={formatLinkUrl(cam.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                  title={`Abrir ${cam.name} em nova aba`}
                >
                  <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-700 group-hover:bg-blue-700 group-hover:text-white flex items-center justify-center transition-colors shrink-0">
                    <Train className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-black text-slate-900 group-hover:text-blue-700 font-mono tracking-tight transition-colors truncate">
                      {cam.name}
                    </h3>
                    <p className="text-xs text-slate-500 font-mono truncate">
                      {extractIpOrHost(cam.url) || cam.url}
                    </p>
                  </div>
                </a>

                <div className="flex items-center gap-1 shrink-0 ml-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRequestEditRailway(cam);
                    }}
                    className="p-1.5 text-slate-400 hover:text-blue-700 hover:bg-blue-100 rounded transition-all cursor-pointer"
                    title="Editar link ou nome (Senha 0000)"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenDeleteRailway(cam);
                    }}
                    className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-100 rounded transition-all cursor-pointer"
                    title="Excluir Câmera (Senha 0000)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <a
                    href={formatLinkUrl(cam.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 text-slate-400 group-hover:text-blue-700 transition-colors"
                    title="Abrir em Nova Aba"
                  >
                    <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SEÇÃO 2: BALANÇAS RODOVIÁRIAS COM LINHA ABAIXO / BOTÕES ALTERNATIVOS */}
      {(filterCategory === 'TODAS' || filterCategory === 'RODOVIARIA') && (
        <div className="space-y-3 pt-2">
          <div className="flex items-center gap-2 border-b border-slate-300 pb-2">
            <div className="p-1.5 bg-amber-600 text-white rounded-lg">
              <Truck className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-black text-slate-900 tracking-tight font-mono uppercase">
              Balanças Rodoviárias
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredRoadGroups.map((grp) => (
              <div
                key={grp.id}
                className="bg-white rounded-xl border border-slate-300 p-4 shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                      <Truck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-black text-slate-900 font-mono tracking-tight truncate">
                        {grp.name}
                      </h3>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRequestEditRoad(grp)}
                      className="p-1.5 text-slate-400 hover:text-amber-700 hover:bg-amber-100 rounded transition-all cursor-pointer"
                      title="Editar câmera ou links (Senha 0000)"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenDeleteRoad(grp)}
                      className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-100 rounded transition-all cursor-pointer"
                      title="Excluir Câmera (Senha 0000)"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Linha abaixo com os botões alternativos das câmeras (Lado Terra e Lado Mar) */}
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100">
                  {grp.links.map((link) => (
                    <a
                      key={link.label}
                      href={formatLinkUrl(link.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-2 px-2.5 bg-slate-50 hover:bg-amber-600 text-slate-800 hover:text-white border border-slate-300 hover:border-amber-600 rounded-lg font-mono font-bold text-xs transition-all flex items-center justify-between group/btn cursor-pointer shadow-2xs"
                      title={`${grp.name} - ${link.label} (${link.url})`}
                    >
                      <div className="flex flex-col text-left min-w-0">
                        <span className="truncate">{link.label}</span>
                        <span className="text-[10px] text-slate-500 group-hover/btn:text-amber-100 font-normal truncate">
                          {extractIpOrHost(link.url) || link.url}
                        </span>
                      </div>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover/btn:text-white shrink-0 ml-1 transition-transform group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5" />
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODAL: ADICIONAR / EDITAR CÂMERA */}
      {(isAddModalOpen || editingItem) && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-2xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-300 max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-slate-900 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Video className="w-5 h-5 text-blue-400" />
                <h3 className="font-mono font-black text-sm uppercase tracking-wide">
                  {editingItem ? 'Editar Câmera' : 'Adicionar Nova Câmera'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAddModalOpen(false);
                  setEditingItem(null);
                }}
                className="text-slate-400 hover:text-white p-1 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="p-5 space-y-4 font-sans text-xs">
              {/* Type selector (only when creating new) */}
              {!editingItem && (
                <div>
                  <label className="block text-slate-700 font-bold mb-1.5 font-mono uppercase text-[11px]">
                    Tipo de Balança:
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFormType('ferroviaria')}
                      className={`py-2 px-3 rounded-lg border font-mono font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                        formType === 'ferroviaria'
                          ? 'bg-blue-50 border-blue-600 text-blue-700 shadow-xs'
                          : 'bg-slate-50 border-slate-300 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Train className="w-4 h-4" />
                      <span>Ferroviária</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormType('rodoviaria')}
                      className={`py-2 px-3 rounded-lg border font-mono font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                        formType === 'rodoviaria'
                          ? 'bg-amber-50 border-amber-600 text-amber-700 shadow-xs'
                          : 'bg-slate-50 border-slate-300 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Truck className="w-4 h-4" />
                      <span>Rodoviária (2 Lados)</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Name */}
              <div>
                <label className="block text-slate-700 font-bold mb-1 font-mono uppercase text-[11px]">
                  Nome da Balança:
                </label>
                <input
                  type="text"
                  required
                  placeholder={formType === 'ferroviaria' ? 'Ex: Balança 03' : 'Ex: Balança 50E'}
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Inputs based on type */}
              {formType === 'ferroviaria' ? (
                <div>
                  <label className="block text-slate-700 font-bold mb-1 font-mono uppercase text-[11px]">
                    Link da Câmera (URL ou IP):
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="http://172.28.43.xxx/"
                    value={formRailwayUrl}
                    onChange={(e) => setFormRailwayUrl(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-slate-700 font-bold mb-1 font-mono uppercase text-[11px] flex items-center justify-between">
                      <span>Link Câmera - Lado Terra:</span>
                      <span className="text-[10px] text-amber-700 font-normal">Padrão Rodoviário</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="http://172.28.43.xxx/"
                      value={formRoadTerraUrl}
                      onChange={(e) => setFormRoadTerraUrl(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-700 font-bold mb-1 font-mono uppercase text-[11px] flex items-center justify-between">
                      <span>Link Câmera - Lado Mar:</span>
                      <span className="text-[10px] text-amber-700 font-normal">Padrão Rodoviário</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="http://172.28.43.yyy/"
                      value={formRoadMarUrl}
                      onChange={(e) => setFormRoadMarUrl(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                </div>
              )}

              {formError && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded text-red-700 text-xs font-sans">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddModalOpen(false);
                    setEditingItem(null);
                  }}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono font-bold rounded-lg cursor-pointer transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white font-mono font-bold rounded-lg shadow-xs cursor-pointer transition-all"
                >
                  Salvar Câmera
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EXCLUIR CÂMERA (COM SENHA 0000) */}
      {deletingItem && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-2xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-red-300 max-w-sm w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-red-700 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-white" />
                <h3 className="font-mono font-black text-sm uppercase tracking-wide">
                  Excluir Câmera
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeletingItem(null)}
                className="text-red-200 hover:text-white p-1 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmDelete} className="p-5 space-y-4 font-sans text-xs">
              <p className="text-slate-700">
                Você está excluindo a câmera{' '}
                <strong className="font-mono text-slate-900 text-sm">
                  {deletingItem.data.name}
                </strong>
                .
              </p>

              <div>
                <label className="block text-slate-700 font-bold mb-1.5 font-mono uppercase text-[11px] flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                  <span>Digite a senha de confirmação (0000):</span>
                </label>
                <input
                  type="password"
                  required
                  autoFocus
                  maxLength={10}
                  placeholder="Senha"
                  value={deletePassword}
                  onChange={(e) => {
                    setDeletePassword(e.target.value);
                    setDeleteError('');
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono font-bold tracking-widest text-center focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              {deleteError && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded text-red-700 text-xs font-sans font-bold">
                  {deleteError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setDeletingItem(null)}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono font-bold rounded-lg cursor-pointer transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-mono font-bold rounded-lg shadow-xs cursor-pointer transition-all"
                >
                  Confirmar Exclusão
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: SENHA 0000 PARA EDITAR CÂMERA */}
      {authEditItem && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-2xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-300 max-w-sm w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-slate-900 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-5 h-5 text-blue-400" />
                <h3 className="font-mono font-black text-sm uppercase tracking-wide">
                  Autorização para Edição
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAuthEditItem(null)}
                className="text-slate-400 hover:text-white p-1 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmEditPassword} className="p-5 space-y-4 font-sans text-xs">
              <p className="text-slate-700">
                Para editar os dados e links de <strong className="font-mono text-slate-900 font-bold">{authEditItem.data.name}</strong>, confirme a senha de segurança:
              </p>

              <div>
                <label className="block text-slate-700 font-bold mb-1.5 font-mono uppercase text-[11px] flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5 text-blue-600" />
                  <span>Digite a senha de confirmação (0000):</span>
                </label>
                <input
                  type="password"
                  required
                  autoFocus
                  maxLength={10}
                  placeholder="Senha"
                  value={editPassword}
                  onChange={(e) => {
                    setEditPassword(e.target.value);
                    setEditPasswordError('');
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono font-bold tracking-widest text-center focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {editPasswordError && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded text-red-700 text-xs font-sans font-bold">
                  {editPasswordError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setAuthEditItem(null)}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono font-bold rounded-lg cursor-pointer transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white font-mono font-bold rounded-lg shadow-xs cursor-pointer transition-all flex items-center gap-1.5"
                >
                  <span>Liberar Edição</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
