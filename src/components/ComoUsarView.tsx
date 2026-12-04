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
        title: 'Consultar os status dos terminais TEG e TEAG',
        description:
          'Acompanhe o andamento de descarga de cada composição por terminal e clique diretamente no trem desejado para abrir o comparativo digital.',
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
    shortDesc: 'Controle de previsões, aceites, cacos e comparativo digital',
    overview:
      'Módulo principal da operação ferroviária para acompanhar composições em antecipação, descarga e finalizadas, formalizar o Comparativo Digital, importar pesos da balança dinâmica e registrar aceites (inclusive de cacos) de forma integrada ao Relatório de Turno.',
    steps: [
      {
        title: 'Cadastrar ou localizar uma composição',
        description:
          'Para registrar novos trens na Gestão Ferroviária, insira uma nova linha de trem no Relatório de Turno em andamento do seu expediente. Composições cadastradas com status "S/DOC" ou "ANTECIPAÇÃO" aparecem automaticamente na Gestão Ferroviária, prontas para formalização do comparativo e acompanhamento na descarga.',
        tip: 'Você também pode utilizar a busca e as abas do painel para localizar rapidamente qualquer composição por prefixo, terminal ou status.',
      },
      {
        title: 'Montar o Comparativo Digital',
        description:
          'Abra os trens que estiverem com o status do comparativo em vermelho para iniciar a formalização. Basta seguir o fluxo solicitado para cada ferrovia (RUMO, MRS ou VLI) anexando os arquivos correspondentes para carregar placas, clientes, origens e pesos de origem.',
        tip: 'Caso não tenha a planilha padrão da ferrovia em mãos, utilize a Planilha Base disponibilizada pelo próprio sistema dentro do painel de formalização.',
      },
      {
        title: 'Gerenciar aceite e andamento da descarga',
        description:
          'Acompanhe o progresso de cada composição em descarga diretamente nos cards e dentro do Comparativo Digital. Quando precisar corrigir informações como horário de encoste/aceite, placa, origem ou cliente, ative o "Modo Edição" no comparativo. Durante a operação, controle a baixa de saída dos vagões, preencha vistorias em caso de quebra, realize a confirmação de talhe e finalize a composição.',
      },
      {
        title: 'Importar pesos da Balança Dinâmica',
        description:
          'Dentro do Comparativo Digital, clique no botão "Balança Dinâmica" e anexe a planilha exportada do SPF. O sistema faz a leitura automática das placas e preenche os pesos correspondentes de cada vagão (Peso Bruto ou Tara, conforme o tipo de pesagem selecionado).',
      },
      {
        title: 'Aceite de Cacos',
        description:
          'Para registrar composições de caco, utilize a opção de registrar encoste/aceite diretamente na Gestão Ferroviária para gerar o comparativo de caco, ou realize o lançamento pelo Relatório de Turno adicionando a linha de trem correspondente.',
      },
      {
        title: 'Integração com o módulo Relatório de Turno',
        description:
          'A Gestão Ferroviária é totalmente integrada ao Relatório de Turno: ao adicionar uma nova linha de trem no relatório em andamento, um card é criado automaticamente na Gestão Ferroviária. Da mesma forma, ao registrar o aceite de uma composição já presente na Gestão Ferroviária, o status no Relatório de Turno muda automaticamente de "ANTECIPAÇÃO" para "ACEITE" e a seção de Chegadas 24h é preenchida conforme os dados do comparativo aceito.',
        tip: 'Mantenha o Comparativo Digital sempre atualizado para garantir que as informações refletidas no Relatório de Turno e nas Chegadas 24h estejam exatas.',
      },
    ],
  },
  {
    id: 'relatorio_turno',
    name: 'Relatório de Turno',
    shortDesc: 'Passagem de turno, ciclos diários e envio por e-mail',
    overview:
      'Espaço dedicado à formalização da passagem de turno da Balança, reunindo Posição de Vagões, Status Ferroviário, Fluxo Rodoviário, Chegadas 24h (Detalhamento de Aceite) e Observações importantes do expediente.',
    steps: [
      {
        title: 'Ciclos de Relatórios Diários',
        description:
          'O sistema organiza os relatórios de turno em ciclos operacionais diários, seguindo o horário de fechamento dos terminais TEG e TEAG (das 07h00 às 06h59 do dia seguinte). Todos os turnos pertencentes ao mesmo ciclo ficam agrupados em um único histórico consolidado.',
      },
      {
        title: 'Iniciar ou continuar o relatório do turno',
        description:
          'Clique para criar o relatório do período atual (07x13, 13x19, 19x01 ou 01x07), informando a data, o turno e o nome do balancista responsável pelo fechamento. Mantenha o relatório em andamento ao longo do expediente para atualizar as informações conforme a operação avança ou incluir novos trens vinculados à Gestão Ferroviária.',
        tip: 'Manter o relatório do turno aberto permite que qualquer lançamento ou atualização feita na Gestão Ferroviária seja sincronizada automaticamente.',
      },
      {
        title: 'Como registrar o aceite de um trem',
        description:
          'O módulo Relatório de Turno é totalmente integrado à Gestão Ferroviária. Ao adicionar uma nova linha de trem com status "S/DOC" ou "ANTECIPAÇÃO" no relatório em andamento, um card correspondente é criado automaticamente na Gestão Ferroviária para formalização do comparativo e registro de encoste. Quando o encoste/aceite é registrado na Gestão Ferroviária, o status no Relatório de Turno é atualizado automaticamente e a seção de Chegadas Ferroviárias 24h (Detalhamento de Aceite) é preenchida com os dados do comparativo.',
      },
      {
        title: 'Preenchimento final e revisão do relatório de turno',
        description:
          'Antes de finalizar e enviar, faça uma conferência completa: revise os trens TEG e TEAG vinculados ao turno, o Detalhamento de Aceite (Chegadas 24h) e a Posição de Vagões, atualize a situação de caminhões no EcoPátio e nos terminais, e registre todas as ocorrências, pendências ou restrições relevantes para o próximo turno que assumirá a operação.',
      },
      {
        title: 'Finalizar, imprimir ou baixar em PDF',
        description:
          'Após salvar ou finalizar o relatório do turno, utilize os botões de visualização disponíveis para imprimir ou baixar o PDF consolidado do ciclo diário, pronto para conferência e arquivamento.',
      },
      {
        title: 'Envio por e-mail',
        description:
          'Ao concluir e submeter o relatório de turno, utilize o botão "Abrir no Outlook Web". O sistema prepara automaticamente o rascunho do e-mail no formato padrão de envio (com assunto, corpo e opção de saudação "Bom dia", "Boa tarde" ou "Boa noite") e realiza o download automático do PDF do relatório consolidado para que você apenas o anexe antes de enviar.',
        tip: 'Confira os destinatários e anexe o arquivo PDF baixado automaticamente antes de confirmar o envio no Outlook Web.',
      },
    ],
  },
  {
    id: 'cameras',
    name: 'Câmeras das Balanças',
    shortDesc: 'Monitoramento visual das balanças',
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
    shortDesc: 'Consultas históricas, consolidados',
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
          'Consulte os totais consolidados e clique nos registros listados ou abrir o comparativo correspondente.',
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
              Guia prático com o passo a passo do sistema.
            </p>
          </div>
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
