export type Role = 'balanca' | 'fips';

export type DocStatus = 'PENDENTE' | 'EM_ANALISE' | 'OK_DOCUMENTACAO';
export type ListStatus = 'PENDENTE' | 'AGUARDANDO_FIPS' | 'EM_ANALISE_BALANCA' | 'OK_LISTAGEM';
export type TrainStatus = 'EM_VIAGEM' | 'EM_PATIO' | 'EM_DESCARGA' | 'CONCLUIDO' | 'CANCELADO';

export type InspectionStatus = 'OK' | 'APARTADO' | 'VANDALISMO' | 'AVARIA' | 'RODA_QUEBRADA' | 'SEM_LACRE' | 'TRANSBORDO';

export type ShiftHorario = '07x13' | '13x19' | '19x01' | '01x07';
export type ShiftLetter = 'A' | 'B' | 'C' | 'D' | 'E' | '';
export type DocStatusShift = 'S/DOC' | 'ANTECIPAÇÃO' | 'ACEITE';
export type StatusSimNao = 'REALIZADA' | 'EM ANDAMENTO' | 'NÃO REALIZADA';

export interface Locomotive {
  id: string;
  code: string; // e.g. "BB40-9 #9021"
  model: string; // e.g. "DASH-9", "BB40-9", "AC44i"
  position: 'CABECEIRA' | 'INTERMEDIARIA' | 'REMOTA';
}

export interface WagonItem {
  id: string;
  sequence: number; // 1, 2, 3...
  wagonNumber: string; // e.g., "FAD-123456"
  wagonType: 'PADRAO' | 'CACO' | 'MADRINHA';
  commodity?: string;
  nominalWeightKg: number; // Peso tabela (ex: 100,000 kg)
  tareKg: number; // Tara do vagao (ex: 22,000 kg)
  grossTerminalWeightKg?: number; // Peso Bruto Terminal (PBT)
  netWeightKg?: number; // Peso Liquido
  varianceKg?: number; // Quebra / Excesso
  isDischarged: boolean;
  hasDeparted: boolean; // Se ja saiu/despachado
  dischargedAt?: string;
  inspectionStatus: InspectionStatus;
  inspectionNote?: string;
  berthOrTrack?: string; // Linha / Pátio

  // Comparativo Digital specific fields (Excel Grid)
  originName?: string; // Origem/Transbordo (ex: "CGL RONDONOPOLIS")
  grossOriginWeightKg?: number; // Bruto Origem (ex: 126000 kg)
  tareOriginKg?: number; // Tara Origem (ex: 30260 kg)
  tareTerminalKg?: number; // Tara Terminal (opcional)
  optionNumber?: number; // Nº Opção (0 a 10)
  observation?: string; // Observação livre no comparativo
  client?: string; // Cliente do vagão (ex: "CGL", "LDC", "ANALISAR")
}

export type TerminalUnit = 'TEG' | 'TEAG';

export interface RoadTruckStatus {
  ecopatioWaiting: number;
  ecopatioReleased: number;
  externalYard: number;
  inTerminal: number;
}

export interface TrainAcceptanceLot {
  id: string;
  terminalUnit?: TerminalUnit; // 'TEG' (Laranja) | 'TEAG' (Azul)
  trainCode: string; // PREFIXO DO TREM
  date: string; // DATA (DD/MM/AAAA)
  wagonsCount: number; // QUANTIDADE DE VAGÕES
  product?: string; // PRODUTO
  acceptanceTime: string; // HORA DE ACEITE
  railroad?: string; // FERROVIA DO TREM
  client: string; // CLIENTE
  cnpjTransbordo: string; // CNPJ TRANSBORDO
  originName: string; // NOME DA ORIGEM
  netWeightTn?: number; // PESO LÍQUIDO (TN)
  commodity?: string; // MERCADORIA/PRODUTO
  nfsCount?: number; // QTD NOTAS FISCAIS
  transshipmentTerminal?: string; // TERMINAL DE TRANSBORDO
  dateTimeLink?: string; // LINK DATA-HORA
}

export interface RailwayShiftTrainItem {
  id: string;
  trainId?: string; // ID da composição vinculada no Gestão Ferroviária
  originalTrainCode?: string; // Prefixo original antes de qualquer edição
  terminalUnit: TerminalUnit; // 'TEG' | 'TEAG'
  docArrivalTime: string; // Data-hora da documentação que chegou
  trainCode: string; // Prefixo do trem (ex: "Z90", "Z84")
  docStatus: DocStatusShift; // S/DOC | ANTECIPAÇÃO | ACEITE
  antecipacaoSetAt?: string; // Timestamp ISO de quando o status foi definido como ANTECIPAÇÃO
  dockingTime: string; // Horário de encoste
  conferenceStatus: StatusSimNao; // REALIZADA / NÃO REALIZADA
  typingStatus: StatusSimNao; // REALIZADA / NÃO REALIZADA
  confrontationStatus: StatusSimNao; // REALIZADA / NÃO REALIZADA
  comparativoStatus?: StatusSimNao; // REALIZADA / NÃO REALIZADA (Vinculado ao card ANTECIPAÇÃO)
  client: string; // Cliente do trem
  railroad?: string; // e.g., EFVM, RUMO, VLI, MRS
  wagonsCount?: number;
  commodity?: string;
  acceptanceLots?: TrainAcceptanceLot[];
}

export interface TrainForecast {
  id: string;
  trainCode: string; // e.g. "P01-402", "Z90"
  railroad: string; // e.g. "EFC", "EFVM", "MRS", "RUMO"
  eta: string; // e.g. "2026-07-22 18:30"
  terminalId: string;
  terminalName: string;
  commodity: string;
  wagonsCount: number;
  estimatedTonnageTn: number;
  origin: string;
  docStatus: DocStatus;
  listStatus: ListStatus;
  trainStatus: TrainStatus;
  balancaOkDocAt?: string;
  balancaOkDocBy?: string;
  balancaOkListAt?: string;
  balancaOkListBy?: string;
  shiftReportId?: string; // Vincular ao relatorio de turno
  
  // Specific Shift Report Railway fields:
  terminalUnit?: TerminalUnit; // 'TEG' | 'TEAG'
  shiftDocArrivalTime?: string;
  shiftDocStatus?: DocStatusShift | string;
  antecipacaoSetAt?: string; // Timestamp ISO de quando o status foi definido como ANTECIPAÇÃO
  dockingTime?: string;
  acceptanceTime?: string;
  acceptanceDate?: string;
  conferenceStatus?: StatusSimNao;
  typingStatus?: StatusSimNao;
  confrontationStatus?: StatusSimNao;
  comparativoStatus?: StatusSimNao;
  client?: string;

  createdAt: string;
  locomotives: Locomotive[];
  wagons: WagonItem[];
  notes?: string;
  archivedFromDeletedReport?: boolean;
  archivedFromReportAt?: string;
  archivedFromReportNumber?: string;
}

export interface WagonPositionRow {
  id: string;
  terminalUnit: TerminalUnit; // 'TEG' | 'TEAG'
  clientLabel: string; // e.g. 'CGL TEG', 'LDC TEG', 'VAZIOS PARA PESAR', 'SUISSE TEAG', 'LDC TEAG', 'RAIZEN TEAG'
  product?: string; // e.g. 'SOJA', 'MILHO', 'AÇÚCAR', or '' for empty wagons
  isEmptyWagons?: boolean;
  ramal100?: number | '';
  ramal200?: number | '';
  ramal300?: number | '';
  aguardandoPrimeiraPesagem?: number | '';
}

export interface RoadTipperItem {
  id: string;
  name: string; // e.g. 'TOMBADOR 1', 'TOMBADOR 2', ..., 'MOEGA 1', 'MOEGA 2'
  lastTruckTime: string; // e.g. '14:35'
}

export interface ShiftReport {
  id: string;
  reportNumber: string; // e.g. "RT-20260722-07x13-A"
  date: string; // YYYY-MM-DD
  balancistaName: string; // Nome do Balancista
  shiftHorario: ShiftHorario; // 07x13 ; 13x19 ; 19x01 ou 01x07
  shiftLetter: ShiftLetter; // A ; B ; C ; D ou E
  terminalId: string;
  terminalName: string;

  // Posição de Vagões por Ramal (Opcional)
  wagonPositions?: WagonPositionRow[];

  // Status Rodoviário TEG & TEAG
  tegTrucks: RoadTruckStatus;
  teagTrucks: RoadTruckStatus;
  roadTippers?: RoadTipperItem[];
  tegProduct?: string;
  teagProduct?: string;
  tegTrainProduct?: string;
  teagTrainProduct?: string;

  // Fallback / legacy support fields
  trucksEcopatioWaiting?: number;
  trucksEcopatioReleased?: number;
  trucksExternalYard?: number;
  trucksInTerminal?: number;

  // Parte Ferroviária
  railwayItems: RailwayShiftTrainItem[];
  acceptanceLots?: TrainAcceptanceLot[];

  weather?: string;
  totalWagonsWeighed?: number;
  totalTonnageTn?: number;
  occurrences?: string;
  deletedTrainCodes?: string[];
  isDraft?: boolean;
  isFinalized: boolean;
  finalizedAt?: string;
  updatedAt?: string;
  createdAt: string;
}

export interface Terminal {
  id: string;
  name: string; // e.g. "Terminal Tubarão - T1", "Terminal Santos - T2"
  code: string;
  location: string;
  capacityTnPerDay: number;
  activeTrainsCount: number;
}

export type UserDepartment = 'supervisor' | 'assistente';

export interface AppUserProfile {
  uid: string;
  email: string;
  nome: string;
  departamento: UserDepartment;
  ativo: boolean;
  mustChangePassword?: boolean;
  passwordChangedAt?: string;
  dbKey?: string;
  updatedAt?: string;
}

export type AuditModule =
  | 'AUTENTICACAO'
  | 'GESTAO_FERROVIARIA'
  | 'COMPARATIVO'
  | 'RELATORIO_TURNO'
  | 'RELATORIOS'
  | 'USUARIOS'
  | 'SISTEMA';

export interface UserActionLog {
  id: string;
  timestamp: string; // ISO string
  dateIso: string; // YYYY-MM-DD
  dateBR: string; // DD/MM/AAAA
  timeBR: string; // HH:mm:ss
  userUid: string;
  userEmail: string;
  userName: string;
  department: UserDepartment;
  module: AuditModule;
  action: string;
  details: string;
  targetId?: string;
}


