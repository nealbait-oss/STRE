import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Department, Objective, Task } from '../../types/stre';
import {
  computeExecutiveAreaBars,
  computeExecutiveWeeklySeries,
} from '../../services/performanceService';

interface ExecutiveSummaryChartProps {
  mode: 'weeks' | 'areas';
  tasks: Task[];
  objectives: Objective[];
  departments: Department[];
  canViewAllKpis: boolean;
  userDepartmentId: string | null;
}

export const ExecutiveSummaryChart: React.FC<ExecutiveSummaryChartProps> = ({
  mode,
  tasks,
  objectives,
  departments,
  canViewAllKpis,
  userDepartmentId,
}) => {
  const weeklySeries = useMemo(() => computeExecutiveWeeklySeries(tasks), [tasks]);
  const areaBars = useMemo(
    () =>
      computeExecutiveAreaBars({
        departments,
        tasks,
        objectives,
        canViewAllKpis,
        userDepartmentId,
      }),
    [departments, tasks, objectives, canViewAllKpis, userDepartmentId]
  );

  const [animatedValues, setAnimatedValues] = useState<number[]>(() =>
    weeklySeries.map((p) => p.value)
  );
  const valuesRef = useRef<number[]>(animatedValues);
  const signature = weeklySeries.map((p) => p.value).join(',');

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const targets = signature ? signature.split(',').map(Number) : [];
    const start =
      valuesRef.current.length === targets.length
        ? valuesRef.current
        : targets.map(() => 0);

    if (start.every((v, i) => v === targets[i])) {
      valuesRef.current = targets;
      setAnimatedValues(targets);
      return;
    }

    const duration = 280;
    const t0 = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const interpolated = targets.map(
        (target, i) => start[i] + (target - start[i]) * eased
      );
      valuesRef.current = interpolated;
      setAnimatedValues(interpolated);

      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        valuesRef.current = targets;
        setAnimatedValues(targets);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [signature]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPinnedIdx(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, []);

  if (mode === 'areas') {
    if (areaBars.length === 0) {
      return (
        <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-[#E2E8F0] text-[13px] text-[#64748B]">
          Sin departamentos registrados.
        </div>
      );
    }

    return (
      <div className="space-y-4 py-1">
        {areaBars.map((area) => {
          const tone =
            area.compliancePct >= 70
              ? '#10B981'
              : area.compliancePct >= 45
                ? '#2563EB'
                : '#F59E0B';
          return (
            <div key={area.id} className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                <span className="font-semibold text-[#0F172A]">{area.name}</span>
                <div className="flex items-center gap-3 font-mono tabular-nums text-[12px]">
                  <span className="text-[#64748B]">
                    {area.doneTasks}/{area.totalTasks} tareas
                  </span>
                  {area.pendingVal > 0 && (
                    <span className="text-[#D97706]">{area.pendingVal} valid.</span>
                  )}
                  {area.overdue > 0 && (
                    <span className="text-[#DC2626]">{area.overdue} venc.</span>
                  )}
                  <span className="font-bold text-[#0F172A]">{area.compliancePct}%</span>
                </div>
              </div>
              <div className="ent-progress-track">
                <div
                  className="ent-progress-bar"
                  style={{ width: `${area.compliancePct}%`, backgroundColor: tone }}
                />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  const svgW = 680;
  const svgH = 198;
  const padL = 40;
  const padR = 20;
  const padT = 20;
  const padB = 30;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const coords = weeklySeries.map((pt, i) => {
    const val = animatedValues[i] ?? pt.value;
    const x =
      weeklySeries.length > 1
        ? padL + (i / (weeklySeries.length - 1)) * plotW
        : padL + plotW / 2;
    const y = padT + plotH - (Math.max(0, Math.min(100, val)) / 100) * plotH;
    return { x, y, ...pt };
  });

  const polylineStr = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const areaPathStr =
    coords.length > 1
      ? `M ${coords[0].x} ${padT + plotH} ` +
        coords.map((c) => `L ${c.x} ${c.y}`).join(' ') +
        ` L ${coords[coords.length - 1].x} ${padT + plotH} Z`
      : '';

  const activeIdx = hoveredIdx ?? pinnedIdx;
  const activeCoord = activeIdx !== null ? coords[activeIdx] ?? null : null;
  const currentWeek = weeklySeries[weeklySeries.length - 1];

  const getTooltipTransform = (coord: { idx: number; y: number }): string => {
    const xShift =
      coord.idx === 0 ? '-10%' : coord.idx === coords.length - 1 ? '-90%' : '-50%';
    const yShift = coord.y < 60 ? '0%' : '-100%';
    return `translate(${xShift}, ${yShift})`;
  };

  return (
    <div ref={containerRef} className="space-y-3">
      <div className="w-full overflow-hidden">
        <div className="relative w-full">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="h-44 sm:h-52 w-full select-none"
            role="img"
            aria-label="Evolución semanal real de cumplimiento operativo"
            onMouseLeave={() => setHoveredIdx(null)}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setPinnedIdx(null);
              }
            }}
          >
            <defs>
              <linearGradient id="streChartGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2563EB" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#2563EB" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {[100, 50, 0].map((val) => {
              const y = padT + plotH - (val / 100) * plotH;
              return (
                <g key={val}>
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-[#94A3B8] font-mono text-[10.5px]"
                  >
                    {val}%
                  </text>
                  <line
                    x1={padL}
                    y1={y}
                    x2={svgW - padR}
                    y2={y}
                    stroke="var(--border-default)"
                    strokeDasharray={val === 0 ? undefined : '4 4'}
                    strokeWidth="1"
                  />
                </g>
              );
            })}

            {areaPathStr && <path d={areaPathStr} fill="url(#streChartGrad)" />}

            <polyline
              fill="none"
              stroke="#2563EB"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polylineStr}
            />

            {coords.map((c) => {
              const isActive = activeIdx === c.idx;
              return (
                <g key={c.idx}>
                  {isActive && (
                    <>
                      <line
                        x1={c.x}
                        y1={padT}
                        x2={c.x}
                        y2={padT + plotH}
                        stroke="#2563EB"
                        strokeOpacity="0.35"
                        strokeDasharray="3 3"
                        strokeWidth="1"
                      />
                      <circle
                        cx={c.x}
                        cy={c.y}
                        r="9"
                        fill="#2563EB"
                        fillOpacity="0.16"
                      />
                    </>
                  )}

                  <circle
                    cx={c.x}
                    cy={c.y}
                    r={isActive ? 5.6 : 4.2}
                    fill="var(--bg-panel)"
                    stroke="#2563EB"
                    strokeWidth="2.4"
                    className="transition-all duration-150"
                  />

                  <circle
                    cx={c.x}
                    cy={c.y}
                    r="16"
                    fill="transparent"
                    className="cursor-pointer outline-none"
                    tabIndex={0}
                    role="button"
                    aria-label={`${c.label}: ${c.value}% (${c.completed}/${c.total} tareas), ${c.dateRange}`}
                    onMouseEnter={() => setHoveredIdx(c.idx)}
                    onFocus={() => setHoveredIdx(c.idx)}
                    onBlur={() => setHoveredIdx((prev) => (prev === c.idx ? null : prev))}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPinnedIdx((prev) => (prev === c.idx ? null : c.idx));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setPinnedIdx((prev) => (prev === c.idx ? null : c.idx));
                      }
                    }}
                  />

                  <text
                    x={c.x}
                    y={svgH - 6}
                    textAnchor="middle"
                    fill={
                      c.isCurrentWeek
                        ? '#2563EB'
                        : isActive
                          ? 'var(--text-primary)'
                          : '#64748B'
                    }
                    className="text-[11.5px] sm:text-[10.5px]"
                    fontWeight={c.isCurrentWeek || isActive ? 600 : 500}
                  >
                    {c.label}
                  </text>
                </g>
              );
            })}
          </svg>

          {activeCoord && (
            <div
              className="pointer-events-none absolute z-20 whitespace-nowrap rounded-lg border border-slate-700/80 bg-[#0F172A] px-3 py-2 text-white shadow-lg"
              style={{
                left: `${(activeCoord.x / svgW) * 100}%`,
                top: `${(((activeCoord.y < 60 ? activeCoord.y + 14 : activeCoord.y - 12)) / svgH) * 100}%`,
                transform: getTooltipTransform(activeCoord),
              }}
            >
              <p className="text-[12px] font-semibold leading-snug">
                <span>{activeCoord.label} · </span>
                <span className="font-mono font-bold tabular-nums text-[#60A5FA]">
                  {activeCoord.value}%
                </span>
                <span className="font-normal text-slate-200">
                  {' '}
                  ({activeCoord.completed}/{activeCoord.total}{' '}
                  {activeCoord.total === 1 ? 'tarea' : 'tareas'})
                </span>
              </p>
              <p className="mt-0.5 text-[10.5px] text-slate-400">{activeCoord.dateRange}</p>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2.5 text-[11.5px] text-[#64748B]">
        <span>
          {tasks.length === 0 ? (
            'Sin tareas registradas aún — al crear o aprobar tareas la serie se actualizará automáticamente.'
          ) : (
            <>
              Semana actual ({currentWeek.label}):{' '}
              <strong className="font-semibold tabular-nums text-[#0F172A]">
                {currentWeek.value}%
              </strong>{' '}
              · {currentWeek.completed}/{currentWeek.total}{' '}
              {currentWeek.total === 1 ? 'tarea completada' : 'tareas completadas'}
            </>
          )}
        </span>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
          Actualización en tiempo real
        </span>
      </div>
    </div>
  );
};
