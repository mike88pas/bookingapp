import { Swords } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Model } from '@bookingapp/shared-types';
import {
  isRequestOnly,
  serviceDurationLabel,
  servicePriceLabel,
} from '@/lib/services';
import { serviceEntryPath } from '@/lib/bookingFlow';
import { IN_APP_STATE, useSiteLinks } from '@/hooks/useSiteLinks';
import { StaggerContainer, StaggerItem } from './ui/StaggerGrid';
import { AnimatedSection } from './ui/AnimatedSection';
import { GlowCard } from './ui/GlowCard';

interface CageServicePickerProps {
  services: Model.Service[];
  /** Aktywne osoby salonu — od nich zależy pierwszy krok rezerwacji. */
  staff: Model.Staff[];
}

/** Lista treningów; każda karta prowadzi do wspólnych tras rezerwacji. */
export function CageServicePicker({ services, staff }: CageServicePickerProps) {
  const links = useSiteLinks();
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
              const duration = serviceDurationLabel(s);
              const price = servicePriceLabel(s);

              return (
                <StaggerItem key={s.id}>
                  <GlowCard
                    className="glow-border transition-all duration-300 hover:-translate-y-1 hover:shadow-lg hover:shadow-brand-500/[0.07]"
                    glowColor="rgba(255, 255, 255, 0.06)"
                  >
                    <Link
                      to={links.to(serviceEntryPath(s, staff))}
                      state={IN_APP_STATE}
                      className="relative block text-left w-full p-5 border-l-2 backdrop-blur-sm transition-all duration-300 border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.04] hover:border-white/[0.15]"
                    >
                      <div className="flex items-start gap-4">
                        <div
                          className="w-10 h-10 rounded flex items-center justify-center shrink-0 transition-all duration-300 bg-white/[0.04] text-white/40"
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
                    </Link>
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
