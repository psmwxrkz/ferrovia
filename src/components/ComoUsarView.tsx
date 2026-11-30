import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, ExternalLink, Search, X } from 'lucide-react';
import {
  EmblemaDashboardFA,
  EmblemaGestaoFA,
  EmblemaRelatorioTurnoFA,
  EmblemaCamerasFA,
  EmblemaRelatoriosFA,
  EmblemaComoUsarFA,
} from './EmblemasModulosFA';

export type AppModuleTab =
  | 'dashboard'
  | 'gestao'
  | 'relatorio_turno'
  | 'cameras'
  | 'relatorios';

export interface GuideStep {
  title: string;
  description: string;
  tip?: string;
}

export interface ModuleGuide {
  id: AppModuleTab;
  name: string;
  shortDesc: string;
  overview: string;
  steps: GuideStep[];
}

const MODULOS_GUIA: ModuleGuide[] = [
  {
    id: 'dashboard',
    name: 'Dashboard',
    shortDesc: 'Visão geral em tempo real da operação TEG e TEAG',
    overview:
      'Painel inicial com o resumo imediato dos trens em descarga, previsões de chegada, volume pesado e acesso rápido ao último relatório de turno.',
    steps: [
      {
        title: 'Acompanhar indicadores principais',
        description:
          'Na parte superior, verifique rapidamente quantos trens estão em descarga, as previsões ativas e os volumes registrados no ciclo operacional.',
      },
      {
        title: 'Consultar os cards de TEG e TEAG',
        description:
          'Acompanhe o andamento de descarga de cada composição por terminal e clique diretamente no trem desejado para abrir a listagem sequencial ou o comparativo digital.',
      },
      {
        title: 'Acessar o relatório de turno rapidamente',
        description:
          'Use os atalhos do painel para abrir o ciclo atual de relatórios de turno ou clique no logo Ferrovia Ativa no topo sempre que quiser voltar ao Dashboard.',
      },
    ],
  },
  {
    id: 'gestao',
    name: 'Gestão Ferroviária',
    shortDesc: 'Controle de previsões, aceites, descarga e comparativo digital',
    overview:
      'Módulo principal da operação ferroviária para cadastrar previsões, acompanhar composições em aceite/descarga, importar arquivos da balança dinâmica e realizar o comparativo de vagões.',
    steps: [
      {
        title: 'Cadastrar ou localizar uma composição',
        description:
          'Registre novos trens previstos informando prefixo, terminal (TEG ou TEAG), ferrovia, cliente e quantidade de vagões, ou utilize os filtros para localizar um trem existente.',
      },
      {
        title: 'Gerenciar aceite e andamento da descarga',
        description:
          'Acompanhe a barra de progresso de cada trem em descarga, atualize horários de encoste/aceite e consulte a listagem sequencial de vagões sempre que necessário.',
      },
      {
        title: 'Importar balança dinâmica e realizar o Comparativo Digital',
        description:
          'Abra o Comparativo Digital do trem para confrontar nota fiscal, balança dinâmica e divergências de peso antes de concluir o encerramento da composição.',
        tip: 'O status do comparativo é sincronizado automaticamente com o Relatório de Turno.',
      },
    ],
  },
  {
    id: 'relatorio_turno',
    name: 'Relatório de Turno',
    shortDesc: 'Passagem de turno 07x13, 13x19, 19x01 e 01x07',
    overview:
      'Espaço dedicado à formalização da passagem de turno da Balança e Portaria, reunindo Posição de Vagões, Status Ferroviário, Fluxo Rodoviário e Observações em uma única folha.',
    steps: [
      {
        title: 'Iniciar ou continuar o relatório do turno',
        description:
          'Clique para criar o relatório do período atual (07x13, 13x19, 19x01 ou 01x07), preenchendo data, turma e nome do balancista responsável.',
      },
      {
        title: 'Preencher a Posição de Vagões (opcional)',
        description:
          'Informe a quantidade de vagões por ramal (100, 200, 300) e aguardando 1ª pesagem. Você pode adicionar (+), renomear (lápis) ou remover (lixeira) clientes — o sistema sempre lembra os últimos clientes configurados no próximo turno.',
        tip: 'As linhas "VAZIOS PARA PESAR" permanecem fixas para TEG e TEAG.',
      },
      {
        title: 'Conferir Ferroviário, Rodoviário e Observações',
        description:
          'Revise os trens TEG e TEAG vinculados ao turno, atualize a situação de caminhões no EcoPátio, pátio externo e terminal, e registre ocorrências ou restrições relevantes.',
      },
      {
        title: 'Finalizar, imprimir ou baixar em PDF',
        description:
          'Após salvar ou finalizar o relatório, utilize os botões de visualização para imprimir ou baixar o PDF consolidado — o layout ajusta-se automaticamente para caber sempre em uma única folha paisagem.',
      },
    ],
  },
  {
    id: 'cameras',
    name: 'Câmeras das Balanças',
    shortDesc: 'Monitoramento visual das balanças ferroviárias e rodoviárias',
    overview:
      'Central de visualização das câmeras operacionais para apoio na conferência de vagões, locomotivas e fluxo nas balanças dos terminais.',
    steps: [
      {
        title: 'Selecionar a câmera ou ponto de balança',
        description:
          'Escolha a câmera desejada na grade de monitoramento para acompanhar a passagem das composições e caminhões em tempo real.',
      },
      {
        title: 'Alternar visualização e conferência',
        description:
          'Amplie o quadro desejado durante a pesagem para facilitar a leitura visual e a conferência junto aos registros da operação.',
      },
    ],
  },
  {
    id: 'relatorios',
    name: 'Relatórios',
    shortDesc: 'Consultas históricas, filtros e acompanhamento consolidado',
    overview:
      'Área analítica para consultar histórico de composições, volumes movimentados por período e consolidados operacionais de TEG e TEAG.',
    steps: [
      {
        title: 'Aplicar filtros de busca e período',
        description:
          'Filtre por terminal, cliente, produto ou intervalo de datas para localizar rapidamente os registros desejados.',
      },
      {
        title: 'Analisar os dados e acessar detalhes',
        description:
          'Consulte os totais consolidados e clique nos registros listados para inspecionar a listagem sequencial ou abrir o comparativo correspondente.',
      },
    ],
  },
];

function renderModuleEmblem(id: AppModuleTab, className: string, idSuffix: string) {
  switch (id) {
    case 'dashboard':
      return <EmblemaDashboardFA className={className} idSuffix={idSuffix} />;
    case 'gestao':
      return <EmblemaGestaoFA className={className} idSuffix={idSuffix} />;
    case 'relatorio_turno':
      return <EmblemaRelatorioTurnoFA className={className} idSuffix={idSuffix} />;
    case 'cameras':
      return <EmblemaCamerasFA className={className} idSuffix={idSuffix} />;
    case 'relatorios':
      return <EmblemaRelatoriosFA className={className} idSuffix={idSuffix} />;
  }
}

interface ComoUsarViewProps {
  onNavigateToTab: (tab: AppModuleTab) => void;
}

export const ComoUsarView: React.FC<ComoUsarViewProps> = ({ onNavigateToTab }) => {
  const [selectedModuleId, setSelectedModuleId] = useState<AppModuleTab>('dashboard');
  const [searchQuery, setSearchQuery] = useState('');

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredModules = useMemo(() => {
    if (!normalizedQuery) return MODULOS_GUIA;
    return MODULOS_GUIA.filter((mod) => {
      const inHeader =
        mod.name.toLowerCase().includes(normalizedQuery) ||
        mod.shortDesc.toLowerCase().includes(normalizedQuery) ||
        mod.overview.toLowerCase().includes(normalizedQuery);
      const inSteps = mod.steps.some(
        (s) =>
          s.title.toLowerCase().includes(normalizedQuery) ||
          s.description.toLowerCase().includes(normalizedQuery) ||
          (s.tip && s.tip.toLowerCase().includes(normalizedQuery))
      );
      return inHeader || inSteps;
    });
  }, [normalizedQuery]);

  const activeModule = useMemo(() => {
    const exact = filteredModules.find((m) => m.id === selectedModuleId);
    return exact || filteredModules[0] || MODULOS_GUIA[0];
  }, [filteredModules, selectedModuleId]);

  const activeIndex = MODULOS_GUIA.findIndex((m) => m.id === activeModule.id);
  const prevModule = activeIndex > 0 ? MODULOS_GUIA[activeIndex - 1] : null;
  const nextModule = activeIndex < MODULOS_GUIA.length - 1 ? MODULOS_GUIA[activeIndex + 1] : null;

  return (
    <div className="space-y-4">
      {/* Cabeçalho da Central de Guia */}
      <section className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
            <EmblemaComoUsarFA className="w-6 h-6" idSuffix="guia-hero" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-[#08213D] tracking-tight leading-snug">
              Como Usar o Ferrovia Ativa
            </h1>
            <p className="text-sm text-slate-600 mt-0.5 leading-relaxed">
              Guia prático com o passo a passo de cada módulo do sistema, organizado de forma simples e direta.
            </p>
          </div>
        </div>

        {/* Busca rápida nos tutoriais */}
        <div className="relative w-full sm:w-72 shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar módulo ou assunto..."
            aria-label="Buscar módulo ou assunto"
            className="w-full pl-9 pr-8 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#009698] focus:ring-2 focus:ring-[#009698]/15 transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Limpar busca"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5 rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </section>

      {/* Layout Principal: Índice de Módulos (Esquerda) + Passo a Passo (Direita) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Coluna Esquerda: Navegação pelos Módulos */}
        <aside className="lg:col-span-4 xl:col-span-3 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Módulos do Sistema
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {filteredModules.length}/{MODULOS_GUIA.length}
            </span>
          </div>

          {filteredModules.length === 0 ? (
            <div className="p-5 text-center space-y-2">
              <p className="text-sm text-slate-600">
                Nenhum guia encontrado para "{searchQuery}".
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs font-semibold text-[#008294] hover:text-[#08213D] underline cursor-pointer"
              >
                Ver todos os módulos
              </button>
            </div>
          ) : (
            <nav aria-label="Módulos do guia" className="divide-y divide-slate-100">
              {filteredModules.map((mod) => {
                const isSelected = mod.id === activeModule.id;
                const moduleNum = String(MODULOS_GUIA.findIndex((m) => m.id === mod.id) + 1).padStart(2, '0');
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => setSelectedModuleId(mod.id)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-cyan-50/70 text-[#08213D]'
                        : 'bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="mt-0.5 shrink-0">
                      {renderModuleEmblem(mod.id, 'w-5 h-5', `guide-list-${mod.id}`)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-sm truncate ${
                            isSelected ? 'font-bold text-[#08213D]' : 'font-semibold text-slate-800'
                          }`}
                        >
                          {mod.name}
                        </span>
                        <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                          {moduleNum}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                        {mod.shortDesc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </nav>
          )}
        </aside>

        {/* Coluna Direita: Conteúdo Passo a Passo do Módulo Selecionado */}
        <article className="lg:col-span-8 xl:col-span-9 bg-white border border-slate-200 rounded-lg overflow-hidden">
          {/* Topo do Módulo */}
          <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
                {renderModuleEmblem(activeModule.id, 'w-7 h-7', `guide-active-${activeModule.id}`)}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono tabular-nums">
                    Módulo {String(activeIndex + 1).padStart(2, '0')} de {String(MODULOS_GUIA.length).padStart(2, '0')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{activeModule.steps.length} passos</span>
                </div>
                <h2 className="text-xl font-bold text-[#08213D] tracking-tight mt-0.5">
                  {activeModule.name}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigateToTab(activeModule.id)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#08213D] hover:bg-[#0d3158] rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Abrir módulo</span>
              <ExternalLink className="w-3.5 h-3.5 text-cyan-300" />
            </button>
          </div>

          {/* Resumo do Módulo */}
          <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200">
            <p className="text-sm text-slate-700 leading-relaxed max-w-3xl">
              {activeModule.overview}
            </p>
          </div>

          {/* Lista Numerada de Passos */}
          <div className="px-6 py-5 divide-y divide-slate-100">
            {activeModule.steps.map((step, index) => (
              <div
                key={`${activeModule.id}-step-${index}`}
                className="py-4 first:pt-1 last:pb-1 flex items-start gap-4"
              >
                <div className="w-7 h-7 rounded-md bg-[#08213D] text-white font-mono text-xs font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
                  {String(index + 1).padStart(2, '0')}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <h3 className="text-sm font-bold text-slate-900 leading-snug">
                    {step.title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">
                    {step.description}
                  </p>
                  {step.tip && (
                    <p className="text-xs text-[#007485] font-medium pt-1">
                      Dica: {step.tip}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Rodapé de Navegação entre Módulos */}
          <div className="px-6 py-3.5 bg-slate-50/70 border-t border-slate-200 flex items-center justify-between gap-3">
            {prevModule ? (
              <button
                type="button"
                onClick={() => setSelectedModuleId(prevModule.id)}
                className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-[#08213D] py-1.5 px-2.5 rounded-md hover:bg-white border border-transparent hover:border-slate-200 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Anterior: {prevModule.name}</span>
              </button>
            ) : (
              <div />
            )}

            {nextModule ? (
              <button
                type="button"
                onClick={() => setSelectedModuleId(nextModule.id)}
                className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-[#08213D] py-1.5 px-2.5 rounded-md hover:bg-white border border-transparent hover:border-slate-200 transition-colors cursor-pointer"
              >
                <span>Próximo: {nextModule.name}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <div />
            )}
          </div>
        </article>
      </div>
    </div>
  );
};
