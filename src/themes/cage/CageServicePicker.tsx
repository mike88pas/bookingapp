import { Swords } from 'lucide-react';
import type { Model } from '@bookingapp/shared-types';
import {
  isRequestOnly,
  serviceDurationLabel,
  servicePriceLabel,
} from '@/lib/services';
import { StaggerContainer, StaggerItem } from './ui/StaggerGrid';
import { AnimatedSection } from './ui/AnimatedSection';
import { GlowCard } from './ui/GlowCard';

interface CageServicePickerProps {
  services: Model.Service[];
  selectedId: string | null;
  onSelect: (service: Model.Service) => void;
}

export function CageServicePicker({
  services,
  selectedId,
  onSelect,
}: CageServicePickerProps) {
  return (
    <section id="services" className="bg-[#0d0d0d] py-20 md:py-28">
      <div className="max-w-6xl mx-auto px-6 md:px-12">
        <AnimatedSection direction="left">
          <p className="text-xs uppercase tracking-[0.2em] text-brand-400 mb-3">
            Oferta treningów
          </p>
          <h2 className="font-display text-3xl md:text-5xl font-bold uppercase tracking-tight text-white">
            Wybierz swój <span className="text-gradient-brand">trening</span>
          </h2>
          <p className="mt-3 text-sm text-white/60 max-w-lg leading-relaxed normal-case tracking-normal">
            Indywidualnie albo w grupie. Na każdy poziom zaawansowania &mdash; od
            pierwszego treningu po przygotowanie do walki.
          </p>
        </AnimatedSection>

        {services.length === 0 ? (
          <p className="mt-10 text-sm text-white/60 p-6 border border-white/[0.06] bg-white/[0.02]">
            Lista treningów pojawi się tutaj wkrótce.
          </p>
        ) : (
          <StaggerContainer className="mt-10 grid gap-4 md:grid-cols-2">
            {services.map((s) => {
              const selected = s.id === selectedId;
              const duration = serviceDurationLabel(s);
              const price = servicePriceLabel(s);

              return (
                <StaggerItem key={s.id}>
                  <GlowCard
                    className={`glow-border transition-all duration-300 ${
                      selected
                        ? 'shadow-lg shadow-brand-500/15'
                        : 'hover:-translate-y-1 hover:shadow-lg hover:shadow-brand-500/[0.07]'
                    }`}
                    glowColor={
                      selected ? 'rgba(230, 57, 70, 0.2)' : 'rgba(255, 255, 255, 0.06)'
                    }
                  >
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onSelect(s)}
                      className={`relative text-left w-full p-5 border-l-2 backdrop-blur-sm transition-all duration-300 ${
                        selected
                          ? 'border-brand-500 bg-brand-500/[0.08]'
                          : 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.04] hover:border-white/[0.15]'
                      }`}
                    >
                      <div className="flex items-start gap-4">
                        <div
                          className={`w-10 h-10 rounded flex items-center justify-center shrink-0 transition-all duration-300 ${
                            selected
                              ? 'bg-brand-500/20 text-brand-400 shadow-lg shadow-brand-500/20'
                              : 'bg-white/[0.04] text-white/40'
                          }`}
                        >
                          <Swords className="w-5 h-5" aria-hidden="true" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-semibold text-white">{s.name}</div>
                          {s.description && (
                            <div className="text-xs text-white/60 mt-1">
                              {s.description}
                            </div>
                          )}
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/60">
                            {duration && <span>{duration}</span>}
                            {isRequestOnly(s) && <span>Na zapytanie</span>}
                          </div>
                        </div>
                        {price && (
                          <div className="text-right shrink-0 max-w-[40%]">
                            <div className="font-display text-xl font-bold text-white">
                              {price}
                            </div>
                          </div>
                        )}
                      </div>
                    </button>
                  </GlowCard>
                </StaggerItem>
              );
            })}
          </StaggerContainer>
        )}
      </div>
    </section>
  );
}
