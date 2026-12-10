import { RailwayShiftTrainItem, ShiftReport, TrainForecast } from '../types';
import { formatDateBR, formatDateTimeBR, getTerminalDescargaSummary } from './formatters';
import { getOperationalDayKey, SHIFT_SEQUENCE } from './operationalDay';
import { isTrainComparativoOk } from './wagonAnalysis';
import {
  normalizeWagonPositions,
  getWagonPositionRowTotal,
  getWagonPositionColumnTotals,
} from './wagonPositions';
import { normalizeRoadTippers } from './roadTippers';

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderSingleReportHtml(
  report: ShiftReport,
  trains: TrainForecast[] | undefined,
  isTarget: boolean,
  pageIndex: number,
  totalPages: number
): string {
  // Calculate truck status values
  const tegWaiting = report.tegTrucks?.ecopatioWaiting ?? report.trucksEcopatioWaiting ?? 0;
  const tegReleased = report.tegTrucks?.ecopatioReleased ?? report.trucksEcopatioReleased ?? 0;
  const tegExternal = report.tegTrucks?.externalYard ?? report.trucksExternalYard ?? 0;
  const tegInTerminal = report.tegTrucks?.inTerminal ?? report.trucksInTerminal ?? 0;

  const teagWaiting = report.teagTrucks?.ecopatioWaiting ?? 0;
  const teagReleased = report.teagTrucks?.ecopatioReleased ?? 0;
  const teagExternal = report.teagTrucks?.externalYard ?? 0;
  const teagInTerminal = report.teagTrucks?.inTerminal ?? 0;

  // Wagon positions
  const wagonPosRows = normalizeWagonPositions(
    report.wagonPositions,
    report.tegTrainProduct || report.tegProduct || 'SOJA',
    report.teagTrainProduct || report.teagProduct || 'AÇÚCAR'
  );
  const roadTippers = normalizeRoadTippers(report.roadTippers);

  // Railway items
  const items = report.railwayItems || [];
  const tegItems = items.filter((i) => (i.terminalUnit || 'TEG') === 'TEG');
  const teagItems = items.filter((i) => i.terminalUnit === 'TEAG');

  const tegSummary = getTerminalDescargaSummary('TEG', report.railwayItems || [], trains as any);
  const teagSummary = getTerminalDescargaSummary('TEAG', report.railwayItems || [], trains as any);

  const getEffectiveWagonsCount = (item: RailwayShiftTrainItem): number | undefined => {
    const codeUpper = (item.trainCode || '').trim().toUpperCase();
    const matched = (trains || []).find(
      (t) =>
        (item.trainId && t.id === item.trainId) ||
        (codeUpper && t.trainCode.trim().toUpperCase() === codeUpper)
    );
    if (matched && isTrainComparativoOk(matched)) {
      return matched.wagons.length;
    }
    return item.wagonsCount && Number(item.wagonsCount) > 0 ? Number(item.wagonsCount) : undefined;
  };

  return `
    <!-- Document Sheet for Report ID ${escapeHtml(report.id)} -->
    <div id="report-sheet-${escapeHtml(report.id)}" class="document-sheet page-container w-full max-w-[1100px] mx-auto bg-white rounded-xl shadow-lg border border-slate-300 p-4 sm:p-5 space-y-2.5 ${
    isTarget ? 'is-target-report' : ''
  }">
      
      ${
        totalPages > 1
          ? `<div class="no-print flex items-center justify-between text-[11px] font-mono font-bold text-slate-500 pb-1 border-b border-slate-200 mb-1">
              <span class="flex items-center gap-2">
                ${
                  isTarget
                    ? `<span class="px-2 py-0.5 bg-amber-500 text-slate-950 font-black rounded text-[10px] uppercase tracking-wide">SELECIONADO</span>`
                    : ''
                }
                <span>RELATÓRIO (${pageIndex + 1}/${totalPages})</span>
              </span>
              <span class="px-2 py-0.5 bg-slate-100 border border-slate-300 rounded text-slate-700 font-extrabold">TURNO ${escapeHtml(report.shiftLetter)} - ${escapeHtml(report.shiftHorario)}</span>
            </div>`
          : ''
      }

      <!-- Header Banner (Compacto) -->
      <div class="bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 text-white rounded-lg py-1.5 px-3 border border-slate-700 shadow-sm flex items-center justify-between gap-3 font-mono relative overflow-hidden">
        <!-- Left: Logos TEG & TEAG -->
        <div class="flex items-center pr-3 border-r border-slate-700/80 shrink-0">
          <img src="${escapeHtml(new URL(`${import.meta.env.BASE_URL}teg-teag-branco.png`, window.location.origin).href)}" alt="Logos TEG e TEAG" width="90" height="32" style="width: 90px; height: 32px; object-fit: contain;" />
        </div>

        <!-- Center: Title Centered -->
        <div class="text-center flex-1 px-2 flex items-center justify-center">
          <h1 class="text-sm sm:text-base font-black tracking-wider text-white uppercase text-center leading-tight">
            RELATÓRIO DIÁRIO DE BALANÇA
          </h1>
        </div>

        <!-- Right: Shift / Date / Period Compact Strip -->
        <div class="border border-slate-700 bg-slate-900/90 rounded-md py-1 px-2.5 flex items-center gap-3 text-[11px] font-mono shrink-0 shadow-inner">
          <div class="flex items-center gap-1.5">
            <span class="text-slate-400 text-[9.5px] uppercase font-bold">TURNO</span>
            <strong class="text-white font-black">${escapeHtml(report.shiftLetter)}</strong>
          </div>
          <span class="text-slate-700">|</span>
          <div class="flex items-center gap-1.5">
            <span class="text-slate-400 text-[9.5px] uppercase font-bold">DATA</span>
            <strong class="text-white font-black">${escapeHtml(formatDateBR(report.date))}</strong>
          </div>
          <span class="text-slate-700">|</span>
          <div class="flex items-center gap-1.5">
            <span class="text-slate-400 text-[9.5px] uppercase font-bold">HORÁRIO</span>
            <strong class="text-white font-black">${escapeHtml(report.shiftHorario)}</strong>
          </div>
        </div>
      </div>

      <!-- Posição de Vagões por Ramal (Compacta) -->
      <div class="border border-slate-300 rounded-lg bg-slate-50/50 p-1.5 space-y-1">
        <div class="bg-slate-800 text-white px-2.5 py-1 font-mono text-[11px] font-black uppercase rounded flex items-center justify-between leading-normal">
          <span>POSIÇÃO DE VAGÕES</span>
        </div>
        <table style="width:100%; text-align:center;" class="wagon-pos-table w-full text-center border-collapse text-[10px] font-mono border border-slate-300 bg-white">
          <thead>
            <tr class="bg-slate-900 text-white text-[9.5px] uppercase border-b border-slate-400">
              <th class="py-0.5 px-1.5 text-left border-r border-slate-700" style="width:22%;">CLIENTES</th>
              <th class="py-0.5 px-1.5 border-r border-slate-700" style="width:13%;">PRODUTO</th>
              <th class="py-0.5 px-1.5 border-r border-slate-700" style="width:13%;">RAMAL 100</th>
              <th class="py-0.5 px-1.5 border-r border-slate-700" style="width:13%;">RAMAL 200</th>
              <th class="py-0.5 px-1.5 border-r border-slate-700" style="width:13%;">RAMAL 300</th>
              <th class="py-0.5 px-1.5 border-r border-slate-700" style="width:16%;">AGUARDANDO 1ª PESAGEM</th>
              <th class="py-0.5 px-1.5 bg-slate-950" style="width:10%;">STATUS</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            ${wagonPosRows
              .map((row, idx) => {
                const isTeg = row.terminalUnit === 'TEG';
                const isFirstTeag =
                  idx > 0 && row.terminalUnit === 'TEAG' && wagonPosRows[idx - 1].terminalUnit === 'TEG';
                const rowTotal = getWagonPositionRowTotal(row);
                const bgClass = row.isEmptyWagons
                  ? isTeg
                    ? 'bg-orange-100/60'
                    : 'bg-sky-100/60'
                  : isTeg
                  ? 'bg-orange-50/70'
                  : 'bg-sky-50/70';

                return `
              <tr class="${bgClass} ${isFirstTeag ? 'border-t-2 border-slate-400' : ''}">
                <td class="py-0.5 px-1.5 text-left border-r border-slate-200 ${
                  row.isEmptyWagons ? 'font-bold italic text-slate-600' : 'font-black text-slate-900'
                }">${escapeHtml(row.clientLabel)}</td>
                <td class="py-0.5 px-1.5 border-r border-slate-200 font-bold text-slate-700">${
                  row.isEmptyWagons ? '—' : row.product || '—'
                }</td>
                <td class="py-0.5 px-1.5 border-r border-slate-200 font-black text-slate-900">${
                  row.ramal100 !== '' && row.ramal100 !== undefined ? row.ramal100 : ''
                }</td>
                <td class="py-0.5 px-1.5 border-r border-slate-200 font-black text-slate-900">${
                  row.ramal200 !== '' && row.ramal200 !== undefined ? row.ramal200 : ''
                }</td>
                <td class="py-0.5 px-1.5 border-r border-slate-200 font-black text-slate-900">${
                  row.ramal300 !== '' && row.ramal300 !== undefined ? row.ramal300 : ''
                }</td>
                <td class="py-0.5 px-1.5 border-r border-slate-200 font-black text-slate-900">${
                  row.aguardandoPrimeiraPesagem !== '' && row.aguardandoPrimeiraPesagem !== undefined
                    ? row.aguardandoPrimeiraPesagem
                    : ''
                }</td>
                <td class="py-0.5 px-1.5 font-black bg-slate-100 ${
                  rowTotal > 0 ? 'text-slate-950' : 'text-slate-400'
                }">${rowTotal}</td>
              </tr>
            `;
              })
              .join('')}
          </tbody>
        </table>
      </div>

      <!-- Status Ferroviário TEG & TEAG -->
      <div class="border border-slate-300 rounded-lg bg-slate-50/50 p-2.5 space-y-2">
        <div class="bg-slate-800 text-white px-3 py-1.5 font-mono text-xs sm:text-sm font-black uppercase rounded flex items-center justify-between leading-normal">
          <span>STATUS FERROVIÁRIO</span>
        </div>

        <!-- TEG TRENS -->
        <div class="border border-orange-400 rounded bg-white">
          <div class="bg-orange-600 text-white px-3 py-1.5 font-mono text-xs sm:text-sm font-black uppercase flex items-center justify-between gap-2 flex-wrap leading-normal rounded-t">
            <div class="flex items-center gap-2">
              <span>TRENS TEG</span>
              <span class="inline-block px-2 py-0.5 rounded text-[10px] sm:text-xs font-mono font-black uppercase border leading-snug ${
                tegSummary.isZero
                  ? 'bg-orange-950 text-orange-200 border-orange-300'
                  : 'bg-amber-100 text-amber-950 border-amber-300'
              }">
                DESCARGA: ${tegSummary.text}
              </span>
            </div>
            <span>PRODUTO: ${report.tegTrainProduct || report.tegProduct || 'SOJA'}</span>
          </div>
          <table style="width:100%; table-layout:fixed;" class="railway-print-table w-full text-center border-collapse text-xs font-sans">
            <colgroup>
              <col style="width:13%;" />
              <col style="width:8%;" />
              <col style="width:7%;" />
              <col style="width:10%;" />
              <col style="width:7%;" />
              <col style="width:11%;" />
              <col style="width:11%;" />
              <col style="width:11%;" />
              <col style="width:11%;" />
              <col style="width:11%;" />
            </colgroup>
            <thead>
              <tr class="bg-orange-100 text-orange-950 font-mono text-[10px] uppercase border-b border-orange-300">
                <th class="p-1 border-r border-orange-200">Dt-Hr Link</th>
                <th class="p-1 border-r border-orange-200">Trem</th>
                <th class="p-1 border-r border-orange-200">QTD Vagões</th>
                <th class="p-1 border-r border-orange-200">Status Doc</th>
                <th class="p-1 border-r border-orange-200">Encoste</th>
                <th class="p-1 border-r border-orange-200">Conferência</th>
                <th class="p-1 border-r border-orange-200">Digitação</th>
                <th class="p-1 border-r border-orange-200">Confronto</th>
                <th class="p-1 border-r border-orange-200">Comparativo</th>
                <th class="p-1">Cliente</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-200">
              ${
                tegItems.length === 0
                  ? `<tr><td colSpan="10" class="p-2 text-slate-500 italic">Nenhum trem registrado para o Terminal TEG.</td></tr>`
                  : tegItems
                      .map((item) => {
                        const wagonsVal = getEffectiveWagonsCount(item);
                        return `
                <tr class="hover:bg-slate-50 text-center font-mono text-[11px]">
                  <td class="p-1 border-r border-slate-200 text-slate-700">${escapeHtml(formatDateTimeBR(item.docArrivalTime) || '-')}</td>
                  <td class="p-1 border-r border-slate-200 font-black text-slate-900 bg-amber-50">${escapeHtml(item.trainCode)}</td>
                  <td class="p-1 border-r border-slate-200 font-black text-slate-900">${wagonsVal ?? '-'}</td>
                  <td class="p-1 border-r border-slate-200 font-bold">${escapeHtml(item.docStatus)}</td>
                  <td class="p-1 border-r border-slate-200 text-slate-800">${escapeHtml(item.dockingTime || '-')}</td>
                  <td class="p-1 border-r border-slate-200 text-slate-800">${escapeHtml(item.conferenceStatus || 'NÃO REALIZADA')}</td>
                  <td class="p-1 border-r border-slate-200 text-slate-800">${escapeHtml(item.typingStatus || 'NÃO REALIZADA')}</td>
                  <td class="p-1 border-r border-slate-200 text-slate-800">${escapeHtml(item.confrontationStatus || 'NÃO REALIZADA')}</td>
                  <td class="p-1 border-r border-slate-200 text-slate-800">${escapeHtml(item.comparativoStatus || 'NÃO REALIZADA')}</td>
                  <td class="p-1 font-bold uppercase text-slate-900">${escapeHtml(item.client || '-')}</td>
                </tr>
              `;
                      })
                      .join('')
              }
            </tbody>
          </table>
        </div>

        <!-- TEAG TRENS -->
        <div class="border border-sky-400 rounded bg-white">
          <div class="bg-sky-800 text-white px-3 py-1.5 font-mono text-xs sm:text-sm font-black uppercase flex items-center justify-between gap-2 flex-wrap leading-normal rounded-t">
            <div class="flex items-center gap-2">
              <span>TRENS TEAG</span>
              <span class="inline-block px-2 py-0.5 rounded text-[10px] sm:text-xs font-mono font-black uppercase border leading-snug ${
                teagSummary.isZero
                  ? 'bg-sky-950 text-sky-200 border-sky-300'
                  : 'bg-cyan-100 text-cyan-950 border-cyan-300'
              }">
                DESCARGA: ${teagSummary.text}
              </span>
            </div>
            <span>PRODUTO: ${report.teagTrainProduct || report.teagProduct || 'AÇÚCAR'}</span>
          </div>
          <table style="width:100%; table-layout:fixed;" class="railway-print-table w-full text-center border-collapse text-xs font-sans">
            <colgroup>
              <col style="width:13%;" />
              <col style="width:8%;" />
              <col style="width:7%;" />
              <col style="width:10%;" />
              <col style="width:7%;" />
              <col style="width:11%;" />
              <col style="width:11%;" />
              <col style="width:11%;" />
              <col style="width:11%;" />
              <col style="width:11%;" />
            </colgroup>
            <thead>
              <tr class="bg-sky-100 text-sky-950 font-mono text-[10px] uppercase border-b border-sky-300">
                <th class="p-1 border-r border-sky-200">Dt-Hr Link</th>
                <th class="p-1 border-r border-sky-200">Trem</th>
                <th class="p-1 border-r border-sky-200">QTD Vagões</th>
                <th class="p-1 border-r border-sky-200">Status Doc</th>
                <th class="p-1 border-r border-sky-200">Encoste</th>
                <th class="p-1 border-r border-sky-200">Conferência</th>
                <th class="p-1 border-r border-sky-200">Digitação</th>
                <th class="p-1 border-r border-sky-200">Confronto</th>
                <th class="p-1 border-r border-sky-200">Comparativo</th>
                <th class="p-1">Cliente</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-200">
              ${
                teagItems.length === 0
                  ? `<tr><td colSpan="10" class="p-2 text-slate-500 italic">Nenhum trem registrado para o Terminal TEAG.</td></tr>`
                  : teagItems
                      .map((item) => {
                        const wagonsVal = getEffectiveWagonsCount(item);
                        return `
                <tr class="hover:bg-slate-50 text-center font-mono text-[11px]">
                  <td class="p-1 border-r border-slate-200 text-slate-700">${escapeHtml(formatDateTimeBR(item.docArrivalTime) || '-')}</td>
                  <td class="p-1 border-r border-slate-200 font-black text-slate-900 bg-amber-50">${escapeHtml(item.trainCode)}</td>
                  <td class="p-1 border-r border-slate-200 font-black text-slate-900">${wagonsVal ?? '-'}</td>
                  <td class="p-1 border-r border-slate-200 font-bold">${escapeHtml(item.docStatus)}</td>
                  <td class="p-1 border-r border-slate-200 text-slate-800">${escapeHtml(item.dockingTime || '-')}</td>
                  <td class="p-1 border-r border-slate-200 text-slate-800">${escapeHtml(item.conferenceStatus || 'NÃO REALIZADA')}</td>
                  <td class="p-1 border-r border-slate-200 text-slate-800">${escapeHtml(item.typingStatus || 'NÃO REALIZADA')}</td>
                  <td class="p-1 border-r border-slate-200 text-slate-800">${escapeHtml(item.confrontationStatus || 'NÃO REALIZADA')}</td>
                  <td class="p-1 border-r border-slate-200 text-slate-800">${escapeHtml(item.comparativoStatus || 'NÃO REALIZADA')}</td>
                  <td class="p-1 font-bold uppercase text-slate-900">${escapeHtml(item.client || '-')}</td>
                </tr>
              `;
                      })
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>

      <!-- Status Rodoviário TEG & TEAG (Acima de Observações / Restrições) -->
      <div class="border border-slate-300 rounded-lg bg-slate-50/50 p-2.5 space-y-2">
        <div class="bg-slate-800 text-white px-3 py-1.5 font-mono text-xs sm:text-sm font-black uppercase rounded flex items-center justify-between leading-normal">
          <span>STATUS RODOVIÁRIO</span>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <!-- TEG -->
          <div class="border border-emerald-400 rounded bg-white">
            <div class="bg-emerald-800 text-white px-3 py-1.5 font-mono text-xs sm:text-sm font-black uppercase flex justify-between leading-normal rounded-t">
              <span>CAMINHÕES TEG</span>
              <span>PRODUTO: ${report.tegProduct || 'SOJA'}</span>
            </div>
            <table style="width:100%; text-align:center;" class="w-full text-center border-collapse text-xs sm:text-sm">
              <thead>
                <tr class="bg-emerald-100 text-emerald-950 font-mono text-[11px] uppercase border-b border-emerald-200">
                  <th class="p-1.5 border-r border-emerald-200">Aguardando EcoPátio</th>
                  <th class="p-1.5 border-r border-emerald-200">Liberados EcoPátio</th>
                  <th class="p-1.5 border-r border-emerald-200">No Pátio Externo</th>
                  <th class="p-1.5">No Terminal</th>
                </tr>
              </thead>
              <tbody>
                <tr class="font-mono font-black text-xs sm:text-sm text-slate-900 border-t border-emerald-200">
                  <td class="p-1.5 bg-amber-50 text-amber-900 border-r border-emerald-200">${tegWaiting}</td>
                  <td class="p-1.5 bg-emerald-50 text-emerald-900 border-r border-emerald-200">${tegReleased}</td>
                  <td class="p-1.5 bg-sky-50 text-sky-900 border-r border-emerald-200">${tegExternal}</td>
                  <td class="p-1.5 bg-purple-50 text-purple-900">${tegInTerminal}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- TEAG -->
          <div class="border border-sky-400 rounded bg-white">
            <div class="bg-sky-800 text-white px-3 py-1.5 font-mono text-xs sm:text-sm font-black uppercase flex justify-between leading-normal rounded-t">
              <span>CAMINHÕES TEAG</span>
              <span>PRODUTO: ${report.teagProduct || 'AÇÚCAR'}</span>
            </div>
            <table style="width:100%; text-align:center;" class="w-full text-center border-collapse text-xs sm:text-sm">
              <thead>
                <tr class="bg-sky-100 text-sky-950 font-mono text-[11px] uppercase border-b border-sky-200">
                  <th class="p-1.5 border-r border-sky-200">Aguardando EcoPátio</th>
                  <th class="p-1.5 border-r border-sky-200">Liberados EcoPátio</th>
                  <th class="p-1.5 border-r border-sky-200">No Pátio Externo</th>
                  <th class="p-1.5">No Terminal</th>
                </tr>
              </thead>
              <tbody>
                <tr class="font-mono font-black text-xs sm:text-sm text-slate-900 border-t border-sky-200">
                  <td class="p-1.5 bg-amber-50 text-amber-900 border-r border-sky-200">${teagWaiting}</td>
                  <td class="p-1.5 bg-emerald-50 text-emerald-900 border-r border-sky-200">${teagReleased}</td>
                  <td class="p-1.5 bg-sky-50 text-sky-900 border-r border-sky-200">${teagExternal}</td>
                  <td class="p-1.5 bg-purple-50 text-purple-900">${teagInTerminal}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Tombadores / Moegas — Último Caminhão na Boca de Descarga -->
        <div class="border border-slate-300 rounded bg-white">
          <div class="bg-slate-800 text-white px-2.5 py-1 font-mono text-[10.5px] font-black uppercase leading-normal rounded-t">
            ÚLTIMO CAMINHÃO NA BOCA DE DESCARGA — TOMBADORES / MOEGAS
          </div>
          <table style="width:100%; text-align:center;" class="wagon-pos-table w-full text-center border-collapse text-[10.5px] font-mono bg-white">
            <thead>
              <tr class="bg-slate-100 text-slate-800 text-[9.5px] uppercase border-b border-slate-300">
                <th class="py-0.5 px-1.5 bg-slate-700 text-slate-200 border-r border-slate-300" style="width:68px;">LOCAL</th>
                ${roadTippers
                  .map(
                    (tipper, idx) =>
                      `<th class="py-0.5 px-1 font-black ${
                        idx < roadTippers.length - 1 ? 'border-r border-slate-200' : ''
                      }">${escapeHtml(tipper.name)}</th>`
                  )
                  .join('')}
              </tr>
            </thead>
            <tbody>
              <tr class="font-mono font-black text-[11px] border-t border-slate-200">
                <td class="py-1 px-1.5 bg-slate-100 text-slate-700 border-r border-slate-200 uppercase">HORA:</td>
                ${roadTippers
                  .map(
                    (tipper, idx) =>
                      `<td class="py-1 px-1 ${
                        tipper.lastTruckTime ? 'text-slate-900' : 'text-slate-400'
                      } ${idx < roadTippers.length - 1 ? 'border-r border-slate-200' : ''}">${
                        tipper.lastTruckTime ? escapeHtml(tipper.lastTruckTime) : '—'
                      }</td>`
                  )
                  .join('')}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Observações / Ocorrências -->
      <div class="border border-slate-300 rounded-lg p-2.5 bg-slate-50 space-y-0.5">
        <strong class="font-mono text-xs uppercase text-slate-800 block font-black">
          OBSERVAÇÕES E OCORRÊNCIAS DO TURNO:
        </strong>
        <p class="text-xs text-slate-700 font-sans leading-snug whitespace-pre-wrap break-words">${
          report.occurrences && report.occurrences.trim()
            ? escapeHtml(report.occurrences.trim())
            : 'Nenhuma ocorrência ou restrição registrada no turno.'
        }</p>
      </div>

    </div>
  `;
}

export type ReportPdfInput = Partial<ShiftReport> & {
  date: string;
  shiftHorario: string;
  shiftLetter: string;
  balancistaName: string;
};

function normalizeReportForPdf(input: ReportPdfInput): ShiftReport {
  return {
    id: input.id || `current-shift-${input.shiftHorario || '07x13'}`,
    reportNumber: input.reportNumber || '',
    date: input.date,
    balancistaName: input.balancistaName || '',
    shiftHorario: (input.shiftHorario || '07x13') as ShiftReport['shiftHorario'],
    shiftLetter: (input.shiftLetter || '') as ShiftReport['shiftLetter'],
    terminalId: input.terminalId || 'term-teg-teag',
    terminalName: input.terminalName || 'Balança TEG / TEAG',
    wagonPositions: input.wagonPositions,
    tegTrucks: input.tegTrucks,
    teagTrucks: input.teagTrucks,
    roadTippers: input.roadTippers,
    tegProduct: input.tegProduct,
    teagProduct: input.teagProduct,
    tegTrainProduct: input.tegTrainProduct,
    teagTrainProduct: input.teagTrainProduct,
    trucksEcopatioWaiting: input.trucksEcopatioWaiting ?? 0,
    trucksEcopatioReleased: input.trucksEcopatioReleased ?? 0,
    trucksExternalYard: input.trucksExternalYard ?? 0,
    trucksInTerminal: input.trucksInTerminal ?? 0,
    railwayItems: input.railwayItems || [],
    acceptanceLots: input.acceptanceLots || [],
    totalWagonsWeighed: input.totalWagonsWeighed ?? 0,
    totalTonnageTn: input.totalTonnageTn ?? 0,
    occurrences: input.occurrences || '',
    createdAt: input.createdAt || new Date().toISOString(),
    updatedAt: input.updatedAt,
    isDraft: input.isDraft,
    isFinalized: input.isFinalized,
  };
}

/**
 * Resolve o relatório alvo + todos os relatórios de turnos submetidos anteriormente
 * no mesmo Ciclo Relatório Diário (ordenados do turno atual/mais recente para o mais antigo).
 */
export function getConsolidatedCycleReports(
  targetInput: ReportPdfInput,
  allReports?: ShiftReport[]
): { targetReport: ShiftReport; targetOpKey: string; cycleReports: ShiftReport[] } {
  const targetReport = normalizeReportForPdf(targetInput);
  const targetOpKey = getOperationalDayKey(targetReport.date, targetReport.shiftHorario);
  const targetShiftIdx = SHIFT_SEQUENCE.indexOf(targetReport.shiftHorario);

  const byShift = new Map<string, ShiftReport>();

  if (allReports && allReports.length > 0) {
    allReports.forEach((r) => {
      const rKey = getOperationalDayKey(r.date, r.shiftHorario);
      if (rKey !== targetOpKey) return;
      const isSubmitted = Boolean(r.isFinalized) && !r.isDraft;
      if (!isSubmitted && r.id !== targetReport.id) return;

      const rShiftIdx = SHIFT_SEQUENCE.indexOf(r.shiftHorario);
      if (targetShiftIdx >= 0 && rShiftIdx >= 0 && rShiftIdx > targetShiftIdx) return;

      byShift.set(r.shiftHorario, r);
    });
  }

  // Sempre prioriza os dados atuais do relatório selecionado/em envio
  byShift.set(targetReport.shiftHorario, targetReport);

  const cycleReports = Array.from(byShift.values()).sort((a, b) => {
    const idxA = SHIFT_SEQUENCE.indexOf(a.shiftHorario);
    const idxB = SHIFT_SEQUENCE.indexOf(b.shiftHorario);
    return idxB - idxA;
  });

  return { targetReport, targetOpKey, cycleReports };
}

export function getConsolidatedPdfFileName(
  targetOpKey: string,
  shiftLetter: string,
  totalReports: number
): string {
  const safeOpKey = targetOpKey.replace(/[\/\s]/g, '-');
  const safeLetter = (shiftLetter || '').trim().toUpperCase();
  const turnoSegment = safeLetter ? `_Turno_${safeLetter}` : '';
  if (totalReports > 1) {
    return `Relatorios_Ciclo_${safeOpKey}${turnoSegment}_Consolidado_${totalReports}Turnos.pdf`;
  }
  return `Relatorio_Ciclo_${safeOpKey}${turnoSegment}.pdf`;
}

export function triggerPdfBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 15_000);
}

/**
 * Gera em segundo plano o arquivo PDF consolidado (1 folha Letter Landscape por turno)
 * contendo o relatório atual + todos os turnos submetidos anteriormente no mesmo ciclo diário.
 */
export function generateConsolidatedCyclePdfBlob(
  targetInput: ReportPdfInput,
  trains?: TrainForecast[],
  allReports?: ShiftReport[]
): Promise<{ blob: Blob; fileName: string; reportsCount: number }> {
  const { targetReport, targetOpKey, cycleReports } = getConsolidatedCycleReports(
    targetInput,
    allReports
  );
  const fileName = getConsolidatedPdfFileName(
    targetOpKey,
    targetReport.shiftLetter,
    cycleReports.length
  );

  const reportsSheetsHtml = cycleReports
    .map((rep, idx) =>
      renderSingleReportHtml(rep, trains, rep.id === targetReport.id, idx, cycleReports.length)
    )
    .join('');

  const requestId = `pdf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const iframeHtml = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <script src="https://cdn.tailwindcss.com"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>
  <style>
    img { display: inline-block !important; }
    html, body { background: #ffffff !important; margin: 0 !important; padding: 0 !important; }
    #document-container {
      width: 1100px !important;
      min-width: 1100px !important;
      max-width: 1100px !important;
      margin: 0 auto !important;
      padding: 0 !important;
      display: block !important;
    }
    .document-sheet {
      display: block !important;
      margin: 0 auto 12px auto !important;
      width: 1100px !important;
      min-width: 1100px !important;
      max-width: 1100px !important;
      box-shadow: none !important;
      border-radius: 0 !important;
      border: none !important;
      padding: 8px 10px !important;
      box-sizing: border-box !important;
      background: #ffffff !important;
    }
    .space-y-2\\.5 > :not([hidden]) ~ :not([hidden]),
    .space-y-3\\.5 > :not([hidden]) ~ :not([hidden]),
    .space-y-4 > :not([hidden]) ~ :not([hidden]) {
      margin-top: 0.55rem !important;
    }
    .space-y-2 > :not([hidden]) ~ :not([hidden]),
    .space-y-1\\.5 > :not([hidden]) ~ :not([hidden]) {
      margin-top: 0.4rem !important;
    }
    table { border-collapse: collapse !important; }
    th, td {
      padding: 5px 6px !important;
      line-height: 1.35 !important;
      vertical-align: middle !important;
    }
    .wagon-pos-table th, .wagon-pos-table td {
      padding: 2px 5px !important;
      font-size: 10px !important;
      line-height: 1.2 !important;
      vertical-align: middle !important;
    }
    .railway-print-table th, .railway-print-table td {
      padding: 4px 3px !important;
      font-size: 10.5px !important;
      line-height: 1.25 !important;
      word-break: break-word !important;
    }
    .no-print { display: none !important; }
  </style>
</head>
<body class="bg-white text-slate-800 font-sans antialiased">
  <div id="document-container">${reportsSheetsHtml}</div>
  <script>
    (function () {
      const waitMs = (ms) => new Promise((r) => setTimeout(r, ms));
      async function run() {
        try {
          let waited = 0;
          while ((typeof html2canvas === 'undefined' || !window.jspdf || !window.jspdf.jsPDF) && waited < 15000) {
            await waitMs(100);
            waited += 100;
          }
          if (typeof html2canvas === 'undefined' || !window.jspdf || !window.jspdf.jsPDF) {
            throw new Error('Bibliotecas de geração de PDF não carregaram.');
          }
          if (document.fonts && document.fonts.ready) {
            await document.fonts.ready;
          }
          await waitMs(350);

          const sheets = Array.from(document.querySelectorAll('.document-sheet'));
          const container = document.getElementById('document-container');
          const { jsPDF } = window.jspdf;
          const pdf = new jsPDF({
            unit: 'mm',
            format: 'letter',
            orientation: 'landscape',
            compress: true
          });

          const pageW = pdf.internal.pageSize.getWidth();
          const pageH = pdf.internal.pageSize.getHeight();
          const margin = 4;
          const availW = pageW - margin * 2;
          const availH = pageH - margin * 2;

          for (let i = 0; i < sheets.length; i++) {
            const sheet = sheets[i];
            let captureWidth = 1100;
            const initialHeight = sheet.scrollHeight;
            if (initialHeight > 880) {
              captureWidth = Math.min(1480, Math.round(1100 * Math.sqrt(initialHeight / 850)));
              if (container) {
                container.style.setProperty('width', captureWidth + 'px', 'important');
                container.style.setProperty('min-width', captureWidth + 'px', 'important');
                container.style.setProperty('max-width', captureWidth + 'px', 'important');
              }
              sheet.style.setProperty('width', captureWidth + 'px', 'important');
              sheet.style.setProperty('min-width', captureWidth + 'px', 'important');
              sheet.style.setProperty('max-width', captureWidth + 'px', 'important');
              await waitMs(80);
            }

            const canvas = await html2canvas(sheet, {
              scale: 2,
              useCORS: true,
              logging: false,
              backgroundColor: '#ffffff',
              windowWidth: captureWidth,
              scrollX: 0,
              scrollY: 0,
              onclone: (clonedDoc) => {
                const fixStyle = clonedDoc.createElement('style');
                fixStyle.textContent = 'img { display: inline-block !important; } table { border-collapse: collapse !important; }';
                clonedDoc.head.appendChild(fixStyle);
              }
            });

            sheet.style.removeProperty('width');
            sheet.style.removeProperty('min-width');
            sheet.style.removeProperty('max-width');
            if (container) {
              container.style.removeProperty('width');
              container.style.removeProperty('min-width');
              container.style.removeProperty('max-width');
            }

            const imgData = canvas.toDataURL('image/jpeg', 0.96);
            const ratio = Math.min(availW / canvas.width, availH / canvas.height);
            const renderW = canvas.width * ratio;
            const renderH = canvas.height * ratio;
            const offsetX = (pageW - renderW) / 2;
            const offsetY = margin;

            if (i > 0) {
              pdf.addPage('letter', 'landscape');
            }
            pdf.addImage(imgData, 'JPEG', offsetX, offsetY, renderW, renderH, undefined, 'FAST');
          }

          const arrayBuffer = pdf.output('arraybuffer');
          window.parent.postMessage(
            { type: 'FERROVIA_PDF_READY', requestId: ${JSON.stringify(requestId).replace(/</g, '\\u003c')}, buffer: arrayBuffer },
            '*',
            [arrayBuffer]
          );
        } catch (err) {
          window.parent.postMessage(
            { type: 'FERROVIA_PDF_ERROR', requestId: ${JSON.stringify(requestId).replace(/</g, '\\u003c')}, message: String(err && err.message ? err.message : err) },
            '*'
          );
        }
      }

      if (document.readyState === 'complete') {
        run();
      } else {
        window.addEventListener('load', run, { once: true });
      }
    })();
  </script>
</body>
</html>`;

  return new Promise((resolve, reject) => {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.left = '-10000px';
    iframe.style.top = '0';
    iframe.style.width = '1200px';
    iframe.style.height = '900px';
    iframe.style.border = '0';
    iframe.style.pointerEvents = 'none';
    iframe.setAttribute('aria-hidden', 'true');

    let settled = false;

    const cleanup = () => {
      window.removeEventListener('message', handleMessage);
      clearTimeout(timeoutId);
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.requestId !== requestId) return;
      if (settled) return;
      settled = true;
      cleanup();

      if (data.type === 'FERROVIA_PDF_READY' && data.buffer) {
        const blob = new Blob([data.buffer], { type: 'application/pdf' });
        resolve({ blob, fileName, reportsCount: cycleReports.length });
      } else {
        reject(new Error(data.message || 'Falha ao gerar o PDF consolidado do ciclo.'));
      }
    };

    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Tempo limite excedido ao gerar o PDF consolidado.'));
    }, 25_000);

    window.addEventListener('message', handleMessage);
    iframe.srcdoc = iframeHtml;
    document.body.appendChild(iframe);
  });
}

export function openReportPdfPrintView(
  targetReport: ShiftReport,
  trains?: TrainForecast[],
  allReports?: ShiftReport[]
): void {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    return;
  }

  const { targetReport: normalizedTarget, targetOpKey, cycleReports } =
    getConsolidatedCycleReports(targetReport, allReports);

  const reportsSheetsHtml = cycleReports
    .map((rep, idx) =>
      renderSingleReportHtml(rep, trains, rep.id === normalizedTarget.id, idx, cycleReports.length)
    )
    .join('');

  const safePrintFileName = getConsolidatedPdfFileName(
    targetOpKey,
    normalizedTarget.shiftLetter,
    cycleReports.length
  );

  const htmlContent = `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Relatórios Diários de Balança - Ciclo ${escapeHtml(targetOpKey)}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>
  <style>
    /*
     * CORREÇÃO CRÍTICA html2canvas + Tailwind Preflight:
     * O Tailwind Preflight define "img { display: block }", o que quebra o cálculo interno
     * de baseline de fonte do html2canvas e desloca todos os textos para baixo (sobrepondo linhas).
     */
    img {
      display: inline-block !important;
    }

    /* Compact layout rules shared between print and print-measurement */
    .compact-sheet-rules .space-y-2\\.5 > :not([hidden]) ~ :not([hidden]),
    .compact-sheet-rules .space-y-3\\.5 > :not([hidden]) ~ :not([hidden]),
    .compact-sheet-rules .space-y-4 > :not([hidden]) ~ :not([hidden]) {
      margin-top: 0.45rem !important;
    }
    .compact-sheet-rules .space-y-2 > :not([hidden]) ~ :not([hidden]),
    .compact-sheet-rules .space-y-1\\.5 > :not([hidden]) ~ :not([hidden]) {
      margin-top: 0.35rem !important;
    }
    .compact-sheet-rules th,
    .compact-sheet-rules td {
      padding-top: 4px !important;
      padding-bottom: 4px !important;
      line-height: 1.35 !important;
      vertical-align: middle !important;
    }
    .compact-sheet-rules .wagon-pos-table th,
    .compact-sheet-rules .wagon-pos-table td {
      padding-top: 2px !important;
      padding-bottom: 2px !important;
      font-size: 10px !important;
      line-height: 1.2 !important;
      vertical-align: middle !important;
    }

    @media print {
      @page {
        size: letter landscape;
        margin: 4mm;
      }
      html, body {
        background: white !important;
        color: #0f172a !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        margin: 0 !important;
        padding: 0 !important;
        width: 100% !important;
        height: 199mm !important;
        max-height: 199mm !important;
        overflow: hidden !important;
      }
      .no-print {
        display: none !important;
      }
      #document-container {
        width: 100% !important;
        max-width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      .document-sheet {
        display: none !important;
      }
      .document-sheet.is-target-report {
        display: block !important;
        padding: 0 !important;
        margin: 0 auto !important;
        max-width: 100% !important;
        width: 100% !important;
        border: none !important;
        border-radius: 0 !important;
        box-shadow: none !important;
        zoom: var(--print-zoom, 1);
        page-break-inside: avoid !important;
        break-inside: avoid !important;
        page-break-after: avoid !important;
        break-after: avoid !important;
      }
      .document-sheet.is-target-report .space-y-2\\.5 > :not([hidden]) ~ :not([hidden]),
      .document-sheet.is-target-report .space-y-3\\.5 > :not([hidden]) ~ :not([hidden]) {
        margin-top: 0.45rem !important;
      }
      .document-sheet.is-target-report .space-y-2 > :not([hidden]) ~ :not([hidden]),
      .document-sheet.is-target-report .space-y-1\\.5 > :not([hidden]) ~ :not([hidden]) {
        margin-top: 0.35rem !important;
      }
      .document-sheet.is-target-report th,
      .document-sheet.is-target-report td {
        padding-top: 4px !important;
        padding-bottom: 4px !important;
        line-height: 1.35 !important;
        vertical-align: middle !important;
      }
      .document-sheet.is-target-report .wagon-pos-table th,
      .document-sheet.is-target-report .wagon-pos-table td {
        padding-top: 2px !important;
        padding-bottom: 2px !important;
        font-size: 10px !important;
        line-height: 1.2 !important;
        vertical-align: middle !important;
      }
      .document-sheet.is-target-report .railway-print-table th,
      .document-sheet.is-target-report .railway-print-table td {
        padding: 3px 3px !important;
        font-size: 10px !important;
        line-height: 1.25 !important;
        word-break: break-word !important;
      }
    }

    .document-sheet {
      page-break-after: always;
      break-after: page;
      page-break-inside: avoid;
      break-inside: avoid;
      margin-bottom: 2rem;
    }
    .document-sheet:last-child {
      page-break-after: auto;
      break-after: auto;
      margin-bottom: 0;
    }

    /* Hidden measurement state to calculate exact print zoom */
    body.print-measure-mode .document-sheet.is-target-report {
      width: 1040px !important;
      min-width: 1040px !important;
      max-width: 1040px !important;
      padding: 0 !important;
      border: none !important;
      box-shadow: none !important;
    }

    /* Clean Export styles when capturing each sheet onto 1 exact Letter Landscape PDF page */
    body.pdf-export-mode {
      background: #ffffff !important;
    }
    body.pdf-export-mode #document-container {
      width: 1100px !important;
      min-width: 1100px !important;
      max-width: 1100px !important;
      margin: 0 auto !important;
      padding: 0 !important;
      display: block !important;
    }
    body.pdf-export-mode .document-sheet {
      display: block !important;
      margin: 0 auto 12px auto !important;
      width: 1100px !important;
      min-width: 1100px !important;
      max-width: 1100px !important;
      box-shadow: none !important;
      border-radius: 0 !important;
      border: none !important;
      padding: 8px 10px !important;
      box-sizing: border-box !important;
    }
    body.pdf-export-mode .space-y-2\\.5 > :not([hidden]) ~ :not([hidden]),
    body.pdf-export-mode .space-y-3\\.5 > :not([hidden]) ~ :not([hidden]),
    body.pdf-export-mode .space-y-4 > :not([hidden]) ~ :not([hidden]) {
      margin-top: 0.55rem !important;
    }
    body.pdf-export-mode .space-y-2 > :not([hidden]) ~ :not([hidden]),
    body.pdf-export-mode .space-y-1\\.5 > :not([hidden]) ~ :not([hidden]) {
      margin-top: 0.4rem !important;
    }
    body.pdf-export-mode table {
      border-collapse: collapse !important;
    }
    body.pdf-export-mode th,
    body.pdf-export-mode td {
      padding: 5px 6px !important;
      line-height: 1.35 !important;
      vertical-align: middle !important;
    }
    body.pdf-export-mode .wagon-pos-table th,
    body.pdf-export-mode .wagon-pos-table td {
      padding: 2px 5px !important;
      font-size: 10px !important;
      line-height: 1.2 !important;
      vertical-align: middle !important;
    }
    body.pdf-export-mode .railway-print-table th,
    body.pdf-export-mode .railway-print-table td {
      padding: 4px 3px !important;
      font-size: 10.5px !important;
      line-height: 1.25 !important;
      word-break: break-word !important;
    }
    body.pdf-export-mode .no-print {
      display: none !important;
    }
  </style>
</head>
<body class="bg-slate-100 text-slate-800 font-sans p-4 antialiased min-h-screen flex flex-col justify-start items-center">

  <!-- Floating Sticky Action Header (Screen Only) -->
  <div class="no-print sticky top-0 z-50 bg-slate-900/95 text-white p-3 rounded-lg shadow-xl mb-5 border border-slate-700 flex flex-wrap items-center justify-between gap-3 w-full max-w-[1100px] mx-auto backdrop-blur-md">

    <div class="flex items-center gap-2.5">
      <button
        id="download-btn"
        onclick="downloadPdf()"
        class="bg-blue-600 hover:bg-blue-500 text-white font-mono font-black px-4 py-2 rounded-md text-xs uppercase tracking-wide transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
        title="Baixar arquivo PDF contendo todos os relatórios do ciclo (1 folha por turno)"
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path></svg>
        <span>BAIXAR PDF CONSOLIDADO (${cycleReports.length} TURNO${cycleReports.length > 1 ? 'S' : ''})</span>
      </button>

      <button
        onclick="triggerPrint()"
        class="bg-emerald-600 hover:bg-emerald-500 text-white font-mono font-black px-4 py-2 rounded-md text-xs uppercase tracking-wide transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
        title="Imprimir apenas o relatório selecionado (Turno ${escapeHtml(normalizedTarget.shiftLetter)}) em 1 única folha"
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"></path></svg>
        <span>IMPRIMIR</span>
      </button>
    </div>
  </div>

  <!-- Main Container holding all reports of cycle -->
  <div id="document-container" class="w-full max-w-[1100px] mx-auto">
    ${reportsSheetsHtml}
  </div>

  <script>
    /**
     * Calcula o fator de escala exato (--print-zoom) para que o relatório selecionado
     * SEMPRE caiba em uma única folha Paisagem (tanto A4 297x210mm quanto Carta 279.4x215.9mm),
     * mesmo com muitos trens em TEG/TEAG ou textos extensos em Observações / Restrições.
     */
    function computePrintZoom() {
      const targetSheet = document.querySelector('.document-sheet.is-target-report');
      if (!targetSheet) return;

      const prevZoom = targetSheet.style.getPropertyValue('--print-zoom');
      targetSheet.style.setProperty('--print-zoom', '1');
      document.body.classList.add('print-measure-mode');
      targetSheet.classList.add('compact-sheet-rules');

      // Altura e largura seguras imprimíveis compatíveis com A4 Paisagem e Carta Paisagem
      const maxPrintableHeightPx = 720;
      const maxPrintableWidthPx = 1040;
      const measuredHeight = targetSheet.scrollHeight;
      const measuredWidth = targetSheet.scrollWidth;

      targetSheet.classList.remove('compact-sheet-rules');
      document.body.classList.remove('print-measure-mode');

      const heightZoom = measuredHeight > maxPrintableHeightPx ? maxPrintableHeightPx / measuredHeight : 1;
      const widthZoom = measuredWidth > maxPrintableWidthPx ? maxPrintableWidthPx / measuredWidth : 1;
      const zoom = Math.max(0.22, Math.min(1, heightZoom, widthZoom));
      targetSheet.style.setProperty('--print-zoom', zoom.toFixed(4));
      return prevZoom;
    }

    function triggerPrint() {
      computePrintZoom();
      window.print();
    }

    window.addEventListener('load', function () {
      setTimeout(computePrintZoom, 250);
    });
    window.addEventListener('resize', function () {
      computePrintZoom();
    });
    window.addEventListener('beforeprint', function () {
      computePrintZoom();
    });

    /**
     * Gera o PDF capturando cada relatório individualmente e encaixando-o
     * proporcionalmente em EXATAMENTE 1 página Paisagem (sem jamais quebrar em 2 folhas),
     * mesmo com grande volume de trens TEG/TEAG ou observações extensas.
     */
    async function downloadPdf() {
      const btn = document.getElementById('download-btn');
      const originalText = btn ? btn.innerHTML : '';
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="animate-pulse">GERANDO PDF...</span>';
      }

      try {
        if (typeof html2canvas === 'undefined' || !window.jspdf || !window.jspdf.jsPDF) {
          throw new Error('Bibliotecas html2canvas/jsPDF não carregadas.');
        }

        window.scrollTo(0, 0);
        document.body.classList.add('pdf-export-mode');

        // Aguarda fontes e reflow completo após ativar pdf-export-mode
        if (document.fonts && document.fonts.ready) {
          await document.fonts.ready;
        }
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

        const sheets = Array.from(document.querySelectorAll('.document-sheet'));
        const container = document.getElementById('document-container');
        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF({
          unit: 'mm',
          format: 'letter',
          orientation: 'landscape',
          compress: true
        });

        const pageW = pdf.internal.pageSize.getWidth();  // 279.4mm
        const pageH = pdf.internal.pageSize.getHeight(); // 215.9mm
        const margin = 4; // 4mm de margem limpa em todos os lados
        const availW = pageW - margin * 2;
        const availH = pageH - margin * 2;

        for (let i = 0; i < sheets.length; i++) {
          const sheet = sheets[i];

          // Se o relatório estiver muito alto (muitos trens ou observações longas), alarga suavemente
          // a largura de captura para que o texto ocupe melhor a folha paisagem e fique mais legível
          let captureWidth = 1100;
          const initialHeight = sheet.scrollHeight;
          if (initialHeight > 880) {
            captureWidth = Math.min(1480, Math.round(1100 * Math.sqrt(initialHeight / 850)));
            if (container) {
              container.style.setProperty('width', captureWidth + 'px', 'important');
              container.style.setProperty('min-width', captureWidth + 'px', 'important');
              container.style.setProperty('max-width', captureWidth + 'px', 'important');
            }
            sheet.style.setProperty('width', captureWidth + 'px', 'important');
            sheet.style.setProperty('min-width', captureWidth + 'px', 'important');
            sheet.style.setProperty('max-width', captureWidth + 'px', 'important');
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          }

          const canvas = await html2canvas(sheet, {
            scale: 2,
            useCORS: true,
            logging: false,
            backgroundColor: '#ffffff',
            windowWidth: captureWidth,
            scrollX: 0,
            scrollY: 0,
            onclone: (clonedDoc) => {
              const fixStyle = clonedDoc.createElement('style');
              fixStyle.textContent = 'img { display: inline-block !important; } table { border-collapse: collapse !important; }';
              clonedDoc.head.appendChild(fixStyle);
            }
          });

          // Restaura larguras inline após captura desta folha
          sheet.style.removeProperty('width');
          sheet.style.removeProperty('min-width');
          sheet.style.removeProperty('max-width');
          if (container) {
            container.style.removeProperty('width');
            container.style.removeProperty('min-width');
            container.style.removeProperty('max-width');
          }

          const imgData = canvas.toDataURL('image/jpeg', 0.96);

          // Ajusta proporcionalmente para caber 100% dentro de 1 única página sem cortes nem quebra
          const ratio = Math.min(availW / canvas.width, availH / canvas.height);
          const renderW = canvas.width * ratio;
          const renderH = canvas.height * ratio;
          const offsetX = (pageW - renderW) / 2;
          const offsetY = margin;

          if (i > 0) {
            pdf.addPage('letter', 'landscape');
          }
          pdf.addImage(imgData, 'JPEG', offsetX, offsetY, renderW, renderH, undefined, 'FAST');
        }

        pdf.save(${JSON.stringify(safePrintFileName).replace(/</g, '\\u003c')});
      } catch (err) {
        console.error('Erro ao gerar PDF de página única:', err);
        document.body.classList.remove('pdf-export-mode');
        triggerPrint();
      } finally {
        const container = document.getElementById('document-container');
        if (container) {
          container.style.removeProperty('width');
          container.style.removeProperty('min-width');
          container.style.removeProperty('max-width');
        }
        document.body.classList.remove('pdf-export-mode');
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = originalText;
        }
      }
    }
  </script>

</body>
</html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}

