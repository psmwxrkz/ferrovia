import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { Toast, ToastMessage } from '../components/Toast';
import {
  Role,
  TrainForecast,
  ShiftReport,
  Terminal,
  WagonItem,
  Locomotive,
  InspectionStatus,
  DocStatus,
  ListStatus,
  TrainStatus,
  TrainAcceptanceLot,
  RailwayShiftTrainItem,
} from '../types';
import {
  INITIAL_TERMINALS,
  getInitialTrains,
  getInitialShiftReports,
  buildDemoRestoreData,
  isFictitiousTrain,
  isFictitiousReport,
  isDemoRestoreTrain,
  isDemoRestoreReport,
} from '../data/initialData';
import {
  getOperationalDayKey,
  getCurrentOperationalDayKey,
  parseBrOrIsoDate,
  compareShiftReportsChronologically,
} from '../utils/operationalDay';
import { isTrainComparativoOk } from '../utils/wagonAnalysis';
import { buildAcceptanceLotsFromTrain, normalizeAcceptanceProduct } from '../utils/acceptanceLotsBuilder';
import { hasComparativeOperationalRecords } from '../utils/exportRelatoriosExcel';
import {
  subscribeToFerroviaDatabase,
  subscribeToCnpjOrigins,
  subscribeToEmailConfig,
  saveShiftReportWithTrainsToDb,
  saveAllOperationalStateToDb,
  saveTerminalProductsToDb,
  saveClientOptionsToDb,
  saveCustomLogoToDb,
  saveCnpjOriginListToDb,
  saveEmailConfigToDb,
} from '../utils/firebaseDatabase';
import { getStoredCnpjOriginList, syncCnpjOriginListFromRemote } from '../utils/cnpjDataSource';
import { loadEmailConfig, syncEmailConfigFromRemote } from '../utils/shiftReportEmail';
import { logUserAction } from '../utils/auditLogger';

interface RailwayContextType {
  role: Role;
  setRole: (role: Role) => void;
  activeTerminalId: string; // 'ALL' or specific terminal id
  setActiveTerminalId: (id: string) => void;
  terminals: Terminal[];
  trains: TrainForecast[];
  shiftReports: ShiftReport[];
  operationalCycles: string[];
  
  // Balança actions
  createShiftReport: (data: Omit<ShiftReport, 'id' | 'createdAt' | 'isFinalized'>) => void;
  saveShiftReport: (
    reportData: Omit<ShiftReport, 'id' | 'createdAt' | 'isFinalized'> & {
      id?: string;
      isDraft?: boolean;
      isFinalized?: boolean;
    },
    isDraft?: boolean
  ) => void;
  finalizeShiftReport: (reportId: string) => void;
  deleteShiftReport: (reportId: string) => void;
  giveOkDoc: (trainId: string, operatorName: string) => void;
  giveOkList: (trainId: string, operatorName: string) => void;
  updateWagonWeighing: (trainId: string, wagonId: string, grossWeightKg: number, hasDeparted: boolean, inspectionStatus: InspectionStatus, inspectionNote?: string) => void;
  updateWagonComparativoCell: (trainId: string, wagonId: string, updates: Partial<WagonItem>) => void;
  batchUpdateWagons: (trainId: string, updatedWagons: WagonItem[]) => void;
  quickSimulateDischarge: (trainId: string, count: number) => void;
  
  // FIPS actions
  updateTrainSequence: (trainId: string, locomotives: Locomotive[], wagons: WagonItem[]) => void;
  addCacoOrMadrinha: (trainId: string, positionIndex: number, type: 'CACO' | 'MADRINHA', wagonNumber: string, note?: string) => void;
  addTrainForecast: (trainData: Omit<TrainForecast, 'id' | 'createdAt' | 'docStatus' | 'listStatus' | 'trainStatus' | 'locomotives' | 'wagons'>) => void;
  updateTrainForecast: (trainId: string, updates: Partial<TrainForecast>) => void;
  deleteTrainForecast: (trainIdOrCode: string) => void;
  acceptTrainForecast: (trainCodeOrId: string, acceptanceDate: string, acceptanceTime: string) => void;
  acceptCacoForecast: (cacoData: {
    terminalUnit: 'TEG' | 'TEAG';
    trainCode: string;
    wagonsCount: number;
    commodity: string;
    railroad: string;
    client?: string;
    acceptanceDate: string;
    acceptanceTime: string;
  }) => string;
  updateTrainStatus: (trainId: string, status: TrainStatus) => void;
  updateShiftReportAcceptanceLots: (lots: TrainAcceptanceLot[]) => void;

  // Global utilities
  defaultTerminalProducts: {
    TEG: 'SOJA' | 'MILHO';
    TEAG: 'SOJA' | 'MILHO' | 'AÇÚCAR';
  };
  setDefaultTerminalProduct: (terminal: 'TEG' | 'TEAG', product: string) => void;
  clientOptions: {
    TEG: string[];
    TEAG: string[];
  };
  addClientOption: (terminal: 'TEG' | 'TEAG', clientName: string) => boolean;
  removeClientOption: (terminal: 'TEG' | 'TEAG', clientName: string) => void;
  resetClientOptions: (terminal?: 'TEG' | 'TEAG') => void;
  toast: ToastMessage | null;
  showToast: (message: string, type?: 'success' | 'info' | 'warning' | 'error' | 'draft') => void;
  hideToast: () => void;
  // Logo customization
  customLogoUrl: string | null;
  setCustomLogoUrl: (url: string | null) => void;
  uploadLogoFile: (file: File) => Promise<boolean>;
  resetCustomLogo: () => void;
  getTerminalWagonsRemaining: (terminalId: string) => number;
  resetToInitialData: () => void;
  clearFictitiousData: () => void;
}

const RailwayContext = createContext<RailwayContextType | undefined>(undefined);

const STORAGE_TRAINS_KEY = 'ferrovia_ativa_trains_v2';
const STORAGE_REPORTS_KEY = 'ferrovia_ativa_reports_v2';
const STORAGE_ROLE_KEY = 'ferrovia_ativa_role_v2';
const STORAGE_CYCLES_KEY = 'ferrovia_ativa_cycles_v2';
const STORAGE_PRODUCTS_KEY = 'ferrovia_ativa_terminal_products_v2';
const STORAGE_CLIENTS_KEY = 'ferrovia_ativa_client_options_v1';
const STORAGE_DELETED_TRAINS_KEY = 'ferrovia_ativa_deleted_trains_v1';
const STORAGE_CUSTOM_LOGO_KEY = 'ferrovia_ativa_custom_logo_v1';

export const DEFAULT_TEG_CLIENTS = ['CGL', 'CGL-T', 'LDC', 'LDC-T', 'ADM', 'BUNGE', 'OUTRO'];
export const DEFAULT_TEAG_CLIENTS = ['CGL', 'CGL-T', 'LDC', 'LDC-T', 'RAIZEN', 'SUISSE', 'ADM', 'BUNGE', 'OUTRO'];

/**
 * Reconcilia composições (Gestão Ferroviária) a partir dos Relatórios de Turno salvos no banco,
 * garantindo que qualquer trem registrado nos relatórios apareça automaticamente na Gestão Ferroviária
 * mesmo que o nó `composicoes` ainda esteja vazio ou dessincronizado.
 */
function isPhantomLotTrain(train: TrainForecast): boolean {
  return Boolean(
    train?.id &&
      train.id.startsWith('train-lot-') &&
      !hasComparativeOperationalRecords(train)
  );
}

function reconcileTrainsFromShiftReports(
  baseTrains: TrainForecast[],
  reports: ShiftReport[]
): { mergedTrains: TrainForecast[]; addedCount: number; removedGhostCount: number } {
  // Remove automaticamente trens-fantasma gerados anteriormente pelo bug de reconciliação via acceptanceLots
  let removedGhostCount = 0;
  const merged: TrainForecast[] = [];
  (baseTrains || []).forEach((t) => {
    if (isPhantomLotTrain(t)) {
      removedGhostCount += 1;
      return;
    }
    merged.push(t);
  });
  let addedCount = 0;

  if (!reports || reports.length === 0) {
    return { mergedTrains: merged, addedCount: 0, removedGhostCount };
  }

  // Coleta TODOS os prefixos marcados como excluídos em qualquer relatório (inclusive demo-rep-d*)
  const deletedCodes = new Set<string>();
  reports.forEach((report) => {
    (report.deletedTrainCodes || []).forEach((code) => {
      const clean = String(code || '').trim().toUpperCase();
      if (clean) deletedCodes.add(clean);
    });
  });

  // Reconcilia APENAS relatórios em aberto/rascunho e APENAS previsões (S/DOC / ANTECIPAÇÃO).
  // Relatórios finalizados e lotes de aceite (acceptanceLots) NUNCA devem fabricar/ressuscitar trens em EM_DESCARGA.
  const activeDraftReports = reports
    .filter((r) => {
      if (!r) return false;
      if (r.id && r.id.startsWith('demo-rep-d')) return false;
      if (r.isFinalized && !r.isDraft) return false;
      return true;
    })
    .sort((a, b) => {
      const tA = parseBrOrIsoDate(a.updatedAt || a.createdAt || a.date).getTime();
      const tB = parseBrOrIsoDate(b.updatedAt || b.createdAt || b.date).getTime();
      return tB - tA;
    });

  activeDraftReports.forEach((report) => {
    (report.railwayItems || []).forEach((item, idx) => {
      // Trens em ACEITE / EM_DESCARGA são criados exclusivamente via Registrar Encoste;
      // nunca recriar um trem ACEITE ausente a partir do relatório de turno.
      if (item.docStatus === 'ACEITE') return;

      const trainCode = String(item.trainCode || '').trim().toUpperCase();
      if (!trainCode || deletedCodes.has(trainCode)) return;

      const exists = merged.some((t) => {
        const tCode = String(t.trainCode || '').trim().toUpperCase();
        if (item.trainId && t.id === item.trainId) return true;
        if (item.id && (t.id === item.id || t.id === item.id.replace(/^item-(dis|ant)-/, ''))) return true;
        if (tCode === trainCode) return true;
        if (item.originalTrainCode && tCode === item.originalTrainCode.trim().toUpperCase()) return true;
        return false;
      });

      if (exists) return;

      const terminalUnit: 'TEG' | 'TEAG' = item.terminalUnit === 'TEAG' ? 'TEAG' : 'TEG';
      const isAntecipacao = item.docStatus === 'ANTECIPAÇÃO';
      const wagonsCount = Number(item.wagonsCount || 60);
      const commodity =
        item.commodity ||
        (terminalUnit === 'TEAG'
          ? report.teagTrainProduct || 'AÇÚCAR'
          : report.tegTrainProduct || 'SOJA');
      const railroad = (item.railroad || '').trim();
      const client = (item.client || '').trim();
      const origin = client ? `Pátio Origem (${client})` : 'Não informado';
      const docStatusMapped: DocStatus = isAntecipacao ? 'EM_ANALISE' : 'PENDENTE';

      const generatedId =
        item.trainId || `train-rt-${report.id.replace(/[^a-zA-Z0-9_-]/g, '')}-${idx}`;

      merged.push({
        id: generatedId,
        trainCode,
        railroad,
        eta: item.docArrivalTime || report.createdAt || report.date || '',
        terminalId: terminalUnit === 'TEAG' ? 'term-teag' : 'term-teg',
        terminalName: terminalUnit === 'TEAG' ? 'Terminal TEAG' : 'Terminal TEG',
        terminalUnit,
        commodity,
        wagonsCount,
        estimatedTonnageTn: wagonsCount * 100,
        origin,
        docStatus: docStatusMapped,
        listStatus: 'AGUARDANDO_FIPS',
        trainStatus: 'EM_VIAGEM',
        shiftReportId: report.id,
        shiftDocArrivalTime: item.docArrivalTime,
        shiftDocStatus: item.docStatus,
        antecipacaoSetAt: isAntecipacao ? item.antecipacaoSetAt : undefined,
        dockingTime: item.dockingTime || '',
        conferenceStatus: item.conferenceStatus || 'NÃO REALIZADA',
        typingStatus: item.typingStatus || 'NÃO REALIZADA',
        confrontationStatus: item.confrontationStatus || 'NÃO REALIZADA',
        comparativoStatus: 'NÃO REALIZADA',
        client,
        createdAt: report.createdAt || new Date().toISOString().replace('T', ' ').substring(0, 16),
        locomotives: [
          {
            id: `loc-rt-${report.id.replace(/[^a-zA-Z0-9_-]/g, '')}-${idx}`,
            code: 'BB40-9 #9050',
            model: 'BB40-9',
            position: 'CABECEIRA',
          },
        ],
        wagons: [],
      });
      addedCount += 1;
    });
  });

  return { mergedTrains: merged, addedCount, removedGhostCount };
}

export const RailwayProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [role, setRoleState] = useState<Role>(() => {
    return (localStorage.getItem(STORAGE_ROLE_KEY) as Role) || 'balanca';
  });

  const [activeTerminalId, setActiveTerminalId] = useState<string>('ALL');
  const [terminals] = useState<Terminal[]>(INITIAL_TERMINALS);

  const [clientOptions, setClientOptionsState] = useState<{
    TEG: string[];
    TEAG: string[];
  }>(() => {
    const saved = localStorage.getItem(STORAGE_CLIENTS_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.TEG) && Array.isArray(parsed.TEAG)) {
          return parsed;
        }
      } catch (e) {
        console.error('Failed to parse client options', e);
      }
    }
    return {
      TEG: DEFAULT_TEG_CLIENTS,
      TEAG: DEFAULT_TEAG_CLIENTS,
    };
  });

  const addClientOption = (terminal: 'TEG' | 'TEAG', clientName: string): boolean => {
    const clean = clientName.trim().toUpperCase();
    if (!clean) return false;
    let added = false;
    setClientOptionsState((prev) => {
      if (prev[terminal].includes(clean)) return prev;
      added = true;
      const updated = {
        ...prev,
        [terminal]: [...prev[terminal], clean],
      };
      try {
        localStorage.setItem(STORAGE_CLIENTS_KEY, JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      if (hasHydratedDbRef.current && !isApplyingRemoteRef.current) {
        void saveClientOptionsToDb(updated).catch((err) => handleDbWriteError(err));
      }
      return updated;
    });
    return added;
  };

  const removeClientOption = (terminal: 'TEG' | 'TEAG', clientName: string) => {
    const clean = clientName.trim().toUpperCase();
    setClientOptionsState((prev) => {
      const updated = {
        ...prev,
        [terminal]: prev[terminal].filter((c) => c !== clean),
      };
      try {
        localStorage.setItem(STORAGE_CLIENTS_KEY, JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      if (hasHydratedDbRef.current && !isApplyingRemoteRef.current) {
        void saveClientOptionsToDb(updated).catch((err) => handleDbWriteError(err));
      }
      return updated;
    });
  };

  const resetClientOptions = (terminal?: 'TEG' | 'TEAG') => {
    setClientOptionsState((prev) => {
      const updated = {
        TEG: terminal === 'TEAG' ? prev.TEG : DEFAULT_TEG_CLIENTS,
        TEAG: terminal === 'TEG' ? prev.TEAG : DEFAULT_TEAG_CLIENTS,
      };
      try {
        localStorage.setItem(STORAGE_CLIENTS_KEY, JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      if (hasHydratedDbRef.current && !isApplyingRemoteRef.current) {
        void saveClientOptionsToDb(updated).catch((err) => handleDbWriteError(err));
      }
      return updated;
    });
  };

  const [defaultTerminalProducts, setDefaultTerminalProductsState] = useState<{
    TEG: 'SOJA' | 'MILHO';
    TEAG: 'SOJA' | 'MILHO' | 'AÇÚCAR';
  }>(() => {
    const saved = localStorage.getItem(STORAGE_PRODUCTS_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed) {
          return {
            TEG: parsed.TEG === 'MILHO' ? 'MILHO' : 'SOJA',
            TEAG: ['AÇÚCAR', 'SOJA', 'MILHO'].includes(parsed.TEAG) ? parsed.TEAG : 'AÇÚCAR',
          };
        }
      } catch (e) {
        console.error('Failed to parse default terminal products', e);
      }
    }
    return { TEG: 'SOJA', TEAG: 'AÇÚCAR' };
  });

  const setDefaultTerminalProduct = (terminal: 'TEG' | 'TEAG', product: string) => {
    setDefaultTerminalProductsState((prev) => {
      const prod = terminal === 'TEG'
        ? (product === 'MILHO' ? 'MILHO' : 'SOJA')
        : (['AÇÚCAR', 'SOJA', 'MILHO'].includes(product) ? product : 'AÇÚCAR');
      const updated = {
        ...prev,
        [terminal]: prod,
      } as { TEG: 'SOJA' | 'MILHO'; TEAG: 'SOJA' | 'MILHO' | 'AÇÚCAR' };
      try {
        localStorage.setItem(STORAGE_PRODUCTS_KEY, JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      if (hasHydratedDbRef.current && !isApplyingRemoteRef.current) {
        void saveTerminalProductsToDb(updated).catch((err) => handleDbWriteError(err));
      }
      return updated;
    });
  };

  const [trains, setTrains] = useState<TrainForecast[]>(() => {
    let list: TrainForecast[] = [];
    const saved = localStorage.getItem(STORAGE_TRAINS_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          list = parsed.filter((t) => t && !isFictitiousTrain(t));
        }
      } catch (e) {
        console.error('Failed to parse saved trains', e);
      }
    }
    const savedDeleted = localStorage.getItem(STORAGE_DELETED_TRAINS_KEY);
    const deletedSet = new Set<string>();
    if (savedDeleted) {
      try {
        const parsed = JSON.parse(savedDeleted);
        if (Array.isArray(parsed)) {
          parsed.forEach((x) => deletedSet.add(String(x).trim().toUpperCase()));
        }
      } catch (e) {
        console.error(e);
      }
    }

    const map = new Map<string, TrainForecast>();
    list.forEach((t) => {
      const code = t.trainCode.trim().toUpperCase();
      if (!deletedSet.has(code) && !deletedSet.has(t.id.toUpperCase())) {
        map.set(code, t);
      }
    });

    // Reconcilia com relatórios locais caso alguma composição do relatório não esteja no cache de trens
    let localReports: ShiftReport[] = [];
    const savedReports = localStorage.getItem(STORAGE_REPORTS_KEY);
    if (savedReports) {
      try {
        const parsedRep = JSON.parse(savedReports);
        if (Array.isArray(parsedRep)) {
          localReports = parsedRep.filter((r) => r && !isFictitiousReport(r));
        }
      } catch {
        // ignore
      }
    }

    const { mergedTrains } = reconcileTrainsFromShiftReports(Array.from(map.values()), localReports);
    return mergedTrains;
  });

  const [shiftReports, setShiftReports] = useState<ShiftReport[]>(() => {
    const saved = localStorage.getItem(STORAGE_REPORTS_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter((r) => r && !isFictitiousReport(r));
        }
      } catch (e) {
        console.error('Failed to parse saved shift reports', e);
      }
    }
    return getInitialShiftReports();
  });

  const [operationalCycles, setOperationalCycles] = useState<string[]>(() => {
    const currentDay = getCurrentOperationalDayKey();
    const savedReportsRaw = localStorage.getItem(STORAGE_REPORTS_KEY);
    const realReportCycles = new Set<string>();
    const fictitiousReportCycles = new Set<string>();
    let hadFictitious = false;

    if (savedReportsRaw) {
      try {
        const parsedReports = JSON.parse(savedReportsRaw);
        if (Array.isArray(parsedReports)) {
          parsedReports.forEach((r: ShiftReport) => {
            if (!r) return;
            const cycleKey = getOperationalDayKey(r.date, r.shiftHorario);
            if (isFictitiousReport(r)) {
              hadFictitious = true;
              fictitiousReportCycles.add(cycleKey);
            } else {
              realReportCycles.add(cycleKey);
            }
          });
        }
      } catch (e) {
        console.error('Failed to parse saved shift reports for cycles', e);
      }
    }

    const saved = localStorage.getItem(STORAGE_CYCLES_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const filtered = new Set<string>();
          parsed.forEach((cycleKey: string) => {
            if (!cycleKey) return;
            const isFakeCycle =
              (fictitiousReportCycles.has(cycleKey) || (hadFictitious && realReportCycles.size === 0)) &&
              !realReportCycles.has(cycleKey) &&
              cycleKey !== currentDay;
            if (!isFakeCycle) {
              filtered.add(cycleKey);
            }
          });
          realReportCycles.forEach((k) => filtered.add(k));
          filtered.add(currentDay);
          return Array.from(filtered);
        }
      } catch (e) {
        console.error('Failed to parse saved operational cycles', e);
      }
    }

    const initialKeys = new Set<string>([currentDay, ...Array.from(realReportCycles)]);
    return Array.from(initialKeys);
  });

  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = (message: string, type: 'success' | 'info' | 'warning' | 'error' | 'draft' = 'success') => {
    const id = String(Date.now());
    setToast({ id, message, type });
    setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 3500);
  };

  const hideToast = () => {
    setToast(null);
  };

  // Custom Logo State & Helpers
  const [customLogoUrl, setCustomLogoUrlState] = useState<string | null>(() => {
    return localStorage.getItem(STORAGE_CUSTOM_LOGO_KEY);
  });

  const setCustomLogoUrl = (url: string | null) => {
    if (url) {
      try {
        localStorage.setItem(STORAGE_CUSTOM_LOGO_KEY, url);
      } catch (e) {
        console.error('Failed to save custom logo to localStorage', e);
      }
    } else {
      localStorage.removeItem(STORAGE_CUSTOM_LOGO_KEY);
    }
    setCustomLogoUrlState(url);
    if (hasHydratedDbRef.current && !isApplyingRemoteRef.current) {
      void saveCustomLogoToDb(url).catch((err) => handleDbWriteError(err));
    }
  };

  const uploadLogoFile = (file: File): Promise<boolean> => {
    return new Promise((resolve) => {
      if (!file) {
        resolve(false);
        return;
      }
      if (!file.type.startsWith('image/')) {
        showToast('Selecione um arquivo de imagem válido (PNG, SVG, JPG, WebP).', 'warning');
        resolve(false);
        return;
      }
      const reader = new FileReader();
      reader.onload = (e) => {
        const result = e.target?.result as string;
        if (result) {
          setCustomLogoUrl(result);
          showToast('Imagem da logo atualizada com sucesso!', 'success');
          resolve(true);
        } else {
          showToast('Erro ao processar imagem.', 'error');
          resolve(false);
        }
      };
      reader.onerror = () => {
        showToast('Falha na leitura da imagem.', 'error');
        resolve(false);
      };
      reader.readAsDataURL(file);
    });
  };

  const resetCustomLogo = () => {
    setCustomLogoUrl(null);
    showToast('Logo padrão restaurada com sucesso!', 'info');
  };

  // Refs de controle de sincronização com Firebase Realtime Database
  const hasHydratedDbRef = useRef(false);
  const isApplyingRemoteRef = useRef(false);
  const dbErrorNotifiedRef = useRef(false);
  const operationalSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightWritesRef = useRef(0);
  const skipNextOperationalEffectRef = useRef(false);

  const latestStateRef = useRef({
    trains,
    shiftReports,
    operationalCycles,
    defaultTerminalProducts,
    clientOptions,
    customLogoUrl,
  });
  latestStateRef.current = {
    trains,
    shiftReports,
    operationalCycles,
    defaultTerminalProducts,
    clientOptions,
    customLogoUrl,
  };

  const handleDbWriteError = (err: unknown) => {
    console.error('Erro ao gravar no Firebase Realtime Database:', err);
    if (!dbErrorNotifiedRef.current) {
      dbErrorNotifiedRef.current = true;
      showToast(
        'Não foi possível gravar no Realtime Database. Verifique as regras de permissão do banco.',
        'warning'
      );
    }
  };

  const runTrackedDbWrite = (writePromise: Promise<void>) => {
    inFlightWritesRef.current += 1;
    void writePromise
      .catch((err) => handleDbWriteError(err))
      .finally(() => {
        setTimeout(() => {
          inFlightWritesRef.current = Math.max(0, inFlightWritesRef.current - 1);
        }, 120);
      });
  };

  // Sincronização em tempo real com o Firebase Realtime Database (ferrovia-8b9b1)
  useEffect(() => {
    const unsubMain = subscribeToFerroviaDatabase(
      (snapshotData) => {
        if (!snapshotData.exists) {
          // Primeira carga com banco vazio: inicializa a estrutura organizada no Realtime Database
          const current = latestStateRef.current;
          hasHydratedDbRef.current = true;
          runTrackedDbWrite(
            Promise.all([
              saveAllOperationalStateToDb(
                current.shiftReports,
                current.operationalCycles,
                current.trains
              ),
              saveTerminalProductsToDb(current.defaultTerminalProducts),
              saveClientOptionsToDb(current.clientOptions),
              saveCustomLogoToDb(current.customLogoUrl),
              saveCnpjOriginListToDb(getStoredCnpjOriginList()),
              saveEmailConfigToDb(loadEmailConfig()),
            ]).then(() => undefined)
          );
          return;
        }

        // Enquanto houver escrita local pendente ou em andamento, não sobrescreve o estado operacional
        // com um snapshot intermediário de outro nó (ex: logs_acoes ou produtos_padrao).
        const hasPendingLocalOperationalWrite =
          operationalSyncTimerRef.current !== null || inFlightWritesRef.current > 0;
        const shouldApplyOperationalSnapshot =
          !hasPendingLocalOperationalWrite && snapshotData.operationalChanged;

        if (shouldApplyOperationalSnapshot) {
          isApplyingRemoteRef.current = true;
          const currentDayKey = getCurrentOperationalDayKey();
          const fictitiousReports = snapshotData.shiftReports.filter(isFictitiousReport);
          const cleanedReports = snapshotData.shiftReports.filter((r) => !isFictitiousReport(r));
          const hadFictitiousReports = fictitiousReports.length > 0;

          const fictitiousTrains = snapshotData.trains.filter(isFictitiousTrain);
          const cleanedTrains = snapshotData.trains.filter((t) => !isFictitiousTrain(t));
          const hadFictitiousTrains = fictitiousTrains.length > 0;

          const realReportCycleKeys = new Set<string>(
            cleanedReports.map((r) => getOperationalDayKey(r.date, r.shiftHorario))
          );
          const fictitiousCycleKeys = new Set<string>(
            fictitiousReports.map((r) => getOperationalDayKey(r.date, r.shiftHorario))
          );

          const hasOrphanEmptyPastCycles =
            cleanedReports.length === 0 &&
            snapshotData.operationalCycles.some((c) => c && c !== currentDayKey);

          const cleanedCyclesSet = new Set<string>();
          snapshotData.operationalCycles.forEach((cycleKey) => {
            if (!cycleKey) return;
            if (
              (fictitiousCycleKeys.has(cycleKey) || hadFictitiousReports || hasOrphanEmptyPastCycles) &&
              !realReportCycleKeys.has(cycleKey) &&
              cycleKey !== currentDayKey
            ) {
              return;
            }
            cleanedCyclesSet.add(cycleKey);
          });
          realReportCycleKeys.forEach((k) => cleanedCyclesSet.add(k));
          cleanedCyclesSet.add(currentDayKey);
          const cleanedCycles = Array.from(cleanedCyclesSet);

          // Reconcilia composições da Gestão Ferroviária a partir dos Relatórios de Turno em aberto no RTDB
          const {
            mergedTrains: reconciledTrains,
            addedCount: reconciledCount,
            removedGhostCount,
          } = reconcileTrainsFromShiftReports(cleanedTrains, cleanedReports);

          if (snapshotData.hasReportsNode || hadFictitiousReports) {
            setShiftReports(cleanedReports);
            setOperationalCycles(cleanedCycles);
          }

          setTrains(reconciledTrains);

          // Persiste no RTDB caso tenha purgado registros fictícios/fantasmas OU reconciliado composições faltantes
          if (
            hadFictitiousReports ||
            hadFictitiousTrains ||
            hasOrphanEmptyPastCycles ||
            reconciledCount > 0 ||
            removedGhostCount > 0
          ) {
            runTrackedDbWrite(
              saveAllOperationalStateToDb(cleanedReports, cleanedCycles, reconciledTrains)
            );
          }
        }

        if (snapshotData.defaultTerminalProducts) {
          setDefaultTerminalProductsState(snapshotData.defaultTerminalProducts);
          try {
            localStorage.setItem(
              STORAGE_PRODUCTS_KEY,
              JSON.stringify(snapshotData.defaultTerminalProducts)
            );
          } catch {
            // ignore
          }
        }

        if (snapshotData.clientOptions) {
          setClientOptionsState(snapshotData.clientOptions);
          try {
            localStorage.setItem(
              STORAGE_CLIENTS_KEY,
              JSON.stringify(snapshotData.clientOptions)
            );
          } catch {
            // ignore
          }
        }

        if (snapshotData.hasCustomLogoKey) {
          setCustomLogoUrlState(snapshotData.customLogoUrl ?? null);
          try {
            if (snapshotData.customLogoUrl) {
              localStorage.setItem(STORAGE_CUSTOM_LOGO_KEY, snapshotData.customLogoUrl);
            } else {
              localStorage.removeItem(STORAGE_CUSTOM_LOGO_KEY);
            }
          } catch {
            // ignore
          }
        }

        hasHydratedDbRef.current = true;
        if (shouldApplyOperationalSnapshot) {
          setTimeout(() => {
            isApplyingRemoteRef.current = false;
          }, 60);
        }
      },
      (err) => {
        hasHydratedDbRef.current = true;
        handleDbWriteError(err);
      }
    );

    const unsubCnpj = subscribeToCnpjOrigins((items) => {
      syncCnpjOriginListFromRemote(items);
    });

    const unsubEmail = subscribeToEmailConfig((remoteCfg) => {
      syncEmailConfigFromRemote(remoteCfg);
    });

    return () => {
      unsubMain();
      unsubCnpj();
      unsubEmail();
      if (operationalSyncTimerRef.current) {
        clearTimeout(operationalSyncTimerRef.current);
        operationalSyncTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ensure operationalCycles includes all operational day keys from shiftReports and current day (07:00h às 06:59h do dia seguinte)
  useEffect(() => {
    const syncCurrentCycle = () => {
      setOperationalCycles((prev) => {
        const set = new Set<string>(prev);
        set.add(getCurrentOperationalDayKey());
        shiftReports.forEach((r) => {
          set.add(getOperationalDayKey(r.date, r.shiftHorario));
        });
        const updated = Array.from(set);
        return updated.length !== prev.length ? updated : prev;
      });
    };

    syncCurrentCycle();
    const interval = setInterval(syncCurrentCycle, 60_000);
    return () => clearInterval(interval);
  }, [shiftReports]);

  // Save operational state atomically to localStorage & Firebase Realtime Database
  useEffect(() => {
    localStorage.setItem(STORAGE_TRAINS_KEY, JSON.stringify(trains));
    localStorage.setItem(STORAGE_REPORTS_KEY, JSON.stringify(shiftReports));
    localStorage.setItem(STORAGE_CYCLES_KEY, JSON.stringify(operationalCycles));

    if (skipNextOperationalEffectRef.current) {
      skipNextOperationalEffectRef.current = false;
      return;
    }

    if (hasHydratedDbRef.current && !isApplyingRemoteRef.current) {
      if (operationalSyncTimerRef.current) clearTimeout(operationalSyncTimerRef.current);
      operationalSyncTimerRef.current = setTimeout(() => {
        operationalSyncTimerRef.current = null;
        const current = latestStateRef.current;
        runTrackedDbWrite(
          saveAllOperationalStateToDb(
            current.shiftReports,
            current.operationalCycles,
            current.trains
          )
        );
      }, 200);
    }
  }, [trains, shiftReports, operationalCycles]);

  // Sincronização entre abas abertas em tempo real via storage event
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === STORAGE_TRAINS_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setTrains(parsed);
          }
        } catch (err) {
          console.error('Erro ao sincronizar trens de outra aba', err);
        }
      } else if (e.key === STORAGE_REPORTS_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setShiftReports(parsed);
          }
        } catch (err) {
          console.error('Erro ao sincronizar relatórios de outra aba', err);
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  const setRole = (newRole: Role) => {
    setRoleState(newRole);
    localStorage.setItem(STORAGE_ROLE_KEY, newRole);
  };

  const resetToInitialData = () => {
    localStorage.removeItem(STORAGE_TRAINS_KEY);
    localStorage.removeItem(STORAGE_REPORTS_KEY);
    localStorage.removeItem(STORAGE_CYCLES_KEY);
    localStorage.removeItem(STORAGE_PRODUCTS_KEY);
    localStorage.removeItem(STORAGE_CLIENTS_KEY);
    const defaultProducts = { TEG: 'SOJA' as const, TEAG: 'AÇÚCAR' as const };
    const defaultClients = {
      TEG: DEFAULT_TEG_CLIENTS,
      TEAG: DEFAULT_TEAG_CLIENTS,
    };
    setDefaultTerminalProductsState(defaultProducts);
    setClientOptionsState(defaultClients);

    const demoData = buildDemoRestoreData();
    const freshTrains = demoData.trains;
    const freshReports = demoData.shiftReports;
    const initialKeys = new Set<string>(demoData.operationalCycles);
    initialKeys.add(getCurrentOperationalDayKey());
    freshReports.forEach((r) => {
      initialKeys.add(getOperationalDayKey(r.date, r.shiftHorario));
    });
    const cyclesArr = Array.from(initialKeys);

    setTrains(freshTrains);
    setShiftReports(freshReports);
    if (operationalSyncTimerRef.current) {
      clearTimeout(operationalSyncTimerRef.current);
      operationalSyncTimerRef.current = null;
    }
    skipNextOperationalEffectRef.current = true;
    setOperationalCycles(cyclesArr);

    runTrackedDbWrite(
      Promise.all([
        saveAllOperationalStateToDb(freshReports, cyclesArr, freshTrains),
        saveTerminalProductsToDb(defaultProducts),
        saveClientOptionsToDb(defaultClients),
      ]).then(() => undefined)
    );

    logUserAction(
      'SISTEMA',
      'RESTAURAR_DADOS',
      'Dados de demonstração restaurados (previsões TEG/TEAG, trem em descarga TEAG, relatório 19x01 em aberto e ciclos diários finalizados)'
    );
  };

  const clearFictitiousData = () => {
    const removedTrainIds = new Set<string>();
    const remainingTrains = trains.filter((t) => {
      if (
        isDemoRestoreTrain(t) ||
        isPhantomLotTrain(t) ||
        (t.shiftReportId && t.shiftReportId.startsWith('demo-rep-'))
      ) {
        removedTrainIds.add(t.id);
        return false;
      }
      return true;
    });
    const removedTrainsCount = removedTrainIds.size;

    const removedDemoCycleKeys = new Set<string>();
    let removedReportsCount = 0;

    const remainingReports = shiftReports
      .filter((r) => {
        if (isDemoRestoreReport(r)) {
          removedReportsCount++;
          removedDemoCycleKeys.add(getOperationalDayKey(r.date, r.shiftHorario));
          return false;
        }
        return true;
      })
      .map((r) => {
        const cleanedItems = (r.railwayItems || []).filter(
          (item) =>
            !(item.id && item.id.startsWith('demo-item-')) &&
            !(item.trainId && (item.trainId.startsWith('demo-train-') || removedTrainIds.has(item.trainId)))
        );
        const cleanedLots = (r.acceptanceLots || []).filter(
          (lot) =>
            !(lot.id && (lot.id.startsWith('lot-comp-demo-train-') || lot.id.startsWith('lot-acc-demo-train-')))
        );
        if (
          cleanedItems.length === (r.railwayItems || []).length &&
          cleanedLots.length === (r.acceptanceLots || []).length
        ) {
          return r;
        }
        return {
          ...r,
          railwayItems: cleanedItems,
          acceptanceLots: cleanedLots,
        };
      });

    const currentCycleKey = getCurrentOperationalDayKey();
    const realReportCycleKeys = new Set<string>(
      remainingReports.map((r) => getOperationalDayKey(r.date, r.shiftHorario))
    );

    const remainingCyclesSet = new Set<string>();
    remainingCyclesSet.add(currentCycleKey);
    realReportCycleKeys.forEach((k) => remainingCyclesSet.add(k));
    operationalCycles.forEach((k) => {
      if (k && !removedDemoCycleKeys.has(k)) {
        remainingCyclesSet.add(k);
      }
    });
    const remainingCycles = Array.from(remainingCyclesSet);

    setTrains(remainingTrains);
    setShiftReports(remainingReports);
    if (operationalSyncTimerRef.current) {
      clearTimeout(operationalSyncTimerRef.current);
      operationalSyncTimerRef.current = null;
    }
    skipNextOperationalEffectRef.current = true;
    setOperationalCycles(remainingCycles);

    try {
      localStorage.setItem(STORAGE_TRAINS_KEY, JSON.stringify(remainingTrains));
      localStorage.setItem(STORAGE_REPORTS_KEY, JSON.stringify(remainingReports));
      localStorage.setItem(STORAGE_CYCLES_KEY, JSON.stringify(remainingCycles));
    } catch {
      // ignore storage errors
    }

    runTrackedDbWrite(
      saveAllOperationalStateToDb(remainingReports, remainingCycles, remainingTrains)
    );

    logUserAction(
      'SISTEMA',
      'LIMPAR_FICTICIOS',
      `Removidos ${removedTrainsCount} trens fictícios e ${removedReportsCount} relatórios fictícios do sistema`
    );
  };

  // BALANÇA: Save Shift Report (Create or Edit, Draft or Finalized)
  const saveShiftReport = (
    reportData: Omit<ShiftReport, 'id' | 'createdAt' | 'isFinalized'> & {
      id?: string;
      isDraft?: boolean;
      isFinalized?: boolean;
    },
    isDraft: boolean = false
  ) => {
    if (reportData.tegTrainProduct) {
      setDefaultTerminalProduct('TEG', reportData.tegTrainProduct);
    }
    if (reportData.teagTrainProduct) {
      setDefaultTerminalProduct('TEAG', reportData.teagTrainProduct);
    }
    const baseNowMs = Date.now();
    const nowStr = new Date(baseNowMs).toISOString().replace('T', ' ').substring(0, 16);
    const existingIndex = reportData.id
      ? shiftReports.findIndex((r) => r.id === reportData.id)
      : -1;

    const isEdit = existingIndex >= 0;
    const reportId = isEdit ? reportData.id! : `rep-${baseNowMs}`;

    const newTrainsToUpsert: TrainForecast[] = [];
    const activeTrainCodes = new Set<string>();
    const normalizedRailwayItems: RailwayShiftTrainItem[] = [];

    (reportData.railwayItems || []).forEach((item, idx) => {
      const trainCode = item.trainCode ? item.trainCode.trim().toUpperCase() : '';
      if (!trainCode) {
        normalizedRailwayItems.push(item);
        return;
      }

      activeTrainCodes.add(trainCode);

      let docStatusMapped: DocStatus = 'PENDENTE';
      if (item.docStatus === 'ACEITE') docStatusMapped = 'OK_DOCUMENTACAO';
      else if (item.docStatus === 'ANTECIPAÇÃO') docStatusMapped = 'EM_ANALISE';

      // Check if train already exists (ignoring comparativos arquivados de relatórios excluídos)
      const activeTrainsPool = trains.filter((t) => !t.archivedFromDeletedReport);
      const existing =
        (item.trainId ? activeTrainsPool.find((t) => t.id === item.trainId) : null) ||
        (item.originalTrainCode
          ? activeTrainsPool.find((t) => t.trainCode.trim().toUpperCase() === item.originalTrainCode!.trim().toUpperCase())
          : null) ||
        activeTrainsPool.find((t) => t.trainCode.trim().toUpperCase() === trainCode) ||
        activeTrainsPool.find((t) => t.id === item.id || t.id === item.id.replace(/^item-(dis|ant)-/, ''));

      if (existing) {
        const isAceite = item.docStatus === 'ACEITE';
        const isAntecipacao = item.docStatus === 'ANTECIPAÇÃO';
        const isSdoc = item.docStatus === 'S/DOC';
        const wasAlreadyAntecipacao = existing.shiftDocStatus === 'ANTECIPAÇÃO';
        const getLegacyAntecipacaoIso = (): string | undefined => {
          if (existing.shiftDocArrivalTime && existing.shiftDocArrivalTime.trim()) {
            const d = parseBrOrIsoDate(existing.shiftDocArrivalTime.trim());
            if (Number.isFinite(d.getTime())) return d.toISOString();
          }
          if (existing.createdAt && existing.createdAt.trim()) {
            const clean = existing.createdAt.trim();
            if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}(:\d{2})?$/.test(clean)) {
              const ms = Date.parse(clean.replace(/\s+/, 'T') + (clean.length === 16 ? ':00Z' : 'Z'));
              if (Number.isFinite(ms)) return new Date(ms).toISOString();
            }
            const d = parseBrOrIsoDate(clean);
            if (Number.isFinite(d.getTime())) return d.toISOString();
          }
          return undefined;
        };
        const resolvedAntecipacaoSetAt = isAntecipacao
          ? wasAlreadyAntecipacao
            ? existing.antecipacaoSetAt || item.antecipacaoSetAt || getLegacyAntecipacaoIso()
            : item.antecipacaoSetAt || new Date(baseNowMs + idx).toISOString()
          : isSdoc
          ? undefined
          : existing.antecipacaoSetAt;

        const existingDischargedCount = existing.wagons?.filter((w) => w.isDischarged).length || 0;
        const existingIsFullyDischarged =
          (existing.wagons?.length || 0) > 0 && existingDischargedCount === existing.wagons.length;

        const updatedTrainStatus: TrainStatus = isAceite
          ? (existing.trainStatus === 'CONCLUIDO' || existingIsFullyDischarged ? 'CONCLUIDO' : 'EM_DESCARGA')
          : isAntecipacao
          ? (existing.trainStatus === 'EM_DESCARGA' ? 'EM_VIAGEM' : existing.trainStatus)
          : existing.trainStatus;

        const authoritativeAcceptanceTime = isAceite
          ? (existing.acceptanceTime && existing.acceptanceTime.trim()
              ? existing.acceptanceTime.trim()
              : item.dockingTime || existing.dockingTime || '')
          : undefined;

        const existingCompOk = isTrainComparativoOk(existing);
        const resolvedWagonsCount = existingCompOk
          ? existing.wagons.length
          : (item.wagonsCount && Number(item.wagonsCount) > 0 ? Number(item.wagonsCount) : existing.wagonsCount);

        normalizedRailwayItems.push({
          ...item,
          antecipacaoSetAt: resolvedAntecipacaoSetAt,
        });

        // Preserva o shiftReportId do relatório de origem (nunca sobrescrever o dono original por um rascunho posterior)
        const existingOriginReport = existing.shiftReportId
          ? shiftReports.find((r) => r.id === existing.shiftReportId)
          : undefined;
        let preservedShiftReportId = existingOriginReport?.id;
        if (!preservedShiftReportId) {
          const earliestReportWithTrain = [...shiftReports]
            .filter((r) => r.id !== reportId)
            .sort(compareShiftReportsChronologically)
            .find((r) =>
              (r.railwayItems || []).some((ri) => {
                const riCleanId = (ri.id || '').replace(/^item-(ant|dis)-/, '');
                const riCode = (ri.trainCode || '').trim().toUpperCase();
                const riOrig = (ri.originalTrainCode || '').trim().toUpperCase();
                const exCode = existing.trainCode.trim().toUpperCase();
                return (
                  (ri.trainId && ri.trainId === existing.id) ||
                  (riCleanId && riCleanId === existing.id) ||
                  (riCode && riCode === exCode) ||
                  (riOrig && riOrig === exCode)
                );
              })
            );
          preservedShiftReportId = earliestReportWithTrain?.id || existing.shiftReportId || reportId;
        }

        newTrainsToUpsert.push({
          ...existing,
          trainCode: trainCode,
          shiftReportId: preservedShiftReportId,
          terminalUnit: item.terminalUnit || existing.terminalUnit,
          terminalId: item.terminalUnit === 'TEAG' ? 'term-teag' : 'term-teg',
          terminalName: item.terminalUnit === 'TEAG' ? 'Terminal TEAG' : 'Terminal TEG',
          docStatus: docStatusMapped,
          trainStatus: updatedTrainStatus,
          acceptanceTime: authoritativeAcceptanceTime,
          acceptanceDate: isAceite
            ? (existing.acceptanceDate || (item.docArrivalTime ? item.docArrivalTime.split(' ')[0] : ''))
            : undefined,
          shiftDocArrivalTime: item.docArrivalTime || existing.shiftDocArrivalTime,
          shiftDocStatus: item.docStatus,
          antecipacaoSetAt: resolvedAntecipacaoSetAt,
          dockingTime: isAceite
            ? authoritativeAcceptanceTime
            : (item.dockingTime && item.dockingTime.trim() ? item.dockingTime.trim() : existing.dockingTime),
          conferenceStatus: item.conferenceStatus || existing.conferenceStatus,
          typingStatus: item.typingStatus || existing.typingStatus,
          confrontationStatus: item.confrontationStatus || existing.confrontationStatus,
          comparativoStatus: existingCompOk ? 'REALIZADA' : (item.comparativoStatus || existing.comparativoStatus),
          client: item.client !== undefined ? item.client.trim() : (existing.client || ''),
          railroad: item.railroad !== undefined ? item.railroad.trim() : (existing.railroad || ''),
          wagonsCount: resolvedWagonsCount,
          estimatedTonnageTn: resolvedWagonsCount * 100,
          commodity: item.commodity || existing.commodity,
        });
      } else {
        const isAceite = item.docStatus === 'ACEITE';
        const isAntecipacao = item.docStatus === 'ANTECIPAÇÃO';
        const resolvedAntecipacaoSetAt = isAntecipacao
          ? item.antecipacaoSetAt || new Date(baseNowMs + idx).toISOString()
          : undefined;

        normalizedRailwayItems.push({
          ...item,
          antecipacaoSetAt: resolvedAntecipacaoSetAt,
        });

        // Nunca fabricar um novo card EM_DESCARGA (ACEITE) a partir do Relatório de Turno:
        // trens em ACEITE só podem entrar em Gestão Ferroviária via "Registrar Encoste".
        if (isAceite) {
          return;
        }

        const trainId = `train-rt-${baseNowMs}-${idx}`;
        const wagonsCount = Number(item.wagonsCount) > 0 ? Number(item.wagonsCount) : 0;

        newTrainsToUpsert.push({
          id: trainId,
          trainCode: trainCode,
          railroad: (item.railroad || '').trim(),
          eta: item.docArrivalTime || nowStr,
          terminalId: item.terminalUnit === 'TEAG' ? 'term-teag' : 'term-teg',
          terminalName: item.terminalUnit === 'TEAG' ? 'Terminal TEAG' : 'Terminal TEG',
          terminalUnit: item.terminalUnit || 'TEG',
          commodity: item.commodity || 'Granel Agrícola / Minério',
          wagonsCount: wagonsCount,
          estimatedTonnageTn: wagonsCount * 100,
          origin: item.client?.trim() ? `Pátio Origem (${item.client.trim()})` : 'Não informado',
          docStatus: docStatusMapped,
          listStatus: 'AGUARDANDO_FIPS',
          trainStatus: 'EM_VIAGEM',
          shiftReportId: reportId,
          shiftDocArrivalTime: item.docArrivalTime,
          shiftDocStatus: item.docStatus,
          antecipacaoSetAt: resolvedAntecipacaoSetAt,
          dockingTime: item.dockingTime,
          conferenceStatus: item.conferenceStatus || 'NÃO REALIZADA',
          typingStatus: item.typingStatus || 'NÃO REALIZADA',
          confrontationStatus: item.confrontationStatus || 'NÃO REALIZADA',
          comparativoStatus: 'NÃO REALIZADA',
          client: (item.client || '').trim(),
          createdAt: nowStr,
          locomotives: [
            { id: `loc-rt-${baseNowMs}-${idx}`, code: 'BB40-9 #9050', model: 'BB40-9', position: 'CABECEIRA' },
          ],
          wagons: [],
        });
      }
    });

    const previousReport = isEdit ? shiftReports[existingIndex] : undefined;
    let persistedReport: ShiftReport;
    let nextReports: ShiftReport[];

    if (isEdit) {
      persistedReport = {
        ...shiftReports[existingIndex],
        ...reportData,
        railwayItems: normalizedRailwayItems,
        id: reportId,
        isDraft: isDraft,
        isFinalized: !isDraft,
        finalizedAt: !isDraft ? (shiftReports[existingIndex].finalizedAt || nowStr) : undefined,
        updatedAt: nowStr,
      };
      nextReports = shiftReports.map((r) => (r.id === reportId ? persistedReport : r));
    } else {
      persistedReport = {
        ...reportData,
        railwayItems: normalizedRailwayItems,
        id: reportId,
        isDraft: isDraft,
        isFinalized: !isDraft,
        finalizedAt: !isDraft ? nowStr : undefined,
        createdAt: nowStr,
      };
      nextReports = [persistedReport, ...shiftReports];
    }

    // Calcula sincronamente a nova lista de composições (Gestão Ferroviária) para gravar atomicamente junto ao relatório
    const currentTrainsSnapshot = latestStateRef.current.trains;
    const replacedOldCodes = new Set<string>();
    newTrainsToUpsert.forEach((upserted) => {
      const prevMatch = currentTrainsSnapshot.find((t) => t.id === upserted.id);
      if (
        prevMatch &&
        prevMatch.trainCode.trim().toUpperCase() !== upserted.trainCode.trim().toUpperCase()
      ) {
        replacedOldCodes.add(prevMatch.trainCode.trim().toUpperCase());
      }
    });

    const deletedCodesSet = new Set<string>(
      (reportData.deletedTrainCodes || []).map((c) => c.trim().toUpperCase())
    );

    const filteredTrains = currentTrainsSnapshot.filter((t) => {
      const codeUpper = t.trainCode.trim().toUpperCase();
      if (replacedOldCodes.has(codeUpper)) {
        return false;
      }
      if (deletedCodesSet.has(codeUpper) || deletedCodesSet.has(t.id)) {
        return false;
      }
      if (isEdit && t.shiftReportId === reportId) {
        const stillExists = newTrainsToUpsert.some(
          (upserted) =>
            upserted.id === t.id ||
            upserted.trainCode.trim().toUpperCase() === codeUpper
        );
        if (!stillExists) return false;
      }
      return true;
    });

    const nextTrains = [...filteredTrains];
    newTrainsToUpsert.forEach((upserted) => {
      const existingIdx = nextTrains.findIndex(
        (t) =>
          !t.archivedFromDeletedReport &&
          (t.id === upserted.id ||
            t.trainCode.trim().toUpperCase() === upserted.trainCode.trim().toUpperCase())
      );
      if (existingIdx >= 0) {
        nextTrains[existingIdx] = upserted;
      } else {
        nextTrains.unshift(upserted);
      }
    });

    const nextCyclesSet = new Set<string>(latestStateRef.current.operationalCycles);
    nextCyclesSet.add(getCurrentOperationalDayKey());
    nextCyclesSet.add(getOperationalDayKey(persistedReport.date, persistedReport.shiftHorario));
    const nextCycles = Array.from(nextCyclesSet);

    if (operationalSyncTimerRef.current) {
      clearTimeout(operationalSyncTimerRef.current);
      operationalSyncTimerRef.current = null;
    }

    skipNextOperationalEffectRef.current = true;
    setShiftReports(nextReports);
    setTrains(nextTrains);
    setOperationalCycles(nextCycles);

    // Grava atomicamente o Relatório de Turno + Composições da Gestão Ferroviária em uma única operação no RTDB
    runTrackedDbWrite(saveShiftReportWithTrainsToDb(persistedReport, previousReport, nextTrains));

    if (isDraft) {
      logUserAction(
        'RELATORIO_TURNO',
        isEdit ? 'ATUALIZAR_RASCUNHO_TURNO' : 'SALVAR_RASCUNHO_TURNO',
        `Rascunho ${persistedReport.reportNumber || persistedReport.shiftHorario} (${persistedReport.date} - Turno ${persistedReport.shiftHorario} ${persistedReport.shiftLetter})`,
        persistedReport.reportNumber || persistedReport.id
      );
      showToast('Rascunho salvo com sucesso!', 'draft');
    } else {
      logUserAction(
        'RELATORIO_TURNO',
        isEdit ? 'ATUALIZAR_RELATORIO_TURNO' : 'SUBMETER_RELATORIO_TURNO',
        `Relatório ${persistedReport.reportNumber || persistedReport.shiftHorario} (${persistedReport.date} - Turno ${persistedReport.shiftHorario} ${persistedReport.shiftLetter}) submetido`,
        persistedReport.reportNumber || persistedReport.id
      );
      showToast('Relatório submetido com sucesso!', 'success');
    }
  };

  const createShiftReport = (
    reportData: Omit<ShiftReport, 'id' | 'createdAt' | 'isFinalized'>
  ) => {
    saveShiftReport(reportData, false);
  };

  const finalizeShiftReport = (reportId: string) => {
    const target = latestStateRef.current.shiftReports.find((r) => r.id === reportId);
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);
    setShiftReports((prev) =>
      prev.map((r) =>
        r.id === reportId ? { ...r, isFinalized: true, finalizedAt: nowStr } : r
      )
    );
    logUserAction(
      'RELATORIO_TURNO',
      'FINALIZAR_RELATORIO_TURNO',
      `Relatório finalizado: ${target?.reportNumber || reportId} (${target?.date || ''} ${target?.shiftHorario || ''})`,
      target?.reportNumber || reportId
    );
  };

  const deleteShiftReport = (reportId: string) => {
    const allReports = latestStateRef.current.shiftReports;
    const allTrains = latestStateRef.current.trains;
    const target = allReports.find((r) => r.id === reportId);
    const remainingReports = allReports.filter((r) => r.id !== reportId);

    if (!target) {
      return;
    }

    // Identifica relatórios anteriores (mais antigos que o excluído) para proteger todos os trens
    // que já haviam sido iniciados antes deste relatório.
    const sortedRemaining = [...remainingReports].sort(compareShiftReportsChronologically);
    const earlierRemainingReports = sortedRemaining.filter(
      (rep) => compareShiftReportsChronologically(rep, target) < 0
    );
    const remainingReportIds = new Set<string>(remainingReports.map((r) => r.id));

    const priorReportTrainIds = new Set<string>();
    const priorReportTrainCodes = new Set<string>();
    const priorAcceptedCodes = new Set<string>();
    const earliestPriorReportById = new Map<string, string>();
    const earliestPriorReportByCode = new Map<string, string>();

    earlierRemainingReports.forEach((rep) => {
      (rep.railwayItems || []).forEach((item) => {
        const cleanTrainId = (item.trainId || '').trim();
        const cleanItemId = (item.id || '').trim().replace(/^item-(ant|dis)-/, '');
        const codeUpper = (item.trainCode || '').trim().toUpperCase();
        const origUpper = (item.originalTrainCode || '').trim().toUpperCase();

        if (cleanTrainId) {
          priorReportTrainIds.add(cleanTrainId);
          if (!earliestPriorReportById.has(cleanTrainId)) earliestPriorReportById.set(cleanTrainId, rep.id);
        }
        if (cleanItemId) {
          priorReportTrainIds.add(cleanItemId);
          if (!earliestPriorReportById.has(cleanItemId)) earliestPriorReportById.set(cleanItemId, rep.id);
        }
        if (codeUpper) {
          priorReportTrainCodes.add(codeUpper);
          if (!earliestPriorReportByCode.has(codeUpper)) earliestPriorReportByCode.set(codeUpper, rep.id);
        }
        if (origUpper) {
          priorReportTrainCodes.add(origUpper);
          if (!earliestPriorReportByCode.has(origUpper)) earliestPriorReportByCode.set(origUpper, rep.id);
        }
        if (item.docStatus === 'ACEITE') {
          if (codeUpper) priorAcceptedCodes.add(codeUpper);
          if (origUpper) priorAcceptedCodes.add(origUpper);
        }
      });

      (rep.acceptanceLots || []).forEach((lot) => {
        const c = (lot.trainCode || '').trim().toUpperCase();
        if (c) {
          priorReportTrainCodes.add(c);
          priorAcceptedCodes.add(c);
          if (!earliestPriorReportByCode.has(c)) earliestPriorReportByCode.set(c, rep.id);
        }
      });
    });

    const isOwnedByOtherOrEarlierReport = (
      trainId?: string,
      itemId?: string,
      trainCode?: string,
      origCode?: string,
      trainObj?: TrainForecast
    ): boolean => {
      if (
        trainObj?.shiftReportId &&
        trainObj.shiftReportId !== reportId &&
        remainingReportIds.has(trainObj.shiftReportId)
      ) {
        return true;
      }
      const cleanTId = (trainId || trainObj?.id || '').trim();
      const cleanIId = (itemId || '').trim().replace(/^item-(ant|dis)-/, '');
      const codeUpper = (trainCode || trainObj?.trainCode || '').trim().toUpperCase();
      const origUpper = (origCode || '').trim().toUpperCase();

      if (cleanTId && priorReportTrainIds.has(cleanTId)) return true;
      if (cleanIId && priorReportTrainIds.has(cleanIId)) return true;
      if (codeUpper && priorReportTrainCodes.has(codeUpper)) return true;
      if (origUpper && priorReportTrainCodes.has(origUpper)) return true;
      return false;
    };

    const resolveFallbackPriorReportId = (t: TrainForecast): string | undefined => {
      if (t.id && earliestPriorReportById.has(t.id)) return earliestPriorReportById.get(t.id);
      const codeUpper = (t.trainCode || '').trim().toUpperCase();
      if (codeUpper && earliestPriorReportByCode.has(codeUpper)) {
        return earliestPriorReportByCode.get(codeUpper);
      }
      return undefined;
    };

    // 1. Identifica APENAS os trens efetivamente iniciados pelo relatório excluído
    //    (preservando cards S/DOC, ANTECIPAÇÃO e ACEITE originados em relatórios anteriores).
    const targetTrainIds = new Set<string>();
    const targetTrainCodes = new Set<string>();
    const targetAcceptedCodes = new Set<string>();

    const registerCode = (code?: string) => {
      const clean = String(code || '').trim().toUpperCase();
      if (clean) targetTrainCodes.add(clean);
    };

    const registerId = (id?: string) => {
      const clean = String(id || '').trim();
      if (!clean) return;
      targetTrainIds.add(clean);
      targetTrainIds.add(clean.replace(/^item-(ant|dis)-/, ''));
    };

    allTrains.forEach((t) => {
      if (t.archivedFromDeletedReport) return;
      if (t.shiftReportId === reportId) {
        if (isOwnedByOtherOrEarlierReport(t.id, undefined, t.trainCode, undefined, t)) {
          return;
        }
        registerId(t.id);
        registerCode(t.trainCode);
        if (
          t.trainStatus === 'EM_DESCARGA' ||
          t.trainStatus === 'CONCLUIDO' ||
          t.shiftDocStatus === 'ACEITE' ||
          Boolean(t.acceptanceTime?.trim())
        ) {
          const c = (t.trainCode || '').trim().toUpperCase();
          if (c && !priorAcceptedCodes.has(c)) targetAcceptedCodes.add(c);
        }
      }
    });

    (target.railwayItems || []).forEach((item) => {
      const codeUpper = (item.trainCode || '').trim().toUpperCase();
      const origUpper = (item.originalTrainCode || '').trim().toUpperCase();
      const matchedTrain = allTrains.find(
        (t) =>
          !t.archivedFromDeletedReport &&
          ((item.trainId && t.id === item.trainId) ||
            (codeUpper && t.trainCode.trim().toUpperCase() === codeUpper) ||
            (origUpper && t.trainCode.trim().toUpperCase() === origUpper))
      );

      if (
        isOwnedByOtherOrEarlierReport(
          item.trainId,
          item.id,
          item.trainCode,
          item.originalTrainCode,
          matchedTrain
        )
      ) {
        return;
      }

      registerId(item.trainId);
      registerId(item.id);
      registerCode(item.trainCode);
      registerCode(item.originalTrainCode);
      if (item.docStatus === 'ACEITE') {
        if (codeUpper && !priorAcceptedCodes.has(codeUpper)) targetAcceptedCodes.add(codeUpper);
        if (origUpper && !priorAcceptedCodes.has(origUpper)) targetAcceptedCodes.add(origUpper);
      }
    });

    // Lotes de aceite iniciados exclusivamente neste relatório excluído
    const codesInOtherReportsRailwayItems = new Set<string>();
    remainingReports.forEach((rep) => {
      (rep.railwayItems || []).forEach((item) => {
        const c = (item.trainCode || '').trim().toUpperCase();
        const orig = (item.originalTrainCode || '').trim().toUpperCase();
        if (c) codesInOtherReportsRailwayItems.add(c);
        if (orig) codesInOtherReportsRailwayItems.add(orig);
      });
    });

    (target.acceptanceLots || []).forEach((lot) => {
      const c = (lot.trainCode || '').trim().toUpperCase();
      if (!c) return;
      if (priorReportTrainCodes.has(c) || priorAcceptedCodes.has(c)) return;
      if (targetTrainCodes.has(c) || !codesInOtherReportsRailwayItems.has(c)) {
        targetTrainCodes.add(c);
        targetAcceptedCodes.add(c);
      }
    });

    const matchesTargetTrain = (t: TrainForecast): boolean => {
      if (t.archivedFromDeletedReport) return false;
      if (isOwnedByOtherOrEarlierReport(t.id, undefined, t.trainCode, undefined, t)) {
        return false;
      }
      if (t.shiftReportId === reportId) return true;
      if (targetTrainIds.has(t.id)) return true;
      const codeUpper = (t.trainCode || '').trim().toUpperCase();
      if (codeUpper && targetTrainCodes.has(codeUpper)) return true;
      return false;
    };

    allTrains.forEach((t) => {
      if (matchesTargetTrain(t)) {
        registerId(t.id);
        registerCode(t.trainCode);
        if (
          t.trainStatus === 'EM_DESCARGA' ||
          t.trainStatus === 'CONCLUIDO' ||
          t.shiftDocStatus === 'ACEITE' ||
          Boolean(t.acceptanceTime?.trim())
        ) {
          const c = (t.trainCode || '').trim().toUpperCase();
          if (c && !priorAcceptedCodes.has(c)) targetAcceptedCodes.add(c);
        }
      }
    });

    // 2. Remove os cards da Gestão Ferroviária apenas dos trens iniciados pelo relatório excluído;
    //    preserva no Consolidado de Comparativos os que já possuem saída, pesagem, anomalia/quebra ou conclusão.
    const nowIso = new Date().toISOString();
    let archivedCount = 0;
    let removedCount = 0;

    const nextTrains: TrainForecast[] = [];
    allTrains.forEach((t) => {
      if (!matchesTargetTrain(t)) {
        // Caso o trem preservado estivesse com shiftReportId apontando para o rascunho excluído,
        // restaura automaticamente o vínculo com o relatório anterior de origem.
        if (!t.archivedFromDeletedReport && t.shiftReportId === reportId) {
          const priorId = resolveFallbackPriorReportId(t);
          nextTrains.push(priorId ? { ...t, shiftReportId: priorId } : { ...t, shiftReportId: undefined });
        } else {
          nextTrains.push(t);
        }
        return;
      }

      if (hasComparativeOperationalRecords(t)) {
        archivedCount += 1;
        nextTrains.push({
          ...t,
          archivedFromDeletedReport: true,
          archivedFromReportAt: nowIso,
          archivedFromReportNumber: target.reportNumber || reportId,
        });
      } else {
        removedCount += 1;
      }
    });

    // 3. Remove aceites e referências apenas dos trens efetivamente excluídos nos relatórios restantes
    //    (ex.: relatórios posteriores que haviam herdado um trem iniciado no relatório antigo excluído).
    const allRemovedCodes = Array.from(targetTrainCodes);
    const nextReports = remainingReports.map((rep) => {
      if (allRemovedCodes.length === 0 && targetTrainIds.size === 0 && targetAcceptedCodes.size === 0) {
        return rep;
      }

      const cleanedLots = (rep.acceptanceLots || []).filter((lot) => {
        const c = (lot.trainCode || '').trim().toUpperCase();
        return !c || !targetAcceptedCodes.has(c);
      });

      const cleanedRailwayItems = (rep.railwayItems || [])
        .filter((item) => {
          const itemIdClean = (item.id || '').replace(/^item-(ant|dis)-/, '');
          const itemTrainId = item.trainId || '';
          const itemCode = (item.trainCode || '').trim().toUpperCase();
          const origCode = (item.originalTrainCode || '').trim().toUpperCase();
          if (itemTrainId && targetTrainIds.has(itemTrainId)) return false;
          if (itemIdClean && targetTrainIds.has(itemIdClean)) return false;
          if (itemCode && targetTrainCodes.has(itemCode)) return false;
          if (origCode && targetTrainCodes.has(origCode)) return false;
          return true;
        })
        .map((item) => ({
          ...item,
          acceptanceLots: (item.acceptanceLots || []).filter((lot) => {
            const c = (lot.trainCode || '').trim().toUpperCase();
            return !c || !targetAcceptedCodes.has(c);
          }),
        }));

      const mergedDeletedCodes = Array.from(
        new Set([...(rep.deletedTrainCodes || []), ...allRemovedCodes])
      );

      return {
        ...rep,
        acceptanceLots: cleanedLots,
        railwayItems: cleanedRailwayItems,
        deletedTrainCodes: mergedDeletedCodes,
      };
    });

    const nextCycles = latestStateRef.current.operationalCycles;

    if (operationalSyncTimerRef.current) {
      clearTimeout(operationalSyncTimerRef.current);
      operationalSyncTimerRef.current = null;
    }
    skipNextOperationalEffectRef.current = true;
    latestStateRef.current = {
      ...latestStateRef.current,
      shiftReports: nextReports,
      trains: nextTrains,
    };
    setShiftReports(nextReports);
    setTrains(nextTrains);
    runTrackedDbWrite(saveAllOperationalStateToDb(nextReports, nextCycles, nextTrains));
    logUserAction(
      'RELATORIO_TURNO',
      'EXCLUIR_RELATORIO_TURNO',
      `Relatório excluído: ${target.reportNumber || reportId} (${target.date || ''} ${target.shiftHorario || ''}) — ${removedCount} composição(ões) removida(s) e ${archivedCount} comparativo(s) preservado(s) no Consolidado`,
      target.reportNumber || reportId
    );
    showToast(
      archivedCount > 0
        ? `Relatório excluído. Cards e aceites deste relatório removidos; ${archivedCount} comparativo(s) com registros preservado(s) no Consolidado de Comparativos.`
        : removedCount > 0
        ? 'Relatório excluído junto aos cards da Gestão Ferroviária iniciados nele.'
        : 'Relatório excluído. Os cards de trens iniciados em relatórios anteriores foram mantidos na Gestão Ferroviária.',
      'info'
    );
  };

  // BALANÇA: Give OK Documentação
  const giveOkDoc = (trainId: string, operatorName: string) => {
    const target = latestStateRef.current.trains.find((t) => t.id === trainId);
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);
    setTrains((prev) =>
      prev.map((t) => {
        if (t.id === trainId) {
          return {
            ...t,
            docStatus: 'OK_DOCUMENTACAO',
            balancaOkDocAt: nowStr,
            balancaOkDocBy: operatorName,
          };
        }
        return t;
      })
    );
    logUserAction(
      'GESTAO_FERROVIARIA',
      'OK_DOCUMENTACAO',
      `Documentação liberada para trem ${target?.trainCode || trainId} por ${operatorName}`,
      target?.trainCode || trainId
    );
  };

  // BALANÇA: Give OK Listagem (after checking FIPS sequential ordering)
  const giveOkList = (trainId: string, operatorName: string) => {
    const target = latestStateRef.current.trains.find((t) => t.id === trainId);
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);
    setTrains((prev) =>
      prev.map((t) => {
        if (t.id === trainId) {
          return {
            ...t,
            listStatus: 'OK_LISTAGEM',
            balancaOkListAt: nowStr,
            balancaOkListBy: operatorName,
          };
        }
        return t;
      })
    );
    logUserAction(
      'GESTAO_FERROVIARIA',
      'OK_LISTAGEM',
      `Listagem sequencial liberada para trem ${target?.trainCode || trainId} por ${operatorName}`,
      target?.trainCode || trainId
    );
  };

  // BALANÇA: Update wagon weighing in real-time descarga comparative
  const updateWagonWeighing = (
    trainId: string,
    wagonId: string,
    grossWeightKg: number,
    hasDeparted: boolean,
    inspectionStatus: InspectionStatus,
    inspectionNote?: string
  ) => {
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);

    setTrains((prev) =>
      prev.map((t) => {
        if (t.id === trainId) {
          const updatedWagons = t.wagons.map((w) => {
            if (w.id === wagonId) {
              const netWeightKg = Math.max(0, grossWeightKg - w.tareKg);
              const varianceKg = netWeightKg - w.nominalWeightKg;

              return {
                ...w,
                grossTerminalWeightKg: grossWeightKg,
                netWeightKg,
                varianceKg,
                isDischarged: grossWeightKg > 0,
                hasDeparted: hasDeparted,
                dischargedAt: grossWeightKg > 0 ? (w.dischargedAt || nowStr) : undefined,
                inspectionStatus,
                inspectionNote: inspectionNote || w.inspectionNote,
              };
            }
            return w;
          });

          // Check if train should move to EM_DESCARGA or CONCLUIDO
          const dischargedCount = updatedWagons.filter((w) => w.isDischarged).length;
          let trainStatus = t.trainStatus;
          const isAntecipacao =
            t.shiftDocStatus === 'ANTECIPAÇÃO' ||
            (t.trainStatus !== 'EM_DESCARGA' && t.trainStatus !== 'CONCLUIDO' && !t.acceptanceTime);

          if (dischargedCount === updatedWagons.length && updatedWagons.length > 0) {
            trainStatus = 'CONCLUIDO';
          } else if (!isAntecipacao && t.trainStatus !== 'CONCLUIDO' && dischargedCount > 0) {
            trainStatus = 'EM_DESCARGA';
          }

          return {
            ...t,
            trainStatus,
            wagons: updatedWagons,
          };
        }
        return t;
      })
    );
  };

  // Update single cell in Comparativo Digital
  const updateWagonComparativoCell = (
    trainId: string,
    wagonId: string,
    updates: Partial<WagonItem>
  ) => {
    setTrains((prev) =>
      prev.map((t) => {
        if (t.id === trainId) {
          const updatedWagons = t.wagons.map((w) => {
            if (w.id === wagonId) {
              const newGrossTerminal =
                'grossTerminalWeightKg' in updates
                  ? updates.grossTerminalWeightKg
                  : w.grossTerminalWeightKg;

              const newTareTerminal =
                'tareTerminalKg' in updates
                  ? updates.tareTerminalKg
                  : w.tareTerminalKg;

              const newGrossOrigin =
                'grossOriginWeightKg' in updates
                  ? updates.grossOriginWeightKg
                  : w.grossOriginWeightKg;

              const newTareOrigin =
                'tareOriginKg' in updates
                  ? updates.tareOriginKg
                  : w.tareOriginKg;

              const tareUsed = newTareTerminal || newTareOrigin || w.tareKg;

              let netWeightKg: number | undefined = undefined;
              if (newGrossTerminal !== undefined && newGrossTerminal > 0) {
                netWeightKg = Math.max(0, newGrossTerminal - tareUsed);
              }

              let varianceKg: number | undefined = undefined;
              if (newGrossTerminal !== undefined && newGrossOrigin !== undefined) {
                varianceKg = newGrossTerminal - newGrossOrigin;
              }

              return {
                ...w,
                ...updates,
                grossTerminalWeightKg: newGrossTerminal,
                tareTerminalKg: newTareTerminal,
                grossOriginWeightKg: newGrossOrigin,
                tareOriginKg: newTareOrigin,
                netWeightKg,
                varianceKg,
              };
            }
            return w;
          });

          const isCompOk = isTrainComparativoOk({
            wagons: updatedWagons,
            railroad: t.railroad,
            client: t.client,
          });

          return {
            ...t,
            comparativoStatus: isCompOk ? 'REALIZADA' : 'NÃO REALIZADA',
            wagons: updatedWagons,
          };
        }
        return t;
      })
    );
  };

  // Batch update all wagons for a train
  const batchUpdateWagons = (trainId: string, updatedWagons: WagonItem[]) => {
    setTrains((prev) =>
      prev.map((t) => {
        if (t.id === trainId) {
          const dischargedCount = updatedWagons.filter((w) => w.isDischarged).length;
          let trainStatus = t.trainStatus;
          const isAntecipacao =
            t.shiftDocStatus === 'ANTECIPAÇÃO' ||
            (t.trainStatus !== 'EM_DESCARGA' && t.trainStatus !== 'CONCLUIDO' && !t.acceptanceTime);

          if (dischargedCount === updatedWagons.length && updatedWagons.length > 0) {
            trainStatus = 'CONCLUIDO';
          } else if (!isAntecipacao && t.trainStatus !== 'CONCLUIDO' && dischargedCount > 0) {
            trainStatus = 'EM_DESCARGA';
          }

          const wagonsClient = updatedWagons.find(
            (w) => w.client && w.client !== 'ANALISAR' && w.client !== '(ANALISAR)'
          )?.client;
          const wagonsOrigin = updatedWagons.find(
            (w) => w.originName && w.originName !== 'ANALISAR' && w.originName !== '(ANALISAR)'
          )?.originName;

          const isCompOk = isTrainComparativoOk({
            wagons: updatedWagons,
            railroad: t.railroad,
            client: wagonsClient || t.client,
          });

          return {
            ...t,
            ...(wagonsClient ? { client: wagonsClient } : {}),
            ...(wagonsOrigin ? { origin: wagonsOrigin } : {}),
            wagonsCount: isCompOk ? updatedWagons.length : (updatedWagons.length > 0 ? updatedWagons.length : t.wagonsCount),
            trainStatus,
            comparativoStatus: isCompOk ? 'REALIZADA' : 'NÃO REALIZADA',
            wagons: updatedWagons,
          };
        }
        return t;
      })
    );

    // Sync matching acceptance lots & railwayItems in shift reports with wagons client, origin and comparativo count
    setShiftReports((prevReports) => {
      const targetTrain = trains.find((tr) => tr.id === trainId);
      if (!targetTrain) return prevReports;
      const codeUpper = targetTrain.trainCode.trim().toUpperCase();

      const wagonsClient = updatedWagons.find(
        (w) => w.client && w.client !== 'ANALISAR' && w.client !== '(ANALISAR)'
      )?.client;
      const wagonsOrigin = updatedWagons.find(
        (w) => w.originName && w.originName !== 'ANALISAR' && w.originName !== '(ANALISAR)'
      )?.originName;

      const isCompDone = isTrainComparativoOk({
        wagons: updatedWagons,
        railroad: targetTrain.railroad,
        client: wagonsClient || targetTrain.client,
      });
      const nextCompStatus: 'REALIZADA' | 'NÃO REALIZADA' = isCompDone ? 'REALIZADA' : 'NÃO REALIZADA';

      const updatedTrainSnapshot: TrainForecast = {
        ...targetTrain,
        ...(wagonsClient ? { client: wagonsClient } : {}),
        ...(wagonsOrigin ? { origin: wagonsOrigin } : {}),
        wagonsCount: isCompDone
          ? updatedWagons.length
          : updatedWagons.length > 0
            ? updatedWagons.length
            : targetTrain.wagonsCount,
        comparativoStatus: nextCompStatus,
        wagons: updatedWagons,
      };

      const isAcceptedTrain =
        targetTrain.trainStatus === 'EM_DESCARGA' ||
        targetTrain.shiftDocStatus === 'ACEITE' ||
        Boolean(targetTrain.acceptanceTime?.trim());
      const builtLots = isAcceptedTrain
        ? buildAcceptanceLotsFromTrain(
            updatedTrainSnapshot,
            targetTrain.acceptanceDate,
            targetTrain.acceptanceTime
          )
        : [];

      return prevReports.map((report) => {
        let changed = false;
        let currentLots = [...(report.acceptanceLots || [])];

        if (!report.isFinalized && isAcceptedTrain && builtLots.length > 0) {
          const matchingLots = currentLots.filter(
            (lot) => lot.trainCode.trim().toUpperCase() === codeUpper
          );
          const hasIncompleteExisting =
            matchingLots.length === 0 ||
            matchingLots.every(
              (lot) => !lot.client?.trim() || !lot.originName?.trim() || !lot.cnpjTransbordo?.trim()
            );
          const builtHasUsefulData = builtLots.some(
            (lot) => lot.client?.trim() || lot.originName?.trim() || lot.cnpjTransbordo?.trim()
          );

          if (hasIncompleteExisting && builtHasUsefulData) {
            const otherLots = currentLots.filter(
              (lot) => lot.trainCode.trim().toUpperCase() !== codeUpper
            );
            currentLots = [...builtLots, ...otherLots];
            changed = true;
          } else {
            currentLots = currentLots.map((lot) => {
              if (lot.trainCode.trim().toUpperCase() === codeUpper) {
                const nextClient = lot.client || wagonsClient || '';
                const nextOrigin = lot.originName || wagonsOrigin || '';
                if (nextClient !== lot.client || nextOrigin !== lot.originName) {
                  changed = true;
                  return {
                    ...lot,
                    client: nextClient,
                    originName: nextOrigin,
                  };
                }
              }
              return lot;
            });
          }
        } else {
          currentLots = currentLots.map((lot) => {
            if (lot.trainCode.trim().toUpperCase() === codeUpper) {
              const nextClient = wagonsClient || lot.client;
              const nextOrigin = wagonsOrigin || lot.originName;
              if (nextClient !== lot.client || nextOrigin !== lot.originName) {
                changed = true;
                return {
                  ...lot,
                  client: nextClient,
                  originName: nextOrigin,
                };
              }
            }
            return lot;
          });
        }

        const railwayItems = (report.railwayItems || []).map((item) => {
          const matchesItem =
            (item.trainId && item.trainId === targetTrain.id) ||
            item.trainCode.trim().toUpperCase() === codeUpper;
          if (matchesItem) {
            const nextClient = wagonsClient || item.client;
            const nextWagonsCount = isCompDone ? updatedWagons.length : item.wagonsCount;
            if (
              nextClient !== item.client ||
              item.comparativoStatus !== nextCompStatus ||
              item.wagonsCount !== nextWagonsCount
            ) {
              changed = true;
              return {
                ...item,
                client: nextClient,
                comparativoStatus: nextCompStatus,
                wagonsCount: nextWagonsCount,
              };
            }
          }
          return item;
        });

        return changed ? { ...report, acceptanceLots: currentLots, railwayItems } : report;
      });
    });
  };

  // Demo helper: Quick simulate batch weighing for test drives
  const quickSimulateDischarge = (trainId: string, countToSimulate: number) => {
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);
    setTrains((prev) =>
      prev.map((t) => {
        if (t.id === trainId) {
          let countDone = 0;
          const updatedWagons = t.wagons.map((w) => {
            if (!w.isDischarged && countDone < countToSimulate) {
              countDone++;
              const variation = Math.floor(Math.random() * 800) - 400;
              const grossWeightKg = w.nominalWeightKg + w.tareKg + variation;
              const netWeightKg = grossWeightKg - w.tareKg;
              const varianceKg = netWeightKg - w.nominalWeightKg;

              return {
                ...w,
                grossTerminalWeightKg: grossWeightKg,
                netWeightKg,
                varianceKg,
                isDischarged: true,
                dischargedAt: nowStr,
              };
            }
            return w;
          });

          const totalDischarged = updatedWagons.filter((w) => w.isDischarged).length;
          const isAntecipacao =
            t.shiftDocStatus === 'ANTECIPAÇÃO' ||
            (t.trainStatus !== 'EM_DESCARGA' && t.trainStatus !== 'CONCLUIDO' && !t.acceptanceTime);

          let trainStatus = t.trainStatus;
          if (totalDischarged === updatedWagons.length && updatedWagons.length > 0) {
            trainStatus = 'CONCLUIDO';
          } else if (!isAntecipacao) {
            trainStatus = 'EM_DESCARGA';
          }

          return {
            ...t,
            trainStatus,
            wagons: updatedWagons,
          };
        }
        return t;
      })
    );
  };

  // FIPS: Update locomotive sequence and ordered wagon list
  const updateTrainSequence = (trainId: string, locomotives: Locomotive[], wagons: WagonItem[]) => {
    setTrains((prev) =>
      prev.map((t) => {
        if (t.id === trainId) {
          // Re-index sequences strictly 1..N
          const reindexedWagons = wagons.map((w, idx) => ({
            ...w,
            sequence: idx + 1,
          }));

          return {
            ...t,
            locomotives,
            wagons: reindexedWagons,
            wagonsCount: reindexedWagons.length,
            listStatus: t.listStatus === 'OK_LISTAGEM' ? 'OK_LISTAGEM' : 'EM_ANALISE_BALANCA',
          };
        }
        return t;
      })
    );
  };

  // FIPS: Add Caco (fill-in empty wagon) or Madrinha (adapter wagon)
  const addCacoOrMadrinha = (
    trainId: string,
    positionIndex: number,
    type: 'CACO' | 'MADRINHA',
    wagonNumber: string,
    note?: string
  ) => {
    setTrains((prev) =>
      prev.map((t) => {
        if (t.id === trainId) {
          const newWagon: WagonItem = {
            id: `${t.trainCode}-extra-${Date.now()}`,
            sequence: positionIndex + 1,
            wagonNumber: wagonNumber.toUpperCase().trim() || `${type}-${Math.floor(100000 + Math.random() * 900000)}`,
            wagonType: type,
            commodity: type === 'CACO' ? 'VAZIO (CACO)' : 'VAGÃO MADRINHA (ACOPLAMENTO)',
            nominalWeightKg: type === 'CACO' ? 0 : 25000,
            tareKg: 22000,
            isDischarged: false,
            hasDeparted: false,
            inspectionStatus: 'OK',
            inspectionNote: note || (type === 'CACO' ? 'Vagão Caco inserido pela FIPS' : 'Vagão Madrinha de acoplamento inserido pela FIPS'),
          };

          const newWagons = [...t.wagons];
          newWagons.splice(positionIndex, 0, newWagon);

          // Reindex
          const reindexed = newWagons.map((w, idx) => ({
            ...w,
            sequence: idx + 1,
          }));

          return {
            ...t,
            wagons: reindexed,
            wagonsCount: reindexed.length,
            listStatus: 'EM_ANALISE_BALANCA',
          };
        }
        return t;
      })
    );
  };

  // FIPS: Add train forecast directly
  const addTrainForecast = (
    trainData: Omit<TrainForecast, 'id' | 'createdAt' | 'docStatus' | 'listStatus' | 'trainStatus' | 'locomotives' | 'wagons'>
  ) => {
    const trainId = `train-fips-${Date.now()}`;
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);

    const count = Number(trainData.wagonsCount) > 0 ? Number(trainData.wagonsCount) : 0;

    const newTrain: TrainForecast = {
      ...trainData,
      id: trainId,
      docStatus: 'PENDENTE',
      listStatus: 'AGUARDANDO_FIPS',
      trainStatus: 'EM_VIAGEM',
      comparativoStatus: 'NÃO REALIZADA',
      createdAt: nowStr,
      locomotives: [
        { id: `loc-${Date.now()}-1`, code: 'AC44i #7700', model: 'AC44i', position: 'CABECEIRA' }
      ],
      wagons: [],
    };

    setTrains((prev) => [newTrain, ...prev]);
    logUserAction(
      'GESTAO_FERROVIARIA',
      'CRIAR_PREVISAO_TREM',
      `Nova previsão cadastrada: trem ${newTrain.trainCode} (${newTrain.terminalUnit || 'TEG'}, ${count} vagões, ${newTrain.commodity})`,
      newTrain.trainCode
    );
  };

  const acceptTrainForecast = (
    trainCodeOrId: string,
    acceptanceDate: string,
    acceptanceTime: string
  ) => {
    const inputTrimmed = trainCodeOrId.trim();
    const inputUpper = inputTrimmed.toUpperCase();
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);

    const foundTrain = trains.find(
      (t) => t.id === inputTrimmed || t.trainCode.trim().toUpperCase() === inputUpper
    );
    const resolvedTrainCode = (foundTrain?.trainCode || inputTrimmed).trim().toUpperCase();
    const isCompDone = foundTrain ? isTrainComparativoOk(foundTrain) : false;
    const compStatus: 'REALIZADA' | 'NÃO REALIZADA' = isCompDone ? 'REALIZADA' : 'NÃO REALIZADA';

    const tUnit =
      foundTrain?.terminalUnit || (foundTrain?.terminalId === 'term-teag' ? 'TEAG' : 'TEG');
    const tRailroad = (foundTrain?.railroad || '').trim();
    const tCommodity = foundTrain?.commodity || (tUnit === 'TEAG' ? 'Açúcar VHP' : 'Soja em Grãos');
    const tWagons = isCompDone && foundTrain
      ? foundTrain.wagons.length
      : foundTrain?.wagonsCount || foundTrain?.wagons?.length || 0;

    // Constrói os lotes iniciais de Detalhamento de Aceite diretamente dos dados do Comparativo do trem
    const comparativeLots: TrainAcceptanceLot[] = foundTrain
      ? buildAcceptanceLotsFromTrain(foundTrain, acceptanceDate, acceptanceTime)
      : [
          {
            id: `lot-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            terminalUnit: tUnit,
            trainCode: resolvedTrainCode,
            date: acceptanceDate,
            acceptanceTime: acceptanceTime,
            product: normalizeAcceptanceProduct(tCommodity, tUnit),
            railroad: tRailroad.toUpperCase(),
            client: '',
            wagonsCount: tWagons,
            cnpjTransbordo: '',
            originName: '',
            transshipmentTerminal: '',
          },
        ];

    const derivedClients = Array.from(
      new Set(comparativeLots.map((l) => l.client.trim()).filter(Boolean))
    );
    const derivedClientStr =
      derivedClients.length > 0 ? derivedClients.join('/') : (foundTrain?.client || '');

    // 1. Compute updated trains synchronously
    const currentTrains = latestStateRef.current.trains;
    const nextTrains = currentTrains.map((train) => {
      const isMatch =
        (foundTrain && train.id === foundTrain.id) ||
        train.id === inputTrimmed ||
        train.trainCode.trim().toUpperCase() === resolvedTrainCode;
      if (isMatch) {
        const trainCompDone = isTrainComparativoOk(train);
        const resolvedWagonsCount = trainCompDone
          ? train.wagons.length
          : train.wagonsCount || train.wagons?.length || 0;
        return {
          ...train,
          trainStatus: 'EM_DESCARGA' as const,
          docStatus: 'OK_DOCUMENTACAO' as const,
          shiftDocStatus: 'ACEITE' as const,
          acceptanceTime: acceptanceTime,
          acceptanceDate: acceptanceDate,
          comparativoStatus: (trainCompDone ? 'REALIZADA' : 'NÃO REALIZADA') as 'REALIZADA' | 'NÃO REALIZADA',
          conferenceStatus: 'REALIZADA' as const,
          typingStatus: 'REALIZADA' as const,
          confrontationStatus: 'REALIZADA' as const,
          dockingTime: acceptanceTime,
          wagonsCount: resolvedWagonsCount,
          ...(derivedClientStr ? { client: derivedClientStr } : {}),
        };
      }
      return train;
    });

    // 2. Compute updated open (non-finalized) shiftReports synchronously
    const prevReports = latestStateRef.current.shiftReports;
    let nextReports = prevReports;

    if (prevReports && prevReports.length > 0) {
      const openReports = prevReports
        .filter((r) => !r.isFinalized)
        .sort((a, b) => {
          const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return tB - tA;
        });

      // Se não houver nenhum relatório de turno em aberto, não altera relatórios finalizados históricos;
      // o próximo relatório iniciado puxará automaticamente o trem em ACEITE + detalhamento do comparativo.
      if (openReports.length > 0) {
        const currentOpenReportId = openReports[0].id;

        const matchesRailwayItem = (item: ShiftReport['railwayItems'][number]) => {
          if (
            foundTrain?.id &&
            (item.trainId === foundTrain.id ||
              item.id === `item-ant-${foundTrain.id}` ||
              item.id === `item-dis-${foundTrain.id}`)
          ) {
            return true;
          }
          const itemCode = (item.trainCode || '').trim().toUpperCase();
          if (itemCode === resolvedTrainCode) return true;
          if (
            item.originalTrainCode &&
            item.originalTrainCode.trim().toUpperCase() === resolvedTrainCode
          ) {
            return true;
          }
          return false;
        };

        nextReports = prevReports.map((report) => {
          if (report.isFinalized) return report;

          const isCurrentOpen = report.id === currentOpenReportId;
          const hasMatchingTrain = (report.railwayItems || []).some(matchesRailwayItem);

          if (!isCurrentOpen && !hasMatchingTrain) return report;

          const railwayItems = [...(report.railwayItems || [])];
          const itemIdx = railwayItems.findIndex(matchesRailwayItem);

          if (itemIdx >= 0) {
            railwayItems[itemIdx] = {
              ...railwayItems[itemIdx],
              trainId: railwayItems[itemIdx].trainId || foundTrain?.id,
              originalTrainCode: railwayItems[itemIdx].originalTrainCode || resolvedTrainCode,
              trainCode: resolvedTrainCode,
              docStatus: 'ACEITE',
              comparativoStatus: compStatus,
              dockingTime: acceptanceTime,
              docArrivalTime:
                railwayItems[itemIdx].docArrivalTime || `${acceptanceDate} ${acceptanceTime}`,
              conferenceStatus: 'REALIZADA',
              typingStatus: 'REALIZADA',
              confrontationStatus: 'REALIZADA',
              terminalUnit: tUnit,
              commodity: railwayItems[itemIdx].commodity || tCommodity,
              railroad: railwayItems[itemIdx].railroad || tRailroad,
              client: derivedClientStr || railwayItems[itemIdx].client,
              wagonsCount: isCompDone
                ? tWagons
                : railwayItems[itemIdx].wagonsCount || tWagons,
            };
          } else if (isCurrentOpen) {
            railwayItems.unshift({
              id: `item-acc-${Date.now()}`,
              trainId: foundTrain?.id,
              originalTrainCode: resolvedTrainCode,
              terminalUnit: tUnit,
              docArrivalTime: `${acceptanceDate} ${acceptanceTime}`,
              trainCode: resolvedTrainCode,
              docStatus: 'ACEITE',
              dockingTime: acceptanceTime,
              conferenceStatus: 'REALIZADA',
              typingStatus: 'REALIZADA',
              confrontationStatus: 'REALIZADA',
              comparativoStatus: compStatus,
              client: derivedClientStr,
              railroad: tRailroad,
              wagonsCount: tWagons,
              commodity: tCommodity,
            });
          }

          // Acceptance lots sincronizados com o relatório de turno a partir dos dados do Comparativo
          const existingLots = report.acceptanceLots || [];
          const existingForTrain = existingLots.filter(
            (l) => l.trainCode.trim().toUpperCase() === resolvedTrainCode
          );
          const otherLots = existingLots.filter(
            (l) => l.trainCode.trim().toUpperCase() !== resolvedTrainCode
          );

          let updatedLots: TrainAcceptanceLot[];
          if (existingForTrain.length === 0) {
            updatedLots = [...comparativeLots, ...otherLots];
          } else {
            const allExistingIncomplete = existingForTrain.every(
              (l) => !l.client?.trim() || !l.originName?.trim() || !l.cnpjTransbordo?.trim()
            );
            const comparativeHasDetails = comparativeLots.some(
              (l) => l.client?.trim() || l.originName?.trim() || l.cnpjTransbordo?.trim()
            );

            if (allExistingIncomplete && comparativeHasDetails) {
              updatedLots = [...comparativeLots, ...otherLots];
            } else {
              const syncedExisting = existingForTrain.map((lot, idx) => {
                const compRef = comparativeLots[idx] || comparativeLots[0];
                return {
                  ...lot,
                  acceptanceTime: acceptanceTime,
                  date: acceptanceDate,
                  terminalUnit: tUnit,
                  railroad: lot.railroad || compRef?.railroad || tRailroad.toUpperCase(),
                  product: lot.product || compRef?.product || normalizeAcceptanceProduct(tCommodity, tUnit),
                  client: lot.client || compRef?.client || '',
                  originName: lot.originName || compRef?.originName || '',
                  cnpjTransbordo: lot.cnpjTransbordo || compRef?.cnpjTransbordo || '',
                  wagonsCount: lot.wagonsCount || compRef?.wagonsCount || tWagons,
                };
              });
              updatedLots = [...syncedExisting, ...otherLots];
            }
          }

          return {
            ...report,
            railwayItems,
            acceptanceLots: updatedLots,
            updatedAt: nowStr,
          };
        });
      }
    }

    if (operationalSyncTimerRef.current) {
      clearTimeout(operationalSyncTimerRef.current);
      operationalSyncTimerRef.current = null;
    }

    skipNextOperationalEffectRef.current = true;
    latestStateRef.current = {
      ...latestStateRef.current,
      trains: nextTrains,
      shiftReports: nextReports,
    };
    setTrains(nextTrains);
    setShiftReports(nextReports);

    // Persiste atomicamente no RTDB ANTES de gravar log de auditoria
    runTrackedDbWrite(
      saveAllOperationalStateToDb(
        nextReports,
        latestStateRef.current.operationalCycles,
        nextTrains
      )
    );

    logUserAction(
      'GESTAO_FERROVIARIA',
      'ACEITE_TREM',
      `Aceite registrado para trem ${resolvedTrainCode} em ${acceptanceDate} às ${acceptanceTime}`,
      resolvedTrainCode
    );
  };

  const acceptCacoForecast = (cacoData: {
    terminalUnit: 'TEG' | 'TEAG';
    trainCode: string;
    wagonsCount: number;
    commodity: string;
    railroad: string;
    client?: string;
    acceptanceDate: string;
    acceptanceTime: string;
  }) => {
    const codeUpper = cacoData.trainCode.trim().toUpperCase();
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);

    const prevReports = latestStateRef.current.shiftReports;
    const openReportsForCaco = (prevReports || [])
      .filter((r) => !r.isFinalized)
      .sort((a, b) => {
        const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return tB - tA;
      });
    const currentOpenIdForCaco = openReportsForCaco.length > 0 ? openReportsForCaco[0].id : undefined;

    const newCacoTrain: TrainForecast = {
      id: `caco-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      trainCode: codeUpper,
      railroad: cacoData.railroad,
      terminalUnit: cacoData.terminalUnit,
      terminalId: cacoData.terminalUnit === 'TEG' ? 'term-teg' : 'term-teag',
      terminalName: cacoData.terminalUnit === 'TEG' ? 'TEG - Terminal Exportador de Grãos' : 'TEAG - Terminal Exportador de Açúcar',
      estimatedTonnageTn: cacoData.wagonsCount * 100,
      wagonsCount: cacoData.wagonsCount,
      commodity: cacoData.commodity,
      origin: 'Pátio Manobra (CACO)',
      eta: cacoData.acceptanceTime,
      dockingTime: cacoData.acceptanceTime,
      acceptanceTime: cacoData.acceptanceTime,
      acceptanceDate: cacoData.acceptanceDate,
      docStatus: 'OK_DOCUMENTACAO',
      shiftDocStatus: 'ACEITE',
      shiftReportId: currentOpenIdForCaco,
      listStatus: 'OK_LISTAGEM',
      trainStatus: 'EM_DESCARGA',
      comparativoStatus: 'NÃO REALIZADA',
      conferenceStatus: 'REALIZADA',
      typingStatus: 'REALIZADA',
      confrontationStatus: 'REALIZADA',
      client: cacoData.client || '',
      locomotives: [],
      wagons: Array.from({ length: cacoData.wagonsCount }).map((_, i) => ({
        id: `caco-w-${Date.now()}-${i}`,
        sequence: i + 1,
        wagonNumber: '', // Em branco para o usuário inserir dados vagão por vagão manualmente
        wagonType: 'CACO' as const,
        commodity: cacoData.commodity,
        nominalWeightKg: 0,
        tareKg: 0,
        grossOriginWeightKg: undefined,
        tareOriginKg: undefined,
        grossTerminalWeightKg: undefined,
        tareTerminalKg: undefined,
        netWeightKg: 0,
        varianceKg: undefined,
        isDischarged: false,
        hasDeparted: false,
        inspectionStatus: 'OK' as const,
        inspectionNote: '',
        observation: '',
        originName: 'ANALISAR',
        optionNumber: undefined,
        client: cacoData.client ? cacoData.client : 'ANALISAR',
      })),
      createdAt: nowStr,
    };

    // 1. Compute nextTrains synchronously
    const nextTrains = [newCacoTrain, ...latestStateRef.current.trains];

    // 2. Compute nextReports synchronously (update open shift report if any)
    let nextReports = prevReports;

    if (currentOpenIdForCaco) {
      const currentOpenId = currentOpenIdForCaco;
      if (currentOpenId) {
        nextReports = prevReports.map((report) => {
          if (report.id !== currentOpenId) return report;

          const railwayItems = [...(report.railwayItems || [])];
          railwayItems.push({
            id: `item-caco-${Date.now()}`,
            trainId: newCacoTrain.id,
            originalTrainCode: codeUpper,
            terminalUnit: cacoData.terminalUnit,
            docArrivalTime: `${cacoData.acceptanceDate} ${cacoData.acceptanceTime}`,
            trainCode: codeUpper,
            docStatus: 'ACEITE',
            dockingTime: cacoData.acceptanceTime,
            conferenceStatus: 'REALIZADA',
            typingStatus: 'REALIZADA',
            confrontationStatus: 'REALIZADA',
            comparativoStatus: 'NÃO REALIZADA',
            client: cacoData.client || '',
            railroad: cacoData.railroad,
            wagonsCount: cacoData.wagonsCount,
            commodity: cacoData.commodity,
          });

          const currentLots = [...(report.acceptanceLots || [])];
          currentLots.push({
            id: `lot-caco-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            terminalUnit: cacoData.terminalUnit,
            trainCode: codeUpper,
            date: cacoData.acceptanceDate,
            acceptanceTime: cacoData.acceptanceTime,
            product: normalizeAcceptanceProduct(cacoData.commodity, cacoData.terminalUnit),
            railroad: cacoData.railroad,
            client: cacoData.client || '',
            wagonsCount: cacoData.wagonsCount,
            cnpjTransbordo: '',
            originName: '',
            transshipmentTerminal: '',
          });

          return {
            ...report,
            railwayItems,
            acceptanceLots: currentLots,
            updatedAt: nowStr,
          };
        });
      }
    }

    if (operationalSyncTimerRef.current) {
      clearTimeout(operationalSyncTimerRef.current);
      operationalSyncTimerRef.current = null;
    }

    skipNextOperationalEffectRef.current = true;
    latestStateRef.current = {
      ...latestStateRef.current,
      trains: nextTrains,
      shiftReports: nextReports,
    };
    setTrains(nextTrains);
    setShiftReports(nextReports);

    runTrackedDbWrite(
      saveAllOperationalStateToDb(
        nextReports,
        latestStateRef.current.operationalCycles,
        nextTrains
      )
    );

    logUserAction(
      'GESTAO_FERROVIARIA',
      'ACEITE_CACO',
      `Aceite CACO registrado: ${codeUpper} (${cacoData.terminalUnit}, ${cacoData.wagonsCount} vagões, ${cacoData.acceptanceDate} ${cacoData.acceptanceTime})`,
      codeUpper
    );

    return newCacoTrain.id;
  };

  const updateTrainStatus = (trainId: string, status: TrainStatus) => {
    let affectedTrainCode = '';
    setTrains((prev) =>
      prev.map((t) => {
        if (t.id === trainId) {
          affectedTrainCode = t.trainCode;
          return {
            ...t,
            trainStatus: status,
            ...(status === 'CONCLUIDO' ? { comparativoStatus: 'REALIZADA' } : {}),
          };
        }
        return t;
      })
    );

    if (status === 'CONCLUIDO') {
      setShiftReports((prevReports) => {
        if (!prevReports || prevReports.length === 0) return prevReports;
        return prevReports.map((report) => {
          if (!report.railwayItems) return report;
          let changed = false;
          const updatedItems = report.railwayItems.map((item) => {
            if (
              item.trainCode.trim().toUpperCase() === affectedTrainCode.trim().toUpperCase()
            ) {
              changed = true;
              return {
                ...item,
                comparativoStatus: 'REALIZADA' as const,
              };
            }
            return item;
          });
          return changed ? { ...report, railwayItems: updatedItems } : report;
        });
      });
    }

    logUserAction(
      'COMPARATIVO',
      status === 'CONCLUIDO' ? 'FINALIZAR_COMPARATIVO' : 'ATUALIZAR_STATUS_TREM',
      `Status do trem ${affectedTrainCode || trainId} alterado para ${status}`,
      affectedTrainCode || trainId
    );
  };

  // Atualizar dados cadastrais do trem (prefixo/trem, produto, ferrovia, horário/data de aceite, etc.)
  // e sincronizar em tempo real com Gestão Ferroviária, Comparativo, Relatórios de Turno e Detalhamento de Aceite
  const updateTrainForecast = (trainId: string, updates: Partial<TrainForecast>) => {
    const targetTrain = latestStateRef.current.trains.find((t) => t.id === trainId);
    const oldTrainCode = targetTrain?.trainCode || '';
    const newTrainCode = updates.trainCode !== undefined ? updates.trainCode.trim().toUpperCase() : undefined;
    const newAcceptanceTime =
      updates.acceptanceTime !== undefined ? updates.acceptanceTime.trim() : undefined;
    const newAcceptanceDate =
      updates.acceptanceDate !== undefined ? updates.acceptanceDate.trim() : undefined;
    const hasAcceptanceTimeOrDateUpdate =
      newAcceptanceTime !== undefined || newAcceptanceDate !== undefined;

    // 1. Atualizar no estado global de composições (trains)
    setTrains((prev) =>
      prev.map((t) => {
        if (t.id === trainId) {
          return {
            ...t,
            ...updates,
            ...(newTrainCode !== undefined ? { trainCode: newTrainCode } : {}),
            ...(updates.commodity !== undefined ? { commodity: updates.commodity } : {}),
            ...(updates.railroad !== undefined ? { railroad: updates.railroad.toUpperCase() } : {}),
            ...(newAcceptanceTime !== undefined
              ? { acceptanceTime: newAcceptanceTime, dockingTime: newAcceptanceTime }
              : {}),
            ...(newAcceptanceDate !== undefined ? { acceptanceDate: newAcceptanceDate } : {}),
          };
        }
        return t;
      })
    );

    // 2. Sincronizar em tempo real com relatórios de turno e detalhamento de aceite
    setShiftReports((prevReports) => {
      if (!prevReports || prevReports.length === 0) return prevReports;

      const codeUpper = (oldTrainCode || '').trim().toUpperCase();
      const newCodeUpper = (newTrainCode || '').trim().toUpperCase();

      return prevReports.map((report) => {
        // Alterações de horário/data de aceite no Comparativo propagam para TODOS os relatórios onde o trem está em ACEITE;
        // demais alterações cadastrais propagam apenas para relatórios em aberto / em andamento.
        const canUpdateGeneralFields = !report.isFinalized;
        if (!canUpdateGeneralFields && !hasAcceptanceTimeOrDateUpdate) return report;

        let changed = false;

        const updatedRailwayItems = (report.railwayItems || []).map((item) => {
          const itemCodeUpper = (item.trainCode || '').trim().toUpperCase();
          const origCodeUpper = (item.originalTrainCode || '').trim().toUpperCase();
          const matches =
            (item.trainId && item.trainId === trainId) ||
            (codeUpper && (itemCodeUpper === codeUpper || origCodeUpper === codeUpper)) ||
            (newCodeUpper && (itemCodeUpper === newCodeUpper || origCodeUpper === newCodeUpper));

          if (!matches) return item;

          const nextItem = { ...item };
          let itemChanged = false;

          if (canUpdateGeneralFields) {
            if (newTrainCode !== undefined && nextItem.trainCode !== newTrainCode) {
              nextItem.trainCode = newTrainCode;
              itemChanged = true;
            }
            if (updates.commodity !== undefined && nextItem.commodity !== updates.commodity) {
              nextItem.commodity = updates.commodity;
              itemChanged = true;
            }
            if (updates.railroad !== undefined && nextItem.railroad !== updates.railroad.toUpperCase()) {
              nextItem.railroad = updates.railroad.toUpperCase();
              itemChanged = true;
            }
            if (updates.client !== undefined && nextItem.client !== updates.client.trim()) {
              nextItem.client = updates.client.trim();
              itemChanged = true;
            }
          }

          if (newAcceptanceTime !== undefined && item.docStatus === 'ACEITE') {
            if (nextItem.dockingTime !== newAcceptanceTime) {
              nextItem.dockingTime = newAcceptanceTime;
              itemChanged = true;
            }
          }

          if (itemChanged) changed = true;
          return itemChanged ? nextItem : item;
        });

        const updatedLots = (report.acceptanceLots || []).map((lot) => {
          const lotCodeUpper = (lot.trainCode || '').trim().toUpperCase();
          const matchesLot =
            (codeUpper && lotCodeUpper === codeUpper) ||
            (newCodeUpper && lotCodeUpper === newCodeUpper);

          if (!matchesLot) return lot;

          const nextLot = { ...lot };
          let lotChanged = false;

          if (canUpdateGeneralFields) {
            if (newTrainCode !== undefined && nextLot.trainCode !== newTrainCode) {
              nextLot.trainCode = newTrainCode;
              lotChanged = true;
            }
            if (updates.commodity !== undefined) {
              nextLot.product = updates.commodity;
              nextLot.commodity = updates.commodity;
              lotChanged = true;
            }
            if (updates.railroad !== undefined && nextLot.railroad !== updates.railroad.toUpperCase()) {
              nextLot.railroad = updates.railroad.toUpperCase();
              lotChanged = true;
            }
          }

          if (newAcceptanceTime !== undefined && nextLot.acceptanceTime !== newAcceptanceTime) {
            nextLot.acceptanceTime = newAcceptanceTime;
            lotChanged = true;
          }
          if (newAcceptanceDate !== undefined && nextLot.date !== newAcceptanceDate) {
            nextLot.date = newAcceptanceDate;
            lotChanged = true;
          }

          if (lotChanged) changed = true;
          return lotChanged ? nextLot : lot;
        });

        return changed
          ? { ...report, railwayItems: updatedRailwayItems, acceptanceLots: updatedLots }
          : report;
      });
    });

    if (hasAcceptanceTimeOrDateUpdate || newTrainCode !== undefined) {
      const changedDesc = [
        newTrainCode && newTrainCode !== oldTrainCode ? `prefixo ${oldTrainCode} -> ${newTrainCode}` : null,
        newAcceptanceDate !== undefined ? `data aceite ${newAcceptanceDate}` : null,
        newAcceptanceTime !== undefined ? `hora aceite ${newAcceptanceTime}` : null,
      ]
        .filter(Boolean)
        .join(', ');
      logUserAction(
        'COMPARATIVO',
        hasAcceptanceTimeOrDateUpdate ? 'ALTERAR_HORARIO_ACEITE' : 'ATUALIZAR_DADOS_TREM',
        `Trem ${newTrainCode || oldTrainCode || trainId} atualizado no Comparativo (${changedDesc})`,
        newTrainCode || oldTrainCode || trainId
      );
    }
  };

  // Excluir composição/trem de forma global
  // Remove o trem do Gestão Ferroviária (exclui seu card e seu comparativo)
  // e remove também de relatórios de turno existentes
  const deleteTrainForecast = (trainIdOrCode: string) => {
    if (!trainIdOrCode) return;
    const clean = trainIdOrCode.trim();
    const cleanUpper = clean.toUpperCase();
    const strippedId = clean.replace(/^item-(ant|dis)-/, '');
    const matchedTrain = latestStateRef.current.trains.find(
      (t) => t.id === clean || t.id === strippedId || (t.trainCode || '').trim().toUpperCase() === cleanUpper
    );
    logUserAction(
      'GESTAO_FERROVIARIA',
      'EXCLUIR_TREM',
      `Composição removida: ${matchedTrain?.trainCode || clean}`,
      matchedTrain?.trainCode || clean
    );

    // 1. Remover do estado global de composições (trains)
    setTrains((prev) =>
      prev.filter((t) => {
        const idMatches =
          t.id === clean ||
          t.id === strippedId ||
          (clean.startsWith('train-') && t.id.includes(clean));
        const codeMatches =
          Boolean(t.trainCode) &&
          t.trainCode.trim().toUpperCase() === cleanUpper;
        return !idMatches && !codeMatches;
      })
    );

    // 2. Remover também de relatórios de turno em aberto / em andamento
    setShiftReports((prev) =>
      prev.map((r) => {
        const items = r.railwayComposition || [];
        const legacyItems = r.railwayItems || [];
        const lots = r.acceptanceLots || [];

        const filteredItems = items.filter((item) => {
          const itemCode = (item.trainCode || '').trim().toUpperCase();
          const origCode = (item.originalTrainCode || '').trim().toUpperCase();
          const idMatches =
            item.id === clean ||
            item.id === strippedId ||
            item.trainId === clean ||
            item.trainId === strippedId;
          const codeMatches =
            itemCode === cleanUpper || (origCode && origCode === cleanUpper);
          return !idMatches && !codeMatches;
        });

        const filteredLegacy = legacyItems.filter((item) => {
          const itemCode = (item.trainCode || '').trim().toUpperCase();
          const origCode = (item.originalTrainCode || '').trim().toUpperCase();
          const idMatches =
            item.id === clean ||
            item.id === strippedId ||
            item.trainId === clean ||
            item.trainId === strippedId;
          const codeMatches =
            itemCode === cleanUpper || (origCode && origCode === cleanUpper);
          return !idMatches && !codeMatches;
        });

        const filteredLots = lots.filter((lot) => {
          const lotCode = (lot.trainCode || '').trim().toUpperCase();
          return lotCode !== cleanUpper;
        });

        if (
          items.length === filteredItems.length &&
          legacyItems.length === filteredLegacy.length &&
          lots.length === filteredLots.length
        ) {
          return r;
        }

        return {
          ...r,
          railwayComposition: filteredItems,
          railwayItems: filteredLegacy,
          acceptanceLots: filteredLots,
        };
      })
    );
  };

  // Sincronizar detalhamento de aceite (lotes) com relatórios de turno e composições em tempo real
  const updateShiftReportAcceptanceLots = (lots: TrainAcceptanceLot[]) => {
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const currentTrains = latestStateRef.current.trains;

    // Respeita sempre o horário de aceite definido no Comparativo (fonte única de verdade)
    const syncedLots = lots.map((lot) => {
      const codeUpper = (lot.trainCode || '').trim().toUpperCase();
      if (!codeUpper) return lot;
      const matchedTrain = currentTrains.find(
        (t) => t.trainCode.trim().toUpperCase() === codeUpper
      );
      if (matchedTrain?.acceptanceTime && matchedTrain.acceptanceTime.trim()) {
        return {
          ...lot,
          acceptanceTime: matchedTrain.acceptanceTime.trim(),
        };
      }
      return lot;
    });

    // 1. Atualizar relatórios de turno (relatório ativo/rascunho e o mais recente)
    setShiftReports((prevReports) => {
      if (!prevReports || prevReports.length === 0) return prevReports;
      return prevReports.map((report, rIdx) => {
        if (rIdx === 0 || !report.isFinalized) {
          return {
            ...report,
            acceptanceLots: syncedLots,
            updatedAt: nowStr,
          };
        }
        return report;
      });
    });

    // 2. Sincronizar cliente e origem dos lotes para os trens e composições
    setTrains((prevTrains) => {
      return prevTrains.map((train) => {
        const trainCodeUpper = train.trainCode.trim().toUpperCase();
        const matchingLot = lots.find(
          (l) => l.trainCode.trim().toUpperCase() === trainCodeUpper && l.client
        );
        if (matchingLot) {
          return {
            ...train,
            client: matchingLot.client || train.client,
            origin: matchingLot.originName || train.origin,
          };
        }
        return train;
      });
    });
  };

  // Calculate remaining wagons to discharge ("Vagões a Talhar") for FIPS terminal dashboard
  const getTerminalWagonsRemaining = (terminalId: string): number => {
    const activeTrains = trains.filter(
      (t) =>
        !t.archivedFromDeletedReport &&
        (terminalId === 'ALL' || t.terminalId === terminalId) &&
        t.trainStatus !== 'CONCLUIDO' &&
        t.trainStatus !== 'CANCELADO'
    );

    let totalRemaining = 0;
    activeTrains.forEach((t) => {
      const remainingInTrain = t.wagons.filter((w) => !w.isDischarged).length;
      totalRemaining += remainingInTrain;
    });

    return totalRemaining;
  };

  return (
    <RailwayContext.Provider
      value={{
        role,
        setRole,
        activeTerminalId,
        setActiveTerminalId,
        terminals,
        trains,
        shiftReports,
        operationalCycles,
        createShiftReport,
        saveShiftReport,
        finalizeShiftReport,
        deleteShiftReport,
        giveOkDoc,
        giveOkList,
        updateWagonWeighing,
        updateWagonComparativoCell,
        batchUpdateWagons,
        quickSimulateDischarge,
        updateTrainSequence,
        addCacoOrMadrinha,
        addTrainForecast,
        updateTrainForecast,
        deleteTrainForecast,
        acceptTrainForecast,
        acceptCacoForecast,
        updateTrainStatus,
        updateShiftReportAcceptanceLots,
        toast,
        showToast,
        hideToast,
        defaultTerminalProducts,
        setDefaultTerminalProduct,
        clientOptions,
        addClientOption,
        removeClientOption,
        resetClientOptions,
        customLogoUrl,
        setCustomLogoUrl,
        uploadLogoFile,
        resetCustomLogo,
        getTerminalWagonsRemaining,
        resetToInitialData,
        clearFictitiousData,
      }}
    >
      {children}
      <Toast toast={toast} onClose={hideToast} />
    </RailwayContext.Provider>
  );
};

export const useRailway = () => {
  const context = useContext(RailwayContext);
  if (!context) {
    throw new Error('useRailway must be used within a RailwayProvider');
  }
  return context;
};
