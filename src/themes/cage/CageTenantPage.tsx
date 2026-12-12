import { useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import type { Model } from '@bookingapp/shared-types';
import { useTenant } from '@/hooks/useTenant';
import { isBookableOnline } from '@/lib/services';
import { ServiceBookingPanel } from '@/components/booking/ServiceBookingPanel';
import { BookingUnavailable } from '@/components/booking/BookingUnavailable';
import { NoiseTexture } from './ui/NoiseTexture';
import { DiagonalDivider } from './ui/DiagonalDivider';
import { AnimatedSection } from './ui/AnimatedSection';
import { HeroSection } from './sections/HeroSection';
import { StatsBar } from './sections/StatsBar';
import { AboutSection } from './sections/AboutSection';
import { FooterSection } from './sections/FooterSection';
import { PartnerClubCard } from './sections/PartnerClubCard';
import { CageServicePicker } from './CageServicePicker';
import { PARTNER_CLUB } from './content';
import './cage.css';

/**
 * Strona salonu w motywie „cage" (milosz-mma). Ładowana leniwie z
 * `src/themes/registry.ts`. Dane (nazwa, osoby, usługi, godziny) z bazy,
 * treści salonu z `./content`.
 *
 * Wyłączone do decyzji Michała (zasada twarda 8 i Icebox): karnety
 * (`dormant/PackagePicker`) i vouchery (`dormant/GiftVoucherCTA`) nie są
 * renderowane; płatność Stripe nie jest wywoływana.
 */
export default function CageTenantPage() {
  const { tenant, staff, services } = useTenant();
  const [selected, setSelected] = useState<Model.Service | null>(null);

  const servicesRef = useRef<HTMLDivElement>(null);
  const aboutRef = useRef<HTMLDivElement>(null);
  const bookingRef = useRef<HTMLDivElement>(null);

  const scrollTo = (ref: React.RefObject<HTMLDivElement | null>) => {
    ref.current?.scrollIntoView({ block: 'start' });
  };

  const handleServiceSelect = (service: Model.Service) => {
    setSelected(service);
    // Sekcja rezerwacji pojawia się po wyborze — przewijamy po jej wyrenderowaniu.
    requestAnimationFrame(() => scrollTo(bookingRef));
  };

  if (!tenant) return null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen overflow-x-clip bg-page text-ink">
        <NoiseTexture />

        <HeroSection
          name={tenant.displayName}
          onBookClick={() => scrollTo(servicesRef)}
          onAboutClick={() => scrollTo(aboutRef)}
        />

        <StatsBar />

        <DiagonalDivider fromColor="#0a0a0a" toColor="#0b0b0b" />
        <div ref={aboutRef}>
          <AboutSection />
        </div>

        <DiagonalDivider fromColor="#0b0b0b" toColor="#0d0d0d" flip />
        <div ref={servicesRef}>
          <CageServicePicker
            services={services}
            selectedId={selected?.id ?? null}
            onSelect={handleServiceSelect}
          />
        </div>

        <section
          id="booking"
          ref={bookingRef}
          className="bg-[#0b0b0b] py-20 md:py-28 scroll-mt-4"
        >
          <div className="max-w-2xl mx-auto px-6 md:px-12">
            <AnimatedSection direction="left">
              <p className="text-xs uppercase tracking-[0.2em] text-brand-400 mb-3">
                Rezerwacja
              </p>
              <h2 className="font-display text-3xl md:text-5xl font-bold uppercase tracking-tight text-white">
                Umów <span className="text-gradient-brand">trening</span>
              </h2>
            </AnimatedSection>

            <div className="mt-8">
              {selected && isBookableOnline(selected) ? (
                <>
                  <h3 className="mb-4 text-lg font-semibold text-white">
                    {selected.name}
                  </h3>
                  <ServiceBookingPanel
                    key={selected.id}
                    tenant={tenant}
                    service={selected}
                    staff={staff}
                  />
                </>
              ) : (
                <>
                  <p className="mb-4 text-sm text-white/70">
                    {selected
                      ? `${selected.name} — termin ustalamy indywidualnie.`
                      : 'Wybierz trening z listy powyżej, żeby zobaczyć szczegóły i godziny.'}
                  </p>
                  <BookingUnavailable tenant={tenant} />
                </>
              )}
            </div>
          </div>
        </section>

        <PartnerClubCard club={PARTNER_CLUB} />

        <FooterSection name={tenant.displayName} onBookClick={() => scrollTo(servicesRef)} />
      </div>
    </MotionConfig>
  );
}
