import { saveCnpjOriginListToDb } from './firebaseDatabase';

export interface CnpjOriginItem {
  cnpj: string;
  originName: string;
}

export const cleanCNPJDigits = (str: string): string => {
  return (str || '').replace(/\D/g, '');
};

export const formatCNPJ = (value: string): string => {
  const digits = cleanCNPJDigits(value).slice(0, 14);
  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
};

export const DEFAULT_CNPJ_ORIGIN_LIST: CnpjOriginItem[] = [
  { cnpj: '00.924.429/0009-22', originName: 'VLI-GUARA' },
  { cnpj: '00.924.429/0021-19', originName: 'VLI-ARAGUARI' },
  { cnpj: '00.924.429/0022-08', originName: 'VLI-UBERABA' },
  { cnpj: '02.387.241/0009-18', originName: 'RUMO-DOM AQUINO' },
  { cnpj: '12.229.415/0010-01', originName: 'CORURIPE- - ITURAMA' },
  { cnpj: '13.567.378/0001-13', originName: 'TERMINAL-ITIQUIRA' },
  { cnpj: '17.186.370/0065-22', originName: 'CASEMG-UBERLANDIA' },
  { cnpj: '17.922.726/0001-84', originName: 'NTM-SAO SIMAO' },
  { cnpj: '24.600.355/0024-76', originName: 'MATOSUL-AGUAI476' },
  { cnpj: '24.962.466/0001-36', originName: 'RUMO-RONDONOPOLIS' },
  { cnpj: '24.962.466/0004-89', originName: 'RUMO-INOCENCIA' },
  { cnpj: '24.962.466/0005-60', originName: 'RUMO-CHAPADAO DO SUL' },
  { cnpj: '24.962.466/0006-40', originName: 'RUMO-ALTO TAQUARI' },
  { cnpj: '24.962.466/0010-27', originName: 'RUMO-ALTO ARAGUAIA' },
  { cnpj: '24.962.466/0011-08', originName: 'RUMO-RONDONOPOLIS' },
  { cnpj: '24.962.466/0015-31', originName: 'RUMO-RONDONOPOLIS' },
  { cnpj: '09.077.252/0035-32', originName: 'NOVAAGRI' },
  { cnpj: '25.278.404/0003-34', originName: 'ELEVAÇÕES-ITIRAPINA' },
  { cnpj: '25.278.404/0005-04', originName: 'ELEVAÇÕES-PRADOPOLIS' },
  { cnpj: '26.078.121/0001-40', originName: 'TERMINAL-UBERZEM' },
  { cnpj: '28.389.927/0001-84', originName: 'EDM-ARARAS' },
  { cnpj: '30.417.593/0001-57', originName: 'AIMI-JATAI' },
  { cnpj: '33.572.408/0006-00', originName: 'RUMO-RIO VERDE' },
  { cnpj: '37.227.676/0001-22', originName: 'TERMINAL-SAO SIMAO' },
  { cnpj: '38.479.350/0004-06', originName: 'MATOSUL-AGUAI406' },
  { cnpj: '42.276.907/0016-04', originName: 'VLI-UBERABA604' },
  { cnpj: '43.514.079/0003-43', originName: 'CLI-PRADOPOLIS' },
  { cnpj: '43.514.079/0005-05', originName: 'CLI-ITIRAPINA' },
  { cnpj: '47.067.525/0145-91', originName: 'LDC PEDERNEIRAS' },
  { cnpj: '48.890.632/0002-85', originName: 'TERMINAL-ALVORADA' },
  { cnpj: '60.498.706/0037-68', originName: 'CGL ALTO ARAGUAIA' },
  { cnpj: '60.498.706/0316-21', originName: 'CGL ALTO ARAGUAIA' },
  { cnpj: '61.145.488/0007-25', originName: 'CIA ARMAZENS GERAIS' },
  { cnpj: '72.451.917/0015-19', originName: 'ARMAZEM-CHAPADAO DO SUL' },
  { cnpj: '72.451.917/0016-08', originName: 'ARMAZEM-FERNANDOPOLIS' },
];

const LOCAL_STORAGE_KEY = 'railway_cnpj_origin_datasource';

export const getStoredCnpjOriginList = (): CnpjOriginItem[] => {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('Error reading CNPJ data source from localStorage:', err);
  }
  return DEFAULT_CNPJ_ORIGIN_LIST;
};

export const syncCnpjOriginListFromRemote = (items: CnpjOriginItem[]): void => {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event('railway_cnpj_datasource_updated'));
  } catch (err) {
    console.error('Error syncing CNPJ data source from remote:', err);
  }
};

export const saveCnpjOriginList = (items: CnpjOriginItem[]): void => {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event('railway_cnpj_datasource_updated'));
    void saveCnpjOriginListToDb(items).catch((err) =>
      console.warn('Falha ao salvar origens CNPJ no Realtime Database:', err)
    );
  } catch (err) {
    console.error('Error saving CNPJ data source to localStorage:', err);
  }
};

export const findOriginNameByCNPJ = (cnpjInput: string): string | null => {
  if (!cnpjInput) return null;
  const inputDigits = cleanCNPJDigits(cnpjInput);
  if (!inputDigits) return null;

  const list = getStoredCnpjOriginList();
  const match = list.find((item) => cleanCNPJDigits(item.cnpj) === inputDigits);
  return match ? match.originName : null;
};

export const findCNPJByOriginName = (originInput: string): string | null => {
  if (!originInput) return null;
  const inputClean = originInput.trim().toUpperCase();
  if (!inputClean) return null;

  const list = getStoredCnpjOriginList();
  const match = list.find((item) => item.originName.trim().toUpperCase() === inputClean);
  return match ? match.cnpj : null;
};
