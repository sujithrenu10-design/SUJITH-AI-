import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Layers } from 'lucide-react';
import { ModelBrandLogo } from './BrandLogo';
import type { ModelOption } from '../types';

export interface ModelTier {
  id: string;
  label: string;
  thinkingOverride: 'low' | 'medium' | 'high' | 'xhigh';
  description: string;
}

export const MODEL_TIERS: ModelTier[] = [
  { id: 'fast', label: 'Fast', thinkingOverride: 'low', description: 'Lowest latency streaming' },
  { id: 'mini', label: 'Mini', thinkingOverride: 'low', description: 'Eco compute efficiency' },
  { id: 'medium', label: 'Medium', thinkingOverride: 'medium', description: 'Balanced intelligence & reasoning' },
  { id: 'light', label: 'Light', thinkingOverride: 'high', description: 'Deep reasoning, agile execution' },
  { id: 'max', label: 'Max', thinkingOverride: 'xhigh', description: 'Maximum chain-of-thought compute' },
];

interface ModelSelectorPopupProps {
  modelLabel: string;
  iconStyle?: string;
  thinkingOverride?: string;
  onSelectTier: (tier: ModelTier) => void;
  onOpenModelSheet: () => void;
  className?: string;
  models?: ModelOption[];
  onSelectModel?: (id: string) => void;
}

export function ModelSelectorPopup({
  modelLabel,
  iconStyle,
  thinkingOverride,
  onSelectTier,
  onOpenModelSheet,
  className = '',
  models,
  onSelectModel,
}: ModelSelectorPopupProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [popoverLayout, setPopoverLayout] = useState<{
    offsetLeft: number;
    width: number;
    caretLeft: number;
  }>({ offsetLeft: 0, width: 296, caretLeft: 64 });

  const getInitialIndex = useCallback(() => {
    if (!thinkingOverride || thinkingOverride === 'auto') return 2;
    if (thinkingOverride === 'xhigh') return 4;
    if (thinkingOverride === 'high') return 3;
    if (thinkingOverride === 'medium') return 2;
    if (thinkingOverride === 'low') return 1;
    return 2;
  }, [thinkingOverride]);

  const [activeIndex, setActiveIndex] = useState<number>(getInitialIndex);

  useEffect(() => {
    setActiveIndex(getInitialIndex());
  }, [getInitialIndex]);

  // Clamp popover inside viewport so it never clips off the left or right edge
  const updatePopoverPosition = useCallback(() => {
    if (!containerRef.current || typeof window === 'undefined') return;
    const rect = containerRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const margin = 12;
    const width = Math.min(308, Math.max(250, vw - margin * 2));
    const desiredViewportLeft = rect.left;
    const clampedViewportLeft = Math.max(
      margin,
      Math.min(vw - width - margin, desiredViewportLeft)
    );
    const offsetLeft = clampedViewportLeft - rect.left;
    const buttonCenterX = rect.left + rect.width / 2;
    const caretLeft = Math.max(22, Math.min(width - 34, buttonCenterX - clampedViewportLeft - 6));
    setPopoverLayout({ offsetLeft, width, caretLeft });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePopoverPosition();
    window.addEventListener('resize', updatePopoverPosition);
    return () => window.removeEventListener('resize', updatePopoverPosition);
  }, [isOpen, updatePopoverPosition]);

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isOpen]);

  const activeTier = MODEL_TIERS[activeIndex] || MODEL_TIERS[2];

  // Map pointer clientX to closest stop index (0 to 4) within 16px inset track ends
  const updateStopFromClientX = useCallback(
    (clientX: number) => {
      if (!trackRef.current) return;
      const rect = trackRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const inset = 16;
      const usableWidth = Math.max(1, rect.width - inset * 2);
      const rawX = clientX - rect.left - inset;
      const clampedX = Math.max(0, Math.min(usableWidth, rawX));
      const ratio = clampedX / usableWidth;
      const nextIndex = Math.max(0, Math.min(4, Math.round(ratio * 4)));
      if (nextIndex !== activeIndex) {
        setActiveIndex(nextIndex);
        onSelectTier(MODEL_TIERS[nextIndex]);
      }
    },
    [activeIndex, onSelectTier]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if not supported
    }
    updateStopFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons > 0) {
      updateStopFromClientX(e.clientX);
    }
  };

  const stopLeftExpr = (idx: number) => `calc(16px + (100% - 32px) * ${idx / 4})`;
  const displayModel = modelLabel || 'SUJITH-1-ASTRA';

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      {/* Light-Theme Floating Popover anchored cleanly above the model pill */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Model Selector and Compute Level"
          style={{
            left: `${popoverLayout.offsetLeft}px`,
            width: `${popoverLayout.width}px`,
          }}
          className="animate-attach-in absolute bottom-[calc(100%+12px)] z-50 rounded-[22px] border border-[#DCE3F0] bg-white/95 p-3.5 text-[#0F172A] shadow-[0_16px_42px_rgba(15,23,42,0.12),0_2px_8px_rgba(37,99,235,0.06)] backdrop-blur-md"
        >
          {/* Top Row: Model Swirl Logo + Name | Active Tier Pill + Chevron (opens all 14 models) */}
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              onOpenModelSheet();
            }}
            title="Switch SUJITH AI model"
            className="group flex w-full items-center justify-between gap-2 rounded-xl bg-[#F8FAFF] px-2.5 py-2 text-left ring-1 ring-[#E6ECF8] transition-colors hover:bg-[#EFF4FF]"
          >
            <div className="flex min-w-0 items-center gap-2">
              <ModelBrandLogo style={iconStyle} className="h-5 w-5 shrink-0" />
              <span className="truncate text-[13.5px] font-bold tracking-tight text-[#0F172A] transition-colors group-hover:text-[#2563EB]">
                {displayModel}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <span className="rounded-full bg-[#EFF4FF] px-2 py-0.5 text-[11px] font-bold text-[#2563EB] ring-1 ring-[#D5E3FF]">
                {activeTier.label}
              </span>
              <ChevronRight className="h-4 w-4 text-[#64748B] transition-transform group-hover:translate-x-0.5 group-hover:text-[#2563EB]" />
            </div>
          </button>

          {/* Middle Row: 5-Stop Light-Theme Compute Slider */}
          <div className="mt-3 px-0.5">
            <div
              ref={trackRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              role="slider"
              aria-valuemin={0}
              aria-valuemax={4}
              aria-valuenow={activeIndex}
              aria-valuetext={`${displayModel} ${activeTier.label}`}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  const next = Math.min(4, activeIndex + 1);
                  setActiveIndex(next);
                  onSelectTier(MODEL_TIERS[next]);
                } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  const prev = Math.max(0, activeIndex - 1);
                  setActiveIndex(prev);
                  onSelectTier(MODEL_TIERS[prev]);
                }
              }}
              className="relative h-8 w-full cursor-pointer touch-none select-none overflow-hidden rounded-full border border-[#DCE3F0] bg-[#F1F5FA] focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            >
              {/* Vibrant Cobalt Blue Active Track Fill */}
              <div
                className="absolute bottom-0 left-0 top-0 rounded-full bg-gradient-to-r from-[#2563EB] to-[#3B82F6] transition-all duration-100 ease-out"
                style={{
                  width:
                    activeIndex === 4
                      ? '100%'
                      : `calc(32px + (100% - 32px) * ${activeIndex / 4})`,
                }}
              />

              {/* 5 Stop Discrete Indicator Dots */}
              {[0, 1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveIndex(idx);
                    onSelectTier(MODEL_TIERS[idx]);
                  }}
                  style={{ left: stopLeftExpr(idx) }}
                  className="absolute top-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center p-1.5"
                >
                  <div
                    className={`rounded-full transition-opacity ${
                      idx === activeIndex
                        ? 'opacity-0'
                        : idx < activeIndex
                        ? 'h-1.5 w-1.5 bg-white/85'
                        : 'h-1.5 w-1.5 bg-[#94A3B8]/70'
                    }`}
                  />
                </div>
              ))}

              {/* Crisp White Thumb Knob */}
              <div
                style={{ left: stopLeftExpr(activeIndex) }}
                className="pointer-events-none absolute top-1/2 z-20 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border border-blue-100 bg-white shadow-[0_2px_8px_rgba(37,99,235,0.35)] transition-all duration-100 ease-out"
              />
            </div>

            {/* Interactive Tier Labels */}
            <div className="mt-1.5 grid grid-cols-5 text-center">
              {MODEL_TIERS.map((tier, idx) => (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => {
                    setActiveIndex(idx);
                    onSelectTier(tier);
                  }}
                  className={`py-0.5 text-[11px] transition-colors ${
                    idx === activeIndex
                      ? 'font-bold text-[#2563EB]'
                      : 'font-medium text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {tier.label}
                </button>
              ))}
            </div>
          </div>

          {/* Quick Model Selector list if models are passed */}
          {models && models.length > 0 && (
            <div className="mt-3 border-t border-[#E6ECF8] pt-2.5">
              <div className="mb-1.5 flex items-center justify-between px-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                  Select Engine
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onOpenModelSheet();
                  }}
                  className="flex items-center gap-1 text-[11px] font-bold text-[#2563EB] hover:underline"
                >
                  <Layers className="h-3 w-3" />
                  <span>All ({models.length})</span>
                </button>
              </div>

              <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5 no-scrollbar">
                {models.slice(0, 10).map((m) => {
                  const isCurrent = m.label === modelLabel || m.id === modelLabel;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onSelectModel?.(m.id);
                        setIsOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors ${
                        isCurrent
                          ? 'bg-[#EFF4FF] font-bold text-[#2563EB] ring-1 ring-[#D5E3FF]'
                          : 'text-[#1E293B] hover:bg-[#F8FAFF]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <ModelBrandLogo style={m.iconStyle} className="h-4 w-4 shrink-0" />
                        <span className="truncate text-[12.5px]">{m.label}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {m.category && (
                          <span className="rounded bg-slate-100 px-1 py-0.5 text-[9.5px] font-medium text-slate-500">
                            {m.category}
                          </span>
                        )}
                        {isCurrent && <Check className="h-3.5 w-3.5 text-[#2563EB]" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Seamless White Pointer Caret */}
          <div
            style={{ left: `${popoverLayout.caretLeft}px` }}
            className="pointer-events-none absolute -bottom-[6.5px] h-3 w-3 rotate-45 border-b border-r border-[#DCE3F0] bg-white"
          />
        </div>
      )}

      {/* White Pill Model Selector Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label="Select model and compute level"
        className={`inline-flex h-10 max-w-full items-center gap-1.5 rounded-full border bg-white px-3 text-[13.5px] font-semibold text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors hover:bg-slate-50 active:scale-[0.98] ${
          isOpen
            ? 'border-[#2563EB] ring-2 ring-blue-500/15'
            : 'border-[#DCE3F0]'
        }`}
      >
        <ModelBrandLogo style={iconStyle} className="h-4 w-4 shrink-0" />
        <span className="truncate max-w-[125px] sm:max-w-[180px]">{displayModel}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[#64748B] transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-[#2563EB]' : ''
          }`}
          strokeWidth={2}
        />
      </button>
    </div>
  );
}
